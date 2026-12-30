import { create } from 'zustand';
import { useProgressionStore } from '../missions/progressionStore';
import { useGameStore } from '../state/gameStore';
import { ensureSocialClipsLoaded } from '../character/socialAnimationPlayer';
import { registerCompanionPassengerSync, useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { getStoryCharacter } from './characterRegistry';
import { filterAvailableChoices, findNextChapterObjective } from './storyConditions';
import { getStoryChapter } from './storyRegistry';
import {
  DialogueChoice,
  EmotionState,
  LocalizedText,
  PhoneCallDef,
  PhoneMessageDef,
  RelationshipKey,
  resolveLocalizedText,
  StoryChapterDef,
  StoryCharacterId,
  StoryEffect,
  StoryFlagValue,
  StoryLocale,
} from './storyTypes';

export const STORY_SAVE_KEY = 'gec_odyssey_story_v1';
export const STORY_SAVE_VERSION = 2;

export type CampaignPlayMode = 'none' | 'story' | 'free_roam';

export interface StoryPhoneMessageRecord {
  id: string;
  contactId: string;
  sender: 'them' | 'player' | 'system';
  text: LocalizedText;
  timestampLabel: string;
  read: boolean;
  waypoint?: { x: number; z: number; label: LocalizedText };
}

export interface StoryCallLogEntry {
  id: string;
  callId: string;
  contactId: string;
  direction: 'incoming' | 'outgoing';
  status: 'answered' | 'missed' | 'declined' | 'completed';
  timestampLabel: string;
}

export interface StoryCheckpoint {
  chapterId: string;
  sceneId: string;
  position: [number, number, number];
  yaw: number;
  completedObjectives: string[];
  flags: Record<string, StoryFlagValue>;
  relationships: Record<string, number>;
  choicesMade: Record<string, string>;
  discoveredClues: string[];
  deliveredMessageIds: string[];
  selectedVehicleId: string | null;
  combatStageIndex: number;
  savedAtMs: number;
}

export interface PersistedStorySaveV2 {
  version: number;
  locale: StoryLocale;
  subtitlesEnabled: boolean;
  dialogueVolume: number;
  currentChapterId: string | null;
  currentSceneId: string | null;
  unlockedChapters: string[];
  completedChapters: string[];
  completedObjectives: string[];
  flags: Record<string, StoryFlagValue>;
  relationships: Record<string, number>;
  choicesMade: Record<string, string>;
  discoveredClues: string[];
  awardedRewards: string[];
  deliveredMessageIds: string[];
  callLogs: StoryCallLogEntry[];
  selectedVehicleId: string | null;
  combatStageIndex: number;
  checkpoint: StoryCheckpoint | null;
}

export interface ActiveIncomingCall {
  callId: string;
  contactId: string;
  startedAtMs: number;
  ringDurationSec: number;
}

export interface ActiveStoryDialogue {
  treeId: string;
  nodeId: string;
  lineIndex: number;
  source: 'world' | 'phone' | 'cinematic' | 'hands_free' | 'interactive';
  sourceCallId?: string;
  lineStartedAtMs?: number;
  history: Array<{
    speakerId: StoryCharacterId;
    text: LocalizedText;
    emotion: EmotionState;
  }>;
}

export interface ActiveCinematicState {
  sequenceId: string;
  shotIndex: number;
  elapsedInShotSec: number;
  paused: boolean;
  ended: boolean;
}

export interface StoryCombatState {
  status: 'idle' | 'active' | 'victory' | 'defeat';
  encounterId: string | null;
  stageIndex: number;
  retryCount: number;
}

export interface PhoneBannerNotification {
  id: number;
  title: string;
  body: string;
  contactId?: string;
}

const SEQUENTIAL_COMBAT_ENCOUNTERS = ['enc_vikram', 'enc_assoc_1', 'enc_assoc_2'] as const;

const DEFAULT_RELATIONSHIPS: Record<RelationshipKey, number> = {
  trust_riya: 2,
  bond_sana: 3,
  composure: 1,
  caution: 0,
};

const DEFAULT_PERSISTED_STORY: PersistedStorySaveV2 = {
  version: STORY_SAVE_VERSION,
  locale: 'hi',
  subtitlesEnabled: true,
  dialogueVolume: 0.9,
  currentChapterId: null,
  currentSceneId: null,
  unlockedChapters: ['ch1_unknown_call'],
  completedChapters: [],
  completedObjectives: [],
  flags: {},
  relationships: { ...DEFAULT_RELATIONSHIPS },
  choicesMade: {},
  discoveredClues: [],
  awardedRewards: [],
  deliveredMessageIds: [],
  callLogs: [],
  selectedVehicleId: null,
  combatStageIndex: 0,
  checkpoint: null,
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeStringArray(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.filter((v): v is string => typeof v === 'string')));
}

function sanitizeFlags(raw: unknown): Record<string, StoryFlagValue> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, StoryFlagValue> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeRelationships(raw: unknown): Record<string, number> {
  const base: Record<string, number> = { ...DEFAULT_RELATIONSHIPS };
  if (!isPlainObject(raw)) return base;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      base[k] = v;
    }
  }
  return base;
}

function sanitizeChoices(raw: unknown): Record<string, string> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function sanitizePos(raw: unknown): [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  if (raw.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return [raw[0], raw[1], raw[2]];
  }
  return null;
}

