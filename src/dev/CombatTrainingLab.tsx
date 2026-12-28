import { playback } from './combatPlayback';
import { CombatInputBuffer } from '../../shared/combat/inputBuffer';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { CombatSimulation, CombatAction, createFighter } from '../../shared/combat/engine';
import { CombatAI } from '../../shared/combat/ai';
import { SoloMatch } from '../../shared/combat/match';
import { createCombatGeometry } from '../combat/combatPhysics';
import { computeCombatPose } from '../combat/combatAnimation';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { createNeutralPose, lerpCharacterPose } from '../character/characterAnimator';
import { useGameStore } from '../state/gameStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { useBadmintonStore } from '../sports/badmintonStore';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { useProgressionStore } from '../missions/progressionStore';
import { combatLab, TRAINING_ARENA as arena, useCombatLab } from './combatLabStore';

const actionKeys: Record<string, CombatAction> = {
  KeyU: 'light', KeyI: 'heavy', KeyO: 'kick', KeyB: 'block', KeyP: 'parry', KeyK: 'dodge',
};
function Actor({ index }: { index: number }) {
  const play = useMemo(playback, []);
  const root = useRef<THREE.Group>(null);
  const pose = useRef(createNeutralPose()), target = useRef(createNeutralPose());
  const strike = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const sim = combatLab.sim, f = sim?.fighters[index];
    if (!root.current || !f || !sim) return;
    root.current.position.set(f.position.x, f.position.y, f.position.z);
    root.current.rotation.y = f.yaw;
    computeCombatPose(f, sim.tick, target.current);
    lerpCharacterPose(pose.current, target.current, 1 - Math.exp(-20 * Math.min(dt, 0.05)));
    if (strike.current) {
      const volume = sim.hitVolume(f);
      strike.current.visible = useCombatLab.getState().volumes && f.state === 'active' && !!volume;
      if (volume) {
        const length = Math.hypot(volume.to.x - volume.from.x, volume.to.z - volume.from.z);
        strike.current.position.set(0, volume.from.y - f.position.y, length / 2);
        strike.current.scale.set(volume.radius * 2, volume.radius * 2, length);
      }
    }
  });
  return <group ref={root}>
    <AvatarGltfView url="/assets/models/model.glb" poseRef={pose} fallback={null} animationLod afterPose={(model,dt)=>{
      const sim=combatLab.sim;
      if(sim) play(model,sim.fighters[index],sim.tick,dt);
    }} />
    <mesh ref={strike} visible={false}><boxGeometry args={[1, 1, 1]} /><meshBasicMaterial color="#e7b36b" wireframe /></mesh>
  </group>;
}

