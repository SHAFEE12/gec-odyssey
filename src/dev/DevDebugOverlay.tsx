import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import React, { useEffect, useRef, useState } from 'react';
import { CombatLabDiagnostics } from './CombatLabHUD';
import { useCombatLab } from './combatLabStore';
import { perfMonitor } from '../engine/perfMonitor';
import { liveCampusClock, formatCampusTime } from '../simulation/campusClock';
import { useGameStore } from '../state/gameStore';
import { useBadmintonStore } from '../sports/badmintonStore';
import { useProgressionStore } from '../missions/progressionStore';
import { useRaceStore } from '../racing/raceStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { useCharacterStore } from '../character/characterStore';
import { AVATARS } from '../../shared/character/avatarCatalog';
import {
  getCalibratedVehicleRig,
  resetVehicleRigCalibrationOverrides,
  setVehicleRigCalibrationOverride,
  VehicleRigKey,
} from '../vehicles/vehicleContactRig';
import { liveVehicleIkDebug } from '../vehicles/VehicleGltfViews';
import {
  BENCHMARK_SCENARIOS,
  BenchmarkFrameSample,
  BenchmarkResult,
  captureCurrentPerfSample,
  computeBenchmarkStats,
  downloadBenchmarkJson,
} from './benchmarkRunner';
import {
  DEV_SPAWN_LOCATIONS,
  devPendingReposition,
  useDevDebugStore,
} from './devDebugStore';

/**
 * DEV-ONLY Developer Debug Panel (F2).
 * Stripped cleanly from production builds via conditional `import.meta.env.DEV` loading.
 */
