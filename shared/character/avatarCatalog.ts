/** Fixed allowlist; never trust a client-supplied model URL. */
export const AVATARS = [
  { id: 'original', label: 'Original', gender: 'male', url: '/assets/models/model.glb' },
  { id: 'model1', label: 'Male 1', gender: 'male', url: '/assets/models/model (1).glb' },
  { id: 'model2', label: 'Male 2', gender: 'male', url: '/assets/models/model (2).glb' },
  ...Array.from({ length: 8 }, (_, i) => ({ id: `model${i + 3}`, label: `Female ${i + 1}`,
    gender: 'female', url: `/assets/models/model (${i + 3}).glb` })),
] as const;
export type AvatarId = string;
export function sanitizeAvatarId(value: unknown): AvatarId {
  return typeof value === 'string' && AVATARS.some(avatar => avatar.id === value) ? value : 'original';
}
export function avatarFor(value: unknown) { return AVATARS.find(avatar => avatar.id === sanitizeAvatarId(value))!; }
