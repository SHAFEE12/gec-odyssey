import { getNormalizedAvatarScale } from '../../shared/character/avatarCatalog';
import { getSelectedPlayerAvatarUrl } from '../character/characterStore';
import { ALL_CHARACTER_ANIM_STATES, mapAnimationClips } from '../character/skeletalAnimationAdapter';
import { mapCombatClips, REQUIRED_COMBAT_CLIPS } from '../combat/combatAnimation';
import { CharacterAnimationMappingReport, StoryCharacterDef, StoryCharacterId } from './storyTypes';

/**
 * Inspects GLB clip names against GEC-ODYSSEY's locomotion and combat animation adapters
 * and explicitly reports mapped vs. missing clips so fallback pose solvers are transparent.
 */
export function buildCharacterAnimationReport(
  modelClipsFound: string[],
  combatCapable: boolean
): CharacterAnimationMappingReport {
  const loco = mapAnimationClips(modelClipsFound);
  const combat = mapCombatClips(modelClipsFound);
  return {
    modelClipsFound: [...modelClipsFound],
    mappedLocomotion: loco.mapped,
    missingLocomotion: loco.missing,
    usesProceduralBoneSolver: loco.missing.length > 0,
    combatAdapterReady: combatCapable,
    missingCombatClips: combatCapable ? [...combat.missing] : [...REQUIRED_COMBAT_CLIPS],
    notes:
      loco.missing.length === ALL_CHARACTER_ANIM_STATES.length
        ? 'Embedded GLB clip is a static/single take; runtime uses AvatarPoseSolver, social-animations.json, and combatPlayback.'
        : `Mapped ${Object.keys(loco.mapped).length}/${ALL_CHARACTER_ANIM_STATES.length} locomotion clips.`,
  };
}

/**
 * Final Chapter One Story Character Registry ("The Betrayal — The Unknown Call").
 * Saleem resolves dynamically from the user's selected playable avatar.
 */
