import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';

export function createPondRippleTexture(): THREE.CanvasTexture {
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
}

/**
 * Animated Campus Pond Water.
 * - Low preset (`static`): static matte-teal water surface (no ripple texture allocated).
 * - Medium preset (`ripples`): animated ripple texture scrolling.
 * - High / Ultra presets (`glossy`): animated ripples + low-roughness specular highlights
 *   (no planar environment reflection pass).
 */
export const PondWater: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const mode = QUALITY_PRESETS[graphicsQuality].waterMode;
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const [rippleTex, setRippleTex] = useState<THREE.CanvasTexture | null>(null);

  // Own the CanvasTexture lifecycle inside useEffect so React Strict Mode remounts,
  // quality switches to 'static', and repeated campus exits always dispose cleanly.
  useEffect(() => {
    if (mode === 'static') {
      setRippleTex(null);
      if (matRef.current) {
        matRef.current.map = null;
        matRef.current.needsUpdate = true;
      }
      return;
    }

    const tex = createPondRippleTexture();
    setRippleTex(tex);
    if (matRef.current) {
      matRef.current.needsUpdate = true;
    }

    return () => {
      setRippleTex(null);
      if (matRef.current) {
        matRef.current.map = null;
        matRef.current.needsUpdate = true;
      }
      tex.dispose();
    };
  }, [mode]);

  useFrame((_, delta) => {
    if (mode === 'static' || !rippleTex) return;
    const rainMul = weatherMode === 'rain' ? 1.85 : 1.0;
    rippleTex.offset.x = (rippleTex.offset.x + delta * 0.03 * rainMul) % 1;
    rippleTex.offset.y = (rippleTex.offset.y + delta * 0.018 * rainMul) % 1;
  });

  const waterColor =
    period === 'night' ? '#1c3b36' : period === 'evening' ? '#3a6354' : '#3c735c';

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} receiveShadow>
      <circleGeometry args={[16.5, 36]} />
      <meshStandardMaterial
        ref={matRef}
        map={rippleTex ?? undefined}
        color={waterColor}
        roughness={mode === 'glossy' ? 0.08 : mode === 'ripples' ? 0.2 : 0.45}
        metalness={mode === 'glossy' ? 0.62 : 0.3}
      />
    </mesh>
  );
};