export function parseStorySave(raw: string | null): PersistedStorySaveV2 {
  try {
    if (!raw) return { ...DEFAULT_PERSISTED_STORY, relationships: { ...DEFAULT_RELATIONSHIPS } };
    const parsed = JSON.parse(raw) as Partial<PersistedStorySaveV2>;
    // Explicitly handle older/incompatible Chapter One save versions without resetting unrelated game progress
    if (!isPlainObject(parsed) || parsed.version !== STORY_SAVE_VERSION) {
      return {
        ...DEFAULT_PERSISTED_STORY,
        locale: parsed?.locale === 'en' ? 'en' : 'hi',
        subtitlesEnabled: typeof parsed?.subtitlesEnabled === 'boolean' ? parsed.subtitlesEnabled : true,
        dialogueVolume:
          typeof parsed?.dialogueVolume === 'number' && Number.isFinite(parsed.dialogueVolume)
            ? Math.min(1, Math.max(0, parsed.dialogueVolume))
            : 0.9,
        relationships: { ...DEFAULT_RELATIONSHIPS },
      };
    }

    let checkpoint: StoryCheckpoint | null = null;
    if (isPlainObject(parsed.checkpoint)) {
      const cp = parsed.checkpoint as Partial<StoryCheckpoint>;
      const pos = sanitizePos(cp.position);
      if (typeof cp.chapterId === 'string' && typeof cp.sceneId === 'string' && pos) {
        checkpoint = {
          chapterId: cp.chapterId,
          sceneId: cp.sceneId,
          position: pos,
          yaw: typeof cp.yaw === 'number' && Number.isFinite(cp.yaw) ? cp.yaw : Math.PI,
          completedObjectives: sanitizeStringArray(cp.completedObjectives),
          flags: sanitizeFlags(cp.flags),
          relationships: sanitizeRelationships(cp.relationships),
          choicesMade: sanitizeChoices(cp.choicesMade),
          discoveredClues: sanitizeStringArray(cp.discoveredClues),
          deliveredMessageIds: sanitizeStringArray(cp.deliveredMessageIds),
          selectedVehicleId: typeof cp.selectedVehicleId === 'string' ? cp.selectedVehicleId : null,
          combatStageIndex: typeof cp.combatStageIndex === 'number' ? Math.max(0, Math.min(2, cp.combatStageIndex)) : 0,
          savedAtMs: typeof cp.savedAtMs === 'number' ? cp.savedAtMs : 0,
        };
      }
    }

    return {
      version: STORY_SAVE_VERSION,
      locale: parsed.locale === 'en' ? 'en' : 'hi',
      subtitlesEnabled: typeof parsed.subtitlesEnabled === 'boolean' ? parsed.subtitlesEnabled : true,
      dialogueVolume:
        typeof parsed.dialogueVolume === 'number' && Number.isFinite(parsed.dialogueVolume)
          ? Math.min(1, Math.max(0, parsed.dialogueVolume))
          : 0.9,
      currentChapterId: typeof parsed.currentChapterId === 'string' ? parsed.currentChapterId : null,
      currentSceneId: typeof parsed.currentSceneId === 'string' ? parsed.currentSceneId : null,
      unlockedChapters:
        sanitizeStringArray(parsed.unlockedChapters).length > 0
          ? sanitizeStringArray(parsed.unlockedChapters)
          : ['ch1_unknown_call'],
      completedChapters: sanitizeStringArray(parsed.completedChapters),
      completedObjectives: sanitizeStringArray(parsed.completedObjectives),
      flags: sanitizeFlags(parsed.flags),
      relationships: sanitizeRelationships(parsed.relationships),
      choicesMade: sanitizeChoices(parsed.choicesMade),
      discoveredClues: sanitizeStringArray(parsed.discoveredClues),
      awardedRewards: sanitizeStringArray(parsed.awardedRewards),
      deliveredMessageIds: sanitizeStringArray(parsed.deliveredMessageIds),
      callLogs: Array.isArray(parsed.callLogs)
        ? parsed.callLogs.filter(
            (c): c is StoryCallLogEntry =>
              isPlainObject(c) &&
              typeof c.id === 'string' &&
              typeof c.callId === 'string' &&
              typeof c.contactId === 'string'
          )
        : [],
      selectedVehicleId: typeof parsed.selectedVehicleId === 'string' ? parsed.selectedVehicleId : null,
      combatStageIndex:
        typeof parsed.combatStageIndex === 'number' ? Math.max(0, Math.min(2, parsed.combatStageIndex)) : 0,
      checkpoint,
    };
  } catch {
    return { ...DEFAULT_PERSISTED_STORY, relationships: { ...DEFAULT_RELATIONSHIPS } };
  }
}

function loadStorySave(): PersistedStorySaveV2 {
  try {
    return parseStorySave(localStorage.getItem(STORY_SAVE_KEY));
  } catch {
    return { ...DEFAULT_PERSISTED_STORY, relationships: { ...DEFAULT_RELATIONSHIPS } };
  }
}