export const STORY_CHARACTERS: Record<StoryCharacterId, StoryCharacterDef> = {
  char_protagonist: {
    id: 'char_protagonist',
    displayName: { en: 'Saleem', hi: 'सलीम' },
    shortName: 'Saleem',
    role: { en: 'Protagonist · College Student', hi: 'मुख्य पात्र · कॉलेज छात्र' },
    affiliation: { en: 'GEC Sheikhpura', hi: 'GEC शेखपुरा' },
    modelUrl: getSelectedPlayerAvatarUrl(),
    scale: getNormalizedAvatarScale(getSelectedPlayerAvatarUrl()),
    appearance: {
      gender: 'male',
      build: 'User-selected playable avatar rig',
      attireSummary: 'Consistent with player selection across gameplay, cinematics, vehicles, and combat',
      accentColor: '#eae7df',
    },
    personality: 'Thoughtful, loyal to Sana, calm until pushed into a corner.',
    baseRelationships: {
      bond_sana: 3,
      trust_riya: 2,
      composure: 1,
      caution: 0,
    },
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'calm',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], true),
    },
    dialogueVoiceProfile: {
      pitchHint: 'mid',
      voiceAssetPrefix: 'voice.ch1.saleem',
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Uses user-selected playable avatar (model.glb: 54-joint rig + 72 Head_Mesh morphs).',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_sana: {
    id: 'char_sana',
    displayName: { en: 'Sana', hi: 'सना' },
    shortName: 'Sana',
    role: { en: 'Saleem’s Girlfriend', hi: 'सलीम की साथी' },
    affiliation: { en: 'GEC Sheikhpura', hi: 'GEC शेखपुरा' },
    modelUrl: '/assets/models/model%20(12).glb',
    scale: getNormalizedAvatarScale('/assets/models/model%20(12).glb'),
    appearance: {
      gender: 'female',
      build: '54-joint dynamic Avaturn rig (model (12).glb)',
      attireSummary: 'Dynamic realistic female avatar #12 with full facial rig',
      accentColor: '#7ea89a',
    },
    personality: 'Warm, grounded, observant, and trusts Saleem deeply.',
    baseRelationships: {
      bond_sana: 3,
    },
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'warm',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], false),
    },
    dialogueVoiceProfile: {
      pitchHint: 'mid',
      voiceAssetPrefix: 'voice.ch1.sana',
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Full Avaturn 54-joint rig (model (12).glb) with 72 Head_Mesh morphs and eye bones.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_riya: {
    id: 'char_riya',
    displayName: { en: 'Riya', hi: 'रिया' },
    shortName: 'Riya',
    role: { en: 'Close Friend', hi: 'करीबी दोस्त' },
    affiliation: { en: 'GEC Sheikhpura', hi: 'GEC शेखपुरा' },
    modelUrl: '/assets/models/model%20(13).glb',
    scale: getNormalizedAvatarScale('/assets/models/model%20(13).glb'),
    appearance: {
      gender: 'female',
      build: '54-joint dynamic Avaturn rig (model (13).glb)',
      attireSummary: 'Dynamic realistic female avatar #13 with full facial rig',
      accentColor: '#ac9570',
    },
    personality: 'Playful and familiar on the surface, concealing a calculated betrayal.',
    baseRelationships: {
      trust_riya: 2,
    },
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'guarded',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], false),
    },
    dialogueVoiceProfile: {
      pitchHint: 'high',
      voiceAssetPrefix: 'voice.ch1.riya',
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Full Avaturn 54-joint rig (model (13).glb) with 72 Head_Mesh morphs and eye bones.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_vikram: {
    id: 'char_vikram',
    displayName: { en: 'Vikram', hi: 'विक्रम' },
    shortName: 'Vikram',
    role: { en: 'Main Antagonist', hi: 'मुख्य प्रतिपक्षी' },
    affiliation: { en: 'Abandoned Kiln Yard Crew', hi: 'ईंट भट्ठा समूह' },
    modelUrl: '/assets/models/model%20(2).glb',
    scale: getNormalizedAvatarScale('/assets/models/model%20(2).glb'),
    appearance: {
      gender: 'male',
      build: '54-joint dynamic Avaturn rig (model (2).glb)',
      attireSummary: 'Realistic male avatar #2',
      accentColor: '#c4534a',
    },
    personality: 'Composed, intimidating, and unwilling to let Saleem walk out easily.',
    baseRelationships: {},
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'guarded',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], true),
    },
    dialogueVoiceProfile: {
      pitchHint: 'low',
      voiceAssetPrefix: 'voice.ch1.vikram',
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Full Avaturn 54-joint rig (model (2).glb) with 72 Head_Mesh morphs and eye bones.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_assoc_1: {
    id: 'char_assoc_1',
    displayName: { en: 'Associate 1', hi: 'साथी 1' },
    shortName: 'Associate 1',
    role: { en: 'Vikram’s Companion', hi: 'विक्रम का साथी' },
    affiliation: { en: 'Abandoned Kiln Yard Crew', hi: 'ईंट भट्ठा समूह' },
    modelUrl: '/assets/models/model%20(1).glb',
    scale: getNormalizedAvatarScale('/assets/models/model%20(1).glb'),
    appearance: {
      gender: 'male',
      build: '54-joint dynamic Avaturn rig (model (1).glb)',
      attireSummary: 'Realistic male avatar #1',
      accentColor: '#737970',
    },
    personality: 'Dismissive guard at the courtyard entrance.',
    baseRelationships: {},
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'guarded',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], true),
    },
    dialogueVoiceProfile: {
      pitchHint: 'mid',
      voiceAssetPrefix: null,
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Full Avaturn 54-joint rig (model (1).glb) with 72 Head_Mesh morphs and eye bones.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_assoc_2: {
    id: 'char_assoc_2',
    displayName: { en: 'Associate 2', hi: 'साथी 2' },
    shortName: 'Associate 2',
    role: { en: 'Vikram’s Companion', hi: 'विक्रम का साथी' },
    affiliation: { en: 'Abandoned Kiln Yard Crew', hi: 'ईंट भट्ठा समूह' },
    modelUrl: '/assets/models/model%20(1).glb',
    scale: getNormalizedAvatarScale('/assets/models/model%20(1).glb'),
    appearance: {
      gender: 'male',
      build: '54-joint dynamic Avaturn rig (model (1).glb)',
      attireSummary: 'Realistic male avatar #1 (taller companion scale)',
      accentColor: '#737970',
    },
    personality: 'Terse and confrontational.',
    baseRelationships: {},
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'guarded',
      expectedClips: ['avaturn_animation'],
      fallbackStrategy: 'avatar_pose_solver',
      mappingReport: buildCharacterAnimationReport(['avaturn_animation'], true),
    },
    dialogueVoiceProfile: {
      pitchHint: 'low',
      voiceAssetPrefix: null,
    },
    facialCapabilities: {
      hasMorphTargets: true,
      hasBlink: true,
      hasEyeBones: true,
      hasEyeLookMorphs: true,
      hasJawMorph: true,
      hasVisemes: true,
      notes: 'Full Avaturn 54-joint rig (model (1).glb) with 72 Head_Mesh morphs and eye bones.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: true,
    },
  },

  char_unknown_caller: {
    id: 'char_unknown_caller',
    displayName: { en: 'Unknown Caller', hi: 'अज्ञात कॉलर' },
    shortName: 'Unknown Caller',
    role: { en: 'Mysterious Phone Contact', hi: 'अज्ञात नंबर' },
    affiliation: { en: 'Unverified Signal', hi: 'अज्ञात स्रोत' },
    modelUrl: null,
    scale: 1.0,
    appearance: {
      gender: 'male',
      build: 'Phone contact only (no 3D spawn)',
      attireSummary: 'Masked caller ID',
      accentColor: '#d97706',
    },
    personality: 'Cryptic, urgent, and always one step ahead.',
    baseRelationships: {},
    animationProfile: {
      idleMotion: 'idle',
      walkMotion: 'walk',
      talkMotion: 'urgent',
      expectedClips: [],
      fallbackStrategy: 'none',
      mappingReport: buildCharacterAnimationReport([], false),
    },
    dialogueVoiceProfile: {
      pitchHint: 'low',
      voiceAssetPrefix: 'voice.ch1.unknown',
    },
    facialCapabilities: {
      hasMorphTargets: false,
      hasBlink: false,
      hasEyeBones: false,
      hasEyeLookMorphs: false,
      hasJawMorph: false,
      hasVisemes: false,
      notes: 'Phone-only mysterious contact; no 3D mesh.',
    },
    storyAvailability: {
      chapters: ['ch1_unknown_call'],
      canSpawnInWorld: false,
    },
  },
};

