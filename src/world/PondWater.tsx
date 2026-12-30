import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { livePlayerTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { simulationLoop } from '../engine/simulationLoop';
import {
  POND_CENTER_X,
  POND_CENTER_Z,
  POND_RADIUS,
  POND_WATER_Y,
} from './pondPhysics';

const RAIN_SHALLOW_TINT = new THREE.Color('#3b625a');

/**
 * Legacy procedural ripple texture helper preserved for headless graphics tests.
 */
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
 * Builds a subdivided polar disc in XZ (normal +Y) so vertex wavelets,
 * depth absorption, and wading ripples animate smoothly across the pond surface.
 */
export function createPondSurfaceGeometry(
  radius = POND_RADIUS,
  radialRings = 28,
  angularSegments = 64
): THREE.BufferGeometry {
  const positions: number[] = [0, 0, 0];
  const normals: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0.5];
  const indices: number[] = [];

  for (let rIdx = 1; rIdx <= radialRings; rIdx++) {
    const frac = rIdx / radialRings;
    // Concentrate slightly more rings near the sloped shoreline for smoother foam/wave transitions
    const easedFrac = frac * 0.72 + frac * frac * 0.28;
    const r = radius * easedFrac;
    for (let aIdx = 0; aIdx <= angularSegments; aIdx++) {
      const theta = (aIdx / angularSegments) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      positions.push(x, 0, z);
      normals.push(0, 1, 0);
      uvs.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
    }
  }

  const ringStride = angularSegments + 1;
  // Center fan
  for (let a = 0; a < angularSegments; a++) {
    indices.push(0, 1 + a + 1, 1 + a);
  }
  // Concentric quad rings
  for (let rIdx = 1; rIdx < radialRings; rIdx++) {
    const row0 = 1 + (rIdx - 1) * ringStride;
    const row1 = 1 + rIdx * ringStride;
    for (let a = 0; a < angularSegments; a++) {
      const i0 = row0 + a;
      const i1 = row0 + a + 1;
      const i2 = row1 + a;
      const i3 = row1 + a + 1;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uRainFactor;
  uniform vec2 uPlayerLocalXZ;
  uniform float uPlayerRippleStrength;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vRadialDist;

  void main() {
    vec3 pos = position;
    float r = length(pos.xz);
    float edgeFade = 1.0 - smoothstep(14.8, 16.45, r);

    float wave1 = sin(pos.x * 0.65 + uTime * 1.45) * cos(pos.z * 0.55 - uTime * 1.15);
    float wave2 = sin((pos.x + pos.z) * 1.1 - uTime * 1.95) * 0.5;
    float disp = (wave1 + wave2) * uWaveAmp * (1.0 + uRainFactor * 0.55) * edgeFade;

    if (uPlayerRippleStrength > 0.01) {
      float pd = length(pos.xz - uPlayerLocalXZ);
      float pFade = exp(-pd * 0.55) * uPlayerRippleStrength;
      disp += sin(pd * 5.2 - uTime * 7.5) * 0.024 * pFade * edgeFade;
    }

    pos.y += disp;

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vLocalXZ = pos.xz;
    vRadialDist = r;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uQualityTier;
  uniform float uRainFactor;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec2 uPlayerLocalXZ;
  uniform float uPlayerRippleStrength;
  uniform float uPlayerSpeed;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vRadialDist;

  // Matches getPondBedHeightAtRadius in pondPhysics.ts so depth & shoreline foam align with the 3D basin
  float bedHeightAt(float r) {
    if (r >= 16.45) return 0.0;
    if (r >= 14.6) {
      float t = 1.0 - smoothstep(14.6, 16.45, r);
      return -0.34 * t;
    }
    if (r >= 13.0) {
      float t = 1.0 - smoothstep(13.0, 14.6, r);
      return -0.34 - 0.22 * t;
    }
    if (r >= 9.2) {
      float t = 1.0 - smoothstep(9.2, 13.0, r);
      return -0.56 - 0.92 * t;
    }
    float ir = r / 9.2;
    return -1.48 - 0.17 * (1.0 - ir * ir);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // Computes combined water surface height slope for analytical wave normals
  vec2 rippleGradient(vec2 p, float t) {
    float speed = 1.0 + uRainFactor * 0.7;
    vec2 grad = vec2(0.0);

    // Octave 1: primary breeze ripples
    float p1 = p.x * 1.45 + p.y * 0.65 + t * 1.35 * speed;
    grad += vec2(1.45, 0.65) * cos(p1) * 0.032;

    // Octave 2: cross ripples
    float p2 = -p.x * 1.15 + p.y * 1.75 - t * 1.65 * speed;
    grad += vec2(-1.15, 1.75) * cos(p2) * 0.025;

    // Octave 3: fine capillary shimmer (Medium+)
    if (uQualityTier >= 0.5) {
      float p3 = p.x * 3.6 - p.y * 2.9 + t * 2.4 * speed;
      grad += vec2(3.6, -2.9) * cos(p3) * 0.011;

      float p4 = p.x * 5.2 + p.y * 4.4 - t * 3.1 * speed;
      grad += vec2(5.2, 4.4) * cos(p4) * 0.006;
    }

    // Raindrop concentric ring ripples
    if (uRainFactor > 0.05 && uQualityTier >= 0.5) {
      vec2 grid = p * 0.75;
      vec2 cell = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float seed = hash21(cell);
      float phase = fract(t * (0.85 + seed * 0.4) + seed * 6.28);
      vec2 center = (vec2(hash21(cell + 7.1), hash21(cell + 13.7)) - 0.5) * 0.45;
      vec2 dVec = f - center;
      float d = length(dVec) + 0.0001;
      float ringRadius = phase * 0.48;
      float ring = exp(-pow((d - ringRadius) * 14.0, 2.0)) * (1.0 - phase);
      grad += (dVec / d) * ring * 0.24 * uRainFactor;
    }

    // Interactive player wading ripples
    if (uPlayerRippleStrength > 0.01) {
      vec2 dVec = vLocalXZ - uPlayerLocalXZ;
      float d = length(dVec) + 0.0001;
      float moveBoost = 1.0 + clamp(uPlayerSpeed * 0.2, 0.0, 1.4);
      float ringEnv = exp(-d * 0.45) * uPlayerRippleStrength;
      float ringWave = cos(d * 5.8 - t * 8.2) * ringEnv * 0.22 * moveBoost;
      grad += (dVec / d) * ringWave;
    }

    return grad;
  }

  void main() {
    float bedY = bedHeightAt(vRadialDist);
    float waterDepth = max(0.0, ${POND_WATER_Y.toFixed(2)} - bedY);

    vec2 grad = rippleGradient(vLocalXZ, uTime);
    float normalStrength = uQualityTier < 0.5 ? 0.35 : (uQualityTier < 1.5 ? 0.8 : 1.1);
    vec3 N = normalize(vec3(-grad.x * normalStrength, 1.0, -grad.y * normalStrength));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Depth-based water tint (clear warm-teal in shallows -> rich emerald-teal in deep center)
    float depthFactor = smoothstep(0.02, 1.15, waterDepth);
    vec3 waterBody = mix(uShallowColor, uDeepColor, depthFactor);

    // Subtle underwater caustic shimmer in shallow clear water
    if (uQualityTier >= 0.5) {
      float caustic = sin(vLocalXZ.x * 3.1 + uTime * 1.9) * sin(vLocalXZ.y * 3.3 - uTime * 1.5);
      float shallowMask = (1.0 - smoothstep(0.05, 0.65, waterDepth)) * smoothstep(0.0, 0.08, waterDepth);
      waterBody += vec3(0.06, 0.11, 0.09) * max(0.0, caustic) * shallowMask;
    }

    // Fresnel sky & horizon reflection
    float ndotv = max(dot(N, V), 0.001);
    float fresnelPower = uQualityTier >= 1.5 ? 3.8 : 4.6;
    float fresnel = clamp(0.05 + 0.88 * pow(1.0 - ndotv, fresnelPower), 0.04, 0.92);
    float reflBlend = uQualityTier < 0.5 ? 0.25 : (uQualityTier < 1.5 ? 0.65 : 1.0);
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(R.y * 1.6, 0.0, 1.0));
    vec3 color = mix(waterBody, skyRefl, fresnel * reflBlend);

    // Crisp sun / moon specular glints on wave crests
    vec3 H = normalize(L + V);
    float shininess = uQualityTier >= 1.5 ? 160.0 : 56.0;
    float specIntensity = uQualityTier < 0.5 ? 0.18 : (uQualityTier < 1.5 ? 0.45 : 0.95);
    float spec = pow(max(dot(N, H), 0.0), shininess) * specIntensity * (1.0 - uRainFactor * 0.45);
    color += uSunColor * spec;

    // Animated shoreline lapping foam where water meets the bank / ghat steps
    float lapWave = sin(vLocalXZ.x * 2.2 + vLocalXZ.y * 1.8 + uTime * 2.1) * 0.02;
    float foamMask = 1.0 - smoothstep(0.0, 0.11, waterDepth + lapWave);
    float outerCut = smoothstep(-0.02, 0.02, waterDepth + 0.015);
    vec3 foamColor = mix(vec3(0.78, 0.85, 0.82), vec3(0.92, 0.95, 0.94), clamp(uSunDir.y * 2.0, 0.2, 1.0));
    color = mix(color, foamColor, foamMask * 0.38 * outerCut);

    // Splash foam around wading player's feet
    if (uPlayerRippleStrength > 0.05) {
      float pd = length(vLocalXZ - uPlayerLocalXZ);
      float footFoam = exp(-pow((pd - 0.32) * 4.5, 2.0)) * uPlayerRippleStrength;
      color = mix(color, foamColor, clamp(footFoam * 0.45, 0.0, 0.55));
    }

    // Distance fog matching EnvironmentLighting
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    color = mix(color, uFogColor, fogFactor);

    // Alpha: crystal-clear shallow edge -> dense deep water, fading smoothly right at the dry rim
    float shoreAlpha = smoothstep(-0.025, 0.055, waterDepth + 0.015);
    float bodyAlpha = mix(0.28, 0.91, smoothstep(0.0, 0.95, waterDepth));
    float finalAlpha = clamp(max(bodyAlpha, fresnel * 0.55) * shoreAlpha + foamMask * 0.18 * outerCut, 0.0, 0.95);

    gl_FragColor = vec4(color, finalAlpha);
  }
`;

/**
 * Animated Campus Pond Water.
 * - Low preset (`static`): calm translucent water with subtle highlights.
 * - Medium preset (`ripples`): animated wavelets, shoreline foam, raindrop & wading ripples.
 * - High / Ultra presets (`glossy`): full Fresnel sky reflection, sun/moon specular glints, and crisp ripples.
 */
export const PondWater: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const preset = QUALITY_PRESETS[graphicsQuality];
  const mode = preset.waterMode;

  const surfaceGeo = useMemo(() => createPondSurfaceGeometry(POND_RADIUS, 28, 64), []);
  useEffect(() => () => surfaceGeo.dispose(), [surfaceGeo]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaveAmp: { value: 0.014 },
      uQualityTier: { value: 1 },
      uRainFactor: { value: 0 },
      uShallowColor: { value: new THREE.Color('#4a8d7a') },
      uDeepColor: { value: new THREE.Color('#194640') },
      uSkyColor: { value: new THREE.Color('#8bb8e0') },
      uHorizonColor: { value: new THREE.Color('#c4d8ea') },
      uSunColor: { value: new THREE.Color('#fff0d4') },
      uSunDir: { value: new THREE.Vector3(0.6, 0.5, 0.5).normalize() },
      uFogColor: { value: new THREE.Color('#c4d8ea') },
      uFogNear: { value: 90 },
      uFogFar: { value: 320 },
      uPlayerLocalXZ: { value: new THREE.Vector2(0, 15.5) },
      uPlayerRippleStrength: { value: 0 },
      uPlayerSpeed: { value: 0 },
    }),
    []
  );

  const prevPlayerXZ = useRef({ x: livePlayerTransform.x, z: livePlayerTransform.z });
  const rippleStrengthRef = useRef(0);

  const waterMeshRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const waterEnabled = simulationLoop.isSubsystemEnabled('water');
    if (waterMeshRef.current) waterMeshRef.current.visible = waterEnabled;
    if (!waterEnabled) return;
    const dt = Math.min(delta, 0.05);
    if (mode !== 'static') {
      uniforms.uTime.value += dt;
    }

    uniforms.uQualityTier.value = mode === 'static' ? 0 : mode === 'ripples' ? 1 : 2;
    uniforms.uWaveAmp.value = mode === 'static' ? 0.0 : mode === 'ripples' ? 0.013 : 0.02;
    uniforms.uRainFactor.value = weatherMode === 'rain' ? 1.0 : 0.0;

    if (period === 'night') {
      uniforms.uShallowColor.value.set('#224e4b');
      uniforms.uDeepColor.value.set('#0b2024');
      uniforms.uSkyColor.value.set('#1a2847');
      uniforms.uHorizonColor.value.set('#162038');
      uniforms.uSunColor.value.set('#9ec2f2');
      uniforms.uSunDir.value.set(-50, 75, -40).normalize();
      uniforms.uFogColor.value.set('#162038');
    } else if (period === 'evening') {
      uniforms.uShallowColor.value.set('#477867');
      uniforms.uDeepColor.value.set('#1a3b39');
      uniforms.uSkyColor.value.set('#d99a6c');
      uniforms.uHorizonColor.value.set('#cfa080');
      uniforms.uSunColor.value.set('#ffb370');
      uniforms.uSunDir.value.set(-90, 28, 35).normalize();
      uniforms.uFogColor.value.set('#cfa080');
    } else if (period === 'afternoon') {
      uniforms.uShallowColor.value.set('#4d9480');
      uniforms.uDeepColor.value.set('#1b4a43');
      uniforms.uSkyColor.value.set('#9ec0e0');
      uniforms.uHorizonColor.value.set('#b6cee4');
      uniforms.uSunColor.value.set('#fff9ea');
      uniforms.uSunDir.value.set(40, 88, 52).normalize();
      uniforms.uFogColor.value.set('#b6cee4');
    } else {
      uniforms.uShallowColor.value.set('#4a8d7a');
      uniforms.uDeepColor.value.set('#194640');
      uniforms.uSkyColor.value.set('#a7cbe8');
      uniforms.uHorizonColor.value.set('#c4d8ea');
      uniforms.uSunColor.value.set('#fff0d4');
      uniforms.uSunDir.value.set(76, 54, 62).normalize();
      uniforms.uFogColor.value.set('#c4d8ea');
    }

    if (weatherMode === 'rain' && period !== 'night') {
      uniforms.uSkyColor.value.set('#64748b');
      uniforms.uHorizonColor.value.set('#708090');
      uniforms.uFogColor.value.set('#708090');
      uniforms.uShallowColor.value.lerp(RAIN_SHALLOW_TINT, 0.45);
    } else if (weatherMode === 'cloudy' && period !== 'night') {
      uniforms.uSkyColor.value.set('#94a3b8');
      uniforms.uHorizonColor.value.set('#a3b1c2');
      uniforms.uFogColor.value.set('#a3b1c2');
    } else if (weatherMode === 'foggy' && period !== 'night') {
      uniforms.uSkyColor.value.set('#cbd5e1');
      uniforms.uHorizonColor.value.set('#d6dee8');
      uniforms.uFogColor.value.set('#d6dee8');
    }

    const fogNear = weatherMode === 'foggy' ? 18 : weatherMode === 'rain' ? 42 : 90;
    const fogFar =
      weatherMode === 'foggy'
        ? Math.min(preset.drawDistance, 140)
        : weatherMode === 'rain'
          ? Math.min(preset.drawDistance, 210)
          : preset.drawDistance;
    uniforms.uFogNear.value = fogNear;
    uniforms.uFogFar.value = fogFar;

    // Interactive player wading ripples
    const lx = livePlayerTransform.x - POND_CENTER_X;
    const lz = livePlayerTransform.z - POND_CENTER_Z;
    const pDist = Math.hypot(lx, lz);
    const feetY = livePlayerTransform.y - 0.82;
    const inShallowWater = pDist < POND_RADIUS && feetY <= POND_WATER_Y + 0.04;

    const moveDist = Math.hypot(
      livePlayerTransform.x - prevPlayerXZ.current.x,
      livePlayerTransform.z - prevPlayerXZ.current.z
    );
    prevPlayerXZ.current.x = livePlayerTransform.x;
    prevPlayerXZ.current.z = livePlayerTransform.z;
    const instSpeed = dt > 0.001 ? moveDist / dt : 0;

    if (inShallowWater) {
      uniforms.uPlayerLocalXZ.value.set(lx, lz);
      const targetStrength = instSpeed > 0.35 ? 1.0 : 0.32;
      rippleStrengthRef.current = THREE.MathUtils.lerp(
        rippleStrengthRef.current,
        targetStrength,
        1 - Math.exp(-8 * dt)
      );
      uniforms.uPlayerSpeed.value = instSpeed;
    } else {
      rippleStrengthRef.current = THREE.MathUtils.lerp(
        rippleStrengthRef.current,
        0.0,
        1 - Math.exp(-4 * dt)
      );
    }
    uniforms.uPlayerRippleStrength.value = rippleStrengthRef.current;
  });

  return (
    <mesh ref={waterMeshRef} geometry={surfaceGeo} position={[0, POND_WATER_Y, 0]} renderOrder={2}>
      <shaderMaterial
        vertexShader={WATER_VERTEX_SHADER}
        fragmentShader={WATER_FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
};
