import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { audioManager } from '../audio/audioManager';
import { assetManager } from '../assets/assetManager';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { computeCharacterPose, computeStrideCadence, createNeutralPose, lerpCharacterPose } from '../character/characterAnimator';
import {
  applyConversationPoseEnhancements,
  ConversationActPlan,
  createGazeTracker,
  getCharacterTimeOffset,
  resolveConversationActPlan,
  resolveWalkClipPlan,
} from '../character/conversationAnimator';
import { createDefaultFacialInput, FacialDriverInput } from '../character/facialAnimationDriver';
import { createSocialAnimationPlayer } from '../character/socialAnimationPlayer';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { CHAPTER_ONE_KILN_YARD } from './chapterOneData';
import { getStoryCharacter } from './characterRegistry';
import { liveInteractiveConversation } from './cinematicRuntime';
import { useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { findSafeCompanionSpawn } from '../companion/sanaNavigation';
import { SanaCompanionController } from '../companion/SanaCompanionController';
import { StoryCombatController } from './StoryCombatController';
import { CinematicDirector } from './CinematicDirector';
import { useStoryStore } from './storyStore';
import { EmotionState, resolveLocalizedText, StoryCharacterId } from './storyTypes';

export interface StoryWorldInteractable {
  id: string;
  title: string;
  prompt: string;
  description: string;
  kind: 'clue' | 'story_npc' | 'story_aftermath';
  targetId: string;
}

export const liveStoryInteractable: { current: StoryWorldInteractable | null } = {
  current: null,
};

export function triggerStoryInteractable(item: StoryWorldInteractable): void {
  const store = useStoryStore.getState();
  const locale = store.locale;
  audioManager.playInteract();

  if (item.kind === 'clue') {
    store.discoverClue(item.targetId);
    if (item.targetId === 'clue_sana_id') {
      store.completeObjective('obj_ch1_inspect_id');
    } else if (item.targetId === 'clue_sana_phone') {
      store.completeObjective('obj_ch1_inspect_phone');
      store.startDialogue('dlg_s05_phone_clue', 'world');
    }
    const chapter = store.getCurrentChapter();
    const clue = chapter?.clues.find((c) => c.id === item.targetId);
    if (clue) {
      useGameStore
        .getState()
        .showInteractionToast(
          resolveLocalizedText(clue.title, locale),
          resolveLocalizedText(clue.summary, locale)
        );
    }
    return;
  }

  if (item.kind === 'story_npc') {
    if (useGameStore.getState().playerMode !== 'ON_FOOT') {
      useGameStore
        .getState()
        .showInteractionToast(
          locale === 'hi' ? 'वाहन से उतरें' : 'Step Off Vehicle',
          locale === 'hi'
            ? 'बात करने के लिए पहले [E] से वाहन से उतरें।'
            : 'Dismount your vehicle before approaching them.'
        );
      return;
    }
    store.startDialogue('dlg_s05_associates', 'world');
    return;
  }

  if (item.kind === 'story_aftermath') {
    store.startDialogue('dlg_s09_rescue', 'world');
  }
}

const StoryYardNpc: React.FC<{
  characterId: StoryCharacterId;
  modelUrl: string;
  scale: number;
  position: [number, number, number];
  yaw: number;
  baseEmotion?: EmotionState;
  speakingDialogueId?: string | null;
}> = ({ characterId, modelUrl, scale, position, yaw, baseEmotion = 'guarded', speakingDialogueId }) => {
  const groupRef = useRef<THREE.Group>(null);
  const currentYawRef = useRef(yaw);
  const seedOffset = useMemo(() => getCharacterTimeOffset(characterId), [characterId]);
  const poseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const lookAtVecRef = useRef(new THREE.Vector3());
  const hasLookRef = useRef(false);
  const idleTimeRef = useRef(seedOffset);
  const playSocial = useMemo(createSocialAnimationPlayer, []);
  const trackGaze = useMemo(createGazeTracker, []);
  const planRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: seedOffset,
    nodAmount: 0,
    isListening: true,
  });

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    idleTimeRef.current += dt;
    const worldX = CHAPTER_ONE_KILN_YARD.x + position[0];
    const worldZ = CHAPTER_ONE_KILN_YARD.z + position[2];
    const dist = Math.hypot(livePlayerTransform.x - worldX, livePlayerTransform.z - worldZ);

    const view = useStoryStore.getState().getCurrentDialogueView();
    const isSpeakingHere = Boolean(
      speakingDialogueId && view && view.treeId === speakingDialogueId && view.speakerId === characterId
    );
    const activeEmotion: EmotionState = isSpeakingHere ? view!.emotion : baseEmotion;

    if (dist < 16 || isSpeakingHere) {
      lookAtVecRef.current.set(livePlayerTransform.x, livePlayerTransform.y + 1.5, livePlayerTransform.z);
      hasLookRef.current = true;
      facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
      facialStateRef.current.emotion = activeEmotion;
    } else {
      hasLookRef.current = false;
      facialStateRef.current.lookAtWorldPos = null;
      facialStateRef.current.emotion = 'neutral';
    }

    const lineElapsedSec =
      view?.lineStartedAtMs !== undefined ? Math.max(0, (Date.now() - view.lineStartedAtMs) / 1000) : 0;
    const plan = resolveConversationActPlan({
      characterId,
      isSeated: false,
      isSpeaking: isSpeakingHere,
      isWalking: false,
      isTransitioningSitStand: false,
      emotion: activeEmotion,
      lineElapsedSec,
      lineText: view?.text,
      idleTimeSec: idleTimeRef.current,
    });
    planRef.current = plan;

    computeCharacterPose('idle', idleTimeRef.current, targetPoseRef.current);
    applyConversationPoseEnhancements(
      targetPoseRef.current,
      plan,
      idleTimeRef.current,
      seedOffset,
      activeEmotion
    );
    lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-10 * dt));

    if (groupRef.current) {
      groupRef.current.rotation.y = currentYawRef.current;
    }
  });

  return (
    <group ref={groupRef} position={position} rotation={[0, yaw, 0]}>
      <AvatarGltfView
        url={modelUrl}
        poseRef={poseRef}
        scale={scale}
        fallback={null}
        animationLod
        facialStateRef={facialStateRef}
        afterPose={(root, dt) => {
          const plan = planRef.current;
          playSocial(root, plan.clipName, dt, {
            mask: plan.mask,
            maxWeight: plan.maxWeight,
            playbackRate: plan.playbackRate,
            timeOffsetSec: plan.timeOffsetSec,
          });
          const g = trackGaze(root, hasLookRef.current ? lookAtVecRef.current : null, dt, {
            seated: false,
            relaxFingersWeight: 1 - plan.maxWeight,
          });
          if (g.recommendedBodyTurnRad !== 0) {
            currentYawRef.current += g.recommendedBodyTurnRad * Math.min(1, 2.8 * dt);
          }
        }}
      />
    </group>
  );
};

