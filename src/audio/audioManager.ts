class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceStarted = false;
  private birdTimer: number | null = null;

  private masterVol = 0.7;
  private sfxVol = 0.85;
  private ambienceVol = 0.6;
  private muted = false;
  private active = false;
  private indoor = false;
  private windFilterNode: BiquadFilterNode | null = null;
  private windGainNode: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  public unlockAndStart(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambienceGain = this.ctx.createGain();

        this.sfxGain.connect(this.masterGain);
        this.ambienceGain.connect(this.masterGain);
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
  }

  public setIndoorState(isIndoor: boolean): void {
    if (this.indoor === isIndoor) return;
    this.indoor = isIndoor;
    if (this.ctx && this.windFilterNode && this.windGainNode) {
      const now = this.ctx.currentTime;
      this.windFilterNode.frequency.setTargetAtTime(isIndoor ? 180 : 340, now, 0.25);
      this.windGainNode.gain.setTargetAtTime(isIndoor ? 0.03 : 0.09, now, 0.25);
    }
  }

  public updateSettings(settings: {
    masterVolume: number;
    sfxVolume: number;
    ambienceVolume: number;
    isMuted: boolean;
  }): void {
    this.masterVol = settings.masterVolume;
    this.sfxVol = settings.sfxVolume;
    this.ambienceVol = settings.ambienceVolume;
    this.muted = settings.isMuted;
    this.applyVolumes();
  }

  public playFootstep(isSprinting: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    // Low thud
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = isSprinting ? 115 + Math.random() * 20 : 88 + Math.random() * 14;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.075);

    const level = isSprinting ? 0.22 : 0.14;
    oscGain.gain.setValueAtTime(level, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);

    // Soft surface scuff (higher crisp click indoors on tiled floor)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = this.indoor
      ? isSprinting ? 1800 : 1450
      : isSprinting ? 1200 : 850;
    filter.Q.value = this.indoor ? 2.4 : 1.2;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(isSprinting ? 0.08 : 0.045, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (this.indoor ? 0.045 : 0.06));

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now, Math.random() * 1.2, 0.07);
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
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (isDriving && this.active && !this.muted) {
      if (!this.engineOsc) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 52;
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        gain.gain.value = 0.001;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        this.engineOsc = osc;
        this.engineFilter = filter;
        this.engineGain = gain;
      }

      const norm = Math.min(1, Math.abs(speedKmh) / 65);
      this.engineOsc.frequency.setTargetAtTime(50 + norm * 108, now, 0.08);
      this.engineFilter?.frequency.setTargetAtTime(190 + norm * 520, now, 0.08);
      this.engineGain?.gain.setTargetAtTime(0.045 + norm * 0.055, now, 0.08);
    } else if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.12);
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

  public playBrakeScreech(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted || !this.active) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 6.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now, 0, 0.2);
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

  public dispose(): void {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.ambienceStarted = false;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const master = this.muted ? 0 : this.masterVol;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.05);
    this.ambienceGain.gain.setTargetAtTime(this.active ? this.ambienceVol : 0, now, 0.15);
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

    this.scheduleNextBird();
  }

  private scheduleNextBird(): void {
    const delay = 3200 + Math.random() * 5200;
    this.birdTimer = window.setTimeout(() => {
      this.playBirdChirp();
      this.scheduleNextBird();
    }, delay);
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.ambienceGain || !this.active || this.muted || this.indoor) return;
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
