import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { CombatAI } from '../../shared/combat/ai';
import { CombatSimulation, CombatAction, createFighter } from '../../shared/combat/engine';
import { CombatInputBuffer } from '../../shared/combat/inputBuffer';
import { audioManager } from '../audio/audioManager';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { computeCharacterPose, createNeutralPose, lerpCharacterPose } from '../character/characterAnimator';
import { computeCombatPose } from '../combat/combatAnimation';
import { createCombatGeometry } from '../combat/combatPhysics';
import { playback } from '../dev/combatPlayback';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../state/gameStore';
import { getStoryCharacter } from './characterRegistry';
import { liveStoryCombatActors } from './cinematicRuntime';
import { useStoryStore } from './storyStore';
import { StoryEncounterAreaDef } from './storyTypes';

const STORY_COMBAT_KEYS: Record<string, CombatAction> = {
  KeyU: 'light',
  KeyI: 'heavy',
  KeyO: 'kick',
  KeyB: 'block',
  KeyP: 'parry',
  KeyK: 'dodge',
};

export const liveStoryCombatHud = {
  playerHp: 100,
  playerStamina: 100,
  opponentHp: 100,
  opponentStamina: 100,
  opponentName: 'Vikram Sahu',
  lockOn: true,
};

interface StoryActorProps {
  modelUrl: string;
  scale: number;
  index: 0 | 1;
  simRef: React.MutableRefObject<CombatSimulation | null>;
}

const StoryFighterActor: React.FC<StoryActorProps> = ({ modelUrl, scale, index, simRef }) => {
  const play = useMemo(playback, []);
  const root = useRef<THREE.Group>(null);
  const pose = useRef(createNeutralPose());
  const target = useRef(createNeutralPose());

  useFrame((_, dt) => {
    const sim = simRef.current;
    const f = sim?.fighters[index];
    if (!root.current || !sim || !f) return;
    root.current.position.set(f.position.x, f.position.y, f.position.z);
    root.current.rotation.y = f.yaw;
    computeCombatPose(f, sim.tick, target.current);
    lerpCharacterPose(pose.current, target.current, 1 - Math.exp(-20 * Math.min(dt, 0.05)));
  });

  return (
    <group ref={root}>
      <AvatarGltfView
        url={modelUrl}
        poseRef={pose}
        scale={scale}
        fallback={null}
        animationLod
        afterPose={(model, dt) => {
          const sim = simRef.current;
          const f = sim?.fighters[index];
          if (sim && f) play(model, f, sim.tick, dt);
        }}
      />
    </group>
  );
};

const WaitingRingSpectator: React.FC<{
  modelUrl: string;
  scale: number;
  position: [number, number, number];
  yaw: number;
  poseState?: 'idle' | 'sit';
}> = ({ modelUrl, scale, position, yaw, poseState = 'idle' }) => {
  const pose = useMemo(() => {
    const p = createNeutralPose();
    return p;
  }, []);
  const poseRef = useRef(pose);
  const timeRef = useRef(0);

  useFrame((_, dt) => {
    timeRef.current += Math.min(dt, 0.05);
    computeCharacterPose(poseState, timeRef.current, poseRef.current);
  });

  return (
    <group position={position} rotation={[0, yaw, 0]}>
      <AvatarGltfView url={modelUrl} poseRef={poseRef} scale={scale} fallback={null} animationLod />
    </group>
  );
};

