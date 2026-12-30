import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { CampusWorld } from '../world/CampusWorld';
import { PlayerController } from '../player/PlayerController';
import { CameraController } from '../camera/CameraController';
import {
  QUALITY_PRESETS,
  SPAWN_POINT,
  livePlayerTransform,
  liveVehicleTransform,
  useGameStore,
} from '../state/gameStore';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { assetManager } from '../assets/assetManager';
import { extendMeshoptLoader, resolveOptimizedAvatarUrl } from '../assets/gltfLoaderConfig';
import { CAMPUS_ASSET_REGISTRY } from '../assets/campusAssetRegistry';
import { campusMaterials } from '../assets/campusMaterials';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { CAMPUS_NPCS } from '../npc/npcRegistry';
import { NPC_AVATAR_URLS } from '../npc/npcAvatarSelection';
import { liveNpcPositions } from '../npc/npcState';
import { gameEvents } from '../events/gameEvents';
import { useProgressionStore } from '../missions/progressionStore';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { getClubMemberDialogue, RING_SOCIETY_RIDERS } from '../racing/ringSociety';
import { RiderCharacterId } from '../racing/raceTypes';
import { useBadmintonStore } from '../sports/badmintonStore';
import { multiplayerManager } from '../multiplayer/multiplayerManager';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { perfMonitor } from './perfMonitor';
import { simulationLoop } from './simulationLoop';
import { performanceBudget } from './performanceBudget';
import { vehicleTemplateCache } from '../assets/vehicleTemplateCache';
import { useCombatNetwork } from '../multiplayer/combatNetworkStore';
import { useStoryStore } from '../story/storyStore';
import { liveStoryInteractable, triggerStoryInteractable } from '../story/StoryWorldRuntime';
const CombatSceneLazy = React.lazy(() => import('../multiplayer/CombatScene').then(m => ({ default: m.CombatScene })));

const CombatTrainingLabLazy = React.lazy(() =>
  import('../dev/CombatTrainingLab').then(m => ({ default: m.CombatTrainingLab })));

