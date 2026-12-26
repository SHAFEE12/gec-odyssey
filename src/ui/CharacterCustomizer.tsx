import React, { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useCharacterStore } from '../character/characterStore';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import {
  computeCharacterPose,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import {
  BackpackStyle,
  BottomStyle,
  CharacterAnimationState,
  CharacterGender,
  HairStyle,
  TopStyle,
} from '../character/characterTypes';

const TOP_SWATCHES = ['#8f2424', '#2563eb', '#059669', '#d97706', '#7c3aed', '#e2e8f0', '#1e293b'];
const BOTTOM_SWATCHES = ['#b79f78', '#1e3a5f', '#1f2937', '#3f3f46', '#4b5563'];
const HAIR_SWATCHES = ['#1f1b18', '#3d2817', '#5a3a22', '#6b7280'];
const SHOE_SWATCHES = ['#23272e', '#f8fafc', '#7c2d12', '#1d4ed8'];
const SKIN_SWATCHES = ['#e7b897', '#d8a27c', '#c38862', '#9c6644'];

interface PreviewSceneProps {
  previewYaw: number;
  previewAnim: CharacterAnimationState;
}

const PreviewCharacterRig: React.FC<PreviewSceneProps> = ({ previewYaw, previewAnim }) => {
  const appearance = useCharacterStore((s) => s.appearance);
  const rootRef = useRef<THREE.Group>(null);
  const bodyRig = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);

  const joints: CharacterJointRefs = {
    bodyRig,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    leftArm,
    rightArm,
  };
  const currentPose = useRef(createNeutralPose());
  const targetPose = useRef(createNeutralPose());
  const timeRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt * (previewAnim === 'sprint' ? 10 : previewAnim === 'walk' ? 6.5 : 1);
    computeCharacterPose(previewAnim, timeRef.current, targetPose.current);
    lerpCharacterPose(currentPose.current, targetPose.current, 1 - Math.exp(-12 * dt));
    applyPoseToJoints(joints, currentPose.current);
    if (rootRef.current) {
      rootRef.current.rotation.y = THREE.MathUtils.lerp(
        rootRef.current.rotation.y,
        previewYaw,
        1 - Math.exp(-10 * dt)
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.92, 0]}>
      <StylizedCharacterMesh appearance={appearance} joints={joints} castShadow={false} />
    </group>
  );
};

export const CharacterCustomizer: React.FC = () => {
  const isOpen = useCharacterStore((s) => s.isCustomizerOpen);
  const closeCustomizer = useCharacterStore((s) => s.closeCustomizer);
  const appearance = useCharacterStore((s) => s.appearance);
  const updateAppearance = useCharacterStore((s) => s.updateAppearance);
  const resetAppearance = useCharacterStore((s) => s.resetAppearance);

  const [previewYaw, setPreviewYaw] = useState(0.35);
  const [previewAnim, setPreviewAnim] = useState<CharacterAnimationState>('idle');

  if (!isOpen) return null;

  return (
    <div className="game-screen customizer-screen">
      <div className="customizer-panel">
        <div className="fullmap-header">
          <div>
            <div className="game-badge">CHARACTER STUDIO</div>
            <h2 className="fullmap-title">CUSTOMIZE STUDENT</h2>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-ghost" onClick={resetAppearance}>
              RESET DEFAULT
            </button>
            <button className="btn-primary" onClick={closeCustomizer}>
              SAVE & CONTINUE
            </button>
          </div>
        </div>

        <div className="customizer-grid">
          {/* Interactive 3D Preview */}
          <div className="customizer-preview">
            <Canvas camera={{ position: [0, 0.3, 3.1], fov: 42 }}>
              <color attach="background" args={['#111822']} />
              <ambientLight intensity={0.85} />
              <directionalLight position={[3, 4, 4]} intensity={1.6} />
              <directionalLight position={[-3, 2, -3]} intensity={0.5} color="#93c5fd" />
              <PreviewCharacterRig previewYaw={previewYaw} previewAnim={previewAnim} />
            </Canvas>

            <div className="preview-controls">
              <button className="seg-btn" onClick={() => setPreviewYaw((y) => y - 0.55)}>
                ↺ ROTATE
              </button>
              {(['idle', 'walk', 'sprint', 'sit'] as CharacterAnimationState[]).map((anim) => (
                <button
                  key={anim}
                  className={`seg-btn ${previewAnim === anim ? 'active' : ''}`}
                  onClick={() => setPreviewAnim(anim)}
                >
                  {anim.toUpperCase()}
                </button>
              ))}
              <button className="seg-btn" onClick={() => setPreviewYaw((y) => y + 0.55)}>
                ROTATE ↻
              </button>
            </div>
          </div>

          {/* Customization Controls */}
          <div className="customizer-controls">
            <div className="cust-row">
              <span>Display Name</span>
              <input
                className="dev-select"
                maxLength={20}
                value={appearance.displayName}
                onChange={(e) => updateAppearance({ displayName: e.target.value })}
              />
            </div>

            <div className="cust-row">
              <span>Body Type</span>
              <div className="segmented">
                {(['male', 'female'] as CharacterGender[]).map((g) => (
                  <button
                    key={g}
                    className={`seg-btn ${appearance.gender === g ? 'active' : ''}`}
                    onClick={() => updateAppearance({ gender: g })}
                  >
                    {g.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Skin Tone</span>
              <div className="swatch-row">
                {SKIN_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${appearance.skinColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateAppearance({ skinColor: c })}
                  />
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Hairstyle</span>
              <div className="segmented">
                {(['short', 'parted', 'ponytail', 'bun'] as HairStyle[]).map((h) => (
                  <button
                    key={h}
                    className={`seg-btn ${appearance.hairStyle === h ? 'active' : ''}`}
                    onClick={() => updateAppearance({ hairStyle: h })}
                  >
                    {h.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Hair Color</span>
              <div className="swatch-row">
                {HAIR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${appearance.hairColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateAppearance({ hairColor: c })}
                  />
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Top Style</span>
              <div className="segmented">
                {(['tshirt', 'shirt'] as TopStyle[]).map((t) => (
                  <button
                    key={t}
                    className={`seg-btn ${appearance.topStyle === t ? 'active' : ''}`}
                    onClick={() => updateAppearance({ topStyle: t })}
                  >
                    {t === 'tshirt' ? 'T-SHIRT' : 'SHIRT'}
                  </button>
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Top Color</span>
              <div className="swatch-row">
                {TOP_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${appearance.topColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateAppearance({ topColor: c })}
                  />
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Bottoms</span>
              <div className="segmented">
                {(['jeans', 'trousers'] as BottomStyle[]).map((b) => (
                  <button
                    key={b}
                    className={`seg-btn ${appearance.bottomStyle === b ? 'active' : ''}`}
                    onClick={() => updateAppearance({ bottomStyle: b })}
                  >
                    {b.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Bottom Color</span>
              <div className="swatch-row">
                {BOTTOM_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${appearance.bottomColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateAppearance({ bottomColor: c })}
                  />
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Shoe Color</span>
              <div className="swatch-row">
                {SHOE_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${appearance.shoeColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateAppearance({ shoeColor: c })}
                  />
                ))}
              </div>
            </div>

            <div className="cust-row">
              <span>Backpack</span>
              <div className="segmented">
                {(['none', 'classic', 'sport'] as BackpackStyle[]).map((p) => (
                  <button
                    key={p}
                    className={`seg-btn ${appearance.backpackStyle === p ? 'active' : ''}`}
                    onClick={() => updateAppearance({ backpackStyle: p })}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
