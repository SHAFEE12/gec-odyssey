import React, { Component, Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { livePlayerTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';

class HdriErrorBoundary extends Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  public state = { failed: false };
  public static getDerivedStateFromError() {
    return { failed: true };
  }
  public render() {
    return this.state.failed ? null : this.props.children;
  }
}

export const EnvironmentLighting: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const preset = QUALITY_PRESETS[graphicsQuality];

  // Day/night + weather atmosphere presets (balanced contrast & golden-hour directional depth)
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const sunTargetRef = useRef<THREE.Object3D>(new THREE.Object3D());

  const atmos = useMemo(() => {
    let base = {
      bg: '#b5cde2',
      fog: '#c4d8ea',
      hemiSky: '#c6def5',
      hemiGround: '#4a5c3a',
      hemiIntensity: 0.68,
      sunPos: [76, 54, 62] as [number, number, number],
      sunColor: '#fff0d4',
      sunIntensity: 2.05,
      hillColor: '#768d87',
    };
    if (period === 'afternoon') {
      base = {
        bg: '#9ec0e0',
        fog: '#b6cee4',
        hemiSky: '#d4e8f8',
        hemiGround: '#546945',
        hemiIntensity: 0.72,
        sunPos: [40, 88, 52],
        sunColor: '#fff9ea',
        sunIntensity: 2.15,
        hillColor: '#6f8780',
      };
    } else if (period === 'evening') {
      base = {
        bg: '#d99a6c',
        fog: '#cfa080',
        hemiSky: '#f0b88f',
        hemiGround: '#4a4538',
        hemiIntensity: 0.55,
        sunPos: [-90, 28, 35],
        sunColor: '#ffb370',
        sunIntensity: 1.55,
        hillColor: '#635959',
      };
    } else if (period === 'night') {
      base = {
        bg: '#0f172a',
        fog: '#162038',
        hemiSky: '#2e4166',
        hemiGround: '#1a202c',
        hemiIntensity: 0.52,
        sunPos: [-50, 75, -40],
        sunColor: '#8fb4e8',
        sunIntensity: 0.65,
        hillColor: '#1e293b',
      };
    }

    if (weatherMode === 'cloudy' || weatherMode === 'rain') {
      base.sunIntensity *= weatherMode === 'rain' ? 0.55 : 0.72;
      if (period !== 'night') {
        base.bg = weatherMode === 'rain' ? '#64748b' : '#94a3b8';
        base.fog = weatherMode === 'rain' ? '#708090' : '#a3b1c2';
      }
    } else if (weatherMode === 'foggy') {
      base.sunIntensity *= 0.65;
      if (period !== 'night') {
        base.bg = '#cbd5e1';
        base.fog = '#d6dee8';
      }
    }
    return base;
  }, [period, weatherMode]);

  const fogNear = weatherMode === 'foggy' ? 18 : weatherMode === 'rain' ? 42 : 90;
  const fogFar =
    weatherMode === 'foggy'
      ? Math.min(preset.drawDistance, 140)
      : weatherMode === 'rain'
        ? Math.min(preset.drawDistance, 210)
        : preset.drawDistance;

  // Texel-snapped player-following directional shadow frustum (~2.4x sharper shadows)
  useFrame(() => {
    const light = sunLightRef.current;
    if (!light) return;
    const snap = 0.5;
    const px = Math.round(livePlayerTransform.x / snap) * snap;
    const pz = Math.round(livePlayerTransform.z / snap) * snap;
    sunTargetRef.current.position.set(px, 0, pz);
    sunTargetRef.current.updateMatrixWorld();
    light.target = sunTargetRef.current;
    light.position.set(
      px + atmos.sunPos[0],
      Math.max(40, atmos.sunPos[1]),
      pz + atmos.sunPos[2]
    );
  });

  // Layered distant Sheikhpura horizon ridges (beyond external countryside loop)
  const distantHills = useMemo(
    () => [
      { pos: [190, -4, -490] as [number, number, number], scale: [185, 34, 110] as [number, number, number], rotY: 0.3 },
      { pos: [-25, -4, -520] as [number, number, number], scale: [215, 30, 105] as [number, number, number], rotY: -0.2 },
      { pos: [-240, -4, -480] as [number, number, number], scale: [185, 32, 115] as [number, number, number], rotY: 0.15 },
      { pos: [-520, -4, -140] as [number, number, number], scale: [130, 26, 195] as [number, number, number], rotY: 0.7 },
      { pos: [520, -4, -95] as [number, number, number], scale: [135, 25, 190] as [number, number, number], rotY: -0.6 },
      { pos: [120, -4, 490] as [number, number, number], scale: [210, 28, 120] as [number, number, number], rotY: 0.1 },
      { pos: [-220, -4, 480] as [number, number, number], scale: [190, 26, 115] as [number, number, number], rotY: -0.25 },
    ],
    []
  );

  const envFactor =
    period === 'night'
      ? 0.22
      : weatherMode === 'rain'
        ? 0.45
        : weatherMode === 'foggy' || weatherMode === 'cloudy'
          ? 0.65
          : 1.0;

  return (
    <>
      <color attach="background" args={[atmos.bg]} />
      <fog attach="fog" args={[atmos.fog, fogNear, fogFar]} />

      {/* Lightweight CC0 1K HDRI for realistic vehicle clearcoat, glass, metal, and pond reflections */}
      <HdriErrorBoundary>
        <Suspense fallback={null}>
          <Environment
            files="/assets/hdri/kloofendal_43d_clear_puresky_1k.hdr"
            environmentIntensity={preset.envIntensity * envFactor}
          />
        </Suspense>
      </HdriErrorBoundary>

      {period !== 'night' && weatherMode === 'clear' && (
        <Sky
          distance={4500}
          sunPosition={atmos.sunPos}
          inclination={period === 'evening' ? 0.56 : 0.48}
          azimuth={0.22}
          turbidity={period === 'evening' ? 8 : 4.5}
          rayleigh={period === 'evening' ? 2.6 : 1.4}
          mieCoefficient={0.005}
          mieDirectionalG={0.82}
        />
      )}

      <hemisphereLight args={[atmos.hemiSky, atmos.hemiGround, atmos.hemiIntensity]} />

      <primitive object={sunTargetRef.current} />
      <directionalLight
        ref={sunLightRef}
        position={[atmos.sunPos[0], Math.max(40, atmos.sunPos[1]), atmos.sunPos[2]]}
        intensity={atmos.sunIntensity}
        color={atmos.sunColor}
        castShadow={preset.shadows}
        shadow-mapSize-width={preset.shadowMapSize}
        shadow-mapSize-height={preset.shadowMapSize}
        shadow-camera-near={12}
        shadow-camera-far={220}
        shadow-camera-left={-54}
        shadow-camera-right={54}
        shadow-camera-top={54}
        shadow-camera-bottom={-54}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      {/* Subtle fill light from opposite sky */}
      <directionalLight position={[-60, 40, -50]} intensity={period === 'night' ? 0.15 : 0.32} color="#b5d0eb" />

      {/* Warm local gate & plaza night illumination (only active evening/night) */}
      {(period === 'night' || period === 'evening') && (
        <group>
          <pointLight position={[0, 5.2, 66]} intensity={14} distance={26} decay={2} color="#ffdba8" />
          <pointLight position={[0, 5.2, 48]} intensity={12} distance={24} decay={2} color="#ffdba8" />
        </group>
      )}

      {/* Smooth distant hills around Sheikhpura */}
      <group>
        {distantHills.map((hill, idx) => (
          <mesh key={idx} position={hill.pos} scale={hill.scale} rotation={[0, hill.rotY, 0]}>
            <sphereGeometry args={[1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color={atmos.hillColor} roughness={0.98} fog />
          </mesh>
        ))}
      </group>
    </>
  );
};
