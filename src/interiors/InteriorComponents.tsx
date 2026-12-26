import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { assetManager } from '../assets/assetManager';
import { useGameStore } from '../state/gameStore';

export const INTERIOR_COLORS = {
  wall: '#e9e2d4',
  wallLower: '#c9bfb0',
  ceiling: '#f2eee6',
  floor: '#ddd7cb',
  metal: '#4b5563',
  wood: '#7c5134',
  woodDark: '#4f3320',
  accent: '#7d2621',
  boardWhite: '#f5f7f8',
  boardFrame: '#3a4149',
  screen: '#1f6fb2',
  bedSheet: '#5279a3',
};

interface WallBoxProps {
  position: [number, number, number];
  size: [number, number, number];
  color?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
  map?: THREE.Texture;
}

export const WallBox: React.FC<WallBoxProps> = ({
  position,
  size,
  color = INTERIOR_COLORS.wall,
  castShadow = false,
  receiveShadow = true,
  map,
}) => (
  <RigidBody type="fixed" colliders={false}>
    <CuboidCollider args={[size[0] / 2, size[1] / 2, size[2] / 2]} position={position} />
    <mesh position={position} castShadow={castShadow} receiveShadow={receiveShadow}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} map={map} roughness={0.85} />
    </mesh>
  </RigidBody>
);

interface InteractiveDoorProps {
  id: string;
  /** World position of the door frame center at floor level */
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  swingDirection?: 1 | -1;
  color?: string;
  isDouble?: boolean;
}

export const InteractiveDoor: React.FC<InteractiveDoorProps> = ({
  id,
  position,
  rotationY = 0,
  width = 1.6,
  height = 2.6,
  swingDirection = 1,
  color = '#6e4528',
  isDouble = false,
}) => {
  const isOpen = useGameStore((s) => !!s.doorStates[id]);
  const woodTex = useMemo(() => assetManager.getWoodTexture(), []);
  const leftPivot = useRef<THREE.Group>(null);
  const rightPivot = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetAngle = isOpen ? Math.PI * 0.54 * swingDirection : 0;
    const lerp = 1 - Math.exp(-10 * dt);
    if (leftPivot.current) {
      leftPivot.current.rotation.y = THREE.MathUtils.lerp(
        leftPivot.current.rotation.y,
        targetAngle,
        lerp
      );
    }
    if (rightPivot.current) {
      rightPivot.current.rotation.y = THREE.MathUtils.lerp(
        rightPivot.current.rotation.y,
        -targetAngle,
        lerp
      );
    }
  });

  const panelW = isDouble ? width / 2 - 0.02 : width;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Frame top lintel */}
      <mesh position={[0, height + 0.08, 0]}>
        <boxGeometry args={[width + 0.24, 0.16, 0.28]} />
        <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.8} />
      </mesh>
      {/* Frame side jambs */}
      <mesh position={[-width / 2 - 0.06, height / 2, 0]}>
        <boxGeometry args={[0.12, height, 0.26]} />
        <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.8} />
      </mesh>
      <mesh position={[width / 2 + 0.06, height / 2, 0]}>
        <boxGeometry args={[0.12, height, 0.26]} />
        <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.8} />
      </mesh>

      {/* Solid collider only while closed so players glide through cleanly when open */}
      {!isOpen && (
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[width / 2, height / 2, 0.08]} position={[0, height / 2, 0]} />
        </RigidBody>
      )}

      {/* Hinged Leaf(s) */}
      <group ref={leftPivot} position={[-width / 2, 0, 0]}>
        <mesh position={[panelW / 2, height / 2, 0]}>
          <boxGeometry args={[panelW, height - 0.04, 0.08]} />
          <meshStandardMaterial color={color} map={woodTex} roughness={0.65} />
        </mesh>
        {/* Brass Handle */}
        <mesh position={[panelW - 0.16, 1.05, 0.06]}>
          <boxGeometry args={[0.06, 0.2, 0.08]} />
          <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {isDouble && (
        <group ref={rightPivot} position={[width / 2, 0, 0]}>
          <mesh position={[-panelW / 2, height / 2, 0]}>
            <boxGeometry args={[panelW, height - 0.04, 0.08]} />
            <meshStandardMaterial color={color} map={woodTex} roughness={0.65} />
          </mesh>
          <mesh position={[-panelW + 0.16, 1.05, 0.06]}>
            <boxGeometry args={[0.06, 0.2, 0.08]} />
            <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      )}
    </group>
  );
};

interface WalkableStaircaseProps {
  /** Base center where player enters at bottom floor */
  startPos: [number, number, number];
  /** Direction along X (+1 = climbs toward +X, -1 = climbs toward -X) */
  directionX: 1 | -1;
  run: number;
  rise: number;
  width: number;
  steps?: number;
}

