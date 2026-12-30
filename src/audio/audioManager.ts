import {
  AUDIO_ZONES,
  AudioZoneId,
  computeDistanceAttenuation,
  FootstepSurface,
  getAtmosphereAudioLevels,
  getFootstepAcoustics,
  SoundEventDeduplicator,
} from './spatialAudio';
import { COMBAT_AUDIO_ASSET_IDS, loadOptionalAudioBuffer } from './audioAssetRegistry';
import type { VoiceLipSyncSample } from '../character/facialAnimationDriver';

export type MusicTrackId =
  | 'none'
  | 'menu'
  | 'exploration'
  | 'racing'
  | 'combat_suspense'
  | 'combat_confrontation'
  | 'combat_active'
  | 'combat_critical'
  | 'combat_victory'
  | 'combat_defeat';

class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceStarted = false;
  private birdTimer: number | null = null;

  private masterVol = 0.7;
  private sfxVol = 0.85;
  private ambienceVol = 0.6;
  private musicVol = 0.55;
  private muted = false;
  private voiceDucking = false;
  private dialogueDucking = false;
  private active = false;
  private indoor = false;
  private zoneId: AudioZoneId = 'main_gate';
  private period: 'morning' | 'afternoon' | 'evening' | 'night' = 'morning';
  private weather: 'clear' | 'cloudy' | 'foggy' | 'rain' = 'clear';
  private dedup = new SoundEventDeduplicator();
  private birdMul = 0.75;
  private insectTimer: number | null = null;
  private insectMul = 0.0;
  private windFilterNode: BiquadFilterNode | null = null;
  private windGainNode: GainNode | null = null;
  private rainFilterNode: BiquadFilterNode | null = null;
  private rainGainNode: GainNode | null = null;
  private rivalOsc: OscillatorNode | null = null;
  private rivalGain: GainNode | null = null;
  private trafficOsc: OscillatorNode | null = null;
  private trafficGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private surfaceNoiseSrc: AudioBufferSourceNode | null = null;
  private surfaceFilter: BiquadFilterNode | null = null;
  private surfaceGain: GainNode | null = null;
  private lastBrakeScreechMs = 0;
  private lastCycleClickMs = 0;
  private lastGear = 0;
  private dialogueVol = 0.9;
  private storyMood: 'normal' | 'suspense' | 'emotional' | 'combat' = 'normal';
  private storyPadOscA: OscillatorNode | null = null;
  private storyPadOscB: OscillatorNode | null = null;
  private storyPadFilter: BiquadFilterNode | null = null;
  private storyPadGain: GainNode | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private voiceAnalyser: AnalyserNode | null = null;
  private voiceFreqBins: Uint8Array | null = null;
  private readonly voiceLipSyncResult: VoiceLipSyncSample = {
    active: false,
    amplitude: 0,
    openness: 0,
    rounded: 0,
    spread: 0,
  };
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private pendingBufferLoads = new Map<string, Promise<AudioBuffer | null>>();
  private activeMusicTrack: MusicTrackId = 'none';
  private activeMusicSource: AudioBufferSourceNode | null = null;
  private activeMusicGain: GainNode | null = null;
  private musicRequestToken = 0;
  private combatPreloadPromise: Promise<void> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatActive = false;
  private campusAmbienceSource: AudioBufferSourceNode | null = null;

  public unlockAndStart(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambienceGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();

        this.sfxGain.connect(this.masterGain);
        this.ambienceGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
        this.applyVolumes();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.ambienceStarted) {
        this.startAmbience();
      }
    } catch {
      // Audio is optional; ignore browser restrictions
    }
  }

  public setPlayingState(isPlaying: boolean): void {
    this.active = isPlaying;
    this.applyVolumes();
    if (this.ctx && this.ctx.state !== 'closed') {
      if ((isPlaying || this.activeMusicTrack === 'menu') && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      } else if (!isPlaying && this.activeMusicTrack === 'none' && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  public setListenerTransform(
    x: number,
    y: number,
    z: number,
    fx: number,
    fy: number,
    fz: number
  ): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (!l) return;
    if ('positionX' in l && l.positionX) {
      const now = this.ctx.currentTime;
      l.positionX.setTargetAtTime(x, now, 0.04);
      l.positionY.setTargetAtTime(y, now, 0.04);
      l.positionZ.setTargetAtTime(z, now, 0.04);
      l.forwardX.setTargetAtTime(fx, now, 0.04);
      l.forwardY.setTargetAtTime(fy, now, 0.04);
      l.forwardZ.setTargetAtTime(fz, now, 0.04);
    } else if (typeof (l as unknown as { setPosition?: (a: number, b: number, c: number) => void }).setPosition === 'function') {
      (l as unknown as { setPosition: (a: number, b: number, c: number) => void }).setPosition(x, y, z);
    }
  }

  public setEnvironmentContext(ctx: {
    zoneId?: AudioZoneId;
    period?: 'morning' | 'afternoon' | 'evening' | 'night';
    weather?: 'clear' | 'cloudy' | 'foggy' | 'rain';
  }): void {
    if (ctx.zoneId) this.zoneId = ctx.zoneId;
    if (ctx.period) this.period = ctx.period;
    if (ctx.weather) this.weather = ctx.weather;

    const zone = AUDIO_ZONES[this.zoneId] ?? AUDIO_ZONES.campus_outdoor;
    this.indoor = zone.isIndoor;
    const levels = getAtmosphereAudioLevels(this.period, this.weather, zone);
    this.birdMul = levels.birds;
    this.insectMul = levels.insects;

    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.windFilterNode?.frequency.setTargetAtTime(
        Math.min(zone.filterCutoffHz, this.indoor ? 220 : 420),
        now,
        0.35
      );
      this.windGainNode?.gain.setTargetAtTime(0.02 + levels.wind * 0.1, now, 0.35);
      this.rainGainNode?.gain.setTargetAtTime(levels.rain * (this.indoor ? 0.045 : 0.11), now, 0.35);
      this.rainFilterNode?.frequency.setTargetAtTime(this.indoor ? 520 : 1450, now, 0.35);
    }
  }

  public setIndoorState(isIndoor: boolean): void {
    if (this.indoor === isIndoor) return;
    this.setEnvironmentContext({ zoneId: isIndoor ? 'academic_corridor' : 'campus_outdoor' });
  }

  public updateSettings(settings: {
    masterVolume: number;
    sfxVolume: number;
    ambienceVolume: number;
    musicVolume?: number;
    isMuted: boolean;
  }): void {
    this.masterVol = settings.masterVolume;
    this.sfxVol = settings.sfxVolume;
    this.ambienceVol = settings.ambienceVolume;
    if (typeof settings.musicVolume === 'number') {
      this.musicVol = settings.musicVolume;
    }
    this.muted = settings.isMuted;
    this.applyVolumes();
  }

  public playFootstep(isSprinting: boolean, surface?: FootstepSurface): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const resolved: FootstepSurface = surface ?? (this.indoor ? 'indoor_tile' : 'asphalt');
    const cfg = getFootstepAcoustics(resolved, isSprinting);
    const now = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    // Low thud
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(cfg.baseFreqHz * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + cfg.durationSec + 0.02);

    const level = isSprinting ? 0.2 : 0.13;
    oscGain.gain.setValueAtTime(level, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.durationSec + 0.03);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + cfg.durationSec + 0.04);

    // Surface-specific scuff noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cfg.noiseFreqHz * pitchJitter;
    filter.Q.value = cfg.noiseQ;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(cfg.gain, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.durationSec);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now, Math.random() * 1.2, cfg.durationSec + 0.02);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.11);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLand(): void {
    if (!this.ctx || !this.sfxGain || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.12);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playWaterSplash(intensity = 0.7): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;
    if (!this.dedup.canPlay('water_splash', 180)) return;

    const now = this.ctx.currentTime;
    const level = Math.min(0.24, Math.max(0.04, 0.14 * intensity));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    filter.Q.value = 0.85;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(level, now + 0.02);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now, Math.random() * 1.1, 0.28);
  }

  public playDoorToggle(isOpen: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isOpen ? 160 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isOpen ? 230 : 110, now + 0.14);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playInteract(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.11, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.2);
    });
  }

  public playEngineStart(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.42);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public updateEngineSound(isDriving: boolean, speedKmh: number): void {
    const norm = Math.min(1, Math.abs(speedKmh) / 65);
    this.updateVehicleAudio({
      active: isDriving,
      kind: 'motorcycle',
      speedMs: Math.abs(speedKmh) / 3.6,
      rpmNorm: 0.14 + norm * 0.86,
      throttleLoad: norm > 0.05 ? 0.6 : 0,
      isBraking: false,
      isPedaling: false,
      surfaceNoiseGain: 0.025,
      surfaceNoiseFreqHz: 420,
      isWet: false,
    });
  }

  public updateVehicleAudio(opts: {
    active: boolean;
    kind: 'motorcycle' | 'bicycle' | 'car';
    performanceTier?: 'standard' | 'sport' | 'racing';
    gear?: number;
    speedMs: number;
    rpmNorm: number;
    throttleLoad: number;
    isBraking: boolean;
    isDrifting?: boolean;
    isPedaling: boolean;
    surfaceNoiseGain: number;
    surfaceNoiseFreqHz: number;
    isWet: boolean;
  }): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const canPlay = opts.active && this.active && !this.muted && this.ctx.state === 'running';

    // 1. Engine synth (motorcycle & car only; bicycle stays quiet)
    if (canPlay && opts.kind !== 'bicycle') {
      if (!this.engineOsc) {
        const osc = this.ctx.createOscillator();
        const subOsc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        subOsc.type = 'triangle';
        osc.frequency.value = 52;
        subOsc.frequency.value = 26;
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        gain.gain.value = 0.0005;
        osc.connect(filter);
        subOsc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        subOsc.start();
        this.engineOsc = osc;
        this.engineSubOsc = subOsc;
        this.engineFilter = filter;
        this.engineGain = gain;
      }

      const rpm = Math.max(0, Math.min(1, opts.rpmNorm));
      const load = Math.max(0, Math.min(1, opts.throttleLoad));
      const isCar = opts.kind === 'car';
      const isSport = opts.performanceTier === 'sport';
      const baseHz = isCar ? (isSport ? 46 : 40) : isSport ? 66 : 54;
      const spanHz = isCar ? (isSport ? 105 : 82) : isSport ? 165 : 126;
      const freq = baseHz + rpm * spanHz;
      const cutoff = (isCar ? 150 : isSport ? 280 : 210) + rpm * (isCar ? 420 : 720) + load * 280;
      const level = (isCar ? 0.032 : 0.038) + rpm * 0.034 + load * 0.025;

      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
      this.engineSubOsc?.frequency.setTargetAtTime(freq * 0.5, now, 0.05);
      this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.06);
      this.engineGain?.gain.setTargetAtTime(level, now, 0.06);

      if (opts.gear !== undefined && opts.gear > 0 && this.lastGear > 0 && opts.gear !== this.lastGear) {
        this.playGearShift(opts.gear > this.lastGear);
      }
      this.lastGear = opts.gear ?? 0;
    } else {
      this.lastGear = 0;
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.1);
      }
    }

    // 2. Tire / surface rolling noise + wind rush + continuous drift skid
    if (canPlay && this.noiseBuffer && Math.abs(opts.speedMs) > 0.35) {
      if (!this.surfaceNoiseSrc) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 400;
        filter.Q.value = 1.1;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start();
        this.surfaceNoiseSrc = src;
        this.surfaceFilter = filter;
        this.surfaceGain = gain;
      }

      const speedNorm = Math.min(1, Math.abs(opts.speedMs) / 28);
      const windRush = Math.max(0, (Math.abs(opts.speedMs) - 9.5) / 14) * 0.025;
      const driftBoost = opts.isDrifting ? 0.048 : 0;
      const targetFreq =
        (opts.isDrifting ? 1580 : opts.surfaceNoiseFreqHz) +
        speedNorm * (opts.isWet ? 480 : 260) +
        windRush * 10000;
      const targetGain =
        opts.surfaceNoiseGain * speedNorm * (opts.isBraking ? 1.45 : 1.0) + windRush + driftBoost;
      this.surfaceFilter?.frequency.setTargetAtTime(targetFreq, now, 0.07);
      this.surfaceFilter?.Q.setTargetAtTime(opts.isDrifting ? 4.2 : 1.1, now, 0.07);
      this.surfaceGain?.gain.setTargetAtTime(targetGain, now, 0.07);
    } else if (this.surfaceGain) {
      this.surfaceGain.gain.setTargetAtTime(0.0001, now, 0.1);
    }

    // 3. Bicycle chain cadence (pedaling) & freewheel click (coasting)
    if (canPlay && opts.kind === 'bicycle' && Math.abs(opts.speedMs) > 0.6) {
      const nowMs = performance.now();
      const intervalMs = opts.isPedaling
        ? Math.max(120, 340 - Math.abs(opts.speedMs) * 24)
        : Math.max(70, 210 - Math.abs(opts.speedMs) * 16);
      if (nowMs - this.lastCycleClickMs >= intervalMs) {
        this.lastCycleClickMs = nowMs;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = opts.isPedaling ? 'triangle' : 'square';
        osc.frequency.setValueAtTime(opts.isPedaling ? 620 : 1850, now);
        osc.frequency.exponentialRampToValueAtTime(opts.isPedaling ? 280 : 900, now + 0.02);
        gain.gain.setValueAtTime(opts.isPedaling ? 0.018 : 0.012, now);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.026);
      }
    }
  }

  public playHorn(): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
      gain.gain.setValueAtTime(0.06, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  public playBell(): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2150, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.3);
    });
  }

  public playBrakeScreech(isPaved = true): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastBrakeScreechMs < 240) return;
    this.lastBrakeScreechMs = nowMs;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isPaved ? 1750 : 520;
    filter.Q.value = isPaved ? 5.5 : 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isPaved ? 0.04 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now, 0, 0.2);
  }

  public playGearShift(upshift: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;
    if (!this.dedup.canPlay('gear_shift', 180)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(upshift ? 115 : 165, now);
    osc.frequency.exponentialRampToValueAtTime(upshift ? 72 : 110, now + 0.055);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playCollisionSeverity(
    severity: 'none' | 'minor' | 'moderate' | 'severe',
    isMetalOrVehicle = true
  ): void {
    if (severity === 'none') return;
    const intensity = severity === 'minor' ? 0.35 : severity === 'moderate' ? 0.72 : 1.0;
    this.playVehicleCollision(intensity);
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isMetalOrVehicle ? (severity === 'severe' ? 1450 : 1100) : 420;
    filter.Q.value = isMetalOrVehicle ? 2.2 : 0.9;
    const gain = this.ctx.createGain();
    const dur = severity === 'severe' ? 0.34 : severity === 'moderate' ? 0.22 : 0.12;
    gain.gain.setValueAtTime(intensity * 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now, 0, dur + 0.02);
  }

  public playVehicleCollision(intensity: number): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const level = Math.min(0.28, 0.08 + intensity * 0.18);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.16);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public updateNearestTrafficAudio(active: boolean, distance: number, speedKmh: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const atten = computeDistanceAttenuation(distance, 2.5, 24.0);

    if (active && this.active && !this.muted && this.ctx.state === 'running' && atten > 0.02 && speedKmh > 4) {
      if (!this.trafficOsc) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 52;
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        this.trafficOsc = osc;
        this.trafficGain = gain;
      }
      const norm = Math.min(1, Math.abs(speedKmh) / 65);
      this.trafficOsc.frequency.setTargetAtTime(48 + norm * 68, now, 0.1);
      this.trafficGain?.gain.setTargetAtTime(atten * 0.024, now, 0.1);
    } else if (this.trafficGain) {
      this.trafficGain.gain.setTargetAtTime(0.0001, now, 0.12);
    }
  }

  /**
   * Single bounded spatial pass-by emitter for the closest active AI racing opponent.
   */
  public updateNearestRivalAudio(active: boolean, distance: number, speedKmh: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const atten = computeDistanceAttenuation(distance, 2.0, 26.0);

    if (active && this.active && !this.muted && this.ctx.state === 'running' && atten > 0.02) {
      if (!this.rivalOsc) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 60;
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        this.rivalOsc = osc;
        this.rivalGain = gain;
      }
      const norm = Math.min(1, Math.abs(speedKmh) / 68);
      this.rivalOsc.frequency.setTargetAtTime(58 + norm * 115, now, 0.08);
      this.rivalGain?.gain.setTargetAtTime(atten * 0.032, now, 0.08);
    } else if (this.rivalGain) {
      this.rivalGain.gain.setTargetAtTime(0.0001, now, 0.12);
    }
  }

  public playRaceCountdown(sec: number): void {
    if (!this.dedup.canPlay(`race_cd_${sec}`, 450)) return;
    this.playTone(sec <= 1 ? 660 : 440, 0.14, 'triangle', 0.1);
  }

  private combatVoices = 0;
  private combatResumePending = false;
  private combatPlayed = 0;
  private combatSkipped = 0;
  public getCombatAudioStatus(): { context: string; active: boolean; muted: boolean; played: number; skipped: number; sfxVolume: number; preloaded: number } {
    const preloaded = COMBAT_AUDIO_ASSET_IDS.filter((id) => this.decodedBufferCache.has(id)).length;
    return { context: this.ctx?.state ?? 'missing', active: this.active, muted: this.muted,
      played: this.combatPlayed, skipped: this.combatSkipped, sfxVolume: this.sfxVol, preloaded };
  }

  public async preloadCombatAudio(): Promise<void> {
    if (!this.ctx) return;
    if (this.combatPreloadPromise) return this.combatPreloadPromise;
    this.combatPreloadPromise = Promise.all(
      COMBAT_AUDIO_ASSET_IDS.map((id) => this.getCachedAudioBuffer(id))
    ).then(() => undefined).finally(() => {
      this.combatPreloadPromise = null;
    });
    return this.combatPreloadPromise;
  }

  private playCombatBuffer(
    assetId: string,
    position: { x: number; y: number; z: number },
    opts: {
      local: boolean;
      gain: number;
      pitchMin?: number;
      pitchMax?: number;
      offsetSec?: number;
      durationSec?: number;
      fadeOutSec?: number;
    }
  ): boolean {
    if (!this.ctx || !this.sfxGain || !this.active || this.muted || this.ctx.state !== 'running') return false;
    if (this.combatVoices >= 10) return false;
    const buf = this.decodedBufferCache.get(assetId);
    if (!buf) return false;

    const now = this.ctx.currentTime;
    const pitchMin = opts.pitchMin ?? 0.94;
    const pitchMax = opts.pitchMax ?? 1.06;
    const rate = pitchMin + Math.random() * (pitchMax - pitchMin);
    const volJitter = 0.9 + Math.random() * 0.2;
    const peakGain = Math.max(0.001, opts.gain * volJitter);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(rate, now);

    const gain = this.ctx.createGain();
    const offset = Math.min(Math.max(0, opts.offsetSec ?? 0), Math.max(0, buf.duration - 0.05));
    const maxAvail = Math.max(0.05, (buf.duration - offset) / rate);
    const dur = opts.durationSec ? Math.min(maxAvail, opts.durationSec) : maxAvail;
    const fadeOut = Math.min(dur * 0.45, opts.fadeOutSec ?? 0.04);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    if (fadeOut > 0.01 && dur > fadeOut + 0.015) {
      gain.gain.setValueAtTime(peakGain, now + dur - fadeOut);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    }

    let pan: PannerNode | null = null;
    src.connect(gain);
    if (opts.local) {
      gain.connect(this.sfxGain);
    } else {
      pan = this.ctx.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = 3.5;
      pan.rolloffFactor = 1.0;
      pan.maxDistance = 24;
      pan.positionX.value = position.x;
      pan.positionY.value = position.y + 1;
      pan.positionZ.value = position.z;
      gain.connect(pan);
      pan.connect(this.sfxGain);
    }

    this.combatVoices++;
    this.combatPlayed++;
    const ownerContext = this.ctx;
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      pan?.disconnect();
      if (this.ctx === ownerContext) {
        this.combatVoices = Math.max(0, this.combatVoices - 1);
      }
    };
    src.start(now, offset, dur + 0.01);
    return true;
  }

  public playCombatGrunt(
    type: 'attack' | 'hurt',
    position: { x: number; y: number; z: number },
    local = false
  ): void {
    if (!this.ctx || !this.sfxGain || !this.active || this.muted || this.ctx.state !== 'running') return;
    if (![position.x, position.y, position.z].every(Number.isFinite)) return;
    const dedupKey = `combat_grunt_${type}_${local ? 'local' : 'remote'}`;
    if (!this.dedup.canPlay(dedupKey, type === 'attack' ? 240 : 280)) return;

    if (type === 'attack') {
      this.playCombatBuffer('sfx.combat.grunt_attack', position, {
        local,
        gain: 0.42,
        pitchMin: 0.92,
        pitchMax: 1.08,
        durationSec: 0.5,
        fadeOutSec: 0.08,
      });
    } else {
      const sliceOffset = (Math.floor(Math.random() * 3) * 0.65);
      this.playCombatBuffer('sfx.combat.grunt_hurt', position, {
        local,
        gain: 0.45,
        pitchMin: 0.9,
        pitchMax: 1.1,
        offsetSec: sliceOffset,
        durationSec: 0.48,
        fadeOutSec: 0.1,
      });
    }
  }

  public setCriticalHealthHeartbeat(active: boolean): void {
    if (this.heartbeatActive === active) return;
    this.heartbeatActive = active;
    if (!active) {
      if (this.heartbeatTimer !== null) {
        globalThis.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      return;
    }
    const pulse = () => {
      if (!this.heartbeatActive || !this.ctx || !this.sfxGain || !this.active || this.muted || this.ctx.state !== 'running') {
        return;
      }
      const now = this.ctx.currentTime;
      [0, 0.19].forEach((offset, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sine';
        const startFreq = idx === 0 ? 64 : 52;
        osc.frequency.setValueAtTime(startFreq, now + offset);
        osc.frequency.exponentialRampToValueAtTime(30, now + offset + 0.12);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.15, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.14);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + offset);
        osc.stop(now + offset + 0.16);
      });
    };
    pulse();
    if (this.heartbeatTimer !== null) globalThis.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = globalThis.setInterval(pulse, 680);
  }

  /** Plays recorded combat audio assets with pitch/volume variation, 3D spatialization,
   * deduplication, voice capping, and procedural fallback when buffers are not yet decoded.
   */
  public playCombatEffect(kind: 'attack' | 'hit' | 'block' | 'parry' | 'dodge' | 'knockout' | 'recover'
    | 'foot' | 'miss' | 'countdown' | 'round' | 'victory' | 'defeat', position: { x: number; y: number; z: number }, attack?: 'light' | 'heavy' | 'kick', local = false): void {
    if (this.ctx?.state === 'suspended' && this.active) {
      if (this.combatResumePending) { this.combatSkipped++; return; }
      const context = this.ctx;
      this.combatResumePending = true;
      void context.resume().then(() => {
        if (this.ctx === context && context.state === 'running') this.playCombatEffect(kind, position, attack, local);
        else this.combatSkipped++;
      }).catch(() => { this.combatSkipped++; }).finally(() => { this.combatResumePending = false; });
      return;
    }
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.active || this.muted
      || this.ctx.state !== 'running' || this.combatVoices >= 10
      || ![position.x, position.y, position.z].every(Number.isFinite)) { this.combatSkipped++; return; }

    const cooldownMs = kind === 'foot' ? 170 : kind === 'attack' || kind === 'miss' ? 90 : 50;
    if (!this.dedup.canPlay(`combat_${kind}_${attack ?? ''}_${local ? 'L' : 'R'}`, cooldownMs)) {
      return;
    }

    let playedReal = false;
    if (kind === 'hit') {
      if (attack === 'kick') {
        playedReal = this.playCombatBuffer('sfx.combat.kick', position, {
          local, gain: 0.72, pitchMin: 0.92, pitchMax: 1.08,
        });
      } else if (attack === 'heavy') {
        playedReal = this.playCombatBuffer('sfx.combat.impact_heavy', position, {
          local, gain: 0.78, pitchMin: 0.88, pitchMax: 1.02,
        });
      } else {
        const lightId = Math.random() < 0.5 ? 'sfx.combat.punch_light' : 'sfx.combat.punch_fist';
        playedReal = this.playCombatBuffer(lightId, position, {
          local, gain: 0.65, pitchMin: 0.92, pitchMax: 1.09,
        });
      }
    } else if (kind === 'attack' || kind === 'miss' || kind === 'dodge') {
      const pitchMin = kind === 'attack' && attack === 'heavy' ? 0.84 : kind === 'miss' ? 0.88 : 1.04;
      const pitchMax = kind === 'attack' && attack === 'heavy' ? 0.96 : kind === 'miss' ? 1.02 : 1.22;
      playedReal = this.playCombatBuffer('sfx.combat.whoosh', position, {
        local,
        gain: kind === 'dodge' ? 0.42 : kind === 'miss' ? 0.48 : 0.52,
        pitchMin,
        pitchMax,
        durationSec: kind === 'attack' && attack === 'light' ? 0.24 : 0.34,
        fadeOutSec: 0.06,
      });
    } else if (kind === 'block' || kind === 'parry') {
      playedReal = this.playCombatBuffer('sfx.combat.impact_heavy', position, {
        local,
        gain: kind === 'parry' ? 0.55 : 0.45,
        pitchMin: kind === 'parry' ? 1.25 : 1.12,
        pitchMax: kind === 'parry' ? 1.42 : 1.24,
        durationSec: 0.22,
        fadeOutSec: 0.05,
      });
      if (kind === 'parry') {
        this.playTone(1040 + Math.random() * 120, 0.11, 'triangle', 0.09);
      }
    } else if (kind === 'knockout') {
      const fallId = Math.random() < 0.6 ? 'sfx.combat.fall_heavy' : 'sfx.combat.fall_alt';
      playedReal = this.playCombatBuffer(fallId, position, {
        local, gain: 0.78, pitchMin: 0.92, pitchMax: 1.05,
      });
    } else if (kind === 'foot') {
      const stepOffset = Math.floor(Math.random() * 6) * 0.42;
      playedReal = this.playCombatBuffer('sfx.combat.footsteps', position, {
        local,
        gain: 0.32,
        pitchMin: 0.92,
        pitchMax: 1.1,
        offsetSec: stepOffset,
        durationSec: 0.16,
        fadeOutSec: 0.04,
      });
    } else if (kind === 'victory') {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.playTone(n, 0.24, 'triangle', 0.11, i * 0.1));
      this.combatPlayed++;
      return;
    } else if (kind === 'defeat') {
      [329.63, 293.66, 220].forEach((n, i) => this.playTone(n, 0.28, 'sine', 0.1, i * 0.14));
      this.playCombatBuffer('sfx.combat.grunt_hurt', position, {
        local: true, gain: 0.4, pitchMin: 0.9, pitchMax: 1.0, durationSec: 0.5, fadeOutSec: 0.1,
      });
      this.combatPlayed++;
      return;
    } else if (kind === 'countdown' || kind === 'round') {
      this.playTone(kind === 'round' ? 784 : 523.25, 0.14, 'triangle', 0.1);
      this.combatPlayed++;
      return;
    }

    if (playedReal) return;

    // Procedural fallback when recorded audio buffer is not yet loaded/decoded
    const now = this.ctx.currentTime;
    const movement = kind === 'attack' || kind === 'dodge' || kind === 'foot' || kind === 'miss';
    const duration = kind === 'attack' && attack === 'kick' ? 0.22 : movement ? 0.14 : kind === 'hit' ? 0.16 : 0.2;
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain(), pan = this.ctx.createPanner();
    src.buffer = this.noiseBuffer;
    filter.type = 'bandpass'; filter.frequency.value = kind === 'attack' && attack === 'kick' ? 520 :
      movement ? 1100 : kind === 'hit' ? 260 : kind === 'block' ? 700 : 500;
    filter.Q.value = 0.5;
    gain.gain.setValueAtTime(kind === 'attack' && attack === 'kick' ? 0.13 :
      movement ? 0.075 : kind === 'hit' ? 0.16 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 3.5; pan.rolloffFactor = 1.0; pan.maxDistance = 24;
    pan.positionX.value = position.x; pan.positionY.value = position.y + 1; pan.positionZ.value = position.z;
    src.connect(filter); filter.connect(gain);
    if (local) gain.connect(this.sfxGain);
    else { gain.connect(pan); pan.connect(this.sfxGain); }
    this.combatVoices++;
    this.combatPlayed++;
    const ownerContext = this.ctx;
    src.onended = () => {
      src.disconnect(); filter.disconnect(); gain.disconnect(); pan.disconnect();
      if (this.ctx === ownerContext) this.combatVoices = Math.max(0, this.combatVoices - 1);
    };
    src.start(now); src.stop(now + duration + 0.01);
  }

  public playRaceGo(): void {
    if (!this.dedup.canPlay('race_go', 800)) return;
    this.playTone(880, 0.28, 'triangle', 0.14);
  }

  public playRaceCheckpoint(): void {
    if (!this.dedup.canPlay('race_cp', 350)) return;
    this.playTone(587.33, 0.1, 'sine', 0.09);
    this.playTone(783.99, 0.14, 'sine', 0.08, 0.07);
  }

  public playRaceLap(): void {
    if (!this.dedup.canPlay('race_lap', 900)) return;
    this.playTone(523.25, 0.12, 'triangle', 0.1);
    this.playTone(659.25, 0.12, 'triangle', 0.1, 0.09);
    this.playTone(783.99, 0.18, 'triangle', 0.11, 0.18);
  }

  public playRaceWrongWay(): void {
    if (!this.dedup.canPlay('race_wrong_way', 1600)) return;
    this.playTone(260, 0.12, 'sawtooth', 0.06);
  }

  public playRaceFinish(won: boolean): void {
    if (!this.dedup.canPlay('race_finish', 1200)) return;
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [440, 392, 329.63];
    notes.forEach((n, i) => this.playTone(n, 0.2, 'triangle', 0.11, i * 0.1));
  }

  public playBadmintonServe(): void {
    if (!this.dedup.canPlay('bm_serve', 200)) return;
    this.playTone(310, 0.07, 'triangle', 0.1);
  }

  public playBadmintonHit(isSmash: boolean): void {
    if (!this.dedup.canPlay('bm_hit', 140)) return;
    this.playTone(isSmash ? 240 : 420, isSmash ? 0.08 : 0.055, 'triangle', isSmash ? 0.14 : 0.09);
  }

  public playBadmintonPoint(playerScored: boolean): void {
    if (!this.dedup.canPlay('bm_point', 400)) return;
    this.playTone(playerScored ? 659.25 : 293.66, 0.16, 'sine', 0.09);
  }

  public playBadmintonMatchEnd(won: boolean): void {
    if (!this.dedup.canPlay('bm_end', 1000)) return;
    const notes = won ? [523.25, 659.25, 783.99] : [392, 329.63, 261.63];
    notes.forEach((n, i) => this.playTone(n, 0.22, 'sine', 0.1, i * 0.12));
  }

  public playPhoneRing(): void {
    if (!this.dedup.canPlay('phone_ring', 1400)) return;
    this.playTone(587.33, 0.14, 'sine', 0.085, 0);
    this.playTone(783.99, 0.16, 'sine', 0.08, 0.16);
    this.playTone(587.33, 0.14, 'sine', 0.075, 0.42);
    this.playTone(783.99, 0.18, 'sine', 0.07, 0.58);
  }

  public playPhoneNotification(): void {
    if (!this.dedup.canPlay('phone_notif', 500)) return;
    this.playTone(698.46, 0.09, 'sine', 0.07, 0);
    this.playTone(932.33, 0.14, 'sine', 0.065, 0.08);
  }

  public playUiConfirm(): void {
    if (!this.dedup.canPlay('ui_confirm', 160)) return;
    this.playTone(523.25, 0.07, 'triangle', 0.06, 0);
  }

  public setDialogueVolume(volume: number): void {
    this.dialogueVol = Math.min(1, Math.max(0, volume));
  }

  public getDialogueVolume(): number {
    return this.dialogueVol;
  }

  public async playVoiceOver(assetId?: string): Promise<boolean> {
    if (!assetId || !this.ctx || !this.masterGain || this.muted || !this.active) return false;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // ignore already stopped source
      }
      this.activeVoiceSource = null;
    }
    const buf = await loadOptionalAudioBuffer(this.ctx, assetId);
    if (!buf || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return false;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = this.dialogueVol * (this.voiceDucking ? 0.65 : 1);
    src.buffer = buf;

    if (!this.voiceAnalyser) {
      this.voiceAnalyser = this.ctx.createAnalyser();
      this.voiceAnalyser.fftSize = 128;
      this.voiceAnalyser.smoothingTimeConstant = 0.45;
      this.voiceFreqBins = new Uint8Array(this.voiceAnalyser.frequencyBinCount);
    }

    src.connect(gain);
    gain.connect(this.voiceAnalyser);
    this.voiceAnalyser.connect(this.masterGain);
    src.onended = () => {
      if (this.activeVoiceSource === src) this.activeVoiceSource = null;
    };
    this.activeVoiceSource = src;
    src.start();
    return true;
  }

  public sampleVoiceLipSync(): VoiceLipSyncSample {
    const out = this.voiceLipSyncResult;
    if (!this.activeVoiceSource || !this.voiceAnalyser || !this.voiceFreqBins) {
      out.active = false;
      out.amplitude = 0;
      out.openness = 0;
      out.rounded = 0;
      out.spread = 0;
      return out;
    }

    this.voiceAnalyser.getByteFrequencyData(this.voiceFreqBins);
    const bins = this.voiceFreqBins;
    const len = bins.length;
    let lowSum = 0;
    let midSum = 0;
    let highSum = 0;
    const lowEnd = Math.max(2, Math.floor(len * 0.25));
    const midEnd = Math.max(lowEnd + 2, Math.floor(len * 0.6));
    for (let i = 0; i < len; i++) {
      const v = bins[i] / 255;
      if (i < lowEnd) lowSum += v;
      else if (i < midEnd) midSum += v;
      else highSum += v;
    }
    const low = lowSum / lowEnd;
    const mid = midSum / Math.max(1, midEnd - lowEnd);
    const high = highSum / Math.max(1, len - midEnd);
    const amp = Math.min(1, (low * 0.45 + mid * 0.45 + high * 0.25) * 1.45);

    out.active = true;
    out.amplitude = amp;
    out.openness = Math.min(1, (low * 0.5 + mid * 0.7) * 1.35);
    out.rounded = Math.min(1, low * 1.25);
    out.spread = Math.min(1, (mid * 0.6 + high * 0.8) * 1.25);
    return out;
  }

  public setStoryMood(mood: 'normal' | 'suspense' | 'emotional' | 'combat'): void {
    this.storyMood = mood;
    if (!this.ctx || !this.ambienceGain) return;
    if (!this.storyPadOscA) {
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      oscA.type = 'sine';
      oscB.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      gain.gain.value = 0.0001;
      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(this.ambienceGain);
      oscA.start();
      oscB.start();
      this.storyPadOscA = oscA;
      this.storyPadOscB = oscB;
      this.storyPadFilter = filter;
      this.storyPadGain = gain;
    }
    const now = this.ctx.currentTime;
    const presets = {
      normal: { fA: 110, fB: 165, cutoff: 260, level: 0.0001 },
      suspense: { fA: 73.42, fB: 109.5, cutoff: 310, level: 0.032 },
      emotional: { fA: 130.81, fB: 196.0, cutoff: 420, level: 0.028 },
      combat: { fA: 82.41, fB: 123.47, cutoff: 460, level: 0.036 },
    } as const;
    const cfg = presets[this.storyMood];
    this.storyPadOscA?.frequency.setTargetAtTime(cfg.fA, now, 0.5);
    this.storyPadOscB?.frequency.setTargetAtTime(cfg.fB, now, 0.5);
    this.storyPadFilter?.frequency.setTargetAtTime(cfg.cutoff, now, 0.5);
    this.storyPadGain?.gain.setTargetAtTime(cfg.level, now, 0.65);
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    level: number,
    delaySec = 0
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + durationSec);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  public async setMusicTrack(
    track: MusicTrackId,
    crossfadeSec = 1.0
  ): Promise<void> {
    if (this.activeMusicTrack === track) return;
    this.activeMusicTrack = track;
    const reqToken = ++this.musicRequestToken;

    if (!this.ctx || !this.musicGain) return;
    if (this.ctx.state === 'suspended' && track !== 'none') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const prevSource = this.activeMusicSource;
    const prevGain = this.activeMusicGain;

    if (prevSource && prevGain) {
      prevGain.gain.cancelScheduledValues(now);
      prevGain.gain.setValueAtTime(prevGain.gain.value, now);
      prevGain.gain.linearRampToValueAtTime(0.0001, now + crossfadeSec);
      const stopAt = now + crossfadeSec + 0.05;
      try {
        prevSource.stop(stopAt);
      } catch {
        // ignore already stopped
      }
      this.activeMusicSource = null;
      this.activeMusicGain = null;
    }

    if (track === 'none') return;

    if (track === 'combat_victory' || track === 'combat_defeat') {
      const notes =
        track === 'combat_victory'
          ? [392.0, 493.88, 587.33, 783.99]
          : [293.66, 261.63, 220.0, 174.61];
      notes.forEach((freq, i) => {
        if (!this.ctx || !this.musicGain) return;
        const start = this.ctx.currentTime + i * 0.14;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = track === 'combat_victory' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0005, start + 0.55);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(start);
        osc.stop(start + 0.6);
      });
      return;
    }

    const assetId =
      track === 'menu'
        ? 'music.main_theme'
        : track === 'racing'
          ? 'music.racing_theme'
          : track === 'combat_active' || track === 'combat_critical'
            ? 'music.combat_intense'
            : 'music.campus_exploration';

    const buf = await this.getCachedAudioBuffer(assetId);
    if (!buf || !this.ctx || !this.musicGain || this.activeMusicTrack !== track || this.musicRequestToken !== reqToken) {
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    if (track === 'combat_critical') {
      src.playbackRate.setValueAtTime(1.06, this.ctx.currentTime);
    }
    const bounds = this.trimSilentLoopEdges(buf);
    src.loopStart = bounds.start;
    src.loopEnd = bounds.end;

    const trackGain = this.ctx.createGain();
    const startTime = this.ctx.currentTime;
    const targetLevel =
      track === 'combat_suspense' || track === 'combat_confrontation'
        ? 0.28
        : track === 'combat_active' || track === 'combat_critical'
          ? 0.85
          : 1.0;
    trackGain.gain.setValueAtTime(0.0001, startTime);
    trackGain.gain.linearRampToValueAtTime(targetLevel, startTime + crossfadeSec);

    src.connect(trackGain);
    trackGain.connect(this.musicGain);
    src.start(startTime, bounds.start);

    this.activeMusicSource = src;
    this.activeMusicGain = trackGain;
  }

  private async getCachedAudioBuffer(assetId: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.decodedBufferCache.get(assetId);
    if (cached) return cached;
    const pending = this.pendingBufferLoads.get(assetId);
    if (pending) return pending;

    const promise = loadOptionalAudioBuffer(this.ctx, assetId).then((buf) => {
      this.pendingBufferLoads.delete(assetId);
      if (buf) this.decodedBufferCache.set(assetId, buf);
      return buf;
    });
    this.pendingBufferLoads.set(assetId, promise);
    return promise;
  }

  private trimSilentLoopEdges(buf: AudioBuffer): { start: number; end: number } {
    const ch = buf.getChannelData(0);
    const sr = buf.sampleRate;
    const maxScan = Math.min(Math.floor(sr * 0.35), Math.floor(ch.length * 0.25));
    const threshold = 0.0025;
    let startSample = 0;
    for (let i = 0; i < maxScan; i++) {
      if (Math.abs(ch[i]) > threshold) {
        startSample = i;
        break;
      }
    }
    let endSample = ch.length;
    for (let i = ch.length - 1; i >= ch.length - maxScan; i--) {
      if (Math.abs(ch[i]) > threshold) {
        endSample = i + 1;
        break;
      }
    }
    const start = startSample / sr;
    const end = Math.max(start + 0.5, endSample / sr);
    return { start, end };
  }

  public dispose(): void {
    this.combatResumePending = false;
    this.combatVoices = 0;
    this.setCriticalHealthHeartbeat(false);
    this.dialogueDucking = false;
    this.combatPreloadPromise = null;
    this.musicRequestToken++;
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.insectTimer !== null) {
      window.clearTimeout(this.insectTimer);
      this.insectTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.surfaceNoiseSrc = null;
    this.surfaceFilter = null;
    this.surfaceGain = null;
    this.rainFilterNode = null;
    this.rainGainNode = null;
    this.rivalOsc = null;
    this.rivalGain = null;
    this.trafficOsc = null;
    this.trafficGain = null;
    this.storyPadOscA = null;
    this.storyPadOscB = null;
    this.storyPadFilter = null;
    this.storyPadGain = null;
    this.activeVoiceSource = null;
    this.voiceAnalyser = null;
    this.voiceFreqBins = null;
    this.activeMusicSource = null;
    this.activeMusicGain = null;
    if (this.campusAmbienceSource) {
      try {
        this.campusAmbienceSource.stop();
      } catch {
        // ignore already stopped
      }
      this.campusAmbienceSource = null;
    }
    this.activeMusicTrack = 'none';
    this.decodedBufferCache.clear();
    this.pendingBufferLoads.clear();
    this.dedup.reset();
    this.ambienceStarted = false;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public setVoiceDucking(ducking: boolean): void {
    if (this.voiceDucking === ducking) return;
    this.voiceDucking = ducking;
    this.applyVolumes();
  }

  public isVoiceDucking(): boolean {
    return this.voiceDucking || this.dialogueDucking;
  }

  public setDialogueDucking(ducking: boolean): void {
    if (this.dialogueDucking === ducking) return;
    this.dialogueDucking = ducking;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const master = this.muted ? 0 : this.masterVol;
    const isDucking = this.voiceDucking || this.dialogueDucking;
    const duckMul = isDucking ? 0.62 : 1;
    const musicDuckMul = isDucking ? 0.35 : 1;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol * duckMul, now, 0.08);
    this.ambienceGain.gain.setTargetAtTime((this.active ? this.ambienceVol : 0) * duckMul, now, 0.15);
    this.musicGain?.gain.setTargetAtTime(this.musicVol * musicDuckMul, now, 0.18);
  }

  private startAmbience(): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer) return;
    this.ambienceStarted = true;

    // Gentle campus breeze
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;

    // Subtle LFO modulating breeze cutoff
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);

    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.09;

    this.windFilterNode = windFilter;
    this.windGainNode = windGain;

    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambienceGain);

    wind.start();
    lfo.start();

    // Shared rain ambience loop (gain stays near 0 unless weather === 'rain')
    const rain = this.ctx.createBufferSource();
    rain.buffer = this.noiseBuffer;
    rain.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1450;
    rainFilter.Q.value = 0.65;
    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0.0001;
    this.rainFilterNode = rainFilter;
    this.rainGainNode = rainGain;
    rain.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.ambienceGain);
    rain.start();

    this.scheduleNextBird();
    this.scheduleNextInsect();
    this.setEnvironmentContext({});

    // Lazily load and crossfade recorded campus ambience MP3
    void this.getCachedAudioBuffer('ambience.campus_morning').then((buf) => {
      if (!buf || !this.ctx || !this.ambienceGain || !this.ambienceStarted) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bounds = this.trimSilentLoopEdges(buf);
      src.loopStart = bounds.start;
      src.loopEnd = bounds.end;
      const g = this.ctx.createGain();
      const t = this.ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.55, t + 1.5);
      src.connect(g);
      g.connect(this.ambienceGain);
      src.start(t, bounds.start);
      this.campusAmbienceSource = src;
    });
  }

  private scheduleNextBird(): void {
    if (!this.ambienceStarted || !this.ctx) return;
    if (this.birdTimer !== null) window.clearTimeout(this.birdTimer);
    const delay = 3200 + Math.random() * 5200;
    this.birdTimer = window.setTimeout(() => {
      this.birdTimer = null;
      if (!this.ambienceStarted || !this.ctx) return;
      this.playBirdChirp();
      this.scheduleNextBird();
    }, delay);
  }

  private scheduleNextInsect(): void {
    if (!this.ambienceStarted || !this.ctx) return;
    if (this.insectTimer !== null) window.clearTimeout(this.insectTimer);
    const delay = 2200 + Math.random() * 3400;
    this.insectTimer = window.setTimeout(() => {
      this.insectTimer = null;
      if (!this.ambienceStarted || !this.ctx) return;
      this.playInsectChirp();
      this.scheduleNextInsect();
    }, delay);
  }

  private playInsectChirp(): void {
    if (!this.ctx || !this.ambienceGain || !this.active || this.muted || this.insectMul <= 0.05) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freq = 3600 + Math.random() * 750;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0005, start);
      gain.gain.linearRampToValueAtTime(0.012 * this.insectMul, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0004, start + 0.06);
      osc.connect(gain);
      gain.connect(this.ambienceGain);
      osc.start(start);
      osc.stop(start + 0.065);
    }
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.ambienceGain || !this.active || this.muted || this.birdMul <= 0.05) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const base = 2400 + Math.random() * 1100;
    const chirps = 2 + Math.floor(Math.random() * 2);

    for (let i = 0; i < chirps; i++) {
      const start = now + i * 0.12;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, start);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, start + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, start + 0.09);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.035, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.095);

      osc.connect(gain);
      gain.connect(this.ambienceGain);
      osc.start(start);
      osc.stop(start + 0.1);
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly smoothed pink-ish noise
      data[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = data[i];
    }
    return buffer;
  }
}

export const audioManager = new AudioManager();