function writeStorySave(save: PersistedStorySaveV2): void {
  try {
    localStorage.setItem(STORY_SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota / headless errors
  }
}

export interface StoryStoreState extends PersistedStorySaveV2 {
  campaignMode: CampaignPlayMode;
  phoneOpen: boolean;
  unreadMessagesByContact: Record<string, number>;
  incomingCall: ActiveIncomingCall | null;
  activeDialogue: ActiveStoryDialogue | null;
  activeCinematic: ActiveCinematicState | null;
  conversationOutOfRange: boolean;
  storyCombat: StoryCombatState;
  storyMood: 'normal' | 'suspense' | 'emotional' | 'combat';
  chapterSummaryOpen: boolean;
  sanaPassengerVehicleId: string | null;
  kalyaniPlayerOpen: boolean;
  phoneNotification: PhoneBannerNotification | null;
  pendingPlayerTeleport: { position: [number, number, number]; yaw: number } | null;

  hasResumableStory: () => boolean;
  getCurrentChapter: () => StoryChapterDef | undefined;
  getMessagesForContact: (contactId: string) => StoryPhoneMessageRecord[];
  getTotalUnreadCount: () => number;
  getCurrentDialogueView: () => {
    treeId: string;
    nodeId: string;
    speakerId: StoryCharacterId;
    speakerName: string;
    emotion: EmotionState;
    text: string;
    voiceAssetId?: string;
    hasMoreLines: boolean;
    choices: DialogueChoice[];
    source: 'world' | 'phone' | 'cinematic' | 'hands_free' | 'interactive';
    lineId?: string;
    lineStartedAtMs?: number;
    arenaCenter?: [number, number, number];
    arenaRadius?: number;
  } | null;

  startNewStory: (chapterId?: string) => void;
  resumeStory: () => boolean;
  restartChapter: (chapterId?: string) => void;
  enterFreeRoam: (preserveSanaRide?: boolean) => void;
  resetStoryProgressConfirmed: () => void;
  dismissChapterSummary: () => void;
  clearPendingTeleport: () => void;

  setLocale: (locale: StoryLocale) => void;
  setSubtitlesEnabled: (enabled: boolean) => void;
  setDialogueVolume: (volume: number) => void;
  setSelectedVehicleId: (vehicleId: string | null) => void;
  setSanaPassengerVehicleId: (vehicleId: string | null) => void;
  setKalyaniPlayerOpen: (open: boolean) => void;

  applyEffects: (effects: readonly StoryEffect[]) => void;
  advanceToScene: (sceneId: string, saveCheckpoint?: boolean) => void;
  completeObjective: (objectiveId: string) => void;
  discoverClue: (clueId: string) => void;
  grantStoryRewardOnce: (rewardId: string, xpAmount: number, title?: string) => boolean;

  setPhoneOpen: (open: boolean) => void;
  togglePhone: () => void;
  deliverMessage: (messageId: string, silent?: boolean) => void;
  markContactRead: (contactId: string) => void;
  triggerIncomingCall: (callId: string) => void;
  acceptIncomingCall: () => boolean;
  declineIncomingCall: (timedOut?: boolean) => void;
  callbackContact: (contactId: string) => 'started_call' | 'sent_status';
  dismissPhoneNotification: () => void;

  setConversationOutOfRange: (outOfRange: boolean) => void;
  startDialogue: (
    treeId: string,
    source?: 'world' | 'phone' | 'cinematic' | 'hands_free' | 'interactive',
    sourceCallId?: string,
    nodeId?: string
  ) => boolean;
  advanceDialogue: () => void;
  selectDialogueChoice: (choiceId: string) => void;
  closeDialogue: () => void;

  startCinematic: (sequenceId: string) => boolean;
  stepCinematic: (dtSec: number) => void;
  advanceCinematicShot: () => void;
  toggleCinematicPause: () => void;
  skipCinematic: () => void;
  finishCinematic: () => void;

  beginStoryCombat: (encounterId: string) => void;
  resolveStoryCombat: (won: boolean) => void;
  retryStoryCombat: () => void;
  recoverToCheckpoint: () => void;
}

const initialSave = loadStorySave();
let notifCounter = 0;

function extractSave(s: StoryStoreState): PersistedStorySaveV2 {
  return {
    version: STORY_SAVE_VERSION,
    locale: s.locale,
    subtitlesEnabled: s.subtitlesEnabled,
    dialogueVolume: s.dialogueVolume,
    currentChapterId: s.currentChapterId,
    currentSceneId: s.currentSceneId,
    unlockedChapters: s.unlockedChapters,
    completedChapters: s.completedChapters,
    completedObjectives: s.completedObjectives,
    flags: s.flags,
    relationships: s.relationships,
    choicesMade: s.choicesMade,
    discoveredClues: s.discoveredClues,
    awardedRewards: s.awardedRewards,
    deliveredMessageIds: s.deliveredMessageIds,
    callLogs: s.callLogs,
    selectedVehicleId: s.selectedVehicleId,
    combatStageIndex: s.combatStageIndex,
    checkpoint: s.checkpoint,
  };
}

function persistStory(s: StoryStoreState): void {
  writeStorySave(extractSave(s));
}

function makeCheckpointFromState(
  s: StoryStoreState,
  chapter: StoryChapterDef,
  sceneId: string
): StoryCheckpoint {
  const scene = chapter.scenes.find((sc) => sc.id === sceneId);
  const pos = scene?.checkpointPos ?? chapter.startPosition;
  const yaw = scene?.checkpointYaw ?? chapter.startYaw;
  return {
    chapterId: chapter.id,
    sceneId,
    position: [...pos],
    yaw,
    completedObjectives: [...s.completedObjectives],
    flags: { ...s.flags },
    relationships: { ...s.relationships },
    choicesMade: { ...s.choicesMade },
    discoveredClues: [...s.discoveredClues],
    deliveredMessageIds: [...s.deliveredMessageIds],
    selectedVehicleId: s.selectedVehicleId,
    combatStageIndex: s.combatStageIndex,
    savedAtMs: Date.now(),
  };
}

export const useStoryStore = create<StoryStoreState>((set, get) => {
  registerCompanionPassengerSync((vid) => set({ sanaPassengerVehicleId: vid }));
  return {
  ...initialSave,
  campaignMode: 'none',
  phoneOpen: false,
  unreadMessagesByContact: {},
  incomingCall: null,
  activeDialogue: null,
  activeCinematic: null,
  conversationOutOfRange: false,
  storyCombat: {
    status: 'idle',
    encounterId: null,
    stageIndex: initialSave.combatStageIndex ?? 0,
    retryCount: 0,
  },
  storyMood: 'normal',
  chapterSummaryOpen: false,
  sanaPassengerVehicleId: null,
  kalyaniPlayerOpen: false,
  phoneNotification: null,
  pendingPlayerTeleport: null,

  hasResumableStory: () => {
    const s = get();
    return Boolean(s.currentChapterId && s.currentSceneId && !s.completedChapters.includes(s.currentChapterId));
  },

  getCurrentChapter: () => getStoryChapter(get().currentChapterId),

  getMessagesForContact: (contactId) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    if (!chapter) return [];
    const out: StoryPhoneMessageRecord[] = [];
    for (const msgId of s.deliveredMessageIds) {
      const def: PhoneMessageDef | undefined = chapter.messages[msgId];
      if (!def || def.contactId !== contactId) continue;
      out.push({
        id: def.id,
        contactId: def.contactId,
        sender: def.sender,
        text: def.text,
        timestampLabel: def.timestampLabel,
        read: (s.unreadMessagesByContact[contactId] ?? 0) === 0,
        waypoint: def.waypoint,
      });
    }
    return out;
  },

  getTotalUnreadCount: () => {
    const unread = get().unreadMessagesByContact;
    return Object.values(unread).reduce((acc, n) => acc + n, 0);
  },

  getCurrentDialogueView: () => {
    const s = get();
    const active = s.activeDialogue;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!active || !chapter) return null;
    const tree = chapter.dialogues[active.treeId];
    const node = tree?.nodes[active.nodeId];
    if (!tree || !node) return null;
    const line = node.lines[active.lineIndex];
    if (!line) return null;
    const hasMoreLines = active.lineIndex < node.lines.length - 1;
    const choices = hasMoreLines
      ? []
      : filterAvailableChoices(node.choices, {
          flags: s.flags,
          relationships: s.relationships,
          choicesMade: s.choicesMade,
          discoveredClues: s.discoveredClues,
        });
    const charDef = getStoryCharacter(line.speakerId);
    const speakerName = line.speakerLabelOverride
      ? resolveLocalizedText(line.speakerLabelOverride, s.locale)
      : resolveLocalizedText(charDef.displayName, s.locale);

    return {
      treeId: active.treeId,
      nodeId: active.nodeId,
      speakerId: line.speakerId,
      speakerName,
      emotion: line.emotion,
      text: resolveLocalizedText(line.text, s.locale),
      voiceAssetId: line.voiceAssetId,
      hasMoreLines,
      choices,
      source: active.source,
      lineId: line.id,
      lineStartedAtMs: active.lineStartedAtMs,
      arenaCenter: node.arenaCenter,
      arenaRadius: node.arenaRadius,
    };
  },

  startNewStory: (chapterId = 'ch1_unknown_call') => {
    const chapter = getStoryChapter(chapterId);
    if (!chapter) return;
    const baseRel = { ...DEFAULT_RELATIONSHIPS };
    const startScene = chapter.scenes.find((sc) => sc.id === chapter.startSceneId);
    set({
      campaignMode: 'story',
      currentChapterId: chapter.id,
      currentSceneId: chapter.startSceneId,
      completedObjectives: [],
      flags: {},
      relationships: baseRel,
      choicesMade: {},
      discoveredClues: [],
      deliveredMessageIds: [],
      callLogs: [],
      selectedVehicleId: null,
      combatStageIndex: 0,
      unreadMessagesByContact: {},
      incomingCall: null,
      activeDialogue: null,
      activeCinematic: null,
      phoneOpen: false,
      chapterSummaryOpen: false,
      sanaPassengerVehicleId: null,
      kalyaniPlayerOpen: false,
      phoneNotification: null,
      storyMood: startScene?.mood ?? 'normal',
      storyCombat: { status: 'idle', encounterId: null, stageIndex: 0, retryCount: 0 },
      pendingPlayerTeleport: {
        position: [...chapter.startPosition],
        yaw: chapter.startYaw,
      },
      checkpoint: null,
    });
    useSanaCompanionStore.getState().resetCompanion();
    const initialEffects = startScene?.onEnterEffects ?? [];
    if (initialEffects.length > 0) {
      get().applyEffects(initialEffects);
    }
    const nextCp = makeCheckpointFromState(get(), chapter, chapter.startSceneId);
    set({ checkpoint: nextCp });
    persistStory(get());
  },

  resumeStory: () => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    if (!chapter || !s.currentSceneId) return false;
    const scene = chapter.scenes.find((sc) => sc.id === s.currentSceneId);
    const cp = s.checkpoint;
    const pos = cp?.position ?? scene?.checkpointPos ?? chapter.startPosition;
    const yaw = cp?.yaw ?? scene?.checkpointYaw ?? chapter.startYaw;

    set({
      campaignMode: 'story',
      phoneOpen: false,
      incomingCall: null,
      activeDialogue: null,
      activeCinematic: null,
      chapterSummaryOpen: false,
      storyCombat: {
        status: 'idle',
        encounterId: null,
        stageIndex: cp?.combatStageIndex ?? s.combatStageIndex ?? 0,
        retryCount: 0,
      },
      storyMood: scene?.mood ?? 'normal',
      pendingPlayerTeleport: { position: [...pos], yaw },
    });

    const nextObj = findNextChapterObjective(chapter, s.currentSceneId, s.completedObjectives);
    if (nextObj?.marker && nextObj.markerLabel) {
      useGameStore.getState().setMapDestination({
        x: nextObj.marker[0],
        z: nextObj.marker[1],
        label: resolveLocalizedText(nextObj.markerLabel, s.locale),
      });
    }
    return true;
  },

  restartChapter: (chapterId = 'ch1_unknown_call') => {
    get().startNewStory(chapterId);
  },

  enterFreeRoam: (preserveSanaRide = false) => {
    const prev = get();
    const nextRide = preserveSanaRide ? prev.sanaPassengerVehicleId : null;
    set({
      campaignMode: 'free_roam',
      incomingCall: null,
      activeDialogue: null,
      activeCinematic: null,
      phoneOpen: false,
      chapterSummaryOpen: false,
      sanaPassengerVehicleId: nextRide,
      kalyaniPlayerOpen: preserveSanaRide ? prev.kalyaniPlayerOpen : false,
      storyMood: 'normal',
      storyCombat: { status: 'idle', encounterId: null, stageIndex: 0, retryCount: 0 },
    });
    if (prev.completedChapters.includes('ch1_unknown_call') || prev.flags.sana_following) {
      useSanaCompanionStore
        .getState()
        .unlockAfterChapterOne(nextRide ? 'riding_passenger' : 'following', nextRide);
    }
    if (!preserveSanaRide) {
      useGameStore.getState().setMapDestination(null);
    }
  },

  resetStoryProgressConfirmed: () => {
    useSanaCompanionStore.getState().resetCompanion();
    const s = get();
    set({
      ...DEFAULT_PERSISTED_STORY,
      locale: s.locale,
      subtitlesEnabled: s.subtitlesEnabled,
      dialogueVolume: s.dialogueVolume,
      relationships: { ...DEFAULT_RELATIONSHIPS },
      campaignMode: 'none',
      phoneOpen: false,
      unreadMessagesByContact: {},
      incomingCall: null,
      activeDialogue: null,
      activeCinematic: null,
      storyCombat: { status: 'idle', encounterId: null, stageIndex: 0, retryCount: 0 },
      storyMood: 'normal',
      chapterSummaryOpen: false,
      sanaPassengerVehicleId: null,
      kalyaniPlayerOpen: false,
      phoneNotification: null,
      pendingPlayerTeleport: null,
    });
    persistStory(get());
  },

  dismissChapterSummary: () => set({ chapterSummaryOpen: false }),
  clearPendingTeleport: () => set({ pendingPlayerTeleport: null }),

  setLocale: (locale) => {
    set({ locale });
    persistStory(get());
  },

  setSubtitlesEnabled: (subtitlesEnabled) => {
    set({ subtitlesEnabled });
    persistStory(get());
  },

  setDialogueVolume: (dialogueVolume) => {
    const clamped = Math.min(1, Math.max(0, dialogueVolume));
    set({ dialogueVolume: clamped });
    persistStory(get());
  },

  setSelectedVehicleId: (selectedVehicleId) => {
    set({ selectedVehicleId });
    persistStory(get());
  },

  setSanaPassengerVehicleId: (sanaPassengerVehicleId) => set({ sanaPassengerVehicleId }),

  setKalyaniPlayerOpen: (kalyaniPlayerOpen) => set({ kalyaniPlayerOpen }),

  grantStoryRewardOnce: (rewardId, amount, title) => {
    const s = get();
    if (s.awardedRewards.includes(rewardId)) return false;
    set({ awardedRewards: [...s.awardedRewards, rewardId] });
    persistStory(get());
    useProgressionStore.getState().awardStoryXp(rewardId, amount, title);
    return true;
  },

  applyEffects: (effects) => {
    for (const eff of effects) {
      const s = get();
      switch (eff.type) {
        case 'set_flag':
          set({ flags: { ...s.flags, [eff.key]: eff.value } });
          if (eff.key === 'kalyani_player_open' && eff.value === true) {
            set({ kalyaniPlayerOpen: true });
          }
          break;
        case 'adjust_relationship':
          set({
            relationships: {
              ...s.relationships,
              [eff.key]: (s.relationships[eff.key] ?? 0) + eff.delta,
            },
          });
          break;
        case 'record_choice':
          set({ choicesMade: { ...s.choicesMade, [eff.choiceId]: eff.optionId } });
          break;
        case 'add_clue':
          get().discoverClue(eff.clueId);
          break;
        case 'deliver_message':
          get().deliverMessage(eff.messageId);
          break;
        case 'trigger_call':
          get().triggerIncomingCall(eff.callId);
          break;
        case 'set_waypoint':
          useGameStore.getState().setMapDestination({
            x: eff.x,
            z: eff.z,
            label: resolveLocalizedText(eff.label, s.locale),
          });
          break;
        case 'complete_objective':
          get().completeObjective(eff.objectiveId);
          break;
        case 'advance_scene':
          get().advanceToScene(eff.sceneId, eff.saveCheckpoint ?? true);
          break;
        case 'start_cinematic':
          get().startCinematic(eff.sequenceId);
          break;
        case 'start_dialogue':
          get().startDialogue(eff.treeId, eff.source ?? 'world', undefined, eff.nodeId);
          break;
        case 'start_combat':
          get().beginStoryCombat(eff.encounterId);
          break;
        case 'set_mood':
          set({ storyMood: eff.mood });
          break;
        case 'award_xp':
          get().grantStoryRewardOnce(
            eff.rewardId,
            eff.amount,
            eff.title ? resolveLocalizedText(eff.title, s.locale) : undefined
          );
          break;
        case 'complete_chapter': {
          const ch = getStoryChapter(eff.chapterId);
          const alreadyDone = s.completedChapters.includes(eff.chapterId);
          set({
            completedChapters: alreadyDone
              ? s.completedChapters
              : [...s.completedChapters, eff.chapterId],
            chapterSummaryOpen: true,
            storyMood: 'normal',
          });
          if (eff.chapterId === 'ch1_unknown_call') {
            useSanaCompanionStore
              .getState()
              .unlockAfterChapterOne(
                s.sanaPassengerVehicleId ? 'riding_passenger' : 'following',
                s.sanaPassengerVehicleId
              );
          }
          if (ch) {
            get().grantStoryRewardOnce(
              `chapter_complete_${ch.id}`,
              ch.completionXp,
              resolveLocalizedText(ch.title, s.locale)
            );
          }
          break;
        }
      }
    }
    persistStory(get());
  },

  advanceToScene: (sceneId, saveCheckpoint = true) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    if (!chapter) return;
    const scene = chapter.scenes.find((sc) => sc.id === sceneId);
    if (!scene) return;

    set({
      currentSceneId: sceneId,
      storyMood: scene.mood,
    });

    if (scene.onEnterEffects && scene.onEnterEffects.length > 0) {
      get().applyEffects(scene.onEnterEffects);
    }

    const nextObj = findNextChapterObjective(chapter, sceneId, get().completedObjectives);
    if (nextObj?.marker && nextObj.markerLabel) {
      useGameStore.getState().setMapDestination({
        x: nextObj.marker[0],
        z: nextObj.marker[1],
        label: resolveLocalizedText(nextObj.markerLabel, get().locale),
      });
    }

    if (saveCheckpoint) {
      const cp = makeCheckpointFromState(get(), chapter, sceneId);
      set({ checkpoint: cp });
    }
    persistStory(get());
  },

  completeObjective: (objectiveId) => {
    const s = get();
    if (s.completedObjectives.includes(objectiveId)) return;
    const chapter = getStoryChapter(s.currentChapterId);
    const obj = chapter?.objectives.find((o) => o.id === objectiveId);
    set({
      completedObjectives: [...s.completedObjectives, objectiveId],
    });
    if (obj?.xpReward && obj.xpReward > 0) {
      get().grantStoryRewardOnce(
        `obj_${objectiveId}`,
        obj.xpReward,
        resolveLocalizedText(obj.label, s.locale)
      );
    }
    if (chapter) {
      const nextObj = findNextChapterObjective(chapter, get().currentSceneId, get().completedObjectives);
      if (nextObj?.marker && nextObj.markerLabel) {
        useGameStore.getState().setMapDestination({
          x: nextObj.marker[0],
          z: nextObj.marker[1],
          label: resolveLocalizedText(nextObj.markerLabel, get().locale),
        });
      }
    }
    persistStory(get());
  },

  discoverClue: (clueId) => {
    const s = get();
    if (s.discoveredClues.includes(clueId)) return;
    set({ discoveredClues: [...s.discoveredClues, clueId] });
    const chapter = getStoryChapter(s.currentChapterId);
    const clue = chapter?.clues.find((c) => c.id === clueId);
    if (clue) {
      notifCounter += 1;
      set({
        phoneNotification: {
          id: notifCounter,
          title: resolveLocalizedText(clue.title, s.locale),
          body: resolveLocalizedText(clue.summary, s.locale),
        },
      });
    }
    persistStory(get());
  },

  setPhoneOpen: (phoneOpen) => set({ phoneOpen }),
  togglePhone: () => set((s) => ({ phoneOpen: !s.phoneOpen })),

  deliverMessage: (messageId, silent = false) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    const def = chapter?.messages[messageId];
    if (!chapter || !def) return;
    if (s.deliveredMessageIds.includes(messageId)) return;

    const prevUnread = s.unreadMessagesByContact[def.contactId] ?? 0;
    const contact = chapter.contacts.find((c) => c.id === def.contactId);
    const title = contact ? resolveLocalizedText(contact.displayName, s.locale) : 'Message';
    const body = resolveLocalizedText(def.text, s.locale);

    notifCounter += 1;
    set({
      deliveredMessageIds: [...s.deliveredMessageIds, messageId],
      unreadMessagesByContact: {
        ...s.unreadMessagesByContact,
        [def.contactId]: prevUnread + 1,
      },
      phoneNotification: silent
        ? s.phoneNotification
        : {
            id: notifCounter,
            title,
            body,
            contactId: def.contactId,
          },
    });
    persistStory(get());
  },

  markContactRead: (contactId) => {
    const s = get();
    if (!s.unreadMessagesByContact[contactId]) return;
    set({
      unreadMessagesByContact: {
        ...s.unreadMessagesByContact,
        [contactId]: 0,
      },
    });
  },

  triggerIncomingCall: (callId) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    const callDef: PhoneCallDef | undefined = chapter?.calls[callId];
    if (!callDef) return;
    if (s.incomingCall?.callId === callId) return;
    set({
      incomingCall: {
        callId: callDef.id,
        contactId: callDef.contactId,
        startedAtMs: Date.now(),
        ringDurationSec: callDef.ringDurationSec,
      },
    });
  },

  acceptIncomingCall: () => {
    const s = get();
    const inc = s.incomingCall;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!inc || !chapter) return false;
    const callDef = chapter.calls[inc.callId];
    if (!callDef) return false;

    const logEntry: StoryCallLogEntry = {
      id: `clog_${Date.now()}_${inc.callId}`,
      callId: inc.callId,
      contactId: inc.contactId,
      direction: 'incoming',
      status: 'answered',
      timestampLabel: 'Now',
    };
    set({
      incomingCall: null,
      phoneOpen: false,
      callLogs: [logEntry, ...s.callLogs].slice(0, 30),
    });

    const started = get().startDialogue(callDef.dialogueTreeId, 'phone', callDef.id);
    if (!started && callDef.onAnsweredEffects) {
      get().applyEffects(callDef.onAnsweredEffects);
    }
    persistStory(get());
    return true;
  },

  declineIncomingCall: (timedOut = false) => {
    const s = get();
    const inc = s.incomingCall;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!inc || !chapter) return;
    const callDef = chapter.calls[inc.callId];
    const logEntry: StoryCallLogEntry = {
      id: `clog_${Date.now()}_${inc.callId}`,
      callId: inc.callId,
      contactId: inc.contactId,
      direction: 'incoming',
      status: timedOut ? 'missed' : 'declined',
      timestampLabel: 'Now',
    };
    set({
      incomingCall: null,
      callLogs: [logEntry, ...s.callLogs].slice(0, 30),
    });
    if (callDef?.onMissedEffects) {
      get().applyEffects(callDef.onMissedEffects);
    } else if (callDef?.missedFallbackMessageId) {
      get().deliverMessage(callDef.missedFallbackMessageId);
    }
    persistStory(get());
  },

  callbackContact: (contactId) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    if (!chapter) return 'sent_status';

    const matchingCall = Object.values(chapter.calls).find((c) => c.contactId === contactId);
    if (matchingCall) {
      const answeredKey = `callback_done_${matchingCall.id}`;
      const alreadyAnswered =
        (matchingCall.id === 'call_unknown_1' && Boolean(s.flags.answered_unknown_call)) ||
        Boolean(s.flags[answeredKey]);

      if (!alreadyAnswered) {
        const logEntry: StoryCallLogEntry = {
          id: `clog_${Date.now()}_${matchingCall.id}`,
          callId: matchingCall.id,
          contactId,
          direction: 'outgoing',
          status: 'answered',
          timestampLabel: 'Now',
        };
        set({
          phoneOpen: false,
          callLogs: [logEntry, ...s.callLogs].slice(0, 30),
          flags: { ...s.flags, [answeredKey]: true },
        });
        get().startDialogue(matchingCall.dialogueTreeId, 'phone', matchingCall.id);
        persistStory(get());
        return 'started_call';
      }
    }

    if (contactId === 'contact_sana') {
      get().deliverMessage('msg_sana_unreachable');
    } else {
      notifCounter += 1;
      const contact = chapter.contacts.find((c) => c.id === contactId);
      set({
        phoneNotification: {
          id: notifCounter,
          title: contact ? resolveLocalizedText(contact.displayName, s.locale) : 'Call',
          body: 'No answer on callback. Check your latest messages.',
          contactId,
        },
      });
    }
    return 'sent_status';
  },

  dismissPhoneNotification: () => set({ phoneNotification: null }),

  setConversationOutOfRange: (conversationOutOfRange) => set({ conversationOutOfRange }),

  startDialogue: (treeId, source = 'world', sourceCallId, nodeId) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    const tree = chapter?.dialogues[treeId];
    if (!tree) return false;
    const entryId = nodeId ?? tree.entryNodeId;
    const entryNode = tree.nodes[entryId];
    if (!entryNode || entryNode.lines.length === 0) return false;

    void ensureSocialClipsLoaded();
    const effectiveSource =
      entryNode.interactionMode === 'INTERACTIVE_CONVERSATION' ? 'interactive' : source;
    const firstLine = entryNode.lines[0];
    set({
      conversationOutOfRange: false,
      activeDialogue: {
        treeId,
        nodeId: entryId,
        lineIndex: 0,
        source: effectiveSource,
        sourceCallId,
        lineStartedAtMs: Date.now(),
        history: [
          {
            speakerId: firstLine.speakerId,
            text: firstLine.text,
            emotion: firstLine.emotion,
          },
        ],
      },
    });
    return true;
  },

  advanceDialogue: () => {
    const s = get();
    const active = s.activeDialogue;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!active || !chapter) return;
    const tree = chapter.dialogues[active.treeId];
    const node = tree?.nodes[active.nodeId];
    if (!tree || !node) {
      set({ activeDialogue: null, conversationOutOfRange: false });
      return;
    }

    if (active.lineIndex < node.lines.length - 1) {
      const nextIdx = active.lineIndex + 1;
      const nextLine = node.lines[nextIdx];
      set({
        activeDialogue: {
          ...active,
          lineIndex: nextIdx,
          lineStartedAtMs: Date.now(),
          history: [
            ...active.history,
            {
              speakerId: nextLine.speakerId,
              text: nextLine.text,
              emotion: nextLine.emotion,
            },
          ],
        },
      });
      return;
    }

    const availableChoices = filterAvailableChoices(node.choices, {
      flags: s.flags,
      relationships: s.relationships,
      choicesMade: s.choicesMade,
      discoveredClues: s.discoveredClues,
    });
    if (availableChoices.length > 0) return;

    const exitEffects = node.onExitEffects ? [...node.onExitEffects] : [];
    const nextNodeId = node.nextNodeId ?? null;
    if (nextNodeId && tree.nodes[nextNodeId]) {
      const nextNode = tree.nodes[nextNodeId];
      const firstLine = nextNode.lines[0];
      set({
        conversationOutOfRange: false,
        activeDialogue: {
          ...active,
          nodeId: nextNodeId,
          lineIndex: 0,
          source:
            nextNode.interactionMode === 'INTERACTIVE_CONVERSATION'
              ? 'interactive'
              : active.source,
          lineStartedAtMs: Date.now(),
          history: firstLine
            ? [
                ...active.history,
                {
                  speakerId: firstLine.speakerId,
                  text: firstLine.text,
                  emotion: firstLine.emotion,
                },
              ]
            : active.history,
        },
      });
      if (exitEffects.length > 0) get().applyEffects(exitEffects);
      return;
    }

    const callId = active.sourceCallId;
    set({ activeDialogue: null, conversationOutOfRange: false });
    if (exitEffects.length > 0) get().applyEffects(exitEffects);
    if (callId && chapter.calls[callId]?.onAnsweredEffects) {
      get().applyEffects(chapter.calls[callId].onAnsweredEffects!);
    }
  },

  selectDialogueChoice: (choiceId) => {
    const s = get();
    const active = s.activeDialogue;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!active || !chapter) return;
    const tree = chapter.dialogues[active.treeId];
    const node = tree?.nodes[active.nodeId];
    if (!tree || !node) return;

    const available = filterAvailableChoices(node.choices, {
      flags: s.flags,
      relationships: s.relationships,
      choicesMade: s.choicesMade,
      discoveredClues: s.discoveredClues,
    });
    const picked = available.find((c) => c.id === choiceId);
    if (!picked) return;

    if (picked.effects && picked.effects.length > 0) {
      get().applyEffects(picked.effects);
    }

    const exitEffects = node.onExitEffects ? [...node.onExitEffects] : [];
    if (picked.nextNodeId && tree.nodes[picked.nextNodeId]) {
      const nextNode = tree.nodes[picked.nextNodeId];
      const firstLine = nextNode.lines[0];
      set({
        activeDialogue: {
          ...get().activeDialogue!,
          nodeId: picked.nextNodeId,
          lineIndex: 0,
          history: firstLine
            ? [
                ...active.history,
                {
                  speakerId: firstLine.speakerId,
                  text: firstLine.text,
                  emotion: firstLine.emotion,
                },
              ]
            : active.history,
        },
      });
      if (exitEffects.length > 0) get().applyEffects(exitEffects);
      return;
    }

    const callId = active.sourceCallId;
    set({ activeDialogue: null });
    if (exitEffects.length > 0) get().applyEffects(exitEffects);
    if (callId && chapter.calls[callId]?.onAnsweredEffects) {
      get().applyEffects(chapter.calls[callId].onAnsweredEffects!);
    }
  },

  closeDialogue: () => {
    const s = get();
    const active = s.activeDialogue;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!active) return;
    const callId = active.sourceCallId;
    set({ activeDialogue: null });
    if (callId && chapter?.calls[callId]?.onAnsweredEffects) {
      get().applyEffects(chapter.calls[callId].onAnsweredEffects!);
    }
  },

  startCinematic: (sequenceId) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    const seq = chapter?.cinematics[sequenceId];
    if (!seq || seq.shots.length === 0) return false;
    void ensureSocialClipsLoaded();
    set({
      conversationOutOfRange: false,
      activeCinematic: {
        sequenceId,
        shotIndex: 0,
        elapsedInShotSec: 0,
        paused: false,
        ended: false,
      },
      storyMood: seq.mood,
      phoneOpen: false,
    });
    return true;
  },

  stepCinematic: (dtSec) => {
    const s = get();
    const cin = s.activeCinematic;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!cin || cin.paused || cin.ended || !chapter) return;
    const seq = chapter.cinematics[cin.sequenceId];
    const shot = seq?.shots[cin.shotIndex];
    if (!seq || !shot) {
      get().finishCinematic();
      return;
    }
    const nextElapsed = cin.elapsedInShotSec + Math.max(0, dtSec);
    if (nextElapsed >= shot.durationSec && !shot.waitForAdvance) {
      get().advanceCinematicShot();
    } else {
      set({
        activeCinematic: {
          ...cin,
          elapsedInShotSec: nextElapsed,
        },
      });
    }
  },

  advanceCinematicShot: () => {
    const s = get();
    const cin = s.activeCinematic;
    const chapter = getStoryChapter(s.currentChapterId);
    if (!cin || !chapter) return;
    const seq = chapter.cinematics[cin.sequenceId];
    if (!seq) {
      get().finishCinematic();
      return;
    }
    if (cin.shotIndex + 1 < seq.shots.length) {
      set({
        activeCinematic: {
          ...cin,
          shotIndex: cin.shotIndex + 1,
          elapsedInShotSec: 0,
        },
      });
    } else {
      get().finishCinematic();
    }
  },

  toggleCinematicPause: () => {
    const cin = get().activeCinematic;
    if (!cin) return;
    const chapter = getStoryChapter(get().currentChapterId);
    const seq = chapter?.cinematics[cin.sequenceId];
    if (seq && !seq.pausable) return;
    set({ activeCinematic: { ...cin, paused: !cin.paused } });
  },

  skipCinematic: () => {
    const cin = get().activeCinematic;
    if (!cin) return;
    const chapter = getStoryChapter(get().currentChapterId);
    const seq = chapter?.cinematics[cin.sequenceId];
    if (seq && !seq.skippable) return;
    get().finishCinematic();
  },

  finishCinematic: () => {
    const s = get();
    const cin = s.activeCinematic;
    if (!cin) return;
    const chapter = getStoryChapter(s.currentChapterId);
    const seq = chapter?.cinematics[cin.sequenceId];
    set({ activeCinematic: null });
    if (seq?.restorePlayerPos) {
      set({
        pendingPlayerTeleport: {
          position: [...seq.restorePlayerPos],
          yaw: seq.restorePlayerYaw ?? 0,
        },
      });
    }
    if (seq?.onCompleteEffects) {
      get().applyEffects(seq.onCompleteEffects);
    }
  },

  beginStoryCombat: (encounterId) => {
    const idx = Math.max(
      0,
      SEQUENTIAL_COMBAT_ENCOUNTERS.indexOf(encounterId as (typeof SEQUENTIAL_COMBAT_ENCOUNTERS)[number])
    );
    set((s) => ({
      combatStageIndex: idx,
      storyCombat: {
        status: 'active',
        encounterId,
        stageIndex: idx,
        retryCount: s.storyCombat.retryCount,
      },
      storyMood: 'combat',
      activeDialogue: null,
      activeCinematic: null,
      phoneOpen: false,
    }));
  },

  resolveStoryCombat: (won) => {
    const s = get();
    const chapter = getStoryChapter(s.currentChapterId);
    const encId = s.storyCombat.encounterId;
    const enc = encId ? chapter?.encounters[encId] : undefined;
    if (!won) {
      set({
        storyCombat: {
          status: 'defeat',
          encounterId: encId,
          stageIndex: s.storyCombat.stageIndex,
          retryCount: s.storyCombat.retryCount,
        },
        storyMood: 'suspense',
      });
      return;
    }

    if (enc?.onVictoryEffects) {
      get().applyEffects(enc.onVictoryEffects);
    }

    const nextStage = s.storyCombat.stageIndex + 1;
    if (nextStage < SEQUENTIAL_COMBAT_ENCOUNTERS.length) {
      const nextEncId = SEQUENTIAL_COMBAT_ENCOUNTERS[nextStage];
      set({
        combatStageIndex: nextStage,
        storyCombat: {
          status: 'active',
          encounterId: nextEncId,
          stageIndex: nextStage,
          retryCount: 0,
        },
        storyMood: 'combat',
      });
      persistStory(get());
    } else {
      set({
        combatStageIndex: nextStage,
        storyCombat: {
          status: 'victory',
          encounterId: null,
          stageIndex: nextStage,
          retryCount: 0,
        },
        storyMood: 'emotional',
      });
      persistStory(get());
    }
  },

  retryStoryCombat: () => {
    set((s) => {
      const encId =
        s.storyCombat.encounterId ??
        SEQUENTIAL_COMBAT_ENCOUNTERS[s.combatStageIndex] ??
        'enc_vikram';
      return {
        storyCombat: {
          status: 'active',
          encounterId: encId,
          stageIndex: s.storyCombat.stageIndex,
          retryCount: s.storyCombat.retryCount + 1,
        },
        storyMood: 'combat',
      };
    });
  },

  recoverToCheckpoint: () => {
    const s = get();
    const cp = s.checkpoint;
    if (!cp) {
      get().restartChapter(s.currentChapterId ?? 'ch1_unknown_call');
      return;
    }
    set({
      currentChapterId: cp.chapterId,
      currentSceneId: cp.sceneId,
      completedObjectives: [...cp.completedObjectives],
      flags: { ...cp.flags },
      relationships: { ...cp.relationships },
      choicesMade: { ...cp.choicesMade },
      discoveredClues: [...cp.discoveredClues],
      deliveredMessageIds: [...cp.deliveredMessageIds],
      selectedVehicleId: cp.selectedVehicleId,
      combatStageIndex: cp.combatStageIndex,
      incomingCall: null,
      activeDialogue: null,
      activeCinematic: null,
      storyCombat: {
        status: 'idle',
        encounterId: null,
        stageIndex: cp.combatStageIndex,
        retryCount: 0,
      },
      pendingPlayerTeleport: { position: [...cp.position], yaw: cp.yaw },
    });
    persistStory(get());
  },
  };
});
