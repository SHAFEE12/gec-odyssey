import { InitTimings, perfMonitor } from '../engine/perfMonitor';
import { GraphicsQuality, WeatherMode } from '../state/gameStore';

export type BenchmarkCategory =
  | 'static_location'
  | 'active_driving'
  | 'active_badminton'
  | 'npc_heavy'
  | 'weather';

export interface BenchmarkScenario {
  id: string;
  label: string;
  category: BenchmarkCategory;
  measuredActivity: string;
  position: [number, number, number];
  simHour: number;
  weather: WeatherMode;
  notes: string;
}

export const BENCHMARK_SCENARIOS: BenchmarkScenario[] = [
  {
    id: 'main_gate',
    label: 'Main Gate (Static)',
    category: 'static_location',
    measuredActivity: 'Static camera & campus world at Main Entrance Gate',
    position: [0, 1.5, 68],
    simHour: 9,
    weather: 'clear',
    notes: 'Spawn view facing Admin Block facade & gate pillars',
  },
  {
    id: 'campus_plaza',
    label: 'Campus Plaza (Static)',
    category: 'static_location',
    measuredActivity: 'Static camera & central plaza with parked vehicles',
    position: [0, 1.5, 52],
    simHour: 13,
    weather: 'clear',
    notes: 'Open central plaza with parked vehicles and pedestrians',
  },
  {
    id: 'admin_interior',
    label: 'Admin Block Interior GF (Static)',
    category: 'static_location',
    measuredActivity: 'Static indoor view inside Admin Block ground-floor corridor',
    position: [0, 1.5, 41.2],
    simHour: 11,
    weather: 'clear',
    notes: 'Inside ground-floor reception & corridor',
  },
  {
    id: 'first_floor_classroom',
    label: 'First-Floor Classroom (Static)',
    category: 'static_location',
    measuredActivity: 'Static indoor view on Admin Block first-floor wing',
    position: [-36.0, 5.4, 37.2],
    simHour: 11,
    weather: 'clear',
    notes: 'First-floor wing & staircase landing',
  },
  {
    id: 'pond_vegetation',
    label: 'Pond & Vegetation (Static)',
    category: 'static_location',
    measuredActivity: 'Static camera overlooking pond water & instanced vegetation',
    position: [-26, 1.5, -28],
    simHour: 15,
    weather: 'clear',
    notes: 'Animated pond water, shoreline & instanced trees/bushes',
  },
  {
    id: 'motorcycle_driving',
    label: 'Motorcycle Driving (Active)',
    category: 'active_driving',
    measuredActivity: 'Active motorcycle driving with synthetic W/A/D inputs (dev-only)',
    position: [4, 1.5, 58],
    simHour: 14,
    weather: 'clear',
    notes: 'Mounts moto_gate_1 and drives with controlled steering/throttle inputs',
  },
  {
    id: 'npc_heavy',
    label: 'NPC-Heavy Courtyard (Simulation)',
    category: 'npc_heavy',
    measuredActivity: 'Morning courtyard with autonomous A* NPC crowd simulation',
    position: [-8, 1.5, 46],
    simHour: 10,
    weather: 'clear',
    notes: 'High morning pedestrian & student density',
  },
  {
    id: 'badminton_match',
    label: 'Badminton Match (Active)',
    category: 'active_badminton',
    measuredActivity: 'Active badminton match vs AI with synthetic serve inputs (dev-only)',
    position: [21, 1.5, 31.2],
    simHour: 16,
    weather: 'clear',
    notes: 'Starts live match vs AI opponent on South Badminton Court',
  },
  {
    id: 'night_environment',
    label: 'Night Environment (Weather/Lighting)',
    category: 'weather',
    measuredActivity: 'Nighttime lighting, streetlights, point lights & night fog',
    position: [0, 1.5, 58],
    simHour: 22,
    weather: 'clear',
    notes: 'Streetlights, Gate/Plaza point lights & night fog',
  },
  {
    id: 'rain_weather',
    label: 'Rain Weather (Weather)',
    category: 'weather',
    measuredActivity: 'GPU rain particle system + overcast fog',
    position: [0, 1.5, 56],
    simHour: 14,
    weather: 'rain',
    notes: 'GPU rain particles + overcast fog',
  },
  {
    id: 'competitive_race_moto',
    label: 'Competitive Moto Race (Active)',
    category: 'active_driving',
    measuredActivity: 'Active Ring Road GP (1 player + 3 AI motorcycles, progression-isolated)',
    position: [-5.5, 1.5, 69.6],
    simHour: 14,
    weather: 'clear',
    notes: 'Mounts moto_gate_1 and starts Ring Road GP vs 3 AI opponents (dev-only)',
  },
  {
    id: 'bicycle_riding',
    label: 'Bicycle Pedaling Tour (Active)',
    category: 'active_driving',
    measuredActivity: 'Active Huffy Del Lusso pedaling around campus ring',
    position: [-6.5, 1.5, 61.5],
    simHour: 10,
    weather: 'clear',
    notes: 'Validates crank/pedal sync & merged template draw call budget',
  },
  {
    id: 'car_driving',
    label: 'Car Cabin & Steering (Active)',
    category: 'active_driving',
    measuredActivity: 'Active Camaro Z28 driving with interior IK & suspension',
    position: [8.5, 1.5, 63.0],
    simHour: 15,
    weather: 'clear',
    notes: 'Tests car template cache, tail light material cloning, and streaming',
  },
  {
    id: 'multi_vehicle_approach',
    label: 'Multi-Vehicle Approach (Traffic + Gate)',
    category: 'npc_heavy',
    measuredActivity: 'Multiple cars, motorcycles, and bicycles converging at South Gate junction',
    position: [0, 1.5, 74],
    simHour: 11,
    weather: 'clear',
    notes: 'Verifies zero main-thread hitch when traffic approaches player',
  },
  {
    id: 'highway_high_speed',
    label: 'High-Speed External Highway (Streaming)',
    category: 'active_driving',
    measuredActivity: 'High-speed traversal across predictive external world chunks',
    position: [-95, 1.5, 134],
    simHour: 16,
    weather: 'clear',
    notes: 'Exercises bounded chunk streaming & hysteresis outside campus',
  },
  {
    id: 'combat_story_npc',
    label: 'Combat & Story Sequence (Simulation)',
    category: 'npc_heavy',
    measuredActivity: 'Dense NPC cluster + story cinematic/combat state transition check',
    position: [-28, 1.5, -220],
    simHour: 18,
    weather: 'clear',
    notes: 'Kiln yard encounter & character animation mixer stability',
  },
  {
    id: 'mount_dismount_recycle',
    label: 'Repeated Mount / Dismount & Pool Soak',
    category: 'active_driving',
    measuredActivity: 'Repeated vehicle switching, pooling & 60-min soak regression baseline',
    position: [4, 1.5, 58],
    simHour: 14,
    weather: 'clear',
    notes: 'Checks zero texture/geometry growth across repeated state transitions',
  },
];

