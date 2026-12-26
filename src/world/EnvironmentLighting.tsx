import React, { useMemo } from 'react';
import { Sky } from '@react-three/drei';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';

export const EnvironmentLighting: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const preset = QUALITY_PRESETS[graphicsQuality];

  // Day/night + weather atmosphere presets (zero extra shadow-casting lights)
  const atmos = useMemo(() => {
    let base = {
      bg: '#b8cde0',
      fog: '#c8d8e6',
      hemiSky: '#dce9f5',
      hemiGround: '#526b44',
      hemiIntensity: 0.78,
      sunPos: [85, 65, 60] as [number, number, number],
      sunColor: '#fff6e6',
      sunIntensity: 1.9,
      hillColor: '#6e8274',
    };
    if (period === 'afternoon') {
      base = {
        bg: '#9ec0e0',
        fog: '#b8cfe4',
        hemiSky: '#e4f0fa',
        hemiGround: '#5e734e',
        hemiIntensity: 0.85,
        sunPos: [25, 95, 55],
        sunColor: '#fffdf2',
        sunIntensity: 2.1,
        hillColor: '#657d6e',
      };
    } else if (period === 'evening') {
      base = {
        bg: '#d99a6c',
        fog: '#cfa080',
        hemiSky: '#f0b88f',
        hemiGround: '#4a4538',
        hemiIntensity: 0.58,
        sunPos: [-90, 28, 35],
        sunColor: '#ffb370',
        sunIntensity: 1.45,
        hillColor: '#5c5252',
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

  // Distant Sheikhpura hills silhouette visible in aerial campus photos
  const distantHills = useMemo(
    () => [
      { pos: [120, 14, -220] as [number, number, number], scale: [95, 32, 55] as [number, number, number], rotY: 0.3 },
      { pos: [40, 10, -240] as [number, number, number], scale: [110, 24, 50] as [number, number, number], rotY: -0.2 },
      { pos: [-110, 12, -230] as [number, number, number], scale: [100, 28, 60] as [number, number, number], rotY: 0.15 },
      { pos: [-210, 9, -120] as [number, number, number], scale: [80, 20, 90] as [number, number, number], rotY: 0.7 },
    ],
    []
  );

  return (
    <>
      <color attach="background" args={[atmos.bg]} />
      <fog attach="fog" args={[atmos.fog, fogNear, fogFar]} />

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

      <directionalLight
        position={[atmos.sunPos[0], Math.max(40, atmos.sunPos[1]), atmos.sunPos[2]]}
        intensity={atmos.sunIntensity}
        color={atmos.sunColor}
        castShadow={preset.shadows}
        shadow-mapSize-width={preset.shadowMapSize}
        shadow-mapSize-height={preset.shadowMapSize}
        shadow-camera-near={10}
        shadow-camera-far={300}
        shadow-camera-left={-125}
        shadow-camera-right={125}
        shadow-camera-top={115}
        shadow-camera-bottom={-115}
        shadow-bias={-0.0005}
      />

      {/* Subtle fill light from opposite sky */}
      <directionalLight position={[-60, 40, -50]} intensity={period === 'night' ? 0.15 : 0.35} color="#b5d0eb" />

      {/* Warm local gate & plaza night illumination (only active evening/night) */}
      {(period === 'night' || period === 'evening') && (
        <group>
          <pointLight position={[0, 5.2, 66]} intensity={14} distance={26} decay={2} color="#ffdba8" />
          <pointLight position={[0, 5.2, 48]} intensity={12} distance={24} decay={2} color="#ffdba8" />
        </group>
      )}

      {/* Distant hills around Sheikhpura */}
      <group>
        {distantHills.map((hill, idx) => (
          <mesh key={idx} position={hill.pos} scale={hill.scale} rotation={[0, hill.rotY, 0]}>
            <coneGeometry args={[1, 1, 7]} />
            <meshStandardMaterial color={atmos.hillColor} roughness={0.95} fog />
          </mesh>
        ))}
      </group>
    </>
  );
};