const COURTYARD_CAST_CONFIG: Record<
  'char_vikram' | 'char_sana' | 'char_riya',
  { pos: [number, number, number]; yaw: number; defaultEmotion: EmotionState }
> = {
  char_vikram: { pos: [300, 0.04, 21.2], yaw: 0, defaultEmotion: 'guarded' },
  char_sana: { pos: [301.8, 0.04, 19.6], yaw: -0.25, defaultEmotion: 'tense' },
  char_riya: { pos: [298.4, 0.04, 22.8], yaw: 0.45, defaultEmotion: 'guarded' },
};

const CourtyardInteractiveActor: React.FC<{
  characterId: 'char_vikram' | 'char_sana' | 'char_riya';
  modelUrl: string;
  scale: number;
}> = ({ characterId, modelUrl, scale }) => {
  const cfg = COURTYARD_CAST_CONFIG[characterId];
  const groupRef = useRef<THREE.Group>(null);
  const currentYawRef = useRef(cfg.yaw);
  const targetYawRef = useRef(cfg.yaw);
  const seedOffset = useMemo(() => getCharacterTimeOffset(characterId), [characterId]);
  const poseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const lookAtVecRef = useRef(new THREE.Vector3());
  const hasLookRef = useRef(false);
  const idleTimeRef = useRef(seedOffset);
  const playSocial = useMemo(createSocialAnimationPlayer, []);
  const trackGaze = useMemo(createGazeTracker, []);
  const planRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: seedOffset,
    nodAmount: 0,
    isListening: true,
  });

  useEffect(() => {
    liveInteractiveConversation.actorPositions[characterId] = [...cfg.pos];
    return () => {
      delete liveInteractiveConversation.actorPositions[characterId];
    };
  }, [characterId, cfg.pos]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    idleTimeRef.current += dt;
    const view = useStoryStore.getState().getCurrentDialogueView();
    const isInteractive = view?.source === 'interactive';
    const isSpeaker = Boolean(isInteractive && view?.speakerId === characterId);

    // Sana & Vikram react visibly to Saleem walking around them and to current speaker
    const playerTargetPos: [number, number, number] = [
      livePlayerTransform.x,
      livePlayerTransform.y + 0.5,
      livePlayerTransform.z,
    ];
    let lookWorld: [number, number, number] = playerTargetPos;
    if (isInteractive && !liveInteractiveConversation.pausedOutOfRange && view) {
      if (isSpeaker) {
        if (characterId === 'char_sana' && view.lineId === 'c7_4') {
          lookWorld = playerTargetPos;
        } else {
          lookWorld = playerTargetPos;
        }
      } else if (view.speakerId !== characterId) {
        if (view.speakerId === 'char_protagonist') {
          lookWorld = playerTargetPos;
        } else {
          const sp = liveInteractiveConversation.actorPositions[view.speakerId];
          if (sp) lookWorld = sp;
        }
      }
    }

    const activeEmotion: EmotionState = isSpeaker
      ? view!.emotion
      : characterId === 'char_sana' && liveInteractiveConversation.riyaEntered
        ? 'angry'
        : cfg.defaultEmotion;

    const dxP = lookWorld[0] - cfg.pos[0];
    const dzP = lookWorld[2] - cfg.pos[2];
    if (dxP * dxP + dzP * dzP > 0.25) {
      // Smoothly orient torso toward whoever is speaking or toward Saleem when close
      const distPlayer = Math.hypot(livePlayerTransform.x - cfg.pos[0], livePlayerTransform.z - cfg.pos[2]);
      if (distPlayer < 14 || isSpeaker) {
        targetYawRef.current = Math.atan2(dxP, dzP);
      }
    }

    const yDiff = Math.atan2(
      Math.sin(targetYawRef.current - currentYawRef.current),
      Math.cos(targetYawRef.current - currentYawRef.current)
    );
    currentYawRef.current += yDiff * (1 - Math.exp(-3.4 * dt));

    if (groupRef.current) {
      groupRef.current.rotation.y = currentYawRef.current;
    }

    lookAtVecRef.current.set(lookWorld[0], lookWorld[1] + 1.54, lookWorld[2]);
    hasLookRef.current = true;
    facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
    facialStateRef.current.emotion = activeEmotion;
    facialStateRef.current.isSpeaking = false;

    const lineElapsedSec =
      view?.lineStartedAtMs !== undefined ? Math.max(0, (Date.now() - view.lineStartedAtMs) / 1000) : 0;

    // Preserve natural cold/laugh contrast for Riya's reveal line
    const explicitClip =
      isSpeaker && characterId === 'char_riya' && view?.lineId === 'c7_1'
        ? 'social_laughing'
        : undefined;

    const plan = resolveConversationActPlan({
      characterId,
      isSeated: false,
      isSpeaking: isSpeaker && !liveInteractiveConversation.pausedOutOfRange,
      isWalking: false,
      isTransitioningSitStand: false,
      emotion: activeEmotion,
      explicitClip,
      lineElapsedSec,
      lineText: view?.text,
      idleTimeSec: idleTimeRef.current,
    });
    planRef.current = plan;

    computeCharacterPose('idle', idleTimeRef.current, targetPoseRef.current);
    applyConversationPoseEnhancements(
      targetPoseRef.current,
      plan,
      idleTimeRef.current,
      seedOffset,
      activeEmotion
    );
    lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-10 * dt));
  });

  return (
    <group ref={groupRef} position={cfg.pos} rotation={[0, cfg.yaw, 0]}>
      <AvatarGltfView
        url={modelUrl}
        poseRef={poseRef}
        scale={scale}
        fallback={null}
        animationLod={false}
        facialStateRef={facialStateRef}
        afterPose={(root, dt) => {
          const plan = planRef.current;
          playSocial(root, plan.clipName, dt, {
            mask: plan.mask,
            maxWeight: plan.maxWeight,
            playbackRate: plan.playbackRate,
            timeOffsetSec: plan.timeOffsetSec,
          });
          trackGaze(root, hasLookRef.current ? lookAtVecRef.current : null, dt, {
            seated: false,
            relaxFingersWeight: 1 - plan.maxWeight,
          });
        }}
      />
    </group>
  );
};