const FpsSampler: React.FC = () => {
  const { gl, scene, camera } = useThree();
  const phase = useGameStore((s) => s.phase);
  const setFps = useGameStore((s) => s.setFps);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const lowMemoryMode = useGameStore((s) => s.lowMemoryMode);
  const frames = useRef(0);
  const elapsed = useRef(0);
  const lastDprRef = useRef(-1);
  useEffect(() => {
    perfMonitor.rendererMounted();
    assetManager.setMaxAnisotropy(gl.capabilities.getMaxAnisotropy());
    return () => perfMonitor.rendererUnmounted();
  }, [gl]);

  useFrame((_, delta) => {
    simulationLoop.advanceFrame(delta);
    if (phase === 'playing') {
      vehicleTemplateCache.stepGpuPreparation(gl, scene, camera, delta);
    }
    perfMonitor.recordFrame(
      delta,
      { calls: gl.info.render.calls, triangles: gl.info.render.triangles },
      { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
      graphicsQuality
    );

    frames.current += 1;
    elapsed.current += delta;
    if (elapsed.current >= 0.5) {
      setFps(Math.round(frames.current / elapsed.current));
      frames.current = 0;
      elapsed.current = 0;

      const budget = performanceBudget.evaluate();
      const preset = QUALITY_PRESETS[graphicsQuality];
      const baseMaxDpr = lowMemoryMode ? 1.0 : preset.dpr[1];
      const baseMinDpr = lowMemoryMode ? 0.75 : preset.dpr[0];
      const targetDpr = Math.min(
        window.devicePixelRatio || 1,
        Math.max(baseMinDpr * 0.85, baseMaxDpr * budget.dprScale)
      );
      if (Math.abs(targetDpr - lastDprRef.current) > 0.04) {
        lastDprRef.current = targetDpr;
        gl.setPixelRatio(targetDpr);
      }
    }
  });

  return null;
};

const SceneLifecycleSignal: React.FC = () => {
  const { gl, scene, camera } = useThree();
  const phase = useGameStore((s) => s.phase);
  const setLoadingStage = useGameStore((s) => s.setLoadingStage);
  const setLoadingError = useGameStore((s) => s.setLoadingError);
  const finishLoading = useGameStore((s) => s.finishLoading);
  const shaderState = useRef<'pending' | 'compiled' | 'done'>('pending');

  useEffect(() => {
    if (phase !== 'loading') {
      shaderState.current = 'pending';
      return;
    }

    let cancelled = false;
    const tStart = performance.now();

    const runInitPipeline = async () => {
      try {
        const tEngine0 = performance.now();
        setLoadingStage('engine_init', 20, 'Preparing campus');
        await new Promise((r) => requestAnimationFrame(r));
        if (cancelled) return;
        const engineInitMs = Number((performance.now() - tEngine0).toFixed(1));

        const tPhys0 = performance.now();
        setLoadingStage('physics_init', 45, 'Setting up world');
        await new Promise((r) => requestAnimationFrame(r));
        if (cancelled) return;
        const physicsInitMs = Number((performance.now() - tPhys0).toFixed(1));

        setLoadingStage('essential_assets', 70, 'Loading materials');
        assetManager.getRoadTexture();
        assetManager.getPlazaTexture();
        assetManager.getGrassTexture();
        campusMaterials.getWallCreamMaterial();
        campusMaterials.getTerracottaMaterial();
        campusMaterials.getMetalMaterial();
        campusMaterials.getGlassMaterial();

        // Schedule concurrency-bounded predictive background preloading & frame-budgeted
        // GPU preparation of all 6 vehicle models + core NPC avatars so first-encounter
        // stalls are eliminated without blocking startup or causing a peak-memory burst.
        const vehicleTargets: Array<{ id: string; kind: 'motorcycle' | 'bicycle' | 'car' }> = [
          { id: 'vehicle.motorcycle.gec_rider', kind: 'motorcycle' },
          { id: 'vehicle.motorcycle.sports_bike', kind: 'motorcycle' },
          { id: 'vehicle.bicycle.gec_cycle', kind: 'bicycle' },
          { id: 'vehicle.car.jeep_wrangler', kind: 'car' },
          { id: 'vehicle.car.camaro_z28', kind: 'car' },
          { id: 'vehicle.car.gec_hatch', kind: 'car' },
        ];
        vehicleTargets.forEach((vt, idx) => {
          const entry = CAMPUS_ASSET_REGISTRY[vt.id];
          const url = entry?.optimizedUrl ?? entry?.modelUrl;
          if (url) {
            vehicleTemplateCache.schedulePreparation(
              url,
              vt.kind,
              20 - idx,
              (u) => useGLTF.preload(u, false, false, extendMeshoptLoader)
            );
          }
        });

        const upcomingAvatarUrls = [
          resolveOptimizedAvatarUrl(CAMPUS_ASSET_REGISTRY['character.player.default']?.modelUrl ?? ''),
          ...NPC_AVATAR_URLS.slice(0, 4).map(resolveOptimizedAvatarUrl),
        ].filter((u): u is string => Boolean(u));

        assetManager.preloadUpcomingAssets(
          upcomingAvatarUrls,
          (url) => {
            useGLTF.preload(url, false, false, extendMeshoptLoader);
          },
          5
        );

        setLoadingStage('shader_prep', 94, 'Finalizing lighting');
        const shaderCompileMs = 0;
        const totalToPlayableMs = Number((performance.now() - tStart).toFixed(1));
        perfMonitor.recordInitTimings({ engineInitMs, physicsInitMs, shaderCompileMs, totalToPlayableMs });
        shaderState.current = 'compiled';
      } catch (err) {
        if (!cancelled) {
          setLoadingError(
            err instanceof Error ? err.message : 'Failed during campus initialization.'
          );
        }
      }
    };

    void runInitPipeline();
    return () => {
      cancelled = true;
    };
  }, [phase, gl, setLoadingStage, setLoadingError]);

  useFrame(() => {
    if (phase === 'loading' && shaderState.current === 'compiled') {
      shaderState.current = 'done';
      const glWithAsync = gl as THREE.WebGLRenderer & {
        compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<void>;
      };
      if (typeof glWithAsync.compileAsync === 'function') {
        void glWithAsync.compileAsync(scene, camera).catch(() => {});
      }
      finishLoading();
    }
  });

  return null;
};

export const GameEngine: React.FC = () => {
  const combatSceneActive = useCombatNetwork(s => !!s.snapshot && s.snapshot.phase !== 'invited');
  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const lowMemoryMode = useGameStore((s) => s.lowMemoryMode);
  const webglContextLost = useGameStore((s) => s.webglContextLost);
  const webglRetryCount = useGameStore((s) => s.webglRetryCount);
  const triggerWebglRetry = useGameStore((s) => s.triggerWebglRetry);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const ambienceVolume = useGameStore((s) => s.ambienceVolume);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const isMuted = useGameStore((s) => s.isMuted);
  const interactionToast = useGameStore((s) => s.interactionToast);

  const pauseGame = useGameStore((s) => s.pauseGame);
  const resumeGame = useGameStore((s) => s.resumeGame);
  const triggerRespawn = useGameStore((s) => s.triggerRespawn);
  const toggleControls = useGameStore((s) => s.toggleControls);
  const toggleMap = useGameStore((s) => s.toggleMap);
  const setMapOpen = useGameStore((s) => s.setMapOpen);
  const showInteractionToast = useGameStore((s) => s.showInteractionToast);
  const clearInteractionToast = useGameStore((s) => s.clearInteractionToast);
  const setStamina = useGameStore((s) => s.setStamina);
  const toggleDoor = useGameStore((s) => s.toggleDoor);
  const startSitting = useGameStore((s) => s.startSitting);
  const standUp = useGameStore((s) => s.standUp);
  const enterVehicle = useGameStore((s) => s.enterVehicle);
  const cycleVehicleCameraMode = useGameStore((s) => s.cycleVehicleCameraMode);
  const triggerVehicleReset = useGameStore((s) => s.triggerVehicleReset);
  const openDialogue = useGameStore((s) => s.openDialogue);
  const closeDialogue = useGameStore((s) => s.closeDialogue);

  const preset = QUALITY_PRESETS[graphicsQuality];
  const effectiveShadows = lowMemoryMode ? false : preset.shadows;
  const effectiveDpr: [number, number] = lowMemoryMode ? [0.75, 1] : preset.dpr;
  const targetPositionRef = useRef(new THREE.Vector3(...SPAWN_POINT));
  const cameraYawRef = useRef(0);
  const playerBodyRef = useRef<RapierRigidBody | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync audio settings
  useEffect(() => {
    audioManager.updateSettings({ masterVolume, sfxVolume, ambienceVolume, musicVolume, isMuted });
  }, [masterVolume, sfxVolume, ambienceVolume, musicVolume, isMuted]);

  useEffect(() => {
    audioManager.setPlayingState(phase === 'playing');
    if (phase === 'playing') {
      audioManager.unlockAndStart();
    }
  }, [phase]);

  // Auto-dismiss interaction toast
  useEffect(() => {
    if (!interactionToast) return;
    const t = window.setTimeout(() => {
      clearInteractionToast();
    }, 4500);
    return () => window.clearTimeout(t);
  }, [interactionToast, clearInteractionToast]);

  useEffect(() => {
    const executeInteractable = (item: NonNullable<ReturnType<typeof useGameStore.getState>['activeInteractable']>) => {
      const state = useGameStore.getState();
      const isMp = useMultiplayerStore.getState().mode === 'multiplayer';

      if (item.actionType === 'companion' && !isMp) {
        inputManager.exitPointerLock();
        inputManager.reset();
        audioManager.playInteract();
        if (item.id === 'companion_sana_hostel_recall') {
          useSanaCompanionStore.getState().recallCompanion(-50.5, -34.0);
        } else {
          useSanaCompanionStore.getState().openMenu();
        }
        return;
      }

      if (item.actionType === 'story' && liveStoryInteractable.current) {
        inputManager.exitPointerLock();
        triggerStoryInteractable(liveStoryInteractable.current);
        return;
      }

      if (item.actionType === 'combat_trainer' && !isMp && state.playerMode === 'ON_FOOT') {
        inputManager.exitPointerLock();
        inputManager.reset();
        void import('../dev/combatLabStore').then(m => m.useCombatLab.getState().openMenu());
        return;
      }

      if (item.actionType === 'race_hub') {
        inputManager.exitPointerLock();
        inputManager.reset();
        audioManager.playInteract();
        if (isMp) {
          useMultiplayerStore.getState().openRaceModal(item.hubId ?? 'hub_gate');
          return;
        }
        const hubKey = item.id === 'racing_hub_hub_gate' || item.id === 'racing_hub_campus' ? 'racing_hub_gate' : item.id;
        gameEvents.emit('INTERACTED', hubKey);
        useRaceStore.getState().openSelection(item.hubId ?? 'hub_gate');
        return;
      }

      if (item.actionType === 'club_rider' && item.riderId) {
        const riderId = item.riderId as RiderCharacterId;
        const rider = RING_SOCIETY_RIDERS[riderId];
        const prog = useProgressionStore.getState();
        const dlg = getClubMemberDialogue(riderId, {
          completedRaceIds: prog.completedCompetitiveRaces,
          totalWins: prog.competitiveRaceWins,
          lastRaceId: prog.lastRaceId,
          lastRaceWon: prog.lastRaceWon,
        });
        inputManager.exitPointerLock();
        audioManager.playInteract();
        openDialogue({
          npcId: item.id,
          name: rider.name,
          roleLabel: `The Ring Society • ${rider.roleTitle}`,
          activity: 'Hanging out at the racing hub',
          greeting: dlg.greeting,
          directionsHint: dlg.hint,
        });
        return;
      }

      if (item.id === 'badminton_court') {
        if (isMp) {
          showInteractionToast(
            'Multiplayer Sports Locked',
            'Badminton matches remain single-player in this shared campus build.'
          );
          return;
        }
        inputManager.exitPointerLock();
        useBadmintonStore.getState().startMatch();
        return;
      }

      if (item.actionType === 'npc' && item.npcId) {
        if (isMp) {
          multiplayerManager.sendNpcInteract(item.npcId);
          return;
        }
        const npc = CAMPUS_NPCS.find((n) => n.id === item.npcId);
        const live = liveNpcPositions[item.npcId];
        if (npc) {
          inputManager.exitPointerLock();
          audioManager.playInteract();
          gameEvents.emit('NPC_INTERACTED', npc.id);
          openDialogue({
            npcId: npc.id,
            name: npc.name,
            roleLabel: npc.roleLabel,
            activity: live?.activity ?? npc.schedule[0]?.activity ?? 'On campus',
            greeting: npc.greeting,
            directionsHint: npc.directionsHint,
          });
        }
        return;
      }

      if (item.actionType === 'vehicle' && item.vehicleInstanceId) {
        if (isMp) {
          multiplayerManager.sendVehicleMountRequest(item.vehicleInstanceId, 'auto');
          return;
        }
        const spec = PARKED_VEHICLES.find((v) => v.instanceId === item.vehicleInstanceId);
        const cfg = spec ? VEHICLE_CONFIGS[spec.configId] : undefined;
        if (cfg?.kind === 'bicycle') audioManager.playBell();
        else audioManager.playEngineStart();
        gameEvents.emit('VEHICLE_ENTERED', item.vehicleInstanceId);
        enterVehicle(item.vehicleInstanceId);
        return;
      }

      if (item.actionType === 'door' && item.doorId) {
        if (isMp) {
          multiplayerManager.sendDoorToggle(item.doorId);
          return;
        }
        const nowOpen = toggleDoor(item.doorId);
        audioManager.playDoorToggle(nowOpen);
        return;
      }

      if (item.actionType === 'sit' && item.seatPos) {
        if (isMp) {
          multiplayerManager.sendSitRequest(item.id);
          return;
        }
        audioManager.playInteract();
        setStamina(100);
        startSitting({
          seatId: item.id,
          label: item.title,
          seatPos: item.seatPos,
          yaw: item.seatYaw ?? livePlayerTransform.yaw,
          returnPos: [livePlayerTransform.x, livePlayerTransform.y, livePlayerTransform.z],
        });
        showInteractionToast(item.title, item.description);
        return;
      }

      audioManager.playInteract();
      if (item.actionType === 'rest') {
        setStamina(100);
      }
      showInteractionToast(item.title, item.description);
    };

    inputManager.init({
      onPauseRequested: () => {
        if (useSanaCompanionStore.getState().menuOpen) {
          useSanaCompanionStore.getState().closeMenu();
          return;
        }
        if (useRaceStore.getState().isSelectionOpen) {
          useRaceStore.getState().closeSelection();
          return;
        }
        const prog = useProgressionStore.getState();
        if (prog.isJournalOpen) {
          prog.setJournalOpen(false);
          return;
        }
        const state = useGameStore.getState();
        if (state.activeDialogue) {
          closeDialogue();
          return;
        }
        if (state.isMapOpen) {
          setMapOpen(false);
          return;
        }
        if (state.phase === 'playing') {
          inputManager.exitPointerLock();
          inputManager.reset();
          pauseGame();
        } else if (state.phase === 'paused') {
          resumeGame();
        }
      },
      onRespawnRequested: () => {
        const state = useGameStore.getState();
        if (state.phase === 'playing' && !state.isMapOpen) {
          if (state.playerMode === 'DRIVING') {
            // Cancel any active race on vehicle reset to prevent finish-line teleport exploits
            const prog = useProgressionStore.getState();
            if (prog.activeRace) {
              prog.cancelRace();
              prog.pushToast('race', 'RACE CANCELLED', 'Vehicle was reset during the time trial.');
            }
            if (liveRaceRuntime.active) {
              useRaceStore.getState().cancelRace('Vehicle was reset during the competitive race.');
              prog.pushToast('race', 'RACE CANCELLED', 'Vehicle was reset during the race.');
            }
            triggerVehicleReset();
          } else if (
            state.secondaryInteractable &&
            !state.activeDialogue &&
            !useSanaCompanionStore.getState().menuOpen &&
            !useRaceStore.getState().isSelectionOpen
          ) {
            executeInteractable(state.secondaryInteractable);
          } else {
            triggerRespawn();
          }
        }
      },
      onToggleHelpRequested: () => {
        const state = useGameStore.getState();
        if (state.phase === 'playing' && state.playerMode !== 'DRIVING') {
          toggleControls();
        }
      },
      onHornRequested: () => {
        const state = useGameStore.getState();
        if (state.phase === 'playing' && !state.isMapOpen && state.playerMode === 'DRIVING') {
          const spec = PARKED_VEHICLES.find((v) => v.instanceId === state.activeVehicleId);
          const cfg = spec ? VEHICLE_CONFIGS[spec.configId] : undefined;
          if (cfg?.kind === 'bicycle') audioManager.playBell();
          else audioManager.playHorn();
        }
      },
      onSwitchCameraRequested: () => {
        const state = useGameStore.getState();
        if (state.phase === 'playing' && !state.isMapOpen && state.playerMode === 'DRIVING') {
          cycleVehicleCameraMode();
        }
      },
      onToggleJournalRequested: () => {
        if (useGameStore.getState().phase === 'playing') {
          inputManager.exitPointerLock();
          useProgressionStore.getState().toggleJournal();
        }
      },
      onToggleMapRequested: () => {
        if (useGameStore.getState().phase === 'playing') {
          if (!useGameStore.getState().isMapOpen) {
            inputManager.exitPointerLock();
          }
          toggleMap();
        }
      },
      onInteractRequested: () => {
        const state = useGameStore.getState();
        if (state.phase !== 'playing' || state.isMapOpen) return;
        if (useRaceStore.getState().isSelectionOpen) return;

        // If conversing with an NPC or Sana companion menu, E closes cleanly
        if (useSanaCompanionStore.getState().menuOpen) {
          useSanaCompanionStore.getState().closeMenu();
          return;
        }
        if (state.activeDialogue) {
          closeDialogue();
          return;
        }

        // If seated on furniture or riding as passenger, E exits safely (unless chatting seated with Sana)
        const isMp = useMultiplayerStore.getState().mode === 'multiplayer';
        if (state.playerMode === 'PASSENGER' && isMp) {
          multiplayerManager.sendVehicleDismountRequest();
          return;
        }
        if (state.sittingState && state.activeInteractable?.actionType !== 'companion') {
          if (isMp) {
            multiplayerManager.sendStandRequest();
          } else {
            audioManager.playInteract();
            standUp();
          }
          return;
        }

        const item = state.activeInteractable;
        if (!item) return;
        executeInteractable(item);
      },
    });
    return () => {
      inputManager.dispose();
      audioManager.dispose();
      assetManager.disposeAll();
      campusMaterials.disposeAll();
      for (const entry of Object.values(CAMPUS_ASSET_REGISTRY)) {
        if (entry.modelUrl) {
          try {
            useGLTF.clear(entry.modelUrl);
          } catch {
            // ignore clear errors in headless/uninitialized state
          }
        }
      }
      for (const npcUrl of NPC_AVATAR_URLS) {
        try {
          useGLTF.clear(npcUrl);
        } catch {
          // ignore clear errors in headless/uninitialized state
        }
      }
      // Reset transient session states on unmount (e.g. Return to Main Menu)
      useProgressionStore.getState().cancelRace();
      useProgressionStore.getState().setBenchmarkIsolation(false);
      useRaceStore.getState().returnToCampus();
      useBadmintonStore.getState().exitMatch();
      useBadmintonStore.getState().setBenchmarkIsolation(false);
      liveVehicleTransform.active = false;
      liveVehicleTransform.id = null;
      liveVehicleTransform.speedMs = 0;
      liveVehicleTransform.isBraking = false;
    };
  }, [
    pauseGame,
    resumeGame,
    triggerRespawn,
    toggleControls,
    toggleMap,
    setMapOpen,
    showInteractionToast,
    setStamina,
    toggleDoor,
    startSitting,
    standUp,
    enterVehicle,
    cycleVehicleCameraMode,
    triggerVehicleReset,
    openDialogue,
    closeDialogue,
  ]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && useGameStore.getState().phase === 'playing') {
        pauseGame();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [pauseGame]);

  const handleCanvasClick = () => {
    audioManager.unlockAndStart();
    const storyState = useStoryStore.getState();
    const uiOpen =
      isMapOpen ||
      useRaceStore.getState().isSelectionOpen ||
      useProgressionStore.getState().isJournalOpen ||
      useGameStore.getState().activeDialogue !== null ||
      storyState.phoneOpen ||
      storyState.activeDialogue !== null ||
      storyState.activeCinematic !== null ||
      storyState.chapterSummaryOpen ||
      storyState.storyCombat.status === 'active' ||
      storyState.storyCombat.status === 'defeat';
    if (phase === 'playing' && !uiOpen) {
      inputManager.requestPointerLock(containerRef.current);
    }
  };

  if (phase === 'menu') {
    return null;
  }

  return (
    <div
      ref={containerRef}
      onClick={handleCanvasClick}
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh' }}
    >
      {webglContextLost && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(13, 15, 19, 0.96)',
            color: '#eae7df',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>WebGL Graphics Context Lost</h2>
          <p style={{ margin: 0, maxWidth: 420, fontSize: 13, color: '#9ca3af' }}>
            The GPU ran out of memory or reset its driver. Close extra 3D tabs or enable Dual-Client / Low-VRAM Mode in Settings, then restore the 3D view.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="aaa-btn primary" onClick={triggerWebglRetry}>
              Restore 3D View
            </button>
            <button className="aaa-text-btn muted" onClick={returnToMenu}>
              Return to Menu
            </button>
          </div>
        </div>
      )}
      {!webglContextLost && <Canvas
        key={webglRetryCount}
        shadows={effectiveShadows}
        dpr={effectiveDpr}
        onCreated={({ gl }) => {
          // Disable synchronous getProgramInfoLog() pipeline stalls in production;
          // keeps ANGLE D3D11 shader compilation non-blocking on first vehicle/NPC encounter.
          gl.debug.checkShaderErrors = import.meta.env.DEV;
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            perfMonitor.rendererLifecycle.lost++;
            vehicleTemplateCache.resetAll();
            useGameStore.getState().setWebglContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => {
            perfMonitor.rendererLifecycle.restored++;
            useGameStore.getState().setWebglContextLost(false);
          });
        }}
        gl={{
          antialias: preset.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.94,
        }}
        camera={{ fov: 60, near: 0.2, far: preset.drawDistance + 120, position: [0, 5, 76] }}
      >
        <FpsSampler />
        <SceneLifecycleSignal />
        <PhysicsWorld>
          <CampusWorld />
          <React.Suspense fallback={null}><CombatTrainingLabLazy /></React.Suspense>
          <PlayerController
            targetPositionRef={targetPositionRef}
            cameraYawRef={cameraYawRef}
            playerBodyRef={playerBodyRef}
          />
          <CameraController
            targetPositionRef={targetPositionRef}
            cameraYawRef={cameraYawRef}
            playerBodyRef={playerBodyRef}
          />
          {combatSceneActive && <React.Suspense fallback={null}><CombatSceneLazy /></React.Suspense>}
        </PhysicsWorld>
      </Canvas>}
    </div>
  );
};
