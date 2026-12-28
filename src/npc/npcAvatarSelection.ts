/**
 * Visual-only assignments. NPC simulation identity and dialogue stay unchanged.
 * Female campus NPCs use vetted dynamic Avaturn models (13, 15, 17) while
 * male NPCs preserve 1 & 2 and background traffic riders keep lightweight 1 & 3.
 */
const NPC_MODELS: Record<string, number> = {
  npc_student_aarav: 1,
  npc_student_priya: 15,
  npc_student_rohan: 2,
  npc_student_ananya: 11,
  npc_prof_verma: 1,
  npc_prof_sinha: 2,
  npc_guard_ramesh: 1,
  npc_guard_manoj: 2,
  npc_librarian_kavita: 17,
  npc_canteen_suresh: 1,
};

export function npcAvatarUrl(id: string, _name?: string): string {
  const model = NPC_MODELS[id] ?? 1;
  return `/assets/models/model%20(${model}).glb`;
}

export const NPC_AVATAR_URLS: readonly string[] = Array.from(
  new Set(Object.values(NPC_MODELS).map((m) => `/assets/models/model%20(${m}).glb`))
);

export function trafficRiderAvatarUrl(accentColor: string): string {
  const colorCode = Number.parseInt(accentColor.replace('#', '').slice(-2), 16) || 0;
  return `/assets/models/model%20(${colorCode % 2 === 0 ? 1 : 3}).glb`;
}
