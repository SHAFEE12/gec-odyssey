import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { CombatAI } from '../../shared/combat/ai';
import { ATTACKS, AttackKind, COMBAT_RULES } from '../../shared/combat/config';
import { CombatAction, CombatSimulation, createFighter } from '../../shared/combat/engine';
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
import {
  STORY_COMBAT_KEYS,
  STORY_COMBAT_SPECTATOR_SPOTS,
  STORY_COMBAT_TUNING,
} from './storyCombatConfig';
import { useStoryStore } from './storyStore';
import { StoryEncounterAreaDef } from './storyTypes';

export const liveStoryCombatHud = {
  playerHp: 100,
  playerStamina: 100,
  opponentHp: 100,
  opponentStamina: 100,
  opponentName: 'Vikram Sahu',
  lockOn: true,
  callout: '' as string,
  calloutTone: 'neutral' as 'neutral' | 'hit' | 'warn' | 'good',
  calloutExpiresAtMs: 0,
  lastFeedbackAtMs: 0,
};

function setHudCallout(
  text: string,
  tone: 'neutral' | 'hit' | 'warn' | 'good',
  durationMs = 950,
  respectCooldown = false
): void {
  const now = Date.now();
  if (respectCooldown && now - liveStoryCombatHud.lastFeedbackAtMs < STORY_COMBAT_TUNING.feedbackCooldownMs) {
    return;
  }
  liveStoryCombatHud.callout = text;
  liveStoryCombatHud.calloutTone = tone;
  liveStoryCombatHud.calloutExpiresAtMs = now + durationMs;
  if (respectCooldown) {
    liveStoryCombatHud.lastFeedbackAtMs = now;
  }
}

export function clearStoryCombatHudCallout(): void {
  liveStoryCombatHud.callout = '';
  liveStoryCombatHud.calloutExpiresAtMs = 0;
}

