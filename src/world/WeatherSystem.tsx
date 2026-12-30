import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { livePlayerTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';

const RAIN_HEIGHT = 18;
const RAIN_SPEED = 20;

/**
 * GPU vertex-shader rain particle system centered around the player.
 * Zero per-frame CPU particle iteration and zero dynamic GPU buffer uploads.
 */
export const WeatherSystem: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const count = weatherMode === 'rain' ? QUALITY_PRESETS[graphicsQuality].rainCount : 0;

  const pointsRef = useRef<THREE.Points>(null);
  const fallOffsetUniformRef = useRef({ value: 0 });

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(Math.max(1, count) * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * RAIN_HEIGHT;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [count]);

  const material = useMemo(() => {
    const mat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const uniformRef = fallOffsetUniformRef.current;
    mat.customProgramCacheKey = () => 'gec_gpu_rain_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFallOffset = uniformRef;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uFallOffset;`
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position);
          transformed.y = mod(transformed.y - uFallOffset, ${RAIN_HEIGHT.toFixed(1)});
          if (transformed.y < 0.0) transformed.y += ${RAIN_HEIGHT.toFixed(1)};`
        );
    };
    return mat;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame((_, delta) => {
    if (count === 0 || phase !== 'playing' || !pointsRef.current) return;
    const dt = Math.min(delta, 0.05);
    // Wrap CPU-side offset in [0, RAIN_HEIGHT) to preserve float precision in multi-hour sessions
    fallOffsetUniformRef.current.value =
      (fallOffsetUniformRef.current.value + RAIN_SPEED * dt) % RAIN_HEIGHT;

    pointsRef.current.position.set(
      livePlayerTransform.x,
      0,
      livePlayerTransform.z
    );
  });

  if (count === 0) return null;

  return <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />;
};
