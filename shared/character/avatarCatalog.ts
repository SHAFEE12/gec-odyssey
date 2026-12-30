/** Fixed allowlist; never trust a client-supplied model URL. */
export const AVATARS = [
  { id: 'original', label: 'Original', gender: 'male', url: '/assets/models/model.glb' },
  { id: 'model1', label: 'Male 1', gender: 'male', url: '/assets/models/model (1).glb' },
  { id: 'model2', label: 'Male 2', gender: 'male', url: '/assets/models/model (2).glb' },
  ...Array.from({ length: 8 }, (_, i) => ({ id: `model${i + 3}`, label: `Female ${i + 1}`,
    gender: 'female' as const, url: `/assets/models/model (${i + 3}).glb` })),
] as const;
export type AvatarId = string;
export function sanitizeAvatarId(value: unknown): AvatarId {
  return typeof value === 'string' && AVATARS.some(avatar => avatar.id === value) ? value : 'original';
}
export function avatarFor(value: unknown) { return AVATARS.find(avatar => avatar.id === sanitizeAvatarId(value))!; }

/** Canonical world-space standing height (meters) so every avatar & story actor matches equally. */
export const TARGET_AVATAR_WORLD_HEIGHT_M = 1.85;

/** Measured raw GLTF mesh Y-span for every `/assets/models/model*.glb` asset on disk. */
const MODEL_RAW_HEIGHT_BY_FILENAME: Record<string, number> = {
  'model.glb': 1.8501,
  'model (1).glb': 1.8819,
  'model (2).glb': 1.9125,
  'model (3).glb': 1.7976,
  'model (4).glb': 1.7976,
  'model (5).glb': 1.8063,
  'model (6).glb': 1.8063,
  'model (7).glb': 1.7974,
  'model (8).glb': 1.7941,
  'model (9).glb': 1.7941,
  'model (10).glb': 1.7941,
  'model (11).glb': 1.7916,
  'model (12).glb': 1.7916,
  'model (13).glb': 1.7916,
  'model (14).glb': 1.7943,
  'model (15).glb': 1.7962,
  'model (16).glb': 1.8401,
  'model (17).glb': 1.7916,
  'model (18).glb': 1.7960,
};

/** Computes uniform scale factor so any avatar GLB stands at `TARGET_AVATAR_WORLD_HEIGHT_M`. */
export function getNormalizedAvatarScale(
  modelUrl: string | null | undefined,
  targetHeightM = TARGET_AVATAR_WORLD_HEIGHT_M
): number {
  if (!modelUrl) return 1.0;
  const decoded = decodeURIComponent(modelUrl.split('/').pop() ?? '');
  const rawHeight = MODEL_RAW_HEIGHT_BY_FILENAME[decoded];
  if (!rawHeight || rawHeight <= 0.1) return 1.0;
  return Number((targetHeightM / rawHeight).toFixed(4));
}
