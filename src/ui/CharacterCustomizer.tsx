import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AVATARS } from '../../shared/character/avatarCatalog';
import { useCharacterStore } from '../character/characterStore';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { StylizedCharacterMesh } from '../character/StylizedCharacterMesh';
import {
  computeCharacterPose,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import { CharacterAnimationState } from '../character/characterTypes';

interface StudioSceneProps {
  yaw: number;
  animState: CharacterAnimationState;
  zoomDist: number;
}

const StudioAvatarRig: React.FC<StudioSceneProps> = ({ yaw, animState, zoomDist }) => {
  const appearance = useCharacterStore((s) => s.appearance);
  const rootRef = useRef<THREE.Group>(null);
  const currentPose = useRef(createNeutralPose());
  const targetPose = useRef(createNeutralPose());
  const timeRef = useRef(0);
  const avatarAsset = getCampusAsset('character.player.default');
  const avatarUrl = AVATARS.find((a) => a.id === appearance.avatarId)?.url ?? avatarAsset?.modelUrl;

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    const rate =
      animState === 'sprint'
        ? 10.5
        : animState === 'walk'
          ? 6.2
          : animState === 'ride_bike'
            ? 4.2
            : 1.0;
    timeRef.current += dt * rate;
    computeCharacterPose(animState, timeRef.current, targetPose.current);
    lerpCharacterPose(currentPose.current, targetPose.current, 1 - Math.exp(-12 * dt));

    if (rootRef.current) {
      rootRef.current.rotation.y = THREE.MathUtils.lerp(
        rootRef.current.rotation.y,
        yaw,
        1 - Math.exp(-10 * dt)
      );
    }

    const targetZ = zoomDist;
    const targetY = zoomDist < 2.2 ? 0.34 : 0.04;
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetZ, 1 - Math.exp(-8 * dt));
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 1 - Math.exp(-8 * dt));
    camera.lookAt(0, targetY - 0.1, 0);
  });

  const fallback = <StylizedCharacterMesh appearance={appearance} castShadow={false} />;

  return (
    <group ref={rootRef} position={[0, -0.92, 0]}>
      {avatarUrl ? (
        <AvatarGltfView
          url={avatarUrl}
          poseRef={currentPose}
          scale={0.98}
          fallback={fallback}
        />
      ) : (
        fallback
      )}
    </group>
  );
};

const STUDIO_POSES: { id: CharacterAnimationState; label: string }[] = [
  { id: 'idle', label: 'Stand' },
  { id: 'walk', label: 'Walk' },
  { id: 'sprint', label: 'Run' },
  { id: 'sit', label: 'Sit' },
  { id: 'ride_moto', label: 'Motorcycle' },
  { id: 'ride_bike', label: 'Bicycle' },
];

export const CharacterCustomizer: React.FC = () => {
  const isOpen = useCharacterStore((s) => s.isCustomizerOpen);
  const closeCustomizer = useCharacterStore((s) => s.closeCustomizer);
  const appearance = useCharacterStore((s) => s.appearance);
  const updateAppearance = useCharacterStore((s) => s.updateAppearance);

  const [yaw, setYaw] = useState(0.3);
  const [zoomDist, setZoomDist] = useState(2.75);
  const [animState, setAnimState] = useState<CharacterAnimationState>('idle');
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeCustomizer();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, closeCustomizer]);

  if (!isOpen) return null;

  return (
    <div className="game-screen studio-screen" role="dialog" aria-modal="true" aria-label="Character Studio">
      {/* Fullscreen Neutral Studio Viewport */}
      <div
        className="studio-canvas-wrap"
        onMouseDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX };
        }}
        onMouseMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          dragRef.current.lastX = e.clientX;
          setYaw((y) => y + dx * 0.01);
        }}
        onMouseUp={() => {
          dragRef.current.active = false;
        }}
        onMouseLeave={() => {
          dragRef.current.active = false;
        }}
        onWheel={(e) => {
          setZoomDist((d) => Math.max(1.5, Math.min(3.8, d + Math.sign(e.deltaY) * 0.2)));
        }}
      >
        <Canvas camera={{ position: [0, 0.04, 2.75], fov: 38 }}>
          <color attach="background" args={['#1d2022']} />
          <ambientLight intensity={0.65} />
          {/* Neutral 3-point photography studio lighting */}
          <directionalLight position={[2.6, 3.8, 3.2]} intensity={1.65} color="#fff7ea" />
          <directionalLight position={[-3.2, 2.2, 1.5]} intensity={0.75} color="#d6e2f0" />
          <directionalLight position={[0, 3.0, -3.5]} intensity={0.9} color="#eae7df" />
          <Suspense fallback={null}>
            <StudioAvatarRig yaw={yaw} animState={animState} zoomDist={zoomDist} />
          </Suspense>
        </Canvas>
      </div>

      {/* Minimal Header */}
      <div className="studio-top">
        <div>
          <div className="studio-kicker">Character</div>
          <h2 className="studio-title">{appearance.displayName || 'Student'}</h2>
        </div>
        <div className="studio-top-actions">
          <button className="aaa-choice" onClick={() => setZoomDist((d) => (d < 2.2 ? 2.75 : 1.75))}>
            {zoomDist < 2.2 ? 'Full body' : 'Close-up'}
          </button>
          <button className="aaa-choice" onClick={() => setYaw(0.3)}>
            Reset view
          </button>
          <button className="aaa-choice active" onClick={closeCustomizer}>
            Save &amp; Back
          </button>
        </div>
      </div>

      {/* Left minimal profile name input */}
      <div className="studio-left">
        <label className="studio-field-label" htmlFor="studio-name-input">
          Player name
        </label>
        <input
          id="studio-name-input"
          className="studio-name-input"
          maxLength={20}
          value={appearance.displayName}
          onChange={(e) => updateAppearance({ displayName: e.target.value })}
          placeholder="Enter name"
        />
        <label className="studio-field-label" htmlFor="studio-avatar-select" style={{ marginTop: 12 }}>
          Avatar model
        </label>
        <select
          id="studio-avatar-select"
          className="studio-name-input"
          value={appearance.avatarId ?? 'original'}
          onChange={(e) => {
            const next = AVATARS.find((a) => a.id === e.target.value);
            updateAppearance({
              avatarId: e.target.value,
              gender: next?.gender === 'female' ? 'female' : 'male',
            });
          }}
        >
          {AVATARS.map((av) => (
            <option key={av.id} value={av.id}>
              {av.label}
            </option>
          ))}
        </select>
        <span className="studio-drag-hint">Drag to rotate &bull; Scroll to zoom</span>
      </div>

      {/* Bottom restrained pose preview bar (drives actual model.glb animations) */}
      <div className="studio-bottom">
        <div className="aaa-choice-group">
          {STUDIO_POSES.map((pose) => (
            <button
              key={pose.id}
              className={`aaa-choice ${animState === pose.id ? 'active' : ''}`}
              onClick={() => setAnimState(pose.id)}
            >
              {pose.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
