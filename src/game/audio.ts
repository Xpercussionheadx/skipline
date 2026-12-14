const MUTE_STORAGE_KEY = 'skipline_muted';

// Serene D-major / F#-minor pentatonic frequencies climbing gently across octaves
const SKIP_NOTES = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
  987.77, // B5
  1174.66 // D6
];

export class SkipAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private noiseBuffer: AudioBuffer | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(mute));
    } catch {
      // Ignore storage errors in private contexts
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playTick();
    }
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.28));
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public playStart(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(293.66, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playTick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playSkip(skipCount: number, isPerfect: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const noteIndex = Math.min(Math.max(0, skipCount - 1), SKIP_NOTES.length - 1);
    const freq = SKIP_NOTES[noteIndex];

    // 1. Water skim splash (bandpass-filtered noise burst)
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(620, now + 0.12);
      filter.Q.setValueAtTime(2.2, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.exponentialRampToValueAtTime(isPerfect ? 0.11 : 0.08, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.15);
    }

    // 2. Resonant water droplet / kalimba tone
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.025);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(isPerfect ? 0.15 : 0.11, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isPerfect ? 0.38 : 0.26));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);

    // 3. Crystalline fifth shimmer for Perfect timing
    if (isPerfect) {
      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 1.5, now + 0.015);

      sGain.gain.setValueAtTime(0.0001, now + 0.015);
      sGain.gain.exponentialRampToValueAtTime(0.075, now + 0.035);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      shimmer.connect(sGain);
      sGain.connect(ctx.destination);
      shimmer.start(now + 0.015);
      shimmer.stop(now + 0.44);
    }
  }

  public playSink(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Classic resonant water plop ("bloop") + soft low thud
    const plop = ctx.createOscillator();
    const pGain = ctx.createGain();
    plop.type = 'sine';
    plop.frequency.setValueAtTime(210, now);
    plop.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    plop.frequency.exponentialRampToValueAtTime(240, now + 0.2);

    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

    plop.connect(pGain);
    pGain.connect(ctx.destination);
    plop.start(now);
    plop.stop(now + 0.27);

    // Muted low sub splash
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(160, now + 0.22);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.25);
    }
  }
}
