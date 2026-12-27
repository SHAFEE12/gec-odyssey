# GEC-ODYSSEY — Campus Audio Recording & Replacement Guide (Phase 11F)

GEC-ODYSSEY ships with **100% original procedural Web Audio synthesis** — zero copyrighted music or unlicensed sound effects are bundled. When you return to college, you can optionally layer real campus recordings through [audioAssetRegistry.ts](file:///d:/projects/gec-odyssey/src/audio/audioAssetRegistry.ts).

## 1. Directory Structure & Supported Formats
Place optional audio files under `public/assets/audio/`:
- Preferred formats: **OGG Vorbis** (`.ogg`) or **MP3** (`.mp3`, 96–128 kbps mono for SFX / stereo for ambience).
- Keep individual ambience loops under **500 KB** (10–25 s seamless loop).
- If a file is missing, invalid, or fails to decode, `loadOptionalAudioBuffer` returns `null` and procedural Web Audio fallback remains active automatically.

## 2. Recommended Campus Recordings
| Registry ID | Subject | Suggested Length |
| --- | --- | --- |
| `ambience.campus_morning` | Morning birds & distant breeze at Main Gate / Plaza | 15–20 s loop |
| `ambience.rain_loop` | Gentle monsoon rain hitting concrete/trees | 12–20 s loop |
| `ambience.night_insects` | Evening/night crickets near the pond | 12–20 s loop |
| `sfx.badminton_hit` | Clean racket-shuttle contact on outdoor court | < 0.3 s |
| `sfx.race_checkpoint` | Optional custom chime (keep concise) | < 0.4 s |

## 3. Privacy, Consent & Licensing Rules
- **No private conversations**: Do **not** record identifiable student/faculty conversations without explicit informed consent. Aim microphones toward sky, foliage, water, or empty courtyards during quiet periods.
- Record all external or contributor audio sources and licenses in [public/assets/LICENSES.md](file:///d:/projects/gec-odyssey/public/assets/LICENSES.md).
- Do not bundle commercial songs, copyrighted film audio, or unverified internet downloads.

## 4. Audio Quality & Budgets (RTX 2050 4 GB / Browser)
- Single shared procedural noise buffer reused across wind, rain, footsteps, and tire rolling noise.
- Zero per-frame audio node allocation.
- Single bounded spatial emitter for the closest active AI racing opponent (`updateNearestRivalAudio`).
- `AudioContext` suspends automatically on pause and closes cleanly on unmount/menu exit.
