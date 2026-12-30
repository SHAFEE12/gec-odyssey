import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { audioManager } from '../audio/audioManager';
import {
  computeCharacterPose,
  computeStrideCadence,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import {
  applyConversationPoseEnhancements,
  ConversationActPlan,
  createGazeTracker,
  getCharacterTimeOffset,
  resolveConversationActPlan,
} from '../character/conversationAnimator';
import { CharacterAnimationState } from '../character/characterTypes';
import { createDefaultFacialInput, FacialDriverInput } from '../character/facialAnimationDriver';
import { createSocialAnimationPlayer } from '../character/socialAnimationPlayer';
import {
  BENCH_GEOMETRY,
  computeScaledSitPose,
  POND_BENCH_POS,
} from '../world/benchAnchors';
import { getStoryCharacter } from './characterRegistry';
import { liveCinematicCamera } from './cinematicRuntime';
import { useStoryStore } from './storyStore';
import { CinematicActorPlacement, EmotionState, LocalizedText, resolveLocalizedText, StoryCharacterId } from './storyTypes';

interface CinematicActorProps {
  placement: CinematicActorPlacement;
  override?: {
    position?: [number, number, number];
    yaw?: number;
    pose?: CharacterAnimationState;
    emotion?: EmotionState;
    socialClip?: string | null;
  };
  isSpeaking: boolean;
  hasVoiceAudio: boolean;
  shotId: string;
  shotElapsedSec: number;
  shotSubtitleText?: string;
  shotEmotion?: EmotionState;
  lookAtPos: [number, number, number] | null;
  paused: boolean;
}

/**
 * Prevents the cinematic camera from clipping into ground, the pond bench,
 * or brick yard structures while preserving framing direction.
 */
function clampCinematicCameraObstacles(camPos: THREE.Vector3): void {
  if (camPos.y < 0.55) camPos.y = 0.55;

  // Pond bench obstacle clearance (campusLayout BENCH_POSITIONS[5])
  const dxB = camPos.x - POND_BENCH_POS[0];
  const dzB = camPos.z - POND_BENCH_POS[2];
  if (Math.abs(dxB) < 1.35 && Math.abs(dzB) < 0.85 && camPos.y < 1.35) {
    camPos.z = POND_BENCH_POS[2] + (dzB >= 0 ? 0.92 : -0.92);
  }

  // Kiln yard walls clearance ([292.5, 22.5] kiln & [305.5, 21.5] shed wall)
  const dxKiln = camPos.x - 292.5;
  const dzKiln = camPos.z - 22.5;
  if (Math.abs(dxKiln) < 2.8 && Math.abs(dzKiln) < 2.8 && camPos.y < 4.5) {
    camPos.x = 292.5 + (dxKiln >= 0 ? 2.9 : -2.9);
  }
  const dxWall = camPos.x - 305.5;
  const dzWall = camPos.z - 21.5;
  if (Math.abs(dxWall) < 3.8 && Math.abs(dzWall) < 0.9 && camPos.y < 3.2) {
    camPos.z = 21.5 + (dzWall >= 0 ? 1.0 : -1.0);
  }
}

const CinematicActor: React.FC<CinematicActorProps> = ({
  placement,
  override,
  isSpeaking,
  hasVoiceAudio,
  shotId,
  shotElapsedSec,
  shotSubtitleText,
  shotEmotion,
  lookAtPos,
  paused,
}) => {
  const charDef = useMemo(() => getStoryCharacter(placement.characterId), [placement.characterId]);
  const seedOffset = useMemo(() => getCharacterTimeOffset(placement.characterId), [placement.characterId]);
  const groupRef = useRef<THREE.Group>(null);
  const poseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const sitBlendPoseRef = useRef(createNeutralPose());
  const standBlendPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const actPlanRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: seedOffset,
    nodAmount: 0,
    isListening: false,
  });
  const playSocial = useMemo(createSocialAnimationPlayer, []);
  const trackGaze = useMemo(createGazeTracker, []);
  const lookAtVecRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const hasLookAtRef = useRef(false);
  const posRef = useRef(new THREE.Vector3(...placement.position));
  const yawRef = useRef(placement.yaw);
  const targetYawRef = useRef(placement.yaw);
  const walkCycleRef = useRef(0);
  const walkElapsedRef = useRef(0);
  const idleTimeRef = useRef(seedOffset);
  const lastPoseKindRef = useRef<CharacterAnimationState>(placement.pose ?? 'idle');
  const sitTransRef = useRef<{
    active: boolean;
    fromSit: boolean;
    elapsed: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
  }>({
    active: false,
    fromSit: false,
    elapsed: 0,
    duration: 1.05,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
  });

  useEffect(() => {
    const nextPose = override?.pose ?? placement.pose ?? 'idle';
    const wasSit = lastPoseKindRef.current === 'sit';
    const nowSit = nextPose === 'sit';
    lastPoseKindRef.current = nextPose;

    if (override?.position) {
      const targetPos = new THREE.Vector3(...override.position);
      if (wasSit !== nowSit) {
        sitTransRef.current.active = true;
        sitTransRef.current.fromSit = wasSit;
        sitTransRef.current.elapsed = 0;
        sitTransRef.current.duration = 1.05;
        sitTransRef.current.fromPos.copy(posRef.current);
        sitTransRef.current.toPos.copy(targetPos);
      } else if (!sitTransRef.current.active && nextPose !== 'walk') {
        posRef.current.copy(targetPos);
      }
    }
    if (override?.yaw !== undefined) {
      targetYawRef.current = override.yaw;
    } else {
      targetYawRef.current = placement.yaw;
    }
  }, [shotId, override?.position, override?.yaw, override?.pose, placement.pose, placement.yaw]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!groupRef.current) return;

    let animState: CharacterAnimationState = override?.pose ?? placement.pose ?? 'idle';

    // Handle smooth weight-transfer sit-to-stand / stand-to-sit transitions
    const trans = sitTransRef.current;
    if (!paused && trans.active) {
      trans.elapsed += dt;
      const u = Math.min(1, trans.elapsed / trans.duration);
      const smoothU = u * u * (3 - 2 * u);
      posRef.current.lerpVectors(trans.fromPos, trans.toPos, smoothU);
      if (u >= 1) {
        trans.active = false;
        posRef.current.copy(trans.toPos);
      }
    } else if (!paused && (placement.walkTo || animState === 'walk')) {
      const walkTarget = override?.position ?? placement.walkTo?.position;
      if (walkTarget) {
        const tx = walkTarget[0];
        const ty = walkTarget[1];
        const tz = walkTarget[2];
        const dx = tx - posRef.current.x;
        const dz = tz - posRef.current.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.14) {
          const spd = placement.walkTo?.speedMs ?? 1.85;
          const step = Math.min(dist, spd * dt);
          posRef.current.x += (dx / dist) * step;
          posRef.current.z += (dz / dist) * step;
          posRef.current.y = THREE.MathUtils.lerp(posRef.current.y, ty, Math.min(1, 6 * dt));
          targetYawRef.current = Math.atan2(dx, dz);
          yawRef.current = targetYawRef.current;
          animState = 'walk';
        } else {
          animState = 'idle';
        }
      }
    }

    // Smoothly turn body yaw (avoids instant snapping when speaker or look target shifts)
    if (!paused) {
      const yDiff = Math.atan2(
        Math.sin(targetYawRef.current - yawRef.current),
        Math.cos(targetYawRef.current - yawRef.current)
      );
      yawRef.current += yDiff * (1 - Math.exp(-5.5 * dt));
    }

    groupRef.current.position.copy(posRef.current);
    groupRef.current.rotation.y = yawRef.current;

    const activeEmotion: EmotionState =
      override?.emotion ?? (isSpeaking ? shotEmotion : undefined) ?? placement.emotion ?? 'neutral';

    if (lookAtPos) {
      const lookY = animState === 'sit' ? lookAtPos[1] + 1.42 : lookAtPos[1] + 1.56;
      lookAtVecRef.current.set(lookAtPos[0], lookY, lookAtPos[2]);
      hasLookAtRef.current = true;
      facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
    } else {
      hasLookAtRef.current = false;
      facialStateRef.current.lookAtWorldPos = null;
    }

    if (!paused) {
      if (animState === 'walk' && !trans.active) {
        walkElapsedRef.current += dt;
      } else {
        walkElapsedRef.current = 0;
      }
    }

    const plan = resolveConversationActPlan({
      characterId: placement.characterId,
      gender: charDef.appearance.gender,
      isSeated: animState === 'sit',
      isSpeaking,
      isWalking: animState === 'walk',
      walkElapsedSec: walkElapsedRef.current,
      isTransitioningSitStand: trans.active,
      emotion: activeEmotion,
      explicitClip: override?.socialClip,
      lineElapsedSec: shotElapsedSec,
      lineText: shotSubtitleText,
      idleTimeSec: idleTimeRef.current,
    });
    actPlanRef.current = plan;

    if (!paused) {
      idleTimeRef.current += dt;
      if (trans.active) {
        const u = Math.min(1, trans.elapsed / trans.duration);
        const standWeight = trans.fromSit ? u * u * (3 - 2 * u) : 1 - u * u * (3 - 2 * u);
        computeScaledSitPose(
          charDef.scale,
          BENCH_GEOMETRY.seatTopY,
          posRef.current.y,
          idleTimeRef.current,
          sitBlendPoseRef.current,
          { gender: charDef.appearance.gender }
        );
        computeCharacterPose('idle', idleTimeRef.current, standBlendPoseRef.current);
        const leanWeight = Math.sin(u * Math.PI);
        targetPoseRef.current = sitBlendPoseRef.current;
        lerpCharacterPose(targetPoseRef.current, standBlendPoseRef.current, standWeight);
        targetPoseRef.current.torsoPitch += leanWeight * 0.24;
        targetPoseRef.current.leftArmX -= leanWeight * 0.14;
        targetPoseRef.current.rightArmX -= leanWeight * 0.14;
      } else if (animState === 'walk') {
        walkCycleRef.current += dt * computeStrideCadence('walk', 1.85);
        computeCharacterPose('walk', walkCycleRef.current, targetPoseRef.current);
      } else if (animState === 'sit') {
        computeScaledSitPose(
          charDef.scale,
          BENCH_GEOMETRY.seatTopY,
          posRef.current.y,
          idleTimeRef.current,
          targetPoseRef.current,
          { gender: charDef.appearance.gender }
        );
        applyConversationPoseEnhancements(
          targetPoseRef.current,
          plan,
          idleTimeRef.current,
          seedOffset,
          activeEmotion
        );
      } else {
        computeCharacterPose(animState, idleTimeRef.current, targetPoseRef.current);
        applyConversationPoseEnhancements(
          targetPoseRef.current,
          plan,
          idleTimeRef.current,
          seedOffset,
          activeEmotion
        );
      }
      lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-12 * dt));
    }

    facialStateRef.current.emotion = activeEmotion;
    facialStateRef.current.isSpeaking = !paused && isSpeaking && hasVoiceAudio;
  });

  if (!charDef.modelUrl) return null;

  const currentPoseState = override?.pose ?? placement.pose ?? 'idle';

  return (
    <group ref={groupRef} position={placement.position} rotation={[0, placement.yaw, 0]}>
      <AvatarGltfView
        url={charDef.modelUrl}
        poseRef={poseRef}
        scale={charDef.scale}
        fallback={null}
        animationLod={false}
        facialStateRef={facialStateRef}
        seatedBenchTopY={
          currentPoseState === 'sit' && charDef.appearance.gender === 'female'
            ? BENCH_GEOMETRY.seatTopY
            : null
        }
        afterPose={(root, dt) => {
          const plan = actPlanRef.current;
          playSocial(root, paused ? null : plan.clipName, paused ? 0 : dt, {
            mask: plan.mask,
            maxWeight: plan.maxWeight,
            playbackRate: plan.playbackRate,
            timeOffsetSec: plan.timeOffsetSec,
            loop: plan.loop,
            headWeightScale: hasLookAtRef.current
              ? currentPoseState === 'sit'
                ? 0.16
                : 0.38
              : 1.0,
          });
          const gazeRes = trackGaze(
            root,
            hasLookAtRef.current ? lookAtVecRef.current : null,
            paused ? 0 : dt,
            {
              seated: currentPoseState === 'sit',
              relaxFingersWeight: 1 - plan.maxWeight,
            }
          );
          if (!paused && gazeRes.recommendedBodyTurnRad !== 0) {
            targetYawRef.current = yawRef.current + gazeRes.recommendedBodyTurnRad * 0.45;
          }
        }}
      />
    </group>
  );
};