export const DevDebugOverlay: React.FC = () => {
  const isOpen = useDevDebugStore((s) => s.isOpen);
  const toggleOpen = useDevDebugStore((s) => s.toggleOpen);
  const showPhysicsColliders = useDevDebugStore((s) => s.showPhysicsColliders);
  const togglePhysicsColliders = useDevDebugStore((s) => s.togglePhysicsColliders);
  const showNpcGraph = useDevDebugStore((s) => s.showNpcGraph);
  const toggleNpcGraph = useDevDebugStore((s) => s.toggleNpcGraph);
  const showInteractZones = useDevDebugStore((s) => s.showInteractZones);
  const toggleInteractZones = useDevDebugStore((s) => s.toggleInteractZones);
  const showRacingDiagnostics = useDevDebugStore((s) => s.showRacingDiagnostics);
  const toggleRacingDiagnostics = useDevDebugStore((s) => s.toggleRacingDiagnostics);
  const showVehicleContacts = useDevDebugStore((s) => s.showVehicleContacts);
  const toggleVehicleContacts = useDevDebugStore((s) => s.toggleVehicleContacts);
  const showVehicleCalibration = useDevDebugStore((s) => s.showVehicleCalibration);
  const toggleVehicleCalibration = useDevDebugStore((s) => s.toggleVehicleCalibration);
  const bumpCalibrationVersion = useDevDebugStore((s) => s.bumpCalibrationVersion);
  const calibrationVersion = useDevDebugStore((s) => s.calibrationVersion);
  const selectedSpawnId = useDevDebugStore((s) => s.selectedSpawnId);
  const setSelectedSpawnId = useDevDebugStore((s) => s.setSelectedSpawnId);
  const [calRigKey, setCalRigKey] = useState<VehicleRigKey>('xdiavel');
  const avatarId = useCharacterStore((s) => s.appearance.avatarId ?? 'original');
  const updateAppearance = useCharacterStore((s) => s.updateAppearance);

  const telemetry = useGameStore((s) => s.telemetry);
  const currentInterior = useGameStore((s) => s.currentInterior);
  const playerMode = useGameStore((s) => s.playerMode);
  const timeScale = useGameStore((s) => s.timeScale);
  const setTimeScale = useGameStore((s) => s.setTimeScale);
  const setClockDisplay = useGameStore((s) => s.setClockDisplay);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const setWeatherMode = useGameStore((s) => s.setWeatherMode);
  const matchState = useBadmintonStore((s) => s.matchState);
  const compRaceState = useRaceStore((s) => s.raceState);
  const compParticipants = useRaceStore((s) => s.participants);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const mpStatus = useMultiplayerStore((s) => s.connectionStatus);
  const mpRoomId = useMultiplayerStore((s) => s.roomId);
  const mpInviteCode = useMultiplayerStore((s) => s.inviteCode);
  const mpParticipants = useMultiplayerStore((s) => s.participants);
  const mpPing = useMultiplayerStore((s) => s.pingMs);
  const mpSnapshotHz = useMultiplayerStore((s) => s.snapshotHz);
  const mpInMsg = useMultiplayerStore((s) => s.inMsgPerSec);
  const mpOutMsg = useMultiplayerStore((s) => s.outMsgPerSec);
  const mpRxKbps = useMultiplayerStore((s) => s.approxRxKbps);
  const mpTxKbps = useMultiplayerStore((s) => s.approxTxKbps);
  const mpServerTickMs = useMultiplayerStore((s) => s.serverAvgTickMs);
  const mpServerNpcSimMs = useMultiplayerStore((s) => s.serverNpcSimMs);
  const mpBufferSize = useMultiplayerStore((s) => s.interpBufferSize);
  const mpNpcBufferSize = useMultiplayerStore((s) => s.npcBufferSize);
  const mpRemoteDiags = useMultiplayerStore((s) => s.remoteDiagnostics);
  const mpVoiceEnabled = useMultiplayerStore((s) => s.voiceEnabled);
  const mpVoiceChannel = useMultiplayerStore((s) => s.voiceChannel);
  const mpMicMuted = useMultiplayerStore((s) => s.micMuted);
  const mpPeerVoiceStates = useMultiplayerStore((s) => s.peerVoiceStates);
  const mpVoiceAudioNodeCount = useMultiplayerStore((s) => s.voiceAudioNodeCount);
  const mpChatMsgPerSec = useMultiplayerStore((s) => s.chatMsgPerSec);

  const [scenarioId, setScenarioId] = useState<string>(BENCHMARK_SCENARIOS[0].id);
  const [benchActive, setBenchActive] = useState(false);
  const [benchDuration, setBenchDuration] = useState<30 | 60>(30);
  const [benchRemaining, setBenchRemaining] = useState(0);
  const [lastBenchResult, setLastBenchResult] = useState<BenchmarkResult | null>(null);
  const benchSamplesRef = useRef<BenchmarkFrameSample[]>([]);
  const longTasksRef = useRef(0);

  const clearBenchmarkInputs = () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) {
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    }
  };

  const setupBenchmarkScenario = (scId: string, isolateProgression: boolean) => {
    const sc = BENCHMARK_SCENARIOS.find((s) => s.id === scId);
    if (!sc) return;

    const prog = useProgressionStore.getState();
    prog.setBenchmarkIsolation(isolateProgression);
    prog.cancelRace();
    useBadmintonStore.getState().setBenchmarkIsolation(isolateProgression);

    const gs = useGameStore.getState();
    if (gs.playerMode === 'DRIVING') {
      gs.exitVehicle(sc.position);
      gs.clearPendingExitPos();
    }
    gs.standUp();
    gs.closeDialogue();
    gs.setMapOpen(false);
    useBadmintonStore.getState().exitMatch();

    liveCampusClock.totalMinutes = sc.simHour * 60;
    setClockDisplay(formatCampusTime(liveCampusClock.totalMinutes));
    setWeatherMode(sc.weather);
    devPendingReposition.pos = [...sc.position];

    if (sc.category === 'active_driving') {
      gs.enterVehicle('moto_gate_1');
      if (sc.id === 'competitive_race_moto') {
        useRaceStore.getState().prepareRace('race_ring_road_moto_gp', 'normal');
      }
    } else if (sc.category === 'active_badminton') {
      useBadmintonStore.getState().startMatch();
    }
  };

  useEffect(() => {
    if (!benchActive) return;
    const activeSc = BENCHMARK_SCENARIOS.find((s) => s.id === scenarioId);
    setupBenchmarkScenario(scenarioId, true);

    benchSamplesRef.current = [];
    longTasksRef.current = 0;
    const startMs = performance.now();
    const endMs = startMs + benchDuration * 1000;
    setBenchRemaining(benchDuration);

    let observer: PerformanceObserver | null = null;
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        observer = new PerformanceObserver((list) => {
          longTasksRef.current += list.getEntries().length;
        });
        observer.observe({ entryTypes: ['longtask'] });
      } catch {
        // longtask observer unsupported in this browser
      }
    }

    let tickCount = 0;
    const sampleTimer = window.setInterval(() => {
      tickCount += 1;
      const now = performance.now();
      benchSamplesRef.current.push(captureCurrentPerfSample());

      // Controlled dev-only synthetic inputs for active gameplay benchmarks
      if (activeSc?.category === 'active_driving') {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
        const steerPhase = tickCount % 16;
        if (steerPhase < 6) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true }));
        } else if (steerPhase >= 8 && steerPhase < 14) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }));
        } else {
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true }));
        }
      } else if (activeSc?.category === 'active_badminton') {
        const bm = useBadmintonStore.getState();
        if (bm.matchState === 'SERVING' && bm.server === 'player') {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
        }
      }

      const rem = Math.max(0, Math.ceil((endMs - now) / 1000));
      setBenchRemaining(rem);
      if (now >= endMs) {
        window.clearInterval(sampleTimer);
        observer?.disconnect();
        clearBenchmarkInputs();
        const result = computeBenchmarkStats(
          benchSamplesRef.current,
          longTasksRef.current,
          perfMonitor.initTimings,
          scenarioId,
          graphicsQuality,
          weatherMode,
          benchDuration,
          true
        );
        if (activeSc?.category === 'active_badminton') {
          useBadmintonStore.getState().exitMatch();
        }
        if (activeSc?.id === 'competitive_race_moto') {
          useRaceStore.getState().cancelRace('Benchmark ended.');
        }
        useBadmintonStore.getState().setBenchmarkIsolation(false);
        useProgressionStore.getState().setBenchmarkIsolation(false);
        setLastBenchResult(result);
        setBenchActive(false);
      }
    }, 250);

    return () => {
      window.clearInterval(sampleTimer);
      observer?.disconnect();
      clearBenchmarkInputs();
      useBadmintonStore.getState().setBenchmarkIsolation(false);
      useProgressionStore.getState().setBenchmarkIsolation(false);
    };
  }, [benchActive, benchDuration, scenarioId, graphicsQuality, weatherMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F2' && !e.repeat) {
        inputManager.exitPointerLock();
        toggleOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleOpen]);

  if (!isOpen) return null;

  const handleSafeReposition = () => {
    const target = DEV_SPAWN_LOCATIONS.find((l) => l.id === selectedSpawnId);
    if (!target) return;

    // Clear stale active vehicle, sports, dialogue & sitting states safely
    const gs = useGameStore.getState();
    if (gs.playerMode === 'DRIVING') {
      gs.exitVehicle(target.position);
      gs.clearPendingExitPos();
    }
    gs.standUp();
    gs.closeDialogue();
    gs.setMapOpen(false);
    useBadmintonStore.getState().exitMatch();
    useProgressionStore.getState().cancelRace();

    devPendingReposition.pos = [...target.position];
  };

  const setSimHour = (hour: number) => {
    liveCampusClock.totalMinutes = hour * 60;
    setClockDisplay(formatCampusTime(liveCampusClock.totalMinutes));
  };

  const perf = perfMonitor.latest;

  return (
    <div className="dev-debug-panel">
      <div className="dev-debug-head">
        <b>DEV DEBUG [F2]</b>
        <button className="seg-btn" onClick={toggleOpen}>
          HIDE
        </button>
      </div>

      <div className="dev-debug-section">
        <label>Combat practice — animation blockout</label>
        <p style={{ fontSize: 11 }}>Solo development preview. Combat clips and runtime quality are not certified.</p>
        {mpMode === 'solo' && playerMode === 'ON_FOOT' && (matchState === 'AVAILABLE' || matchState === 'CANCELLED') && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['target', 'easy', 'normal', 'hard'] as const).map(d => <button key={d} className="seg-btn"
              onClick={() => { audioManager.unlockAndStart(); useCombatLab.getState().start(d); toggleOpen(); }}>{d === 'target' ? 'Practice target' : d}</button>)}
          </div>
        )}
        <CombatLabDiagnostics />
      </div>
      <div className="dev-debug-grid">
        <span>Coords</span>
        <b>
          {telemetry.position[0].toFixed(1)}, {telemetry.position[1].toFixed(1)},{' '}
          {telemetry.position[2].toFixed(1)}
        </b>
        <span>Interior</span>
        <b>
          {currentInterior.buildingId
            ? `${currentInterior.roomName ?? currentInterior.buildingId} (${currentInterior.floor === 1 ? '1F' : 'GF'})`
            : 'Outdoor'}
        </b>
        <span>Mode / Sport</span>
        <b>
          {playerMode} / {matchState}
        </b>
        <span>Perf</span>
        <b>
          {perf.avgFps} FPS • {perf.drawCalls} DC • {Math.round(perf.triangles / 1000)}k Δ
        </b>
        <span>Renderer</span>
        <b>{perfMonitor.rendererLifecycle.active} active / {perfMonitor.rendererLifecycle.created} created / {perfMonitor.rendererLifecycle.peak} peak</b>
        <span>Context</span>
        <b>{perfMonitor.rendererLifecycle.lost} lost / {perfMonitor.rendererLifecycle.restored} restored · {perf.geometries} geo / {perf.textures} tex</b>
      </div>

      <div className="dev-debug-section">
        <label>Multiplayer Diagnostics ({mpMode})</label>
        {mpMode === 'multiplayer' ? (
          <div style={{ fontSize: 10, color: '#cbd5e1', lineHeight: 1.45 }}>
            <div>
              Status: <b>{mpStatus}</b> • Room: <b>{mpInviteCode ?? mpRoomId}</b> ({mpParticipants.length}/4)
            </div>
            <div>
              Ping: <b>{mpPing} ms</b> • Snapshots: <b>{mpSnapshotHz} Hz</b> • Buf: <b>{mpBufferSize}</b> (NPC: {mpNpcBufferSize})
            </div>
            <div>
              Packets: <b>{mpInMsg}/s in</b> • <b>{mpOutMsg}/s out</b> ({mpRxKbps}↓ / {mpTxKbps}↑ kbps)
            </div>
            <div>
              Server Tick: <b>{mpServerTickMs} ms</b> • NPC Sim: <b>{mpServerNpcSimMs} ms</b>
            </div>
            {mpRemoteDiags.map((r) => (
              <div key={r.playerId}>
                Remote <b>{r.displayName}</b> [{r.pos.join(', ')}] • {r.animState} • buf:{r.bufferSize}
                {r.isPaused ? ' (paused)' : ''}
              </div>
            ))}
            <div style={{ marginTop: 4, borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 4 }}>
              Voice: <b>{mpVoiceEnabled ? 'ACTIVE' : 'OFF'}</b> • Ch: <b>{mpVoiceChannel}</b> • Mic:{' '}
              <b>{mpMicMuted ? 'muted' : 'ready'}</b> • Nodes: <b>{mpVoiceAudioNodeCount}</b> • Chat:{' '}
              <b>{mpChatMsgPerSec}/s</b>
            </div>
            {Object.values(mpPeerVoiceStates).map((vp) => {
              const name = mpParticipants.find((p) => p.playerId === vp.playerId)?.displayName ?? vp.playerId;
              return (
                <div key={vp.playerId}>
                  Peer <b>{name}</b> • {vp.connectionState} • ICE:{vp.iceType} • RTT:{vp.rttMs}ms •
                  Loss:{vp.packetLossPct}% • {vp.bitrateKbps}kbps • {vp.audible ? 'audible' : 'silent'}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: 10, color: '#94a3b8' }}>Solo session (no socket connected)</div>
        )}
      </div>

      <div className="dev-debug-section">
        <label>Test Spawn Location</label>
        <div style={{ display: 'flex', gap: 6 }}>
          <select
            className="dev-select"
            value={selectedSpawnId}
            onChange={(e) => setSelectedSpawnId(e.target.value)}
          >
            {DEV_SPAWN_LOCATIONS.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.label}
              </option>
            ))}
          </select>
          <button className="seg-btn active" onClick={handleSafeReposition}>
            WARP
          </button>
        </div>
      </div>

      <div className="dev-debug-section">
        <label>Simulation Time</label>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {[1, 10, 60].map((s) => (
            <button
              key={s}
              className={`seg-btn ${timeScale === s ? 'active' : ''}`}
              onClick={() => setTimeScale(s)}
            >
              {s}x
            </button>
          ))}
          {[
            ['08:30', 8.5],
            ['13:00', 13],
            ['18:30', 18.5],
            ['22:00', 22],
          ].map(([lbl, h]) => (
            <button key={lbl} className="seg-btn" onClick={() => setSimHour(Number(h))}>
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="dev-debug-section">
        <label>Visualizers</label>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            className={`seg-btn ${showPhysicsColliders ? 'active' : ''}`}
            onClick={togglePhysicsColliders}
          >
            COLLIDERS
          </button>
          <button
            className={`seg-btn ${showNpcGraph ? 'active' : ''}`}
            onClick={toggleNpcGraph}
          >
            NPC GRAPH
          </button>
          <button
            className={`seg-btn ${showInteractZones ? 'active' : ''}`}
            onClick={toggleInteractZones}
          >
            ZONES
          </button>
          <button
            className={`seg-btn ${showRacingDiagnostics ? 'active' : ''}`}
            onClick={toggleRacingDiagnostics}
          >
            RACE LINE
          </button>
          <button className={`seg-btn ${showVehicleContacts ? 'active' : ''}`} onClick={toggleVehicleContacts}>
            VEHICLE CONTACTS
          </button>
          <button className={`seg-btn ${showVehicleCalibration ? 'active' : ''}`} onClick={toggleVehicleCalibration}>
            CALIBRATE RIG
          </button>
        </div>
      </div>

      {showVehicleCalibration && (() => {
        const activeKey: VehicleRigKey = liveVehicleIkDebug.rigKey ?? calRigKey;
        const rig = getCalibratedVehicleRig(activeKey);
        const nudge = (field: 'seat' | 'grip' | 'foot' | 'knee' | 'pitch', axis: number, delta: number) => {
          const next = structuredClone(rig);
          if (field === 'seat') {
            const p = [...next.seat] as [number, number, number];
            p[axis] = Number((p[axis] + delta).toFixed(3));
            next.seat = p;
          } else if (field === 'grip') {
            const lg = [...next.leftGrip] as [number, number, number];
            const rg = [...next.rightGrip] as [number, number, number];
            lg[axis] = Number((lg[axis] + delta).toFixed(3));
            rg[axis] = Number((rg[axis] + (axis === 0 ? -delta : delta)).toFixed(3));
            next.leftGrip = lg;
            next.rightGrip = rg;
          } else if (field === 'foot') {
            const lf = [...next.leftFoot] as [number, number, number];
            const rf = [...next.rightFoot] as [number, number, number];
            lf[axis] = Number((lf[axis] + delta).toFixed(3));
            rf[axis] = Number((rf[axis] + (axis === 0 ? -delta : delta)).toFixed(3));
            next.leftFoot = lf;
            next.rightFoot = rf;
          } else if (field === 'knee') {
            next.kneeOutset = Number(Math.max(0.08, (next.kneeOutset ?? 0.2) + delta).toFixed(3));
          } else if (field === 'pitch' && next.posture) {
            next.posture = { ...next.posture, torsoPitch: Number((next.posture.torsoPitch + delta).toFixed(3)) };
          }
          setVehicleRigCalibrationOverride(activeKey, next);
          bumpCalibrationVersion();
        };
        return (
          <div className="dev-debug-section" data-cal-ver={calibrationVersion}>
            <label>Vehicle Calibration ({activeKey})</label>
            <div style={{ fontSize: 10, color: '#cbd5e1', marginBottom: 4 }}>
              State: <b>{liveVehicleIkDebug.riderState}</b> • FootDown:{' '}
              <b>{liveVehicleIkDebug.footDownBlend.toFixed(2)}</b> • StandPedal:{' '}
              <b>{liveVehicleIkDebug.standingPedalBlend.toFixed(2)}</b>
            </div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              <select
                className="dev-select"
                value={activeKey}
                onChange={(e) => setCalRigKey(e.target.value as VehicleRigKey)}
              >
                {(['xdiavel', 'sports', 'huffy', 'conceptCar', 'camaro', 'jeep'] as const).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <select
                className="dev-select"
                value={avatarId}
                onChange={(e) => {
                  const av = AVATARS.find((a) => a.id === e.target.value);
                  updateAppearance({
                    avatarId: e.target.value,
                    gender: av?.gender === 'female' ? 'female' : 'male',
                  });
                }}
              >
                {AVATARS.map((av) => (
                  <option key={av.id} value={av.id}>
                    {av.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ fontSize: 10, color: '#cbd5e1', display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '3px 6px', alignItems: 'center' }}>
              <span>Seat Y/Z: [{rig.seat[1].toFixed(3)}, {rig.seat[2].toFixed(3)}]</span>
              <button className="seg-btn" onClick={() => nudge('seat', 1, -0.01)}>Y-</button>
              <button className="seg-btn" onClick={() => nudge('seat', 1, 0.01)}>Y+</button>
              <span>Grip Y/Z: [{rig.leftGrip[1].toFixed(3)}, {rig.leftGrip[2].toFixed(3)}]</span>
              <button className="seg-btn" onClick={() => nudge('grip', 2, -0.01)}>Z-</button>
              <button className="seg-btn" onClick={() => nudge('grip', 2, 0.01)}>Z+</button>
              <span>Foot X/Y: [{rig.leftFoot[0].toFixed(3)}, {rig.leftFoot[1].toFixed(3)}]</span>
              <button className="seg-btn" onClick={() => nudge('foot', 1, -0.01)}>Y-</button>
              <button className="seg-btn" onClick={() => nudge('foot', 1, 0.01)}>Y+</button>
              <span>Knee Outset: {(rig.kneeOutset ?? 0.2).toFixed(3)}</span>
              <button className="seg-btn" onClick={() => nudge('knee', 0, -0.01)}>-</button>
              <button className="seg-btn" onClick={() => nudge('knee', 0, 0.01)}>+</button>
              <span>Torso Pitch: {(rig.posture?.torsoPitch ?? 0).toFixed(2)}</span>
              <button className="seg-btn" onClick={() => nudge('pitch', 0, -0.03)}>-</button>
              <button className="seg-btn" onClick={() => nudge('pitch', 0, 0.03)}>+</button>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button
                className="seg-btn"
                onClick={() => {
                  resetVehicleRigCalibrationOverrides(activeKey);
                  bumpCalibrationVersion();
                }}
              >
                RESET
              </button>
              <button
                className="seg-btn active"
                onClick={() => {
                  void navigator.clipboard?.writeText(JSON.stringify(rig, null, 2));
                }}
              >
                COPY JSON
              </button>
            </div>
          </div>
        );
      })()}

      {showRacingDiagnostics && compParticipants.length > 0 && (
        <div className="dev-debug-section">
          <label>Racing Diagnostics ({compRaceState})</label>
          <div style={{ fontSize: 10, color: '#cbd5e1', lineHeight: 1.4 }}>
            {compParticipants.map((p) => (
              <div key={p.id}>
                <b>#{p.rank} {p.name}</b> • L{p.lap} CP{p.nextCheckpointIndex + 1} •{' '}
                {Math.round(p.speedMs * 3.6)} km/h
                {!p.isPlayer && (
                  <> • tgt {Math.round(p.aiTargetSpeedMs * 3.6)} • steer {p.aiSteerInput.toFixed(2)} • {p.aiState} (rec:{p.recoveryCount})</>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="dev-debug-section">
        <label>Benchmark (Dev Only)</label>
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <select
            className="dev-select"
            value={scenarioId}
            disabled={benchActive}
            onChange={(e) => setScenarioId(e.target.value)}
          >
            {BENCHMARK_SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
          <button
            className="seg-btn"
            disabled={benchActive}
            onClick={() => setupBenchmarkScenario(scenarioId, true)}
          >
            SETUP
          </button>
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            className={`seg-btn ${benchActive && benchDuration === 30 ? 'active' : ''}`}
            disabled={benchActive}
            onClick={() => {
              setBenchDuration(30);
              setBenchActive(true);
            }}
          >
            RUN 30s
          </button>
          <button
            className={`seg-btn ${benchActive && benchDuration === 60 ? 'active' : ''}`}
            disabled={benchActive}
            onClick={() => {
              setBenchDuration(60);
              setBenchActive(true);
            }}
          >
            RUN 60s
          </button>
          {benchActive && (
            <button className="seg-btn" onClick={() => setBenchActive(false)}>
              STOP ({benchRemaining}s)
            </button>
          )}
          {lastBenchResult && !benchActive && (
            <button
              className="seg-btn active"
              onClick={() => downloadBenchmarkJson(lastBenchResult)}
            >
              EXPORT JSON
            </button>
          )}
        </div>
        {lastBenchResult && !benchActive && (
          <div style={{ marginTop: 6, fontSize: 11, color: '#cbd5e1' }}>
            <div>
              <b>{lastBenchResult.category}</b> • {lastBenchResult.measuredActivity}
            </div>
            <div>
              Avg {lastBenchResult.avgFps} FPS • Med {lastBenchResult.medianFps} • 1% Low{' '}
              {lastBenchResult.onePercentLowFps} • p95 {lastBenchResult.frameTimeMs.p95}ms •{' '}
              {lastBenchResult.drawCallsAvg} DC
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
