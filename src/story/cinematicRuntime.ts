import { useStoryStore } from './storyStore';
import { EmotionState, StoryCharacterId, StoryInteractionMode } from './storyTypes';

/**
 * Shared zero-allocation cinematic camera state read by CameraController at 60 fps.
 */
export const liveCinematicCamera = {
  active: false,
  cut: false,
  pos: [0, 2, 0] as [number, number, number],
  target: [0, 1.4, 0] as [number, number, number],
  fov: 50,
};

/**
 * Shared zero-allocation interactive conversation state read by CameraController,
 * PlayerController, and StoryWorldRuntime without triggering React re-renders.
 */
export const liveInteractiveConversation = {
  active: false,
  pausedOutOfRange: false,
  speakerId: null as StoryCharacterId | null,
  speakerPos: [300, 0.04, 21.2] as [number, number, number],
  arenaCenter: [300, 0, 23] as [number, number, number],
  arenaRadius: 13.5,
  emotion: 'neutral' as EmotionState,
  lineId: '',
  lineText: '',
  lineElapsedSec: 0,
  riyaEntered: false,
  actorPositions: {} as Partial<Record<StoryCharacterId, [number, number, number]>>,
};

export function resetStoryRuntimeCameraAndConversation(): void {
  liveCinematicCamera.active = false;
  liveCinematicCamera.cut = false;
  liveInteractiveConversation.active = false;
  liveInteractiveConversation.pausedOutOfRange = false;
  liveInteractiveConversation.speakerId = null;
  liveInteractiveConversation.lineId = '';
  liveInteractiveConversation.lineText = '';
  liveInteractiveConversation.lineElapsedSec = 0;
}

/**
 * Shared zero-allocation story combat actor positions for camera lock-on / framing.
 */
export const liveStoryCombatActors = {
  active: false,
  lockOn: true,
  cameraYaw: Math.PI,
  playerPos: [0, 0.04, 0] as [number, number, number],
  opponentPos: [0, 0.04, 0] as [number, number, number],
  recentImpact: false,
};

export function resolveStoryInteractionMode(): StoryInteractionMode | null {
  const s = useStoryStore.getState();
  if (s.activeCinematic) return 'DIRECTED_CINEMATIC';
  if (s.activeDialogue) {
    return s.activeDialogue.source === 'interactive'
      ? 'INTERACTIVE_CONVERSATION'
      : 'GAMEPLAY_DIALOGUE';
  }
  return null;
}

export function isStoryPlayerFrozen(): boolean {
  const s = useStoryStore.getState();
  return Boolean(s.activeCinematic) || s.storyCombat.status === 'active';
}