export interface BenchmarkFrameSample {
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapMB: number | null;
}

export interface BenchmarkResult {
  scenarioId: string;
  category: BenchmarkCategory;
  measuredActivity: string;
  progressionIsolated: boolean;
  quality: GraphicsQuality;
  weather: WeatherMode;
  durationSec: number;
  sampleCount: number;
  avgFps: number;
  medianFps: number;
  onePercentLowFps: number;
  frameTimeMs: {
    avg: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
  };
  drawCallsAvg: number;
  trianglesAvg: number;
  geometries: number;
  textures: number;
  jsHeapMB: number | null;
  longTaskCount: number;
  initTimings: InitTimings;
  timestampIso: string;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

export function computeBenchmarkStats(
  samples: BenchmarkFrameSample[],
  longTaskCount: number,
  initTimings: InitTimings,
  scenarioId: string,
  quality: GraphicsQuality,
  weather: WeatherMode,
  durationSec: number,
  progressionIsolated = true
): BenchmarkResult {
  const scenario = BENCHMARK_SCENARIOS.find((s) => s.id === scenarioId);
  const frameMs = samples.map((s) => Math.max(0.1, s.frameTimeMs));
  const sorted = [...frameMs].sort((a, b) => a - b);
  const avgMs =
    frameMs.reduce((acc, v) => acc + v, 0) / Math.max(1, frameMs.length);
  const p50Ms = percentile(sorted, 0.5);
  const p95Ms = percentile(sorted, 0.95);
  const p99Ms = percentile(sorted, 0.99);
  const maxMs = sorted.length > 0 ? sorted[sorted.length - 1] : 0;

  const last = samples[samples.length - 1];
  const drawCallsAvg =
    samples.reduce((acc, s) => acc + s.drawCalls, 0) / Math.max(1, samples.length);
  const trianglesAvg =
    samples.reduce((acc, s) => acc + s.triangles, 0) / Math.max(1, samples.length);

  return {
    scenarioId,
    category: scenario?.category ?? 'static_location',
    measuredActivity: scenario?.measuredActivity ?? 'Custom benchmark run',
    progressionIsolated,
    quality,
    weather,
    durationSec,
    sampleCount: samples.length,
    avgFps: Math.round(1000 / Math.max(0.1, avgMs)),
    medianFps: Math.round(1000 / Math.max(0.1, p50Ms)),
    onePercentLowFps: Math.round(1000 / Math.max(0.1, p99Ms)),
    frameTimeMs: {
      avg: Number(avgMs.toFixed(2)),
      p50: Number(p50Ms.toFixed(2)),
      p95: Number(p95Ms.toFixed(2)),
      p99: Number(p99Ms.toFixed(2)),
      max: Number(maxMs.toFixed(2)),
    },
    drawCallsAvg: Math.round(drawCallsAvg),
    trianglesAvg: Math.round(trianglesAvg),
    geometries: last?.geometries ?? 0,
    textures: last?.textures ?? 0,
    jsHeapMB: last?.jsHeapMB ?? null,
    longTaskCount,
    initTimings: { ...initTimings },
    timestampIso: new Date().toISOString(),
  };
}

export function serializeBenchmarkResult(result: BenchmarkResult): string {
  return JSON.stringify(result, null, 2);
}

export function downloadBenchmarkJson(result: BenchmarkResult): void {
  const json = serializeBenchmarkResult(result);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gec-odyssey-benchmark-${result.scenarioId}-${result.quality}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function captureCurrentPerfSample(): BenchmarkFrameSample {
  const snap = perfMonitor.latest;
  return {
    frameTimeMs: snap.frameTimeMs || 16.67,
    drawCalls: snap.drawCalls,
    triangles: snap.triangles,
    geometries: snap.geometries,
    textures: snap.textures,
    jsHeapMB: snap.jsHeapMB,
  };
}