const SanaFollowerNpc: React.FC<{
  modelUrl: string;
  scale: number;
  following: boolean;
}> = ({ modelUrl, scale, following }) => {
  const groupRef = useRef<THREE.Group>(null);
  const posRef = useRef(new THREE.Vector3(309, 0.04, 22));
  const yawRef = useRef(-0.7);
  const poseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const lookAtVecRef = useRef(new THREE.Vector3());
  const hasLookRef = useRef(false);
  const walkCycleRef = useRef(0);
  const walkElapsedRef = useRef(0);
  const playSocial = useMemo(createSocialAnimationPlayer, []);
  const trackGaze = useMemo(createGazeTracker, []);
  const walkPlanRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: 0,
    nodAmount: 0,
    isListening: false,
  });

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!groupRef.current) return;

    const dx = livePlayerTransform.x - posRef.current.x;
    const dz = livePlayerTransform.z - posRef.current.z;
    const dist = Math.hypot(dx, dz);

    if (following && dist > 1.35) {
      const speed = dist > 4.2 ? 3.5 : 2.3;
      const step = Math.min(dist - 1.05, speed * dt);
      posRef.current.x += (dx / dist) * step;
      posRef.current.z += (dz / dist) * step;
      yawRef.current = Math.atan2(dx, dz);
      walkCycleRef.current += dt * computeStrideCadence('walk', speed);
      walkElapsedRef.current += dt;
      walkPlanRef.current = resolveWalkClipPlan('female', walkElapsedRef.current, 0);
      computeCharacterPose('walk', walkCycleRef.current, targetPoseRef.current);
    } else {
      if (dist > 0.4) {
        yawRef.current = Math.atan2(dx, dz);
      }
      walkElapsedRef.current = 0;
      walkPlanRef.current.clipName = null;
      walkPlanRef.current.maxWeight = 0;
      computeCharacterPose('idle', clock.elapsedTime, targetPoseRef.current);
    }

    lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-12 * dt));
    groupRef.current.position.copy(posRef.current);
    groupRef.current.rotation.y = yawRef.current;

    if (dist < 14) {
      lookAtVecRef.current.set(livePlayerTransform.x, livePlayerTransform.y + 0.78, livePlayerTransform.z);
      hasLookRef.current = true;
      facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
      facialStateRef.current.emotion = following ? 'warm' : 'vulnerable';
    } else {
      hasLookRef.current = false;
      facialStateRef.current.lookAtWorldPos = null;
      facialStateRef.current.emotion = 'neutral';
    }
  });

  return (
    <group ref={groupRef} position={[309, 0.04, 22]} rotation={[0, -0.7, 0]}>
      <AvatarGltfView
        url={modelUrl}
        poseRef={poseRef}
        scale={scale}
        fallback={null}
        animationLod
        facialStateRef={facialStateRef}
        afterPose={(root, dt) => {
          const plan = walkPlanRef.current;
          playSocial(root, plan.clipName, dt, {
            mask: plan.mask,
            maxWeight: plan.maxWeight,
            playbackRate: plan.playbackRate,
            timeOffsetSec: plan.timeOffsetSec,
            loop: plan.loop,
          });
          trackGaze(root, hasLookRef.current ? lookAtVecRef.current : null, dt, {
            seated: false,
            relaxFingersWeight: 0,
          });
        }}
      />
    </group>
  );
};

