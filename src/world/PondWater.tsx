import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';

/**
 * Animated Campus Pond Water.
 * - Low preset: static matte-teal water surface.
 * - Medium preset: animated ripple texture scrolling.
 * - High / Ultra presets: animated ripples + glossy specular sky reflection.
 */
export const PondWater: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const mode = QUALITY_PRESETS[graphicsQuality].waterMode;
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  const rippleTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#366853';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 420; i++) {
        const x = (i * 67) % 256;
        const y = (i * 113) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 195, 165, 0.16)' : 'rgba(28, 60, 48, 0.2)';
        ctx.fillRect(x, y, 16, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    return tex;
  }, []);

  useFrame((_, delta) => {
    if (mode === 'static') return;
    rippleTex.offset.x = (rippleTex.offset.x + delta * 0.03) % 1;
    rippleTex.offset.y = (rippleTex.offset.y + delta * 0.018) % 1;
  });

  const waterColor =
    period === 'night' ? '#1c3b36' : period === 'evening' ? '#3a6354' : '#3c735c';

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} receiveShadow>
      <circleGeometry args={[16.5, 36]} />
      <meshStandardMaterial
        ref={matRef}
        map={mode === 'static' ? undefined : rippleTex}
        color={waterColor}
        roughness={mode === 'reflective' ? 0.08 : mode === 'ripples' ? 0.2 : 0.45}
        metalness={mode === 'reflective' ? 0.62 : 0.3}
      />
    </mesh>
  );
};
