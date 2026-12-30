import { CharacterAnimationState } from '../character/characterTypes';

export type StoryLocale = 'en' | 'hi';

export type StoryInteractionMode =
  | 'DIRECTED_CINEMATIC'
  | 'INTERACTIVE_CONVERSATION'
  | 'GAMEPLAY_DIALOGUE';

export interface LocalizedText {
  en: string;
  hi?: string;
}

export function resolveLocalizedText(text: LocalizedText | string, locale: StoryLocale = 'en'): string {
  if (typeof text === 'string') return text;
  if (locale === 'hi' && text.hi && text.hi.trim().length > 0) return text.hi;
  return text.en;
}

export type StoryCharacterId =
  | 'char_protagonist'
  | 'char_sana'
  | 'char_riya'
  | 'char_vikram'
  | 'char_assoc_1'
  | 'char_assoc_2'
  | 'char_unknown_caller';

export type EmotionState =
  | 'neutral'
  | 'warm'
  | 'tense'
  | 'guarded'
  | 'angry'
  | 'shocked'
  | 'vulnerable'
  | 'determined';

export type RelationshipKey = 'trust_riya' | 'bond_sana' | 'composure' | 'caution';
export type StoryFlagValue = string | number | boolean;

export interface CharacterAnimationMappingReport {
  modelClipsFound: string[];
  mappedLocomotion: Partial<Record<CharacterAnimationState, string>>;
  missingLocomotion: CharacterAnimationState[];
  usesProceduralBoneSolver: boolean;
  combatAdapterReady: boolean;
  missingCombatClips: string[];
  notes: string;
}

export interface StoryCharacterDef {
  id: StoryCharacterId;
  displayName: LocalizedText;
  shortName: string;
  role: LocalizedText;
  affiliation: LocalizedText;
  modelUrl: string | null;
  scale: number;
  appearance: {
    gender: 'male' | 'female';
    build: string;
    attireSummary: string;
    accentColor: string;
  };
  personality: string;
  baseRelationships: Partial<Record<RelationshipKey, number>>;
  animationProfile: {
    idleMotion: CharacterAnimationState;
    walkMotion: CharacterAnimationState;
    talkMotion: 'calm' | 'urgent' | 'guarded' | 'warm';
    expectedClips: string[];
    fallbackStrategy: 'avatar_pose_solver' | 'none';
    mappingReport: CharacterAnimationMappingReport;
  };
  dialogueVoiceProfile: {
    pitchHint: 'low' | 'mid' | 'high';
    voiceAssetPrefix: string | null;
  };
  facialCapabilities: {
    hasMorphTargets: boolean;
    hasBlink: boolean;
    hasEyeBones: boolean;
    hasEyeLookMorphs: boolean;
    hasJawMorph: boolean;
    hasVisemes: boolean;
    notes: string;
  };
  storyAvailability: {
    chapters: string[];
    canSpawnInWorld: boolean;
  };
}

export interface StoryCondition {
  flag?: string;
  equals?: StoryFlagValue;
  notEquals?: StoryFlagValue;
  minRelationship?: { key: RelationshipKey; value: number };
  maxRelationship?: { key: RelationshipKey; value: number };
  clueDiscovered?: string;
  choiceEquals?: { choiceId: string; optionId: string };
}

export type StoryEffect =
  | { type: 'set_flag'; key: string; value: StoryFlagValue }
  | { type: 'adjust_relationship'; key: RelationshipKey; delta: number }
  | { type: 'record_choice'; choiceId: string; optionId: string }
  | { type: 'add_clue'; clueId: string }
  | { type: 'deliver_message'; messageId: string }
  | { type: 'trigger_call'; callId: string }
  | { type: 'set_waypoint'; x: number; z: number; label: LocalizedText }
  | { type: 'complete_objective'; objectiveId: string }
  | { type: 'advance_scene'; sceneId: string; saveCheckpoint?: boolean }
  | { type: 'start_cinematic'; sequenceId: string }
  | { type: 'start_dialogue'; treeId: string; nodeId?: string; source?: 'world' | 'interactive' | 'hands_free' }
  | { type: 'start_combat'; encounterId: string }
  | { type: 'set_mood'; mood: 'normal' | 'suspense' | 'emotional' | 'combat' }
  | { type: 'award_xp'; rewardId: string; amount: number; title?: LocalizedText }
  | { type: 'complete_chapter'; chapterId: string };

export interface DialogueChoice {
  id: string;
  label: LocalizedText;
  tone?: 'calm' | 'direct' | 'guarded' | 'empathetic' | 'investigative';
  condition?: StoryCondition;
  nextNodeId: string | null;
  effects?: StoryEffect[];
}

export interface DialogueLine {
  id: string;
  speakerId: StoryCharacterId;
  speakerLabelOverride?: LocalizedText;
  emotion: EmotionState;
  text: LocalizedText;
  durationSec?: number;
  voiceAssetId?: string;
}

