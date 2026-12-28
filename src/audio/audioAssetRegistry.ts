/**
 * Optional local recorded-audio asset registry.
 * All entries default to `url: null` (procedural Web Audio fallback active)
 * until verified, properly licensed recordings are placed in public/assets/audio/.
 */
export interface AudioAssetEntry {
  id: string;
  label: string;
  url: string | null;
  license: string;
  fallback: 'procedural';
}

export const AUDIO_ASSET_REGISTRY: Record<string, AudioAssetEntry> = {
  'ambience.campus_morning': {
    id: 'ambience.campus_morning',
    label: 'Morning Campus Ambience',
    url: '/assets/audio/campus_ambience.mp3',
    license: 'Original GEC-ODYSSEY Audio',
    fallback: 'procedural',
  },
  'music.main_theme': {
    id: 'music.main_theme',
    label: 'Main Menu Theme',
    url: '/assets/audio/main_theme.mp3',
    license: 'Original GEC-ODYSSEY Audio',
    fallback: 'procedural',
  },
  'music.campus_exploration': {
    id: 'music.campus_exploration',
    label: 'Campus Exploration Theme',
    url: '/assets/audio/campus_exploration.mp3',
    license: 'Original GEC-ODYSSEY Audio',
    fallback: 'procedural',
  },
  'music.racing_theme': {
    id: 'music.racing_theme',
    label: 'Racing Theme',
    url: '/assets/audio/racing_theme.mp3',
    license: 'Original GEC-ODYSSEY Audio',
    fallback: 'procedural',
  },
  'ambience.rain_loop': {
    id: 'ambience.rain_loop',
    label: 'Monsoon Rain Loop',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'ambience.night_insects': {
    id: 'ambience.night_insects',
    label: 'Evening / Night Insect Chorus',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'sfx.badminton_hit': {
    id: 'sfx.badminton_hit',
    label: 'Badminton Racket Impact',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'sfx.race_checkpoint': {
    id: 'sfx.race_checkpoint',
    label: 'Race Checkpoint Chime',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'sfx.phone_ring': {
    id: 'sfx.phone_ring',
    label: 'Smartphone Ringtone',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'sfx.phone_notification': {
    id: 'sfx.phone_notification',
    label: 'Smartphone Notification Chime',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'music.story_suspense': {
    id: 'music.story_suspense',
    label: 'Story Suspense Pad',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'music.story_emotional': {
    id: 'music.story_emotional',
    label: 'Story Emotional Pad',
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
    fallback: 'procedural',
  },
  'voice.ch1.unknown.01': {
    id: 'voice.ch1.unknown.01',
    label: 'Chapter 1 Unknown Caller Line 1',
    url: null,
    license: 'Optional Voice Asset (Subtitles Active)',
    fallback: 'procedural',
  },
  'voice.ch1.unknown.02': {
    id: 'voice.ch1.unknown.02',
    label: 'Chapter 1 Unknown Caller Line 2',
    url: null,
    license: 'Optional Voice Asset (Subtitles Active)',
    fallback: 'procedural',
  },
  'voice.ch1.kabir.01': {
    id: 'voice.ch1.kabir.01',
    label: 'Chapter 1 Kabir Line 1',
    url: null,
    license: 'Optional Voice Asset (Subtitles Active)',
    fallback: 'procedural',
  },
  'voice.ch1.riya.01': {
    id: 'voice.ch1.riya.01',
    label: 'Chapter 1 Riya Travel Call',
    url: null,
    license: 'Optional Voice Asset (Subtitles Active)',
    fallback: 'procedural',
  },
};

export function getAudioAsset(id: string): AudioAssetEntry | undefined {
  return AUDIO_ASSET_REGISTRY[id];
}

/**
 * Safely attempts to load and decode an optional recorded audio file.
 * Returns null cleanly when unset, missing, unsupported, or failing to decode,
 * allowing procedural fallback synthesis to remain active without errors.
 */
export async function loadOptionalAudioBuffer(
  ctx: AudioContext,
  assetId: string
): Promise<AudioBuffer | null> {
  const entry = AUDIO_ASSET_REGISTRY[assetId];
  if (!entry || !entry.url) return null;

  try {
    const res = await fetch(entry.url);
    if (!res.ok) return null;
    const data = await res.arrayBuffer();
    return await ctx.decodeAudioData(data);
  } catch {
    return null;
  }
}
