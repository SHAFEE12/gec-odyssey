import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { getNormalizedAvatarScale } from '../../shared/character/avatarCatalog';
import {
  computeCharacterPose,
  computeStrideCadence,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import { CharacterAppearance } from '../character/characterTypes';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import { livePlayerTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { RoomParticipantSummary } from '../../shared/multiplayer/types';
import { liveMultiplayerRuntime, useMultiplayerStore } from './multiplayerStore';
import { useCombatNetwork } from './combatNetworkStore';

const FULL_AVATAR_LOD_M = 75;
const CULL_DISTANCE_M = 155;

function createNameplateTexture(params: {
  displayName: string;
  isHost: boolean;
  accentColor: string;
  statusTag: string;
}): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const label = params.isHost ? `${params.displayName}  · Host` : params.displayName;
  const sub = params.statusTag;

  ctx.font = '600 28px Inter, system-ui, sans-serif';
  const nameW = ctx.measureText(label).width;
  ctx.font = '500 20px Inter, system-ui, sans-serif';
  const subW = sub ? ctx.measureText(sub).width : 0;

  const boxW = Math.min(488, Math.max(nameW, subW) + 56);
  const boxH = sub ? 78 : 52;
  const x0 = (canvas.width - boxW) * 0.5;
  const y0 = (canvas.height - boxH) * 0.5;

  // Restrained dark translucent pill
  ctx.fillStyle = 'rgba(13, 15, 19, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x0, y0, boxW, boxH, 8);
  ctx.fill();

  ctx.strokeStyle = 'rgba(234, 231, 223, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Accent dot
  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.arc(x0 + 22, y0 + 26, 6, 0, Math.PI * 2);
  ctx.fill();

  // Name text
  ctx.fillStyle = '#eae7df';
  ctx.font = '600 26px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x0 + 38, y0 + 26);

  if (sub) {
    ctx.fillStyle = '#b4b8c2';
    ctx.font = '500 19px Inter, system-ui, sans-serif';
    ctx.fillText(sub, x0 + 38, y0 + 54);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const RemoteNameplate: React.FC<{
  displayName: string;
  isHost: boolean;
  accentColor: string;
  isPaused: boolean;
  connectionStatus: 'connected' | 'reconnecting';
}> = React.memo(({ displayName, isHost, accentColor, isPaused, connectionStatus }) => {
  const statusTag =
    connectionStatus === 'reconnecting' ? 'Reconnecting...' : isPaused ? 'Paused' : '';

  const texture = useMemo(
    () =>
      createNameplateTexture({
        displayName,
        isHost,
        accentColor,
        statusTag,
      }),
    [displayName, isHost, accentColor, statusTag]
  );

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  if (!texture) return null;

  return (
    <sprite position={[0, 2.02, 0]} scale={[1.65, 0.36, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
});

const RemoteFriendEntity: React.FC<{
  participant: RoomParticipantSummary;
  useGltfAvatar: boolean;
}> = React.memo(({ participant, useGltfAvatar }) => {
  const rootRef = useRef<THREE.Group>(null);
  const avatarGroupRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  const joints: CharacterJointRefs = useMemo(
    () => ({
      bodyRig: bodyRigRef,
      leftLeg: leftLegRef,
      rightLeg: rightLegRef,
      leftKnee: leftKneeRef,
      rightKnee: rightKneeRef,
      leftArm: leftArmRef,
      rightArm: rightArmRef,
    }),
    []
  );

  const currentPoseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const walkCycleRef = useRef(0);
  const idleTimeRef = useRef(0);
  const smoothedPosRef = useRef<[number, number, number] | null>(null);
  const [withinGltfLod, setWithinGltfLod] = useState(true);
  const lodCheckTimerRef = useRef(0);

  const meta = liveMultiplayerRuntime.remoteMeta.get(participant.playerId);
  const appearance: CharacterAppearance = useMemo(
    () => ({
      displayName: participant.displayName,
      ...(meta?.appearance ?? {
        gender: 'male',
        hairStyle: 'short',
        hairColor: '#1f1b18',
        skinColor: '#d8a27c',
        topStyle: 'tshirt',
        topColor: participant.accentColor,
        bottomStyle: 'trousers',
        bottomColor: '#b79f78',
        shoeColor: '#23272e',
        backpackStyle: 'classic',
        backpackColor: '#23272e',
      }),
    }),
    [participant.displayName, participant.accentColor, meta?.appearance]
  );

  useFrame((_, delta) => {
    const grp = rootRef.current;
    if (!grp) return;
    const dt = Math.min(delta, 0.05);

    const sampled = liveMultiplayerRuntime.snapshotBuffer.samplePlayer(
      participant.playerId,
      performance.now()
    );
    const liveMeta = liveMultiplayerRuntime.remoteMeta.get(participant.playerId);
    if (liveMeta?.vehicleId || participant.vehicleId) {
      grp.visible = false;
      return;
    }
    const targetPos = sampled?.pos ?? liveMeta?.pos;
    if (!targetPos) {
      grp.visible = false;
      return;
    }

    const dist = Math.hypot(
      targetPos[0] - livePlayerTransform.x,
      targetPos[2] - livePlayerTransform.z
    );
    if (dist > CULL_DISTANCE_M) {
      grp.visible = false;
      return;
    }
    grp.visible = true;

    lodCheckTimerRef.current += dt;
    if (lodCheckTimerRef.current >= 0.4) {
      lodCheckTimerRef.current = 0;
      const shouldUseGltf = dist <= FULL_AVATAR_LOD_M;
      if (shouldUseGltf !== withinGltfLod) {
        setWithinGltfLod(shouldUseGltf);
      }
    }

    // Smooth correction / anti-snap blend over initial join or jitter spikes
    if (!smoothedPosRef.current) {
      smoothedPosRef.current = [targetPos[0], targetPos[1], targetPos[2]];
    } else {
      const jumpDist = Math.hypot(
        targetPos[0] - smoothedPosRef.current[0],
        targetPos[1] - smoothedPosRef.current[1],
        targetPos[2] - smoothedPosRef.current[2]
      );
      if (jumpDist > 12) {
        smoothedPosRef.current = [targetPos[0], targetPos[1], targetPos[2]];
      } else {
        const blend = 1 - Math.exp(-18 * dt);
        smoothedPosRef.current[0] += (targetPos[0] - smoothedPosRef.current[0]) * blend;
        smoothedPosRef.current[1] += (targetPos[1] - smoothedPosRef.current[1]) * blend;
        smoothedPosRef.current[2] += (targetPos[2] - smoothedPosRef.current[2]) * blend;
      }
    }

    grp.position.set(
      smoothedPosRef.current[0],
      smoothedPosRef.current[1] - 0.82,
      smoothedPosRef.current[2]
    );

    if (avatarGroupRef.current) {
      const yaw = sampled?.yaw ?? liveMeta?.yaw ?? 0;
      let diff = yaw - avatarGroupRef.current.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatarGroupRef.current.rotation.y += diff * Math.min(1, 16 * dt);
    }

    const animState = sampled?.isPaused
      ? 'idle'
      : sampled?.animState ?? liveMeta?.animState ?? 'idle';
    const vel = sampled?.vel ?? [0, 0, 0];
    const horizSpeed = Math.hypot(vel[0], vel[2]);

    idleTimeRef.current += dt;
    let cycleParam = idleTimeRef.current;
    if (animState === 'walk' || animState === 'run' || animState === 'sprint') {
      const cadence = computeStrideCadence(animState, Math.max(2.0, horizSpeed));
      walkCycleRef.current += dt * cadence;
      cycleParam = walkCycleRef.current;
    }

    computeCharacterPose(animState, cycleParam, targetPoseRef.current);
    lerpCharacterPose(currentPoseRef.current, targetPoseRef.current, 1 - Math.exp(-16 * dt));
    applyPoseToJoints(joints, currentPoseRef.current);
  });

  const avatarAsset = getCampusAsset('character.player.default');
  const proceduralMesh = <StylizedCharacterMesh appearance={appearance} joints={joints} />;

  return (
    <group ref={rootRef} name={`remote-player-${participant.playerId}`} visible={false}>
      <group ref={avatarGroupRef}>
        {useGltfAvatar && withinGltfLod && avatarAsset?.modelUrl ? (
          <AvatarGltfView
            url={avatarAsset.modelUrl}
            poseRef={currentPoseRef}
            scale={getNormalizedAvatarScale(avatarAsset.modelUrl)}
            fallback={proceduralMesh}
          />
        ) : (
          proceduralMesh
        )}
      </group>
      <RemoteNameplate
        displayName={participant.displayName}
        isHost={participant.isHost}
        accentColor={participant.accentColor}
        isPaused={participant.isPaused}
        connectionStatus={participant.connectionStatus}
      />
    </group>
  );
});

export const RemotePlayerRenderer: React.FC = () => {
  const fight = useCombatNetwork(s => s.snapshot);
  const mode = useMultiplayerStore((s) => s.mode);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const participants = useMultiplayerStore((s) => s.participants);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

  if (mode !== 'multiplayer') return null;

  const useGltfAvatar = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb;
  const remotes = participants.filter((p) => p.playerId !== localPlayerId &&
    !(fight && fight.phase !== 'invited' && fight.fighters.some(f => f.id === p.playerId)));

  return (
    <group name="multiplayer-remote-players">
      {remotes.map((participant) => (
        <RemoteFriendEntity
          key={participant.playerId}
          participant={participant}
          useGltfAvatar={useGltfAvatar}
        />
      ))}
    </group>
  );
};