/** Development-only, two bounded actors in the existing renderer/world. */
function ActiveLab() {
  const { world, rapier } = useRapier();
  const difficulty = useCombatLab(s => s.difficulty);
  const keys = useRef(new Set<string>());
  const bufferedInput = useRef(new CombatInputBuffer());
  const sampleTime = useRef(0);
  const geometry = useMemo(() => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    return createCombatGeometry(world, (from, dir) => {
      Object.assign(ray.origin, from); Object.assign(ray.dir, dir); return ray;
    });
  }, [world, rapier]);
  useEffect(() => {
    const a = createFighter('trainee', { x: arena.x, y: arena.floorY, z: arena.z + 1 }, Math.PI);
    const b = createFighter('partner', { x: arena.x, y: arena.floorY, z: arena.z - 1 }, 0);
    combatLab.sim = new CombatSimulation([a, b], arena, geometry);
    combatLab.ai = difficulty === 'target' ? null : new CombatAI(difficulty, 42);
    combatLab.match = difficulty === 'target' ? null : new SoloMatch(combatLab.sim);
    combatLab.matchStage = useCombatLab.getState().championshipStage;
    if (!combatLab.match) combatLab.sim.activate();
    audioManager.unlockAndStart();
    inputManager.exitPointerLock();
    inputManager.setTextSuspended(true);
    const canInput = () => (!combatLab.match || combatLab.match.phase === 'fighting')
      && !combatLab.sim?.fighters.some(f => f.health === 0)
      && useGameStore.getState().phase === 'playing'
      && !useGameStore.getState().isMapOpen
      && !(document.activeElement instanceof HTMLElement &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable));
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyX') { useCombatLab.getState().stop(); return; }
      if (!canInput()) return;
      keys.current.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyL') useCombatLab.setState(s => ({ lockOn: !s.lockOn }));
      const sim = combatLab.sim, action = actionKeys[e.code];
      if (!sim || !action) return;
      const f = sim.fighters[0];
      const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
      const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
      bufferedInput.current.submit(sim, f.id, { sequence: f.lastSequence + 1, tick: sim.tick, action,
        ...(action === 'dodge' && (side || forward) ? {
          x: Math.sin(f.yaw) * forward + -Math.cos(f.yaw) * side,
          z: Math.cos(f.yaw) * forward + Math.sin(f.yaw) * side,
        } : {}) });
    };
    const releaseBlock = () => {
      const sim = combatLab.sim, f = sim?.fighters[0];
      if (sim && f?.state === 'blocking') sim.input(f.id, { sequence: f.lastSequence + 1, tick: sim.tick, action: 'release' });
    };
    const up = (e: KeyboardEvent) => { keys.current.delete(e.code); if (e.code === 'KeyB') releaseBlock(); };
    const blur = () => { keys.current.clear(); bufferedInput.current.clear(); releaseBlock(); };
    const focus = () => { if (!canInput()) blur(); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    window.addEventListener('focusin', focus);
    return () => {
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur);
      window.removeEventListener('focusin', focus);
      keys.current.clear(); bufferedInput.current.clear(); combatLab.sim?.deactivate(); combatLab.sim = null; combatLab.ai = null; combatLab.match = null; combatLab.matchStage = null;
      inputManager.setTextSuspended(false); inputManager.reset();
    };
  }, [difficulty, geometry]);

  useFrame((_, dt) => {
    const sim = combatLab.sim;
    if (!sim) return;
    const game = useGameStore.getState();
    if (useMultiplayerStore.getState().mode === 'multiplayer' || game.phase === 'menu'
      || game.playerMode !== 'ON_FOOT' || !['AVAILABLE', 'CANCELLED'].includes(useBadmintonStore.getState().matchState)) {
      useCombatLab.getState().stop(); return;
    }
    if (game.phase !== 'playing' || game.isMapOpen) { keys.current.clear(); bufferedInput.current.clear(); return; }
    const t0 = performance.now();
    const [a, b] = sim.fighters;
    sim.advance(dt, () => {
      const match = combatLab.match;
      if (match) {
        const event = match.step();
        if (event === 'countdown') audioManager.playCombatEffect('countdown', a.position, undefined, true);
        if (event === 'round' || event === 'results') audioManager.playCombatEffect('round', a.position, undefined, true);
        if (event === 'results' && match.winner === 0) {
          useProgressionStore.getState().awardCombatMilestone('victory');
          if (useCombatLab.getState().championshipStage === 2)
            useProgressionStore.getState().awardCombatMilestone('championship');
        }
        if (match.phase === 'countdown' && match.round > 1 && match.sim === sim) {
          const nextA = createFighter('trainee', { x: arena.x, y: arena.floorY, z: arena.z + 1 }, Math.PI);
          const nextB = createFighter('partner', { x: arena.x, y: arena.floorY, z: arena.z - 1 }, 0);
          const next = new CombatSimulation([nextA, nextB], arena, geometry);
          match.nextRound(next); combatLab.sim = next;
          combatLab.ai = new CombatAI(difficulty === 'target' ? 'easy' : difficulty, 42 + match.round);
          bufferedInput.current.clear(); keys.current.clear();
        }
        if (match.phase !== 'fighting') { keys.current.clear(); bufferedInput.current.clear(); return; }
      }
      if (a.health === 0 || b.health === 0) return;
      bufferedInput.current.step(sim, a.id);
      const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
      const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
      const yaw = useCombatLab.getState().lockOn ? Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z) : a.yaw +
        (Number(keys.current.has('ArrowLeft')) - Number(keys.current.has('ArrowRight'))) * 0.05;
      if (a.state === 'stance' || a.state === 'blocking') sim.input(a.id, {
        sequence: a.lastSequence + 1, tick: sim.tick, action: 'move', yaw,
        x: Math.sin(yaw) * forward - Math.cos(yaw) * side,
        z: Math.cos(yaw) * forward + Math.sin(yaw) * side,
      });
      combatLab.ai?.step(sim, b, a);
    }, () => {
      for (const event of sim.events) {
        if (event.kind === 'hit' && event.actor === a.id) combatLab.trainingHits++;
        if ((event.kind === 'block' || event.kind === 'parry') && event.target === a.id)
          useProgressionStore.getState().awardCombatMilestone('defense');
        const source = sim.fighters.find(f => f.id === event.actor)!;
        audioManager.playCombatEffect(event.kind, source.position, event.attack, event.actor === a.id);
      }
    });
    combatLab.processingMs = performance.now() - t0;
    sampleTime.current += dt;
    if (sampleTime.current >= 0.1) { sampleTime.current = 0; useCombatLab.getState().refresh(); }
  });
  return <>
    <Actor index={0} /><Actor index={1} />
  </>;
}
export function CombatTrainingLab() {
  const active = useCombatLab(s => s.active);
  const session = useCombatLab(s => s.session);
  useEffect(() => () => useCombatLab.getState().stop(), []);
  return active ? <ActiveLab key={session} /> : null;
}