export interface DialogueNode {
  id: string;
  interactionMode?: StoryInteractionMode;
  arenaCenter?: [number, number, number];
  arenaRadius?: number;
  lines: DialogueLine[];
  choices?: DialogueChoice[];
  nextNodeId?: string | null;
  onExitEffects?: StoryEffect[];
}

export interface DialogueTree {
  id: string;
  title: LocalizedText;
  entryNodeId: string;
  nodes: Record<string, DialogueNode>;
}

export type ShotFraming =
  | 'establishing'
  | 'over_the_shoulder'
  | 'close_up'
  | 'two_shot'
  | 'low_angle'
  | 'pan';

export interface CinematicActorPlacement {
  characterId: StoryCharacterId;
  position: [number, number, number];
  yaw: number;
  pose?: CharacterAnimationState;
  emotion?: EmotionState;
  walkTo?: {
    position: [number, number, number];
    speedMs?: number;
  };
}

export interface CinematicShot {
  id: string;
  framing: ShotFraming;
  durationSec: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  fov?: number;
  endCameraPos?: [number, number, number];
  endCameraTarget?: [number, number, number];
  speakerId?: StoryCharacterId;
  subtitle?: LocalizedText;
  emotion?: EmotionState;
  voiceAssetId?: string;
  /** When true, holds this shot until the player advances manually (Space/E/Click). */
  waitForAdvance?: boolean;
  /** Optional target character for the speaker/actors to look at during this shot. */
  lookAtId?: StoryCharacterId;
  actorOverrides?: Partial<
    Record<
      StoryCharacterId,
      {
        position?: [number, number, number];
        yaw?: number;
        pose?: CharacterAnimationState;
        emotion?: EmotionState;
        socialClip?: string | null;
      }
    >
  >;
}

export interface CinematicSequenceDef {
  id: string;
  title: LocalizedText;
  skippable: boolean;
  pausable: boolean;
  mood: 'normal' | 'suspense' | 'emotional' | 'combat';
  actors: CinematicActorPlacement[];
  shots: CinematicShot[];
  onCompleteEffects: StoryEffect[];
  restorePlayerPos?: [number, number, number];
  restorePlayerYaw?: number;
}

export interface PhoneContactDef {
  id: string;
  characterId: StoryCharacterId;
  displayName: LocalizedText;
  subtitle: LocalizedText;
  maskedNumber: string;
  avatarColor: string;
  canCallback: boolean;
}

export interface PhoneMessageDef {
  id: string;
  contactId: string;
  sender: 'them' | 'player' | 'system';
  text: LocalizedText;
  timestampLabel: string;
  waypoint?: { x: number; z: number; label: LocalizedText };
  unlockObjectiveId?: string;
}

export interface PhoneCallDef {
  id: string;
  contactId: string;
  displayLabel: LocalizedText;
  dialogueTreeId: string;
  ringDurationSec: number;
  missedFallbackMessageId?: string;
  onAnsweredEffects?: StoryEffect[];
  onMissedEffects?: StoryEffect[];
}

export interface StoryClueDef {
  id: string;
  title: LocalizedText;
  summary: LocalizedText;
  position: [number, number, number];
  radius: number;
  sceneId: string;
}

export interface StoryEncounterAreaDef {
  id: string;
  name: LocalizedText;
  center: [number, number, number];
  halfSize: number;
  floorY: number;
  opponentId: StoryCharacterId;
  opponentName: LocalizedText;
  difficulty: 'easy' | 'normal' | 'hard';
  playerStart: { pos: [number, number, number]; yaw: number };
  opponentStart: { pos: [number, number, number]; yaw: number };
  onVictoryEffects: StoryEffect[];
  onDefeatEffects?: StoryEffect[];
}

export interface StoryObjectiveDef {
  id: string;
  sceneId: string;
  label: LocalizedText;
  hint: LocalizedText;
  kind: 'call' | 'message' | 'location' | 'vehicle' | 'talk' | 'investigate' | 'combat' | 'choice';
  marker?: [number, number];
  markerLabel?: LocalizedText;
  targetId?: string;
  radius?: number;
  xpReward?: number;
}

export interface StorySceneDef {
  id: string;
  title: LocalizedText;
  summary: LocalizedText;
  mood: 'normal' | 'suspense' | 'emotional' | 'combat';
  objectiveIds: string[];
  checkpointPos?: [number, number, number];
  checkpointYaw?: number;
  onEnterEffects?: StoryEffect[];
}

export interface StoryChapterDef {
  id: string;
  number: number;
  campaignTitle: LocalizedText;
  title: LocalizedText;
  subtitle: LocalizedText;
  summary: LocalizedText;
  startSceneId: string;
  startPosition: [number, number, number];
  startYaw: number;
  startTimeMinutes: number;
  scenes: StorySceneDef[];
  objectives: StoryObjectiveDef[];
  clues: StoryClueDef[];
  dialogues: Record<string, DialogueTree>;
  cinematics: Record<string, CinematicSequenceDef>;
  encounters: Record<string, StoryEncounterAreaDef>;
  contacts: PhoneContactDef[];
  messages: Record<string, PhoneMessageDef>;
  calls: Record<string, PhoneCallDef>;
  completionXp: number;
}
