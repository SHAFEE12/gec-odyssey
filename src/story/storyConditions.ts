import {
  DialogueChoice,
  StoryChapterDef,
  StoryCondition,
  StoryFlagValue,
} from './storyTypes';

export interface StoryEvalContext {
  flags: Record<string, StoryFlagValue>;
  relationships: Record<string, number>;
  choicesMade: Record<string, string>;
  discoveredClues: string[];
}

export function evaluateStoryCondition(
  cond: StoryCondition | undefined,
  ctx: StoryEvalContext
): boolean {
  if (!cond) return true;

  if (cond.flag !== undefined) {
    const val = ctx.flags[cond.flag];
    if (cond.equals !== undefined && val !== cond.equals) return false;
    if (cond.notEquals !== undefined && val === cond.notEquals) return false;
    if (cond.equals === undefined && cond.notEquals === undefined && !val) return false;
  }

  if (cond.minRelationship) {
    const cur = ctx.relationships[cond.minRelationship.key] ?? 0;
    if (cur < cond.minRelationship.value) return false;
  }

  if (cond.maxRelationship) {
    const cur = ctx.relationships[cond.maxRelationship.key] ?? 0;
    if (cur > cond.maxRelationship.value) return false;
  }

  if (cond.clueDiscovered && !ctx.discoveredClues.includes(cond.clueDiscovered)) {
    return false;
  }

  if (cond.choiceEquals) {
    if (ctx.choicesMade[cond.choiceEquals.choiceId] !== cond.choiceEquals.optionId) {
      return false;
    }
  }

  return true;
}

export function filterAvailableChoices(
  choices: readonly DialogueChoice[] | undefined,
  ctx: StoryEvalContext
): DialogueChoice[] {
  if (!choices || choices.length === 0) return [];
  return choices.filter((c) => evaluateStoryCondition(c.condition, ctx));
}

export function findNextChapterObjective(
  chapter: StoryChapterDef,
  sceneId: string | null,
  completedObjectiveIds: readonly string[]
) {
  if (!sceneId) return null;
  const scene = chapter.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;
  for (const objId of scene.objectiveIds) {
    if (!completedObjectiveIds.includes(objId)) {
      return chapter.objectives.find((o) => o.id === objId) ?? null;
    }
  }
  return null;
}