const ActiveStoryEncounter: React.FC<{ encounter: StoryEncounterAreaDef; retryKey: number; stageIndex: number }> = ({
  encounter,
  retryKey,
  stageIndex,
}) => {
  const { world, rapier } = useRapier();
  const simRef = useRef<CombatSimulation | null>(null);
  const aiRef = useRef<CombatAI | null>(null);
  const keys = useRef(new Set<string>());
  const bufferedInput = useRef(new CombatInputBuffer());
  const resolvedRef = useRef(false);

  const playerChar = getStoryCharacter('char_protagonist');
  const oppChar = getStoryCharacter(encounter.opponentId);

  const geometry = useMemo(() => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    return createCombatGeometry(world, (from, dir) => {
      Object.assign(ray.origin, from);
      Object.assign(ray.dir, dir);
      return ray;
    });
  }, [world, rapier]);

  useEffect(() => {
    resolvedRef.current = false;
    const player = createFighter(
      'story_saleem',
      { x: encounter.playerStart.pos[0], y: encounter.playerStart.pos[1], z: encounter.playerStart.pos[2] },
      encounter.playerStart.yaw
    );
    const opponent = createFighter(
      encounter.opponentId,
      { x: encounter.opponentStart.pos[0], y: encounter.opponentStart.pos[1], z: encounter.opponentStart.pos[2] },
      encounter.opponentStart.yaw
    );
    const sim = new CombatSimulation(
      [player, opponent],
      { x: encounter.center[0], z: encounter.center[2], halfSize: encounter.halfSize, floorY: encounter.floorY },
      geometry
    );
    sim.activate();
    simRef.current = sim;
    aiRef.current = new CombatAI(encounter.difficulty, 108 + retryKey);

    liveStoryCombatActors.active = true;
    liveStoryCombatActors.playerPos = [...encounter.playerStart.pos];
    liveStoryCombatActors.opponentPos = [...encounter.opponentStart.pos];
    liveStoryCombatHud.playerHp = 100;
    liveStoryCombatHud.playerStamina = 100;
    liveStoryCombatHud.opponentHp = 100;
    liveStoryCombatHud.opponentStamina = 100;
    liveStoryCombatHud.opponentName = oppChar.shortName;

    audioManager.unlockAndStart();
    inputManager.exitPointerLock();
    inputManager.setTextSuspended(true);

    const canInput = () =>
      !resolvedRef.current &&
      useGameStore.getState().phase === 'playing' &&
      !useGameStore.getState().isMapOpen &&
      useStoryStore.getState().storyCombat.status === 'active';

    const onDown = (e: KeyboardEvent) => {
      if (!canInput()) return;
      keys.current.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyL') {
        liveStoryCombatHud.lockOn = !liveStoryCombatHud.lockOn;
        return;
      }
      const action = STORY_COMBAT_KEYS[e.code];
      if (!action || !simRef.current) return;
      const f = simRef.current.fighters[0];
      const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
      const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
      bufferedInput.current.submit(simRef.current, f.id, {
        sequence: f.lastSequence + 1,
        tick: simRef.current.tick,
        action,
        ...(action === 'dodge' && (side || forward)
          ? {
              x: Math.sin(f.yaw) * forward + -Math.cos(f.yaw) * side,
              z: Math.cos(f.yaw) * forward + Math.sin(f.yaw) * side,
            }
          : {}),
      });
    };

    const releaseBlock = () => {
      const f = simRef.current?.fighters[0];
      if (simRef.current && f?.state === 'blocking') {
        simRef.current.input(f.id, {
          sequence: f.lastSequence + 1,
          tick: simRef.current.tick,
          action: 'release',
        });
      }
    };

    const onUp = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      if (e.code === 'KeyB') releaseBlock();
    };
    const onBlur = () => {
      keys.current.clear();
      bufferedInput.current.clear();
      releaseBlock();
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      keys.current.clear();
      bufferedInput.current.clear();
      sim.deactivate();
      simRef.current = null;
      aiRef.current = null;
      liveStoryCombatActors.active = false;
      inputManager.setTextSuspended(false);
      inputManager.reset();
    };
  }, [encounter, retryKey, geometry, oppChar.shortName]);

  useFrame((_, delta) => {
    const sim = simRef.current;
    const game = useGameStore.getState();
    if (!sim || game.phase !== 'playing' || game.isMapOpen) return;
    if (useStoryStore.getState().storyCombat.status !== 'active') return;

    const [a, b] = sim.fighters;
    let hadImpact = false;

    sim.advance(
      delta,
      () => {
        if (a.health <= 0 || b.health <= 0) return;
        bufferedInput.current.step(sim, a.id);
        const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
        const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
        const yaw = liveStoryCombatHud.lockOn
          ? Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z)
          : a.yaw + (Number(keys.current.has('ArrowLeft')) - Number(keys.current.has('ArrowRight'))) * 0.05;
        if (a.state === 'stance' || a.state === 'blocking') {
          sim.input(a.id, {
            sequence: a.lastSequence + 1,
            tick: sim.tick,
            action: 'move',
            yaw,
            x: Math.sin(yaw) * forward - Math.cos(yaw) * side,
            z: Math.cos(yaw) * forward + Math.sin(yaw) * side,
          });
        }
        aiRef.current?.step(sim, b, a);
      },
      () => {
        for (const event of sim.events) {
          if (event.kind === 'hit' || event.kind === 'block' || event.kind === 'parry') {
            hadImpact = true;
          }
          const src = sim.fighters.find((f) => f.id === event.actor);
          if (src) {
            audioManager.playCombatEffect(event.kind, src.position, event.attack, event.actor === a.id);
          }
        }
      }
    );

    liveStoryCombatActors.active = true;
    liveStoryCombatActors.playerPos = [a.position.x, a.position.y, a.position.z];
    liveStoryCombatActors.opponentPos = [b.position.x, b.position.y, b.position.z];
    liveStoryCombatActors.recentImpact = hadImpact;
    liveStoryCombatHud.playerHp = a.health;
    liveStoryCombatHud.playerStamina = a.stamina;
    liveStoryCombatHud.opponentHp = b.health;
    liveStoryCombatHud.opponentStamina = b.stamina;

    if (!resolvedRef.current && (a.health <= 0 || b.health <= 0)) {
      resolvedRef.current = true;
      useStoryStore.getState().resolveStoryCombat(b.health <= 0);
    }
  });

  const sanaChar = getStoryCharacter('char_sana');
  const vikramChar = getStoryCharacter('char_vikram');
  const assoc1Char = getStoryCharacter('char_assoc_1');
  const assoc2Char = getStoryCharacter('char_assoc_2');

  if (!playerChar.modelUrl || !oppChar.modelUrl) return null;

  return (
    <group name="story-combat-actors">
      <StoryFighterActor
        modelUrl={playerChar.modelUrl}
        scale={playerChar.scale}
        index={0}
        simRef={simRef}
      />
      <StoryFighterActor
        modelUrl={oppChar.modelUrl}
        scale={oppChar.scale}
        index={1}
        simRef={simRef}
      />
      {sanaChar.modelUrl && (
        <WaitingRingSpectator
          modelUrl={sanaChar.modelUrl}
          scale={sanaChar.scale}
          position={[310, 0, 22]}
          yaw={-0.7}
        />
      )}
      {stageIndex !== 0 && vikramChar.modelUrl && (
        <WaitingRingSpectator
          modelUrl={vikramChar.modelUrl}
          scale={vikramChar.scale}
          position={[309, -0.35, 34]}
          yaw={-2.2}
          poseState="sit"
        />
      )}
      {stageIndex !== 1 && assoc1Char.modelUrl && (
        <WaitingRingSpectator
          modelUrl={assoc1Char.modelUrl}
          scale={assoc1Char.scale}
          position={[295.5, stageIndex > 1 ? -0.35 : 0, 24]}
          yaw={1.1}
          poseState={stageIndex > 1 ? 'sit' : 'idle'}
        />
      )}
      {stageIndex !== 2 && assoc2Char.modelUrl && (
        <WaitingRingSpectator
          modelUrl={assoc2Char.modelUrl}
          scale={assoc2Char.scale}
          position={[295.5, 0, 32.5]}
          yaw={2.1}
        />
      )}
    </group>
  );
};

export const StoryCombatController: React.FC = () => {
  const storyCombat = useStoryStore((s) => s.storyCombat);
  const currentChapterId = useStoryStore((s) => s.currentChapterId);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);

  const chapter = useMemo(() => getCurrentChapter(), [currentChapterId, getCurrentChapter]);
  const encounter =
    storyCombat.status === 'active' && storyCombat.encounterId && chapter
      ? chapter.encounters[storyCombat.encounterId]
      : undefined;

  if (!encounter) return null;
  return (
    <ActiveStoryEncounter
      key={`${encounter.id}_${storyCombat.retryCount}`}
      encounter={encounter}
      retryKey={storyCombat.retryCount}
      stageIndex={storyCombat.stageIndex}
    />
  );
};