export const CinematicDirector: React.FC = () => {
  const { size } = useThree();
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const currentChapterId = useStoryStore((s) => s.currentChapterId);
  const locale = useStoryStore((s) => s.locale);
  const stepCinematic = useStoryStore((s) => s.stepCinematic);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);

  const chapter = useMemo(() => getCurrentChapter(), [currentChapterId, getCurrentChapter]);
  const seq = activeCinematic && chapter ? chapter.cinematics[activeCinematic.sequenceId] : undefined;
  const activeShot = seq && activeCinematic ? seq.shots[activeCinematic.shotIndex] : undefined;
  const lastShotIdRef = useRef<string | null>(null);
  const camVecScratch = useRef(new THREE.Vector3());
  const tgtVecScratch = useRef(new THREE.Vector3());
  const dirVecScratch = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!activeShot) {
      lastShotIdRef.current = null;
      return;
    }
    if (lastShotIdRef.current !== activeShot.id) {
      lastShotIdRef.current = activeShot.id;
      liveCinematicCamera.cut = true;
      if (activeShot.voiceAssetId) {
        void audioManager.playVoiceOver(activeShot.voiceAssetId);
      }
    }
  }, [activeShot]);

  useEffect(() => {
    if (!seq) {
      liveCinematicCamera.active = false;
    }
    return () => {
      liveCinematicCamera.active = false;
    };
  }, [seq]);

  useFrame((_, delta) => {
    const cin = useStoryStore.getState().activeCinematic;
    if (!cin || !seq) {
      liveCinematicCamera.active = false;
      return;
    }

    const dt = Math.min(delta, 0.05);
    if (!cin.paused) {
      stepCinematic(dt);
    }

    const latest = useStoryStore.getState().activeCinematic;
    if (!latest) {
      liveCinematicCamera.active = false;
      return;
    }

    const shot = seq.shots[latest.shotIndex];
    if (!shot) {
      liveCinematicCamera.active = false;
      return;
    }

    const t = Math.min(1, latest.elapsedInShotSec / Math.max(0.1, shot.durationSec));
    const endPos = shot.endCameraPos ?? shot.cameraPos;
    const endTarget = shot.endCameraTarget ?? shot.cameraTarget;

    const cam = camVecScratch.current.set(
      THREE.MathUtils.lerp(shot.cameraPos[0], endPos[0], t),
      THREE.MathUtils.lerp(shot.cameraPos[1], endPos[1], t),
      THREE.MathUtils.lerp(shot.cameraPos[2], endPos[2], t)
    );
    const tgt = tgtVecScratch.current.set(
      THREE.MathUtils.lerp(shot.cameraTarget[0], endTarget[0], t),
      THREE.MathUtils.lerp(shot.cameraTarget[1], endTarget[1], t),
      THREE.MathUtils.lerp(shot.cameraTarget[2], endTarget[2], t)
    );
    const fov = shot.fov ?? 48;

    if (shot.framing !== 'establishing') {
      const vpH = Math.max(360, size.height);
      const barPx = Math.min(88, Math.max(54, vpH * 0.09));
      const safeHalfRatio = Math.max(0.54, (vpH - barPx * 2) / vpH);

      const primaryId = shot.speakerId ?? seq.actors[0]?.characterId;
      const primaryPlacement = seq.actors.find((a) => a.characterId === primaryId);
      if (primaryPlacement) {
        const ov = shot.actorOverrides?.[primaryPlacement.characterId];
        const pos = ov?.position ?? primaryPlacement.position;
        const pose = ov?.pose ?? primaryPlacement.pose ?? 'idle';
        const charScale = getStoryCharacter(primaryPlacement.characterId).scale;
        const isSit = pose === 'sit';
        const crownY = pos[1] + (isSit ? 1.5 : 1.8) * charScale;
        const minTargetY = crownY - 0.36;
        if (tgt.y < minTargetY && shot.framing === 'close_up') {
          tgt.y = minTargetY;
        }
        const halfTan = Math.tan(THREE.MathUtils.degToRad(fov * 0.5)) * safeHalfRatio;
        const headroomY = crownY + 0.16 - tgt.y;
        const requiredDist = headroomY > 0 ? headroomY / Math.max(0.15, halfTan) : 0;
        const currentDist = cam.distanceTo(tgt);
        if (requiredDist > currentDist && currentDist > 0.2) {
          dirVecScratch.current.copy(cam).sub(tgt).normalize();
          cam.copy(tgt).addScaledVector(dirVecScratch.current, requiredDist);
        }
      }
    }

    clampCinematicCameraObstacles(cam);

    liveCinematicCamera.active = true;
    liveCinematicCamera.pos[0] = cam.x;
    liveCinematicCamera.pos[1] = cam.y;
    liveCinematicCamera.pos[2] = cam.z;
    liveCinematicCamera.target[0] = tgt.x;
    liveCinematicCamera.target[1] = tgt.y;
    liveCinematicCamera.target[2] = tgt.z;
    liveCinematicCamera.fov = fov;
  });

  if (!activeCinematic || !seq) return null;

  const actorPosById = new Map<StoryCharacterId, [number, number, number]>();
  for (const actor of seq.actors) {
    const ov = activeShot?.actorOverrides?.[actor.characterId];
    actorPosById.set(actor.characterId, ov?.position ?? actor.position);
  }
  const speakerId = activeShot?.speakerId;
  const speakerPos = speakerId ? actorPosById.get(speakerId) ?? null : null;
  const protagonistPos = actorPosById.get('char_protagonist') ?? null;
  const sanaPos = actorPosById.get('char_sana') ?? null;
  const explicitLookAtPos = activeShot?.lookAtId ? actorPosById.get(activeShot.lookAtId) ?? null : null;
  const subText = activeShot?.subtitle ? resolveLocalizedText(activeShot.subtitle as LocalizedText, locale) : '';

  return (
    <group name="story-cinematic-actors">
      {seq.actors.map((actor) => {
        const isSpeaker = Boolean(speakerId && actor.characterId === speakerId);
        let lookAtPos: [number, number, number] | null = null;
        if (activeShot?.lookAtId && actor.characterId === speakerId && explicitLookAtPos) {
          lookAtPos = explicitLookAtPos;
        } else if (activeShot?.lookAtId && actor.characterId !== activeShot.lookAtId && explicitLookAtPos && !isSpeaker) {
          // Listeners look toward either the active speaker OR the arriving focus character (e.g. Riya entering pond)
          lookAtPos = speakerPos ?? explicitLookAtPos;
        } else if (isSpeaker) {
          lookAtPos = explicitLookAtPos ?? (actor.characterId === 'char_protagonist' ? sanaPos : protagonistPos);
        } else {
          lookAtPos = speakerPos ?? explicitLookAtPos;
        }
        return (
          <CinematicActor
            key={`${seq.id}_${actor.characterId}`}
            placement={actor}
            override={activeShot?.actorOverrides?.[actor.characterId]}
            isSpeaking={isSpeaker && Boolean(activeShot?.subtitle)}
            hasVoiceAudio={false}
            shotId={activeShot?.id ?? ''}
            shotElapsedSec={activeCinematic.elapsedInShotSec}
            shotSubtitleText={subText}
            shotEmotion={activeShot?.emotion}
            lookAtPos={lookAtPos}
            paused={activeCinematic.paused}
          />
        );
      })}
    </group>
  );
};
