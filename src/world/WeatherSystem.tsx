import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { livePlayerTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';

/**
 * Lightweight GPU Points rain particle system centered around the player.
 * Zero physics overhead; disabled automatically when weather !== 'rain' or on Low preset.
 */
export const WeatherSystem: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const count = weatherMode === 'rain' ? QUALITY_PRESETS[graphicsQuality].rainCount : 0;

  const pointsRef = useRef<THREE.Points>(null);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(Math.max(1, count) * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, delta) => {
    if (count === 0 || phase !== 'playing' || !pointsRef.current) return;
    const dt = Math.min(delta, 0.05);
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const fall = 20 * dt;

    for (let i = 0; i < count; i++) {
      let y = arr[i * 3 + 1] - fall;
      if (y < 0) y = 18;
      arr[i * 3 + 1] = y;
    }
    attr.needsUpdate = true;

    pointsRef.current.position.set(
      livePlayerTransform.x,
      0,
      livePlayerTransform.z
    );
  });

  if (count === 0) return null;

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial color="#cbd5e1" size={0.14} transparent opacity={0.55} depthWrite={false} />
    </points>
  );
};
