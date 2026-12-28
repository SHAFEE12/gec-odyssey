import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { createNeutralPose } from '../character/characterAnimator';
import { livePlayerTransform } from '../state/gameStore';
import { useCombatLab } from '../dev/combatLabStore';
import { useCombatNetwork } from '../multiplayer/combatNetworkStore';

/** Small fictional practice space; shares the player GLB cache and main renderer. */
export function TrainingGround() {
  const pose = useRef(createNeutralPose());
  const marking = useMemo(() => new THREE.RingGeometry(4.35, 4.42, 64), []);
  const [trainerNearby, setTrainerNearby] = useState(false);
  const soloFight = useCombatLab(s => s.active);
  const roomFight = useCombatNetwork(s => !!s.snapshot && s.snapshot.phase !== 'invited');
  const elapsed = useRef(0);
  const wasNearby = useRef(false);
  useFrame((_, dt) => {
    elapsed.current += dt;
    if (elapsed.current < 0.5) return;
    elapsed.current = 0;
    const dx = livePlayerTransform.x + 70, dz = livePlayerTransform.z - 27;
    const near = dx * dx + dz * dz < 42 * 42;
    if (near !== wasNearby.current) { wasNearby.current = near; setTrainerNearby(near); }
  });
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-70, 0.115, 22]} receiveShadow>
      <planeGeometry args={[10, 10]} />
      <meshStandardMaterial color="#394447" roughness={0.96} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-70, 0.122, 22]} geometry={marking}>
      <meshBasicMaterial color="#d3cec0" />
    </mesh>
    {(trainerNearby || soloFight || roomFight) &&
      <group position={[-70, 0.12, 27]} rotation={[0, Math.PI, 0]}>
        <AvatarGltfView url="/assets/models/model.glb" poseRef={pose} fallback={null} animationLod />
      </group>}
    <mesh position={[-66.5, 0.85, 25]} castShadow>
      <cylinderGeometry args={[0.34, 0.42, 1.55, 16]} />
      <meshStandardMaterial color="#353d3e" roughness={0.87} />
    </mesh>
  </group>;
}