export const WalkableStaircase: React.FC<WalkableStaircaseProps> = ({
  startPos,
  directionX,
  run,
  rise,
  width,
  steps = 16,
}) => {
  const angle = Math.atan2(rise, run);
  const rampLen = Math.hypot(run, rise);
  const centerX = startPos[0] + directionX * (run / 2);
  const centerY = startPos[1] + rise / 2;
  const centerZ = startPos[2];
  const stepRun = run / steps;
  const stepRise = rise / steps;

  const stepsRef = useRef<THREE.InstancedMesh>(null);
  React.useLayoutEffect(() => {
    if (!stepsRef.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < steps; i++) {
      dummy.position.set(
        startPos[0] + directionX * (i * stepRun + stepRun / 2),
        startPos[1] + i * stepRise + stepRise / 2,
        centerZ
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepsRef.current.setMatrixAt(i, dummy.matrix);
    }
    stepsRef.current.instanceMatrix.needsUpdate = true;
  }, [startPos, directionX, steps, stepRun, stepRise, centerZ]);

  return (
    <group>
      {/* Smooth inclined ramp collider for snag-free Rapier capsule climbing */}
      <RigidBody type="fixed" colliders={false} friction={1.15}>
        <CuboidCollider
          args={[rampLen / 2, 0.14, width / 2]}
          position={[centerX, centerY - 0.12, centerZ]}
          rotation={[0, 0, directionX * angle]}
        />
      </RigidBody>

      {/* Instanced stepped concrete treads (1 draw call instead of 16) */}
      <instancedMesh ref={stepsRef} args={[undefined, undefined, steps]} receiveShadow>
        <boxGeometry args={[stepRun + 0.04, stepRise, width]} />
        <meshStandardMaterial color="#c4bbb0" roughness={0.85} />
      </instancedMesh>

      {/* Handrail on north open edge */}
      <mesh
        position={[centerX, centerY + 0.92, centerZ - width / 2 + 0.06]}
        rotation={[0, 0, directionX * angle]}
      >
        <boxGeometry args={[rampLen, 0.07, 0.07]} />
        <meshStandardMaterial color={INTERIOR_COLORS.metal} metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Railing vertical posts */}
      {[0, 0.33, 0.66, 1].map((t, idx) => (
        <mesh
          key={idx}
          position={[
            startPos[0] + directionX * (t * run),
            startPos[1] + t * rise + 0.46,
            centerZ - width / 2 + 0.06,
          ]}
        >
          <boxGeometry args={[0.06, 0.92, 0.06]} />
          <meshStandardMaterial color={INTERIOR_COLORS.metal} metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
};

export const CeilingTubeLight: React.FC<{ position: [number, number, number]; rotY?: number }> = ({
  position,
  rotY = 0,
}) => (
  <mesh position={position} rotation={[0, rotY, 0]}>
    <boxGeometry args={[1.8, 0.06, 0.22]} />
    <meshStandardMaterial
      color="#ffffff"
      emissive="#fff6e0"
      emissiveIntensity={1.15}
      roughness={0.2}
    />
  </mesh>
);

export const WhiteboardProp: React.FC<{ position: [number, number, number]; rotY?: number }> = ({
  position,
  rotY = 0,
}) => (
  <group position={position} rotation={[0, rotY, 0]}>
    <mesh>
      <boxGeometry args={[2.8, 1.35, 0.08]} />
      <meshStandardMaterial color={INTERIOR_COLORS.boardFrame} roughness={0.6} />
    </mesh>
    <mesh position={[0, 0, 0.045]}>
      <planeGeometry args={[2.55, 1.12]} />
      <meshStandardMaterial color={INTERIOR_COLORS.boardWhite} roughness={0.25} />
    </mesh>
    {/* Subtle marker lines */}
    <mesh position={[-0.4, 0.25, 0.05]}>
      <planeGeometry args={[1.2, 0.05]} />
      <meshStandardMaterial color="#1f4e79" />
    </mesh>
    <mesh position={[-0.2, 0.05, 0.05]}>
      <planeGeometry args={[1.5, 0.04]} />
      <meshStandardMaterial color="#2f5e39" />
    </mesh>
  </group>
);

export const NoticeboardProp: React.FC<{ position: [number, number, number]; rotY?: number }> = ({
  position,
  rotY = 0,
}) => (
  <group position={position} rotation={[0, rotY, 0]}>
    <mesh>
      <boxGeometry args={[1.9, 1.15, 0.08]} />
      <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.75} />
    </mesh>
    <mesh position={[0, 0, 0.045]}>
      <planeGeometry args={[1.7, 0.96]} />
      <meshStandardMaterial color="#2a5a42" roughness={0.9} />
    </mesh>
    {/* Pinned paper notices */}
    {[-0.48, 0, 0.48].map((x, i) => (
      <mesh key={i} position={[x, (i % 2) * 0.1 - 0.04, 0.05]}>
        <planeGeometry args={[0.36, 0.48]} />
        <meshStandardMaterial color="#f5f1e6" roughness={0.9} />
      </mesh>
    ))}
  </group>
);

export const DeskWithChair: React.FC<{
  position: [number, number, number];
  rotY?: number;
  withCollider?: boolean;
}> = ({ position, rotY = 0, withCollider = true }) => (
  <group position={position} rotation={[0, rotY, 0]}>
    {withCollider && (
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.75, 0.4, 0.35]} position={[0, 0.4, 0]} />
      </RigidBody>
    )}
    {/* Desk top */}
    <mesh position={[0, 0.74, 0]} receiveShadow>
      <boxGeometry args={[1.5, 0.07, 0.58]} />
      <meshStandardMaterial color={INTERIOR_COLORS.wood} roughness={0.7} />
    </mesh>
    {/* Desk legs */}
    <mesh position={[-0.66, 0.36, 0]}>
      <boxGeometry args={[0.06, 0.72, 0.48]} />
      <meshStandardMaterial color={INTERIOR_COLORS.metal} roughness={0.5} />
    </mesh>
    <mesh position={[0.66, 0.36, 0]}>
      <boxGeometry args={[0.06, 0.72, 0.48]} />
      <meshStandardMaterial color={INTERIOR_COLORS.metal} roughness={0.5} />
    </mesh>
    {/* Chair behind desk */}
    <mesh position={[0, 0.44, -0.52]}>
      <boxGeometry args={[1.35, 0.07, 0.34]} />
      <meshStandardMaterial color="#8f5f3c" roughness={0.75} />
    </mesh>
    <mesh position={[0, 0.68, -0.66]}>
      <boxGeometry args={[1.35, 0.28, 0.06]} />
      <meshStandardMaterial color="#8f5f3c" roughness={0.75} />
    </mesh>
  </group>
);

export const ComputerWorkstation: React.FC<{
  position: [number, number, number];
  rotY?: number;
}> = ({ position, rotY = 0 }) => (
  <group position={position} rotation={[0, rotY, 0]}>
    <DeskWithChair position={[0, 0, 0]} withCollider={true} />
    {/* Monitor stand + screen */}
    <mesh position={[-0.35, 0.84, 0.1]}>
      <boxGeometry args={[0.08, 0.16, 0.08]} />
      <meshStandardMaterial color="#23272e" roughness={0.4} />
    </mesh>
    <mesh position={[-0.35, 1.04, 0.08]}>
      <boxGeometry args={[0.56, 0.36, 0.04]} />
      <meshStandardMaterial color="#1f242b" roughness={0.4} />
    </mesh>
    <mesh position={[-0.35, 1.04, 0.055]}>
      <planeGeometry args={[0.5, 0.3]} />
      <meshStandardMaterial
        color={INTERIOR_COLORS.screen}
        emissive="#1a5c96"
        emissiveIntensity={0.55}
      />
    </mesh>
    {/* Second Monitor */}
    <mesh position={[0.35, 0.84, 0.1]}>
      <boxGeometry args={[0.08, 0.16, 0.08]} />
      <meshStandardMaterial color="#23272e" roughness={0.4} />
    </mesh>
    <mesh position={[0.35, 1.04, 0.08]}>
      <boxGeometry args={[0.56, 0.36, 0.04]} />
      <meshStandardMaterial color="#1f242b" roughness={0.4} />
    </mesh>
    <mesh position={[0.35, 1.04, 0.055]}>
      <planeGeometry args={[0.5, 0.3]} />
      <meshStandardMaterial
        color={INTERIOR_COLORS.screen}
        emissive="#1a5c96"
        emissiveIntensity={0.55}
      />
    </mesh>
  </group>
);

export const BookshelfProp: React.FC<{ position: [number, number, number]; rotY?: number }> = ({
  position,
  rotY = 0,
}) => (
  <RigidBody type="fixed" colliders={false}>
    <CuboidCollider args={[1.1, 1.05, 0.28]} position={[position[0], position[1] + 1.05, position[2]]} rotation={[0, rotY, 0]} />
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, 1.05, 0]} receiveShadow>
        <boxGeometry args={[2.2, 2.1, 0.45]} />
        <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.8} />
      </mesh>
      {[0.45, 0.95, 1.45, 1.85].map((y, idx) => (
        <mesh key={idx} position={[0, y, 0.16]}>
          <boxGeometry args={[1.95, 0.26, 0.2]} />
          <meshStandardMaterial
            color={['#8a3324', '#2e5d7a', '#3c6e47', '#b07b3b'][idx % 4]}
            roughness={0.85}
          />
        </mesh>
      ))}
    </group>
  </RigidBody>
);

export const HostelBedProp: React.FC<{ position: [number, number, number]; rotY?: number }> = ({
  position,
  rotY = 0,
}) => (
  <RigidBody type="fixed" colliders={false}>
    <CuboidCollider args={[0.55, 0.35, 1.0]} position={[position[0], position[1] + 0.35, position[2]]} rotation={[0, rotY, 0]} />
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0.28, 0]}>
        <boxGeometry args={[1.05, 0.24, 1.98]} />
        <meshStandardMaterial color={INTERIOR_COLORS.metal} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.46, 0]}>
        <boxGeometry args={[0.98, 0.16, 1.9]} />
        <meshStandardMaterial color={INTERIOR_COLORS.bedSheet} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.6, -0.7]}>
        <boxGeometry args={[0.68, 0.14, 0.36]} />
        <meshStandardMaterial color="#f2efe9" roughness={0.9} />
      </mesh>
    </group>
  </RigidBody>
);
