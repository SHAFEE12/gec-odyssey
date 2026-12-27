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
    url: null,
    license: 'Procedural Web Audio (MIT/Original)',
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