function resolveActionCost(action: CombatAction): number {
  if (action === 'parry') return COMBAT_RULES.parryCost;
  if (action === 'dodge') return COMBAT_RULES.dodgeCost;
  if (action === 'light' || action === 'heavy' || action === 'kick') {
    return ATTACKS[action as AttackKind].cost;
  }
  return 0;
}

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
        animationLod={false}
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
  position: readonly [number, number, number];
  yaw: number;
  poseState?: 'idle' | 'sit';
}> = ({ modelUrl, scale, position, yaw, poseState = 'idle' }) => {
  const pose = useMemo(() => createNeutralPose(), []);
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

const ActiveStoryEncounter: React.FC<{
  encounter: StoryEncounterAreaDef;
  retryKey: number;
  stageIndex: number;
}> = ({ encounter, retryKey, stageIndex }) => {
  const { world, rapier } = useRapier();
  const simRef = useRef<CombatSimulation | null>(null);
  const aiRef = useRef<CombatAI | null>(null);
  const keys = useRef(new Set<string>());
  const bufferedInput = useRef(new CombatInputBuffer());
  const resolvedRef = useRef(false);
  const introRemainingRef = useRef<number>(STORY_COMBAT_TUNING.introReadySec);
  const koHoldRef = useRef<{ active: boolean; won: boolean; remainingSec: number }>({
    active: false,
    won: false,
    remainingSec: 0,
  });
  const pendingPlayerAttackSerialRef = useRef(0);
  const pendingPlayerAttackHitRef = useRef(false);
  const prevStateRef = useRef<[string, string]>(['inactive', 'inactive']);
  const attackHitSerialsRef = useRef<Set<string>>(new Set());
  const pendingKnockdownsRef = useRef<Array<{ id: string; triggerTick: number; pos: { x: number; y: number; z: number } }>>([]);
  const footstepTimerRef = useRef<[number, number]>([0, 0]);
  const criticalMusicRef = useRef(false);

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
    introRemainingRef.current = STORY_COMBAT_TUNING.introReadySec;
    koHoldRef.current = { active: false, won: false, remainingSec: 0 };
    pendingPlayerAttackSerialRef.current = 0;
    pendingPlayerAttackHitRef.current = false;
    prevStateRef.current = ['inactive', 'inactive'];
    attackHitSerialsRef.current.clear();
    pendingKnockdownsRef.current = [];
    footstepTimerRef.current = [0, 0];
    criticalMusicRef.current = false;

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
    aiRef.current = new CombatAI(encounter.difficulty, 108 + retryKey + stageIndex * 17);

    liveStoryCombatActors.active = true;
    liveStoryCombatActors.lockOn = true;
    liveStoryCombatActors.playerPos = [...encounter.playerStart.pos];
    liveStoryCombatActors.opponentPos = [...encounter.opponentStart.pos];
    liveStoryCombatActors.recentImpact = false;

    liveStoryCombatHud.lockOn = true;
    liveStoryCombatHud.playerHp = 100;
    liveStoryCombatHud.playerStamina = 100;
    liveStoryCombatHud.opponentHp = 100;
    liveStoryCombatHud.opponentStamina = 100;
    liveStoryCombatHud.opponentName = oppChar.shortName;
    setHudCallout(`Bout ${stageIndex + 1}: ${oppChar.shortName}`, 'neutral', 1000, false);

    audioManager.unlockAndStart();
    void audioManager.preloadCombatAudio();
    inputManager.exitPointerLock();
    inputManager.setTextSuspended(true);

    const canInput = () =>
      !resolvedRef.current &&
      !koHoldRef.current.active &&
      useGameStore.getState().phase === 'playing' &&
      !useGameStore.getState().isMapOpen &&
      useStoryStore.getState().storyCombat.status === 'active';

    const onDown = (e: KeyboardEvent) => {
      if (!canInput()) return;
      if (e.code === 'KeyP' || e.code === 'KeyB' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
      }
      keys.current.add(e.code);
      if (e.repeat) return;

      if (e.code === 'KeyL') {
        liveStoryCombatHud.lockOn = !liveStoryCombatHud.lockOn;
        liveStoryCombatActors.lockOn = liveStoryCombatHud.lockOn;
        setHudCallout(
          liveStoryCombatHud.lockOn ? 'Lock-On: ON' : 'Lock-On: Free Camera',
          'neutral',
          800,
          false
        );
        return;
      }

      const action = STORY_COMBAT_KEYS[e.code];
      if (!action || !simRef.current) return;
      const simNow = simRef.current;
      const f = simNow.fighters[0];
      const opp = simNow.fighters[1];

      // Check stamina upfront so exhausted presses show clear feedback instead of buffering
      const cost = resolveActionCost(action);
      if (cost > 0 && f.stamina < cost) {
        setHudCallout('Low Stamina', 'warn', 750, true);
        return;
      }
      if (action === 'block' && f.stamina < 3) {
        setHudCallout('Low Stamina to Guard', 'warn', 750, true);
        return;
      }

      // Compute dodge direction cleanly along active facing/camera movement
      const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
      const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
      const refYaw = liveStoryCombatHud.lockOn
        ? Math.atan2(opp.position.x - f.position.x, opp.position.z - f.position.z)
        : liveStoryCombatActors.cameraYaw + Math.PI;

      // Subtle pre-attack turn assist when lock-on is disabled and opponent is slightly angled
      if (
        !liveStoryCombatHud.lockOn &&
        (action === 'light' || action === 'heavy' || action === 'kick') &&
        f.state === 'stance'
      ) {
        const toOpp = Math.atan2(opp.position.x - f.position.x, opp.position.z - f.position.z);
        const diff = Math.atan2(Math.sin(toOpp - f.yaw), Math.cos(toOpp - f.yaw));
        if (Math.abs(diff) <= STORY_COMBAT_TUNING.turnAssistStartupRad) {
          f.yaw = toOpp;
          f.targetYaw = toOpp;
        }
      }

      const accepted = bufferedInput.current.submit(simNow, f.id, {
        sequence: f.lastSequence + 1,
        tick: simNow.tick,
        action,
        ...(action === 'dodge'
          ? side !== 0 || forward !== 0
            ? {
                x: Math.sin(refYaw) * forward - Math.cos(refYaw) * side,
                z: Math.cos(refYaw) * forward + Math.sin(refYaw) * side,
              }
            : {
                x: -Math.sin(f.yaw),
                z: -Math.cos(f.yaw),
              }
          : {}),
      });

      if (!accepted && (f.state === 'stagger' || f.state === 'dodging')) {
        setHudCallout('Recovering', 'neutral', 550, true);
      }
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

    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      keys.current.clear();
      bufferedInput.current.clear();
      clearStoryCombatHudCallout();
      audioManager.setCriticalHealthHeartbeat(false);
      sim.deactivate();
      simRef.current = null;
      aiRef.current = null;
      liveStoryCombatActors.active = false;
      liveStoryCombatActors.recentImpact = false;
      inputManager.setTextSuspended(false);
      inputManager.reset();
    };
  }, [encounter, retryKey, stageIndex, geometry, oppChar.shortName]);

  useFrame((_, delta) => {
    const sim = simRef.current;
    const game = useGameStore.getState();
    if (!sim || game.phase !== 'playing' || game.isMapOpen) {
      audioManager.setCriticalHealthHeartbeat(false);
      if (game.phase !== 'playing' || game.isMapOpen) {
        bufferedInput.current.clear();
      }
      return;
    }
    if (useStoryStore.getState().storyCombat.status !== 'active') {
      audioManager.setCriticalHealthHeartbeat(false);
      return;
    }

    const dt = Math.min(delta, 0.05);
    const [a, b] = sim.fighters;
    let hadImpact = false;

    if (introRemainingRef.current > 0) {
      introRemainingRef.current = Math.max(0, introRemainingRef.current - dt);
    }

    sim.advance(
      dt,
      () => {
        if (koHoldRef.current.active || a.health <= 0 || b.health <= 0) return;

        // Held-block consistency: re-engage guard once recovery/stagger finishes while KeyB stays held
        if (keys.current.has('KeyB') && a.state === 'stance' && sim.tick >= a.cooldownUntil && a.stamina >= 3) {
          sim.input(a.id, {
            sequence: a.lastSequence + 1,
            tick: sim.tick,
            action: 'block',
          });
        }

        bufferedInput.current.step(sim, a.id);

        const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
        const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
        const moveRefYaw = liveStoryCombatHud.lockOn
          ? Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z)
          : liveStoryCombatActors.cameraYaw + Math.PI;
        const worldMoveX = Math.sin(moveRefYaw) * forward - Math.cos(moveRefYaw) * side;
        const worldMoveZ = Math.cos(moveRefYaw) * forward + Math.sin(moveRefYaw) * side;
        const hasMove = forward !== 0 || side !== 0;

        const targetYaw = liveStoryCombatHud.lockOn
          ? Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z)
          : hasMove
            ? Math.atan2(worldMoveX, worldMoveZ)
            : a.yaw;

        if (a.state === 'stance' || a.state === 'blocking') {
          sim.input(a.id, {
            sequence: a.lastSequence + 1,
            tick: sim.tick,
            action: 'move',
            yaw: targetYaw,
            x: worldMoveX,
            z: worldMoveZ,
          });
        }

        // Wait out brief intro ready window before opponent AI begins attacking
        if (introRemainingRef.current <= 0) {
          aiRef.current?.step(sim, b, a);
        } else if (b.state === 'stance') {
          sim.input(b.id, {
            sequence: b.lastSequence + 1,
            tick: sim.tick,
            action: 'move',
            yaw: Math.atan2(a.position.x - b.position.x, a.position.z - b.position.z),
            x: 0,
            z: 0,
          });
        }
      },
      () => {
        // Track state transitions for animation-synced swings, misses, and knockdown ground contact
        for (let idx = 0; idx < 2; idx++) {
          const f = sim.fighters[idx];
          const prev = prevStateRef.current[idx];
          if (f.state !== prev) {
            if (f.state === 'active' && f.attack) {
              const isLocal = f.id === a.id;
              audioManager.playCombatEffect('attack', f.position, f.attack, isLocal);
              if (f.attack === 'heavy' || f.attack === 'kick') {
                audioManager.playCombatGrunt('attack', f.position, isLocal);
              }
            } else if (prev === 'active' && f.state === 'recovery' && f.attack) {
              const key = `${f.id}:${f.attackSerial}`;
              if (!attackHitSerialsRef.current.has(key)) {
                audioManager.playCombatEffect('miss', f.position, f.attack, f.id === a.id);
              }
            }
            prevStateRef.current[idx] = f.state;
          }
        }

        for (const event of sim.events) {
          if (event.kind === 'attack' && event.actor === a.id) {
            pendingPlayerAttackSerialRef.current = a.attackSerial;
            pendingPlayerAttackHitRef.current = false;
          }
          if (event.kind === 'hit' || event.kind === 'block' || event.kind === 'parry') {
            hadImpact = true;
            const attacker = sim.fighters.find((f) => f.id === event.actor);
            const target = sim.fighters.find((f) => f.id === event.target);
            if (attacker) {
              attackHitSerialsRef.current.add(`${attacker.id}:${attacker.attackSerial}`);
            }
            if (event.actor === a.id) {
              pendingPlayerAttackHitRef.current = true;
              if (event.kind === 'hit') {
                setHudCallout(event.attack === 'heavy' ? 'Heavy Hit!' : 'Hit!', 'hit', 650, false);
              } else if (event.kind === 'block') {
                setHudCallout('Blocked', 'neutral', 650, false);
              } else if (event.kind === 'parry') {
                setHudCallout('Parried!', 'warn', 750, false);
              }
            } else if (event.target === a.id) {
              if (event.kind === 'parry') {
                setHudCallout('Counter Parry!', 'good', 750, false);
              } else if (event.kind === 'block') {
                setHudCallout('Guarded', 'neutral', 600, false);
              }
            }
            const impactPos = target?.position ?? attacker?.position;
            if (impactPos) {
              const isLocalImpact = event.target === a.id || (event.kind === 'parry' && event.actor === a.id);
              audioManager.playCombatEffect(event.kind, impactPos, event.attack, isLocalImpact);
              if (event.kind === 'hit' && target) {
                audioManager.playCombatGrunt('hurt', target.position, target.id === a.id);
              }
            }
          } else if (event.kind === 'dodge') {
            const dodger = sim.fighters.find((f) => f.id === event.actor);
            if (dodger) {
              audioManager.playCombatEffect('dodge', dodger.position, undefined, dodger.id === a.id);
            }
          } else if (event.kind === 'knockout') {
            const fallen = sim.fighters.find((f) => f.id === event.actor);
            if (fallen) {
              pendingKnockdownsRef.current.push({
                id: fallen.id,
                triggerTick: sim.tick + 16,
                pos: { ...fallen.position },
              });
            }
          }
        }

        // Fire delayed knockdown body-fall sound at ground contact
        if (pendingKnockdownsRef.current.length > 0) {
          const remaining: typeof pendingKnockdownsRef.current = [];
          for (const kd of pendingKnockdownsRef.current) {
            if (sim.tick >= kd.triggerTick) {
              audioManager.playCombatEffect('knockout', kd.pos, undefined, kd.id === a.id);
            } else {
              remaining.push(kd);
            }
          }
          pendingKnockdownsRef.current = remaining;
        }

        if (
          pendingPlayerAttackSerialRef.current > 0 &&
          !pendingPlayerAttackHitRef.current &&
          a.state === 'recovery'
        ) {
          pendingPlayerAttackSerialRef.current = 0;
          setHudCallout('Missed', 'neutral', 500, false);
        }
      }
    );

    // Keep 3D audio listener aligned with player fighter during combat
    audioManager.setListenerTransform(
      a.position.x,
      a.position.y + 1.5,
      a.position.z,
      Math.sin(a.yaw),
      0,
      Math.cos(a.yaw)
    );

    // Combat footsteps for moving fighters
    for (let idx = 0; idx < 2; idx++) {
      const f = sim.fighters[idx];
      if (f.state === 'stance' && Math.hypot(f.moveX, f.moveZ) > 0.1) {
        footstepTimerRef.current[idx] += dt;
        if (footstepTimerRef.current[idx] >= 0.34) {
          footstepTimerRef.current[idx] = 0;
          audioManager.playCombatEffect('foot', f.position, undefined, f.id === a.id);
        }
      } else {
        footstepTimerRef.current[idx] = 0.24;
      }
    }

    // Critical player health heartbeat & music urgency
    const isCritical = a.health > 0 && a.health <= 25 && !koHoldRef.current.active;
    audioManager.setCriticalHealthHeartbeat(isCritical);
    if (isCritical !== criticalMusicRef.current && !koHoldRef.current.active) {
      criticalMusicRef.current = isCritical;
      void audioManager.setMusicTrack(isCritical ? 'combat_critical' : 'combat_active', 0.65);
    }

    liveStoryCombatActors.active = true;
    liveStoryCombatActors.lockOn = liveStoryCombatHud.lockOn;
    liveStoryCombatActors.playerPos = [a.position.x, a.position.y, a.position.z];
    liveStoryCombatActors.opponentPos = [b.position.x, b.position.y, b.position.z];
    liveStoryCombatActors.recentImpact = hadImpact;
    liveStoryCombatHud.playerHp = a.health;
    liveStoryCombatHud.playerStamina = a.stamina;
    liveStoryCombatHud.opponentHp = b.health;
    liveStoryCombatHud.opponentStamina = b.stamina;

    if (!koHoldRef.current.active && (a.health <= 0 || b.health <= 0)) {
      const playerWon = b.health <= 0;
      audioManager.setCriticalHealthHeartbeat(false);
      audioManager.playCombatEffect(playerWon ? 'victory' : 'defeat', a.position, undefined, true);
      bufferedInput.current.clear();
      keys.current.clear();
      koHoldRef.current = {
        active: true,
        won: playerWon,
        remainingSec: playerWon
          ? stageIndex >= 2
            ? STORY_COMBAT_TUNING.finalVictoryHoldSec
            : STORY_COMBAT_TUNING.boutClearHoldSec
          : STORY_COMBAT_TUNING.defeatHoldSec,
      };
      setHudCallout(
        playerWon ? `${oppChar.shortName} Down!` : 'Knocked Down',
        playerWon ? 'good' : 'warn',
        1400,
        false
      );
    }

    if (koHoldRef.current.active && !resolvedRef.current) {
      koHoldRef.current.remainingSec -= dt;
      if (koHoldRef.current.remainingSec <= 0) {
        resolvedRef.current = true;
        useStoryStore.getState().resolveStoryCombat(koHoldRef.current.won);
      }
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
          position={STORY_COMBAT_SPECTATOR_SPOTS.sana}
          yaw={-1.15}
        />
      )}
      {stageIndex !== 0 && vikramChar.modelUrl && (
        <WaitingRingSpectator
          modelUrl={vikramChar.modelUrl}
          scale={vikramChar.scale}
          position={STORY_COMBAT_SPECTATOR_SPOTS.vikramWaiting}
          yaw={-2.3}
          poseState="sit"
        />
      )}
      {stageIndex !== 1 && assoc1Char.modelUrl && (
        <WaitingRingSpectator
          modelUrl={assoc1Char.modelUrl}
          scale={assoc1Char.scale}
          position={[
            STORY_COMBAT_SPECTATOR_SPOTS.assoc1Waiting[0],
            stageIndex > 1 ? -0.35 : STORY_COMBAT_SPECTATOR_SPOTS.assoc1Waiting[1],
            STORY_COMBAT_SPECTATOR_SPOTS.assoc1Waiting[2],
          ]}
          yaw={1.35}
          poseState={stageIndex > 1 ? 'sit' : 'idle'}
        />
      )}
      {stageIndex !== 2 && assoc2Char.modelUrl && (
        <WaitingRingSpectator
          modelUrl={assoc2Char.modelUrl}
          scale={assoc2Char.scale}
          position={STORY_COMBAT_SPECTATOR_SPOTS.assoc2Waiting}
          yaw={1.85}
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
