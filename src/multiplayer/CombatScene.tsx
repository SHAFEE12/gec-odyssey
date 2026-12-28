import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { createNeutralPose, lerpCharacterPose } from '../character/characterAnimator';
import { computeCombatPose } from '../combat/combatAnimation';
import { createFighter } from '../../shared/combat/engine';
import { playback } from '../dev/combatPlayback';
import { combatPrediction, combatSnapshotClock, useCombatNetwork } from './combatNetworkStore';

function FighterView({ index }: { index: 0 | 1 }) {
  const root = useRef<THREE.Group>(null);
  const pose = useRef(createNeutralPose()), target = useRef(createNeutralPose());
  const play = useMemo(playback, []);
  const fighter = useMemo(() => createFighter(`net-${index}`, { x: -70, y: 0.12, z: 22 }, 0), [index]);
  const desired = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    const f = useCombatNetwork.getState().snapshot?.fighters[index];
    if (!f || !root.current) return;
    fighter.id = f.id; fighter.position.x = f.x; fighter.position.z = f.z;
    fighter.yaw = f.yaw; fighter.health = f.health; fighter.stamina = f.stamina;
    fighter.state = f.state; fighter.attack = f.attack; fighter.since = f.since; fighter.until = f.until;
    let poseTick = f.tick + Math.min(3, Math.floor((performance.now() - combatSnapshotClock.receivedAt) * 0.06));
    if (f.id === combatPrediction.actorId && combatPrediction.attack && performance.now() < combatPrediction.expiresAt
      && f.state === 'stance') {
      fighter.state = 'startup'; fighter.attack = combatPrediction.attack; fighter.since = f.tick;
      poseTick += Math.min(10, Math.floor((performance.now() - combatPrediction.startedAt) * 0.06));
    }
    root.current.position.lerp(desired.current.set(f.x, 0.12, f.z), 1 - Math.exp(-18 * Math.min(dt, 0.05)));
    root.current.rotation.y = f.yaw;
    computeCombatPose(fighter, poseTick, target.current);
    lerpCharacterPose(pose.current, target.current, 1 - Math.exp(-20 * Math.min(dt, 0.05)));
  });
  return <group ref={root} position={[-70, 0.12, 22]}>
    <AvatarGltfView url="/assets/models/model.glb" poseRef={pose} fallback={null} animationLod
      afterPose={(model, dt) => { const f = useCombatNetwork.getState().snapshot?.fighters[index];
        if (f) play(model, fighter, f.tick + Math.min(3, Math.floor((performance.now() - combatSnapshotClock.receivedAt) * 0.06)) +
          (fighter.state === 'startup' && f.state === 'stance' ?
          Math.min(10, Math.floor((performance.now() - combatPrediction.startedAt) * 0.06)) : 0), dt); }} />
  </group>;
}
export function CombatScene() {
  const fight = useCombatNetwork(s => s.snapshot);
  if (!fight || fight.phase === 'invited') return null;
  return <group><FighterView index={0} /><FighterView index={1} /></group>;
}