export const StoryWorldRuntime: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const currentSceneId = useStoryStore((s) => s.currentSceneId);
  const storyMood = useStoryStore((s) => s.storyMood);
  const dialogueVolume = useStoryStore((s) => s.dialogueVolume);
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const storyCombat = useStoryStore((s) => s.storyCombat);
  const discoveredClues = useStoryStore((s) => s.discoveredClues);
  const rescuedSana = useStoryStore((s) => Boolean(s.flags.sana_following));
  const riyaEntered = useStoryStore((s) => Boolean(s.flags.riya_entered));
  const sanaPassengerVehicleId = useStoryStore((s) => s.sanaPassengerVehicleId);

  const [kilnNearby, setKilnNearby] = useState(false);
  const kilnNearbyRef = useRef(false);
  const pollTimerRef = useRef(0);
  const sceneCallTimerRef = useRef(0);
  const returnDriveTimerRef = useRef(0);

  const mudPbr = useMemo(() => assetManager.getPbrTextureSet('brown_mud', 5, 5, 2), []);
  const barkPbr = useMemo(() => assetManager.getPbrTextureSet('bark_brown_02', 2, 3, 2), []);
  const contactShadowTex = useMemo(() => assetManager.getContactShadowTexture(), []);

  const brickMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6e3d2d', roughness: 0.93 }),
    []
  );
  const sootMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#241f1c', roughness: 0.96 }),
    []
  );
  const dirtMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: mudPbr.map,
        normalMap: mudPbr.normalMap ?? undefined,
        color: '#6e5e4b',
        roughness: 0.96,
      }),
    [mudPbr]
  );
  const rustMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#5b3022', roughness: 0.68, metalness: 0.72 }),
    []
  );
  const tinMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#5a6065', roughness: 0.58, metalness: 0.64 }),
    []
  );
  const crateMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: barkPbr.map, color: '#6e553d', roughness: 0.9 }),
    [barkPbr]
  );

  useEffect(() => {
    return () => {
      brickMat.dispose();
      sootMat.dispose();
      dirtMat.dispose();
      rustMat.dispose();
      tinMat.dispose();
      crateMat.dispose();
      liveStoryInteractable.current = null;
      liveInteractiveConversation.active = false;
      liveInteractiveConversation.pausedOutOfRange = false;
    };
  }, [brickMat, sootMat, dirtMat, rustMat, tinMat, crateMat]);

  useEffect(() => {
    const resolvedMood = campaignMode === 'story' ? storyMood : 'normal';
    audioManager.setStoryMood(resolvedMood);
    if (resolvedMood === 'suspense' || resolvedMood === 'combat') {
      void audioManager.preloadCombatAudio();
    }
  }, [campaignMode, storyMood]);

  useEffect(() => {
    audioManager.setDialogueVolume(dialogueVolume);
  }, [dialogueVolume]);

  useFrame((_, delta) => {
    const store = useStoryStore.getState();
    const px = livePlayerTransform.x;
    const pz = livePlayerTransform.z;

    // Synchronize interactive conversation runtime every frame so camera framing,
    // speaker focus, and gesture timers remain 100% responsive with zero throttle lag.
    const dlgView =
      phase === 'playing' && store.campaignMode === 'story'
        ? store.getCurrentDialogueView()
        : null;
    if (
      dlgView &&
      dlgView.source === 'interactive' &&
      !store.activeCinematic &&
      store.storyCombat.status !== 'active'
    ) {
      const ac = dlgView.arenaCenter ?? [300, 0, 23];
      const ar = dlgView.arenaRadius ?? 13.5;
      const distArena = Math.hypot(px - ac[0], pz - ac[2]);
      const outOfRange = distArena > ar;
      if (outOfRange !== store.conversationOutOfRange) {
        store.setConversationOutOfRange(outOfRange);
      }

      liveInteractiveConversation.active = true;
      liveInteractiveConversation.pausedOutOfRange = outOfRange;
      liveInteractiveConversation.speakerId = dlgView.speakerId;
      liveInteractiveConversation.arenaCenter[0] = ac[0];
      liveInteractiveConversation.arenaCenter[1] = ac[1];
      liveInteractiveConversation.arenaCenter[2] = ac[2];
      liveInteractiveConversation.arenaRadius = ar;
      liveInteractiveConversation.emotion = dlgView.emotion;
      liveInteractiveConversation.lineId = dlgView.lineId ?? '';
      liveInteractiveConversation.lineText = dlgView.text;
      liveInteractiveConversation.lineElapsedSec =
        dlgView.lineStartedAtMs !== undefined
          ? Math.max(0, (Date.now() - dlgView.lineStartedAtMs) / 1000)
          : 0;
      liveInteractiveConversation.riyaEntered = Boolean(store.flags.riya_entered);

      const spActor = liveInteractiveConversation.actorPositions[dlgView.speakerId];
      if (spActor) {
        liveInteractiveConversation.speakerPos[0] = spActor[0];
        liveInteractiveConversation.speakerPos[1] = spActor[1];
        liveInteractiveConversation.speakerPos[2] = spActor[2];
      } else {
        const vk = liveInteractiveConversation.actorPositions.char_vikram ?? [300, 0.04, 21.2];
        liveInteractiveConversation.speakerPos[0] = vk[0];
        liveInteractiveConversation.speakerPos[1] = vk[1];
        liveInteractiveConversation.speakerPos[2] = vk[2];
      }
    } else {
      if (store.conversationOutOfRange) {
        store.setConversationOutOfRange(false);
      }
      liveInteractiveConversation.active = false;
      liveInteractiveConversation.pausedOutOfRange = false;
    }

    if (phase !== 'playing') return;
    const dt = Math.min(delta, 0.05);

    // Update proximity for lazy mounting of the fictional Brick Kiln Yard
    pollTimerRef.current += dt;
    if (pollTimerRef.current < 0.25) return;
    pollTimerRef.current = 0;
    const distKiln = Math.hypot(px - CHAPTER_ONE_KILN_YARD.x, pz - CHAPTER_ONE_KILN_YARD.z);
    const nearKiln = distKiln < (kilnNearbyRef.current ? 190 : 165);
    if (nearKiln !== kilnNearbyRef.current) {
      kilnNearbyRef.current = nearKiln;
      setKilnNearby(nearKiln);
    }

    // Safety net: if player is ON_FOOT in free_roam while Sana is still marked on a passenger seat,
    // cleanly step her off to a collision-checked position beside Saleem instead of vanishing.
    if (store.campaignMode === 'free_roam' && store.sanaPassengerVehicleId) {
      if (useGameStore.getState().playerMode === 'ON_FOOT') {
        const comp = useSanaCompanionStore.getState();
        const safePos = findSafeCompanionSpawn({
          anchorX: livePlayerTransform.x,
          anchorY: Math.max(0.04, livePlayerTransform.y - 0.8),
          anchorZ: livePlayerTransform.z,
          anchorYaw: livePlayerTransform.yaw,
          playerX: livePlayerTransform.x,
          playerZ: livePlayerTransform.z,
          sideDist: 1.65,
        });
        comp.dismountPassenger(safePos, livePlayerTransform.yaw);
      }
    }

    if (store.campaignMode !== 'story' || store.currentChapterId !== 'ch1_unknown_call') {
      liveStoryInteractable.current = null;
      return;
    }

    const chapter = store.getCurrentChapter();
    if (!chapter) return;

    const gameState = useGameStore.getState();
    const isBusyInModalOrActivity =
      gameState.isMapOpen ||
      Boolean(gameState.activeDialogue) ||
      (gameState.playerMode !== 'ON_FOOT' && gameState.playerMode !== 'DRIVING');

    // Scene 02: Campus Life -> queue first Unknown Call after natural exploration beat
    if (
      store.currentSceneId === 'ch1_s02_campus_life' &&
      !store.flags.triggered_unknown_call_1 &&
      !store.incomingCall &&
      !store.activeDialogue &&
      !store.activeCinematic &&
      !isBusyInModalOrActivity
    ) {
      sceneCallTimerRef.current += 0.25;
      if (sceneCallTimerRef.current >= 12.0) {
        sceneCallTimerRef.current = 0;
        store.applyEffects([
          { type: 'set_flag', key: 'triggered_unknown_call_1', value: true },
          { type: 'complete_objective', objectiveId: 'obj_ch1_campus_explore' },
          { type: 'advance_scene', sceneId: 'ch1_s03_unknown_call', saveCheckpoint: true },
        ]);
        store.triggerIncomingCall('call_unknown_1');
      }
    } else if (store.currentSceneId !== 'ch1_s02_campus_life') {
      sceneCallTimerRef.current = 0;
    }

    // Scene 04: Journey Beyond Campus -> record chosen vehicle & detect arrival at Old Brick Kiln Yard
    if (store.currentSceneId === 'ch1_s04_journey') {
      if (gameState.playerMode === 'DRIVING' && gameState.activeVehicleId) {
        if (store.selectedVehicleId !== gameState.activeVehicleId) {
          store.setSelectedVehicleId(gameState.activeVehicleId);
        }
        if (!store.completedObjectives.includes('obj_ch1_select_vehicle')) {
          store.completeObjective('obj_ch1_select_vehicle');
        }
      }

      if (distKiln <= CHAPTER_ONE_KILN_YARD.radius) {
        store.applyEffects([
          { type: 'complete_objective', objectiveId: 'obj_ch1_select_vehicle' },
          { type: 'complete_objective', objectiveId: 'obj_ch1_drive_kiln' },
          { type: 'advance_scene', sceneId: 'ch1_s05_arrival_investigation', saveCheckpoint: true },
        ]);
      }
    }

    // Scene 05: Arrival & Dismount
    if (store.currentSceneId === 'ch1_s05_arrival_investigation') {
      if (
        gameState.playerMode === 'ON_FOOT' &&
        distKiln <= CHAPTER_ONE_KILN_YARD.radius + 4 &&
        !store.completedObjectives.includes('obj_ch1_dismount')
      ) {
        store.completeObjective('obj_ch1_dismount');
      }
    }

    // Scene 06 & 07: Enter the courtyard -> establishing intro then interactive confrontation
    if (
      store.currentSceneId === 'ch1_s06_s07_courtyard' &&
      !store.flags.courtyard_reveal_done &&
      !store.activeCinematic &&
      !store.activeDialogue &&
      gameState.playerMode === 'ON_FOOT'
    ) {
      const distCourtyard = Math.hypot(px - 303, pz - 28);
      if (distCourtyard <= 6.5) {
        store.applyEffects([{ type: 'set_flag', key: 'courtyard_reveal_done', value: true }]);
        store.startCinematic('cin_s06_courtyard_intro');
      }
    }

    // Scene 09: Rescue Sana -> when rescued and player mounts any suitable 2-seat vehicle, Sana boards as passenger
    if (
      store.currentSceneId === 'ch1_s09_rescue' &&
      store.flags.sana_following &&
      gameState.playerMode === 'DRIVING' &&
      gameState.activeVehicleId
    ) {
      store.setSelectedVehicleId(gameState.activeVehicleId);
      store.setSanaPassengerVehicleId(gameState.activeVehicleId);
      store.applyEffects([
        { type: 'complete_objective', objectiveId: 'obj_ch1_rescue_sana' },
        { type: 'advance_scene', sceneId: 'ch1_s10_return_music', saveCheckpoint: true },
      ]);
    }

    // Scene 10 & 11: Return Journey -> music request at 6s, second unknown call at 60s of unpaused driving
    if (
      (store.currentSceneId === 'ch1_s10_return_music' ||
        store.currentSceneId === 'ch1_s11_second_call') &&
      !isBusyInModalOrActivity
    ) {
      if (gameState.playerMode === 'DRIVING' && gameState.activeVehicleId && !store.sanaPassengerVehicleId) {
        store.setSanaPassengerVehicleId(gameState.activeVehicleId);
      }

      if (gameState.playerMode === 'DRIVING' || store.flags.triggered_music_request) {
        returnDriveTimerRef.current += 0.25;
      }

      if (
        store.currentSceneId === 'ch1_s10_return_music' &&
        !store.flags.triggered_music_request &&
        !store.activeDialogue &&
        returnDriveTimerRef.current >= 6.0
      ) {
        store.applyEffects([{ type: 'set_flag', key: 'triggered_music_request', value: true }]);
        store.startDialogue('dlg_s10_music_request', 'hands_free');
      }

      if (store.flags.kalyani_player_open && !store.flags.opened_kalyani_player) {
        store.applyEffects([{ type: 'set_flag', key: 'opened_kalyani_player', value: true }]);
        store.setKalyaniPlayerOpen(true);
      }

      if (
        returnDriveTimerRef.current >= 60.0 &&
        !store.flags.triggered_second_call &&
        !store.incomingCall &&
        !store.activeDialogue
      ) {
        store.applyEffects([
          { type: 'set_flag', key: 'triggered_second_call', value: true },
          { type: 'advance_scene', sceneId: 'ch1_s11_second_call', saveCheckpoint: false },
        ]);
        store.triggerIncomingCall('call_unknown_2');
      }
    } else if (
      store.currentSceneId !== 'ch1_s10_return_music' &&
      store.currentSceneId !== 'ch1_s11_second_call'
    ) {
      returnDriveTimerRef.current = 0;
    }

    // Interactables (only when on foot & not in cinematic/dialogue/combat)
    if (
      store.activeCinematic ||
      store.activeDialogue ||
      store.storyCombat.status === 'active' ||
      gameState.playerMode !== 'ON_FOOT'
    ) {
      liveStoryInteractable.current = null;
      return;
    }

    if (store.currentSceneId === 'ch1_s05_arrival_investigation') {
      for (const clue of chapter.clues) {
        if (store.discoveredClues.includes(clue.id)) continue;
        const d = Math.hypot(px - clue.position[0], pz - clue.position[2]);
        if (d <= clue.radius) {
          liveStoryInteractable.current = {
            id: `story_clue_${clue.id}`,
            title: resolveLocalizedText(clue.title, store.locale),
            prompt:
              store.locale === 'hi'
                ? `जाँचें: ${resolveLocalizedText(clue.title, store.locale)}`
                : `Inspect ${resolveLocalizedText(clue.title, store.locale)}`,
            description: resolveLocalizedText(clue.summary, store.locale),
            kind: 'clue',
            targetId: clue.id,
          };
          return;
        }
      }

      if (!store.flags.associates_questioned) {
        const dAssoc = Math.hypot(px - 298, pz - 26);
        if (dAssoc <= 4.0) {
          liveStoryInteractable.current = {
            id: 'story_npc_associates',
            title: store.locale === 'hi' ? 'अज्ञात युवक' : 'Yard Associates',
            prompt: store.locale === 'hi' ? 'सना के बारे में पूछें' : 'Question the Associates',
            description:
              store.locale === 'hi'
                ? 'सना का फोन यहीं पड़ा मिला है'
                : 'Ask about Sana and her phone',
            kind: 'story_npc',
            targetId: 'char_assoc_1',
          };
          return;
        }
      }
    }

    if (
      store.currentSceneId === 'ch1_s09_rescue' &&
      !store.flags.sana_following &&
      Math.hypot(px - 309, pz - 22) <= 4.2
    ) {
      liveStoryInteractable.current = {
        id: 'story_sana_rescue',
        title: 'Sana',
        prompt: store.locale === 'hi' ? 'सना से बात करें' : 'Check on Sana',
        description:
          store.locale === 'hi'
            ? 'सना सुरक्षित है — साथ वापस चलें'
            : 'Make sure Sana is safe and leave the yard',
        kind: 'story_aftermath',
        targetId: 'char_sana',
      };
      return;
    }

    liveStoryInteractable.current = null;
  });

  const assoc1 = getStoryCharacter('char_assoc_1');
  const assoc2 = getStoryCharacter('char_assoc_2');
  const sana = getStoryCharacter('char_sana');
  const vikram = getStoryCharacter('char_vikram');
  const riya = getStoryCharacter('char_riya');
  const showEntranceAssociates =
    campaignMode === 'story' &&
    currentSceneId === 'ch1_s05_arrival_investigation' &&
    !activeCinematic &&
    storyCombat.status !== 'active';
  const showCourtyardCast =
    campaignMode === 'story' &&
    currentSceneId === 'ch1_s06_s07_courtyard' &&
    !activeCinematic &&
    storyCombat.status !== 'active';
  const showRescueSana =
    campaignMode === 'story' &&
    currentSceneId === 'ch1_s09_rescue' &&
    !sanaPassengerVehicleId &&
    !activeCinematic &&
    storyCombat.status !== 'active';

  const chapter = useStoryStore.getState().getCurrentChapter();

  return (
    <group name="story-world-runtime">
      <CinematicDirector />
      <StoryCombatController />
      <SanaCompanionController />

      {/* Provisional Fictional External Location: Old Brick Kiln Yard [300, 0, 28] */}
      {kilnNearby && (
        <group position={[CHAPTER_ONE_KILN_YARD.x, 0, CHAPTER_ONE_KILN_YARD.z]}>
          {/* Textured compacted mud & gravel compound apron + west parking shoulder */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.5, 0.028, 0]} receiveShadow material={dirtMat}>
            <planeGeometry args={[34, 24]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-18, 0.024, 0]} receiveShadow material={dirtMat}>
            <planeGeometry args={[12, 10]} />
          </mesh>

          {/* Subtle ambient contact shadows beneath kiln, wall & shed */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-7.5, 0.032, -5.5]}>
            <planeGeometry args={[7.0, 7.0]} />
            <meshBasicMaterial map={contactShadowTex} transparent opacity={0.68} depthWrite={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[8.0, 0.032, -6.5]}>
            <planeGeometry args={[9.0, 3.6]} />
            <meshBasicMaterial map={contactShadowTex} transparent opacity={0.62} depthWrite={false} />
          </mesh>

          {/* Weathered brick kiln furnace, firing arch, soot collar, perimeter walls & rusted gate */}
          <RigidBody type="fixed" colliders={false}>
            {/* Stepped brick kiln & tapered chimney */}
            <CuboidCollider args={[2.2, 2.2, 2.2]} position={[-7.5, 2.2, -5.5]} />
            <mesh position={[-7.5, 0.35, -5.5]} castShadow receiveShadow material={sootMat}>
              <boxGeometry args={[4.8, 0.7, 4.8]} />
            </mesh>
            <mesh position={[-7.5, 2.35, -5.5]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[4.4, 4.1, 4.4]} />
            </mesh>
            {/* Darkened kiln firing alcove */}
            <mesh position={[-7.5, 0.95, -3.26]} material={sootMat}>
              <boxGeometry args={[1.5, 1.8, 0.14]} />
            </mesh>
            <mesh position={[-7.5, 6.2, -5.5]} castShadow material={brickMat}>
              <cylinderGeometry args={[0.92, 1.48, 4.2, 12]} />
            </mesh>
            <mesh position={[-7.5, 8.15, -5.5]} material={sootMat}>
              <cylinderGeometry args={[0.98, 1.0, 0.48, 12]} />
            </mesh>

            {/* Weathered shed back wall & corrugated lean-to roof (shifted east clear of courtyard combat pad) */}
            <CuboidCollider args={[3.4, 1.5, 0.35]} position={[8.0, 1.5, -6.5]} />
            <mesh position={[8.0, 1.5, -6.5]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[6.8, 3.0, 0.7]} />
            </mesh>
            <mesh position={[8.0, 3.08, -6.5]} material={sootMat}>
              <boxGeometry args={[7.0, 0.16, 0.85]} />
            </mesh>
            <mesh position={[8.0, 3.05, -5.2]} rotation={[0.16, 0, 0]} castShadow material={tinMat}>
              <boxGeometry args={[7.1, 0.08, 2.9]} />
            </mesh>
            <mesh position={[4.8, 1.45, -3.9]} castShadow material={crateMat}>
              <cylinderGeometry args={[0.09, 0.11, 2.9, 6]} />
            </mesh>
            <mesh position={[11.2, 1.45, -3.9]} castShadow material={crateMat}>
              <cylinderGeometry args={[0.09, 0.11, 2.9, 6]} />
            </mesh>

            {/* Weathered north & east low boundary compound walls */}
            <CuboidCollider args={[5.5, 0.9, 0.25]} position={[-1.0, 0.9, -9.8]} />
            <mesh position={[-1.0, 0.9, -9.8]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[11.0, 1.8, 0.45]} />
            </mesh>
            <CuboidCollider args={[0.25, 0.9, 8.5]} position={[12.5, 0.9, -1.0]} />
            <mesh position={[12.5, 0.9, -1.0]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[0.45, 1.8, 17.0]} />
            </mesh>

            {/* Rusted iron entrance gate posts & half-open rusted gate leaf */}
            <CuboidCollider args={[0.22, 1.1, 0.22]} position={[-13.5, 1.1, -6.5]} />
            <mesh position={[-13.5, 1.1, -6.5]} castShadow material={rustMat}>
              <boxGeometry args={[0.38, 2.2, 0.38]} />
            </mesh>
            <mesh position={[-13.5, 1.1, 3.8]} castShadow material={rustMat}>
              <boxGeometry args={[0.38, 2.2, 0.38]} />
            </mesh>
            {/* Swung-open iron gate leaf */}
            <group position={[-13.5, 0, -6.3]} rotation={[0, -0.65, 0]}>
              <mesh position={[0.05, 0.95, 1.8]} castShadow material={rustMat}>
                <boxGeometry args={[0.08, 1.5, 3.5]} />
              </mesh>
            </group>

            {/* Wooden crates & rusted drum */}
            <CuboidCollider args={[0.9, 0.6, 0.9]} position={[4.2, 0.6, 5.0]} />
            <mesh position={[4.2, 0.6, 5.0]} castShadow receiveShadow material={crateMat}>
              <boxGeometry args={[1.8, 1.2, 1.8]} />
            </mesh>
            <mesh position={[-3.2, 0.48, -6.2]} castShadow material={rustMat}>
              <cylinderGeometry args={[0.34, 0.34, 0.96, 12]} />
            </mesh>
            {/* Brick pallet stack near shed */}
            <mesh position={[6.8, 0.42, -4.6]} castShadow receiveShadow material={brickMat}>
              <boxGeometry args={[1.4, 0.84, 0.9]} />
            </mesh>
          </RigidBody>

          {/* Gnarled outer scrub trees framing horizon without intruding into courtyard */}
          {[
            [-14.8, -11.5, 1.05] as [number, number, number],
            [14.2, -10.0, 0.95] as [number, number, number],
            [14.8, 8.8, 1.12] as [number, number, number],
          ].map(([tx, tz, ts], i) => (
            <group key={`kiln_tree_${i}`} position={[tx, 0, tz]} scale={ts}>
              <mesh position={[0, 1.7, 0]} castShadow material={crateMat}>
                <cylinderGeometry args={[0.16, 0.28, 3.4, 7]} />
              </mesh>
              <mesh position={[0.3, 3.7, -0.2]} castShadow>
                <dodecahedronGeometry args={[1.55, 1]} />
                <meshStandardMaterial color="#4a5b34" roughness={0.94} />
              </mesh>
              <mesh position={[-0.75, 3.2, 0.35]} castShadow>
                <dodecahedronGeometry args={[1.1, 1]} />
                <meshStandardMaterial color="#58663a" roughness={0.94} />
              </mesh>
            </group>
          ))}

          {/* Warm hanging yard work-lantern */}
          <mesh position={[-4.5, 2.8, -3.2]}>
            <sphereGeometry args={[0.15, 10, 10]} />
            <meshBasicMaterial color="#fbbf24" />
          </mesh>
          <pointLight position={[-4.5, 2.6, -3.2]} color="#f59e0b" intensity={8} distance={24} />

          {/* Realistic 3D Investigation Props (ID card & smartphone) */}
          {campaignMode === 'story' &&
            currentSceneId === 'ch1_s05_arrival_investigation' &&
            chapter?.clues.map((clue) => {
              if (discoveredClues.includes(clue.id)) return null;
              const rx = clue.position[0] - CHAPTER_ONE_KILN_YARD.x;
              const rz = clue.position[2] - CHAPTER_ONE_KILN_YARD.z;
              const isPhone = clue.id === 'clue_sana_phone';
              return (
                <group key={clue.id} position={[rx, 0.05, rz]}>
                  {isPhone ? (
                    <group rotation={[0, 0.45, 0]}>
                      <mesh castShadow>
                        <boxGeometry args={[0.11, 0.016, 0.2]} />
                        <meshStandardMaterial color="#111827" roughness={0.35} metalness={0.6} />
                      </mesh>
                      <mesh position={[0, 0.009, 0]}>
                        <boxGeometry args={[0.095, 0.002, 0.175]} />
                        <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.45} />
                      </mesh>
                    </group>
                  ) : (
                    <group rotation={[0, -0.3, 0]}>
                      <mesh castShadow>
                        <boxGeometry args={[0.13, 0.01, 0.18]} />
                        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
                      </mesh>
                      <mesh position={[0, 0.006, -0.04]}>
                        <boxGeometry args={[0.1, 0.002, 0.035]} />
                        <meshStandardMaterial color="#1d4ed8" roughness={0.5} />
                      </mesh>
                    </group>
                  )}
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
                    <ringGeometry args={[0.42, 0.48, 24]} />
                    <meshBasicMaterial color="#e5b869" transparent opacity={0.38} side={2} />
                  </mesh>
                </group>
              );
            })}

          {/* Associates standing near the courtyard entrance in Scene 05 */}
          {showEntranceAssociates && assoc1.modelUrl && (
            <StoryYardNpc
              characterId="char_assoc_1"
              modelUrl={assoc1.modelUrl}
              scale={assoc1.scale}
              position={[-2, 0.04, -2]}
              yaw={-0.35}
              speakingDialogueId="dlg_s05_associates"
            />
          )}
          {showEntranceAssociates && assoc2.modelUrl && (
            <StoryYardNpc
              characterId="char_assoc_2"
              modelUrl={assoc2.modelUrl}
              scale={assoc2.scale}
              position={[0.2, 0.04, -2.5]}
              yaw={-0.6}
              speakingDialogueId="dlg_s05_associates"
            />
          )}
        </group>
      )}

      {/* Live interactive courtyard confrontation cast (Scene 06/07) */}
      {showCourtyardCast && vikram.modelUrl && (
        <CourtyardInteractiveActor
          characterId="char_vikram"
          modelUrl={vikram.modelUrl}
          scale={vikram.scale}
        />
      )}
      {showCourtyardCast && sana.modelUrl && (
        <CourtyardInteractiveActor
          characterId="char_sana"
          modelUrl={sana.modelUrl}
          scale={sana.scale}
        />
      )}
      {showCourtyardCast && riyaEntered && riya.modelUrl && (
        <CourtyardInteractiveActor
          characterId="char_riya"
          modelUrl={riya.modelUrl}
          scale={riya.scale}
        />
      )}

      {/* Sana waiting or following Saleem back to the vehicle in Scene 09 */}
      {showRescueSana && sana.modelUrl && (
        <SanaFollowerNpc
          modelUrl={sana.modelUrl}
          scale={sana.scale}
          following={rescuedSana}
        />
      )}
    </group>
  );
};