export function getStoryCharacter(id: StoryCharacterId): StoryCharacterDef {
  if (id === 'char_protagonist') {
    const modelUrl = getSelectedPlayerAvatarUrl();
    return {
      ...STORY_CHARACTERS.char_protagonist,
      modelUrl,
      scale: getNormalizedAvatarScale(modelUrl),
    };
  }
  return STORY_CHARACTERS[id];
}

export function listMissingStoryAnimations(): Array<{
  characterId: StoryCharacterId;
  modelUrl: string | null;
  missingLocomotionCount: number;
  missingCombatCount: number;
  notes: string;
}> {
  return Object.values(STORY_CHARACTERS).map((c) => ({
    characterId: c.id,
    modelUrl: c.modelUrl,
    missingLocomotionCount: c.animationProfile.mappingReport.missingLocomotion.length,
    missingCombatCount: c.animationProfile.mappingReport.missingCombatClips.length,
    notes: c.animationProfile.mappingReport.notes,
  }));
}

export interface DynamicFemaleAvatarEntry {
  filename: string;
  modelUrl: string;
  assignedRole: string;
}

export const DYNAMIC_FEMALE_AVATAR_INVENTORY: readonly DynamicFemaleAvatarEntry[] = [
  { filename: 'model (11).glb', modelUrl: '/assets/models/model%20(11).glb', assignedRole: 'Campus NPC (Ananya)' },
  { filename: 'model (12).glb', modelUrl: '/assets/models/model%20(12).glb', assignedRole: 'Sana (Chapter One)' },
  { filename: 'model (13).glb', modelUrl: '/assets/models/model%20(13).glb', assignedRole: 'Riya (Chapter One)' },
  { filename: 'model (14).glb', modelUrl: '/assets/models/model%20(14).glb', assignedRole: 'Campus NPC / Future Story' },
  { filename: 'model (15).glb', modelUrl: '/assets/models/model%20(15).glb', assignedRole: 'Campus NPC / Future Story' },
  { filename: 'model (16).glb', modelUrl: '/assets/models/model%20(16).glb', assignedRole: 'Campus NPC / Future Story' },
  { filename: 'model (17).glb', modelUrl: '/assets/models/model%20(17).glb', assignedRole: 'Campus NPC / Future Story' },
  { filename: 'model (18).glb', modelUrl: '/assets/models/model%20(18).glb', assignedRole: 'Campus NPC / Future Story' },
];
