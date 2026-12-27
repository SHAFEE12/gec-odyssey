import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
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
import { CAMPUS_ASSET_REGISTRY } from '../assets/campusAssetRegistry';
import { campusMaterials } from '../assets/campusMaterials';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { CAMPUS_NPCS } from '../npc/npcRegistry';
import { liveNpcPositions } from '../npc/npcState';
import { gameEvents } from '../events/gameEvents';
import { useProgressionStore } from '../missions/progressionStore';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { useBadmintonStore } from '../sports/badmintonStore';
import { perfMonitor } from './perfMonitor';

const FpsSampler: React.FC = () => {
  const { gl } = useThree();
  const setFps = useGameStore((s) => s.setFps);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const frames = useRef(0);
  const elapsed = useRef(0);

  useFrame((_, delta) => {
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

        const optionalUrls = Object.values(CAMPUS_ASSET_REGISTRY)
          .map((e) => e.modelUrl)
          .filter((u): u is string => Boolean(u));
        setLoadingStage(
          'optional_assets',
          85,
          optionalUrls.length > 0 ? 'Loading vehicles and props' : 'Preparing campus geometry'
        );
        if (optionalUrls.length > 0) {
          await Promise.allSettled(
            optionalUrls.map((url) => fetch(url, { method: 'HEAD' }).catch(() => null))
          );
        }
        if (cancelled) return;

        const tShader0 = performance.now();
        setLoadingStage('shader_prep', 94, 'Finalizing lighting');
        gl.compile(scene, camera);
        const shaderCompileMs = Number((performance.now() - tShader0).toFixed(1));
        const totalToPlayableMs = Number((performance.now() - tStart).toFixed(1));
        perfMonitor.recordInitTimings({
          engineInitMs,
          physicsInitMs,
          shaderCompileMs,
          totalToPlayableMs,
        });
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
  }, [phase, gl, scene, camera, setLoadingStage, setLoadingError]);

  useFrame(() => {
    if (phase === 'loading' && shaderState.current === 'compiled') {
      shaderState.current = 'done';
      finishLoading();
    }
  });

  return null;
};

export const GameEngine: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const ambienceVolume = useGameStore((s) => s.ambienceVolume);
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
  const targetPositionRef = useRef(new THREE.Vector3(...SPAWN_POINT));
  const cameraYawRef = useRef(0);
  const playerBodyRef = useRef<RapierRigidBody | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync audio settings
  useEffect(() => {
    audioManager.updateSettings({ masterVolume, sfxVolume, ambienceVolume, isMuted });
  }, [masterVolume, sfxVolume, ambienceVolume, isMuted]);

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
    inputManager.init({
      onPauseRequested: () => {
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

        // If conversing with an NPC, E closes dialogue cleanly
        if (state.activeDialogue) {
          closeDialogue();
          return;
        }

        // If seated, E stands up safely
        if (state.sittingState) {
          audioManager.playInteract();
          standUp();
          return;
        }

        const item = state.activeInteractable;
        if (!item) return;

        if (item.id === 'badminton_court') {
          inputManager.exitPointerLock();
          useBadmintonStore.getState().startMatch();
          return;
        }

        if (item.actionType === 'npc' && item.npcId) {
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
          const spec = PARKED_VEHICLES.find((v) => v.instanceId === item.vehicleInstanceId);
          const cfg = spec ? VEHICLE_CONFIGS[spec.configId] : undefined;
          if (cfg?.kind === 'bicycle') audioManager.playBell();
          else audioManager.playEngineStart();
          gameEvents.emit('VEHICLE_ENTERED', item.vehicleInstanceId);
          enterVehicle(item.vehicleInstanceId);
          return;
        }

        if (item.actionType === 'door' && item.doorId) {
          const nowOpen = toggleDoor(item.doorId);
          audioManager.playDoorToggle(nowOpen);
          return;
        }

        if (item.actionType === 'sit' && item.seatPos) {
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
      },
    });
    return () => {
      inputManager.dispose();
      audioManager.dispose();
      assetManager.disposeAll();
      campusMaterials.disposeAll();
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
    if (phase === 'playing' && !isMapOpen) {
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
      <Canvas
        shadows={preset.shadows}
        dpr={preset.dpr}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            useGameStore
              .getState()
              .setLoadingError('WebGL graphics context was lost. Click Retry to recover.');
          });
          canvas.addEventListener('webglcontextrestored', () => {
            useGameStore.getState().finishLoading();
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
        </PhysicsWorld>
      </Canvas>
    </div>
  );
};
