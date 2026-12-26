import { InitTimings, perfMonitor } from '../engine/perfMonitor';
import { GraphicsQuality, WeatherMode } from '../state/gameStore';

export interface BenchmarkScenario {
  id: string;
  label: string;
  position: [number, number, number];
  simHour: number;
  weather: WeatherMode;
  notes: string;
}

export const BENCHMARK_SCENARIOS: BenchmarkScenario[] = [
  {
    id: 'main_gate',
    label: 'Main Gate',
    position: [0, 1.5, 68],
    simHour: 9,
    weather: 'clear',
    notes: 'Spawn view facing Admin Block facade & gate pillars',
  },
  {
    id: 'campus_plaza',
    label: 'Campus Plaza',
    position: [0, 1.5, 52],
    simHour: 13,
    weather: 'clear',
    notes: 'Open central plaza with parked vehicles and pedestrians',
  },
  {
    id: 'admin_interior',
    label: 'Admin Block Interior (GF)',
    position: [0, 1.5, 41.2],
    simHour: 11,
    weather: 'clear',
    notes: 'Inside ground-floor reception & corridor',
  },
  {
    id: 'first_floor_classroom',
    label: 'First-Floor Classroom / Landing',
    position: [-36.0, 5.4, 37.2],
    simHour: 11,
    weather: 'clear',
    notes: 'First-floor wing & staircase landing',
  },
  {
    id: 'pond_vegetation',
    label: 'Pond & Vegetation',
    position: [-26, 1.5, -28],
    simHour: 15,
    weather: 'clear',
    notes: 'Animated pond water, shoreline & instanced trees/bushes',
  },
  {
    id: 'motorcycle_driving',
    label: 'Motorcycle Parking / Road',
    position: [4, 1.5, 58],
    simHour: 14,
    weather: 'clear',
    notes: 'Main ring road & vehicle parking bay',
  },
  {
    id: 'npc_heavy',
    label: 'NPC-Heavy Courtyard',
    position: [-8, 1.5, 46],
    simHour: 10,
    weather: 'clear',
    notes: 'High morning pedestrian & student density',
  },
  {
    id: 'badminton_match',
    label: 'Badminton Court',
    position: [21, 1.5, 31.2],
    simHour: 16,
    weather: 'clear',
    notes: 'Badminton courtyard & opponent AI area',
  },
  {
    id: 'night_environment',
    label: 'Night Environment',
    position: [0, 1.5, 58],
    simHour: 22,
    weather: 'clear',
    notes: 'Streetlights, Gate/Plaza point lights & night fog',
  },
  {
    id: 'rain_weather',
    label: 'Rain Weather',
    position: [0, 1.5, 56],
    simHour: 14,
    weather: 'rain',
    notes: 'GPU rain particles + overcast fog',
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
  durationSec: number
): BenchmarkResult {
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
