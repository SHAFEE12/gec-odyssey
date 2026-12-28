import { useStoryStore } from './storyStore';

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
 * Shared zero-allocation story combat actor positions for camera lock-on / framing.
 */
export const liveStoryCombatActors = {
  active: false,
  playerPos: [0, 0.12, 0] as [number, number, number],
  opponentPos: [0, 0.12, 0] as [number, number, number],
  recentImpact: false,
};

export function isStoryPlayerFrozen(): boolean {
  const s = useStoryStore.getState();
  return Boolean(s.activeCinematic) || s.storyCombat.status === 'active';
}
