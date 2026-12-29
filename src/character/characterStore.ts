import { create } from 'zustand';
import { avatarFor, sanitizeAvatarId } from '../../shared/character/avatarCatalog';
import {
  BackpackStyle,
  BottomStyle,
  CharacterAppearance,
  CharacterGender,
  HairStyle,
  TopStyle,
} from './characterTypes';

const CHAR_STORAGE_KEY = 'gec_odyssey_character_v1';
const CHAR_SCHEMA_VERSION = 1;

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  avatarId: 'original',
  displayName: 'GEC Student',
  gender: 'male',
  hairStyle: 'short',
  hairColor: '#1f1b18',
  skinColor: '#d8a27c',
  topStyle: 'tshirt',
  topColor: '#8f2424',
  bottomStyle: 'trousers',
  bottomColor: '#b79f78',
  shoeColor: '#23272e',
  backpackStyle: 'classic',
  backpackColor: '#23272e',
};

interface PersistedCharacterV1 {
  version: number;
  appearance: CharacterAppearance;
}

const VALID_GENDERS: CharacterGender[] = ['male', 'female'];
const VALID_HAIRS: HairStyle[] = ['short', 'parted', 'ponytail', 'bun'];
const VALID_TOPS: TopStyle[] = ['tshirt', 'shirt'];
const VALID_BOTTOMS: BottomStyle[] = ['jeans', 'trousers'];
const VALID_PACKS: BackpackStyle[] = ['none', 'classic', 'sport'];

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

export function sanitizeAppearance(raw: unknown): CharacterAppearance {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE };
  const p = raw as Partial<CharacterAppearance>;
  return {
    avatarId: sanitizeAvatarId(p.avatarId),
    displayName:
      typeof p.displayName === 'string' && p.displayName.trim().length > 0
        ? p.displayName.trim().slice(0, 20)
        : DEFAULT_APPEARANCE.displayName,
    gender: VALID_GENDERS.includes(p.gender as CharacterGender)
      ? (p.gender as CharacterGender)
      : DEFAULT_APPEARANCE.gender,
    hairStyle: VALID_HAIRS.includes(p.hairStyle as HairStyle)
      ? (p.hairStyle as HairStyle)
      : DEFAULT_APPEARANCE.hairStyle,
    hairColor: isHexColor(p.hairColor) ? p.hairColor : DEFAULT_APPEARANCE.hairColor,
    skinColor: isHexColor(p.skinColor) ? p.skinColor : DEFAULT_APPEARANCE.skinColor,
    topStyle: VALID_TOPS.includes(p.topStyle as TopStyle)
      ? (p.topStyle as TopStyle)
      : DEFAULT_APPEARANCE.topStyle,
    topColor: isHexColor(p.topColor) ? p.topColor : DEFAULT_APPEARANCE.topColor,
    bottomStyle: VALID_BOTTOMS.includes(p.bottomStyle as BottomStyle)
      ? (p.bottomStyle as BottomStyle)
      : DEFAULT_APPEARANCE.bottomStyle,
    bottomColor: isHexColor(p.bottomColor) ? p.bottomColor : DEFAULT_APPEARANCE.bottomColor,
    shoeColor: isHexColor(p.shoeColor) ? p.shoeColor : DEFAULT_APPEARANCE.shoeColor,
    backpackStyle: VALID_PACKS.includes(p.backpackStyle as BackpackStyle)
      ? (p.backpackStyle as BackpackStyle)
      : DEFAULT_APPEARANCE.backpackStyle,
    backpackColor: isHexColor(p.backpackColor)
      ? p.backpackColor
      : DEFAULT_APPEARANCE.backpackColor,
  };
}

function loadCharacterAppearance(): CharacterAppearance {
  try {
    const raw = localStorage.getItem(CHAR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const parsed = JSON.parse(raw) as Partial<PersistedCharacterV1>;
    if (!parsed || parsed.version !== CHAR_SCHEMA_VERSION) {
      return { ...DEFAULT_APPEARANCE };
    }
    return sanitizeAppearance(parsed.appearance);
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

function saveCharacterAppearance(appearance: CharacterAppearance): void {
  try {
    const payload: PersistedCharacterV1 = {
      version: CHAR_SCHEMA_VERSION,
      appearance,
    };
    localStorage.setItem(CHAR_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

interface CharacterStoreState {
  appearance: CharacterAppearance;
  isCustomizerOpen: boolean;

  openCustomizer: () => void;
  closeCustomizer: () => void;
  updateAppearance: (partial: Partial<CharacterAppearance>) => void;
  resetAppearance: () => void;
}

export const useCharacterStore = create<CharacterStoreState>((set) => ({
  appearance: loadCharacterAppearance(),
  isCustomizerOpen: false,

  openCustomizer: () => set({ isCustomizerOpen: true }),
  closeCustomizer: () => set({ isCustomizerOpen: false }),

  updateAppearance: (partial) =>
    set((state) => {
      const next = sanitizeAppearance({ ...state.appearance, ...partial });
      saveCharacterAppearance(next);
      return { appearance: next };
    }),

  resetAppearance: () => {
    const fresh = { ...DEFAULT_APPEARANCE };
    saveCharacterAppearance(fresh);
    set({ appearance: fresh });
  },
}));

/**
 * Returns the active playable GLB model URL for Saleem / the user's character.
 * Ensures cinematics, combat, driving, and on-foot gameplay all share the same model.
 */
export function getSelectedPlayerAvatarUrl(): string {
  return avatarFor(useCharacterStore.getState().appearance.avatarId).url;
}
