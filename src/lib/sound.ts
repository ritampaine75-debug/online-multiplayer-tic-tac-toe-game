import { loadSoundEnabled, saveSoundEnabled } from './storage';

type SoundType =
  | 'tap'
  | 'moveX'
  | 'moveO'
  | 'matchFound'
  | 'win'
  | 'lose'
  | 'draw'
  | 'notify'
  | 'error'
  | 'copy';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled: boolean = true;

  constructor() {
    this.enabled = loadSoundEnabled();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    saveSoundEnabled(next);
    if (next) {
      this.unlock();
      this.playTone({ freq: 587.33, type: 'sine', duration: 0.09, gain: 0.08 });
    }
  }

  public toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    return next;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private playTone(opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    duration: number;
    delay?: number;
    gain?: number;
  }): void {
    if (!this.enabled) return;
    if (!this.ctx) this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const startAt = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, startAt);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), startAt + opts.duration);
    }

    const peak = opts.gain ?? 0.09;
    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.linearRampToValueAtTime(peak, startAt + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + opts.duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(startAt);
    osc.stop(startAt + opts.duration + 0.02);
  }

  public play(sound: SoundType): void {
    if (!this.enabled) return;
    switch (sound) {
      case 'tap':
        this.playTone({ freq: 420, endFreq: 520, type: 'sine', duration: 0.06, gain: 0.045 });
        break;
      case 'copy':
        this.playTone({ freq: 660, type: 'sine', duration: 0.065, gain: 0.055 });
        this.playTone({ freq: 880, type: 'sine', duration: 0.09, delay: 0.055, gain: 0.055 });
        break;
      case 'moveX':
        this.playTone({ freq: 520, endFreq: 760, type: 'triangle', duration: 0.12, gain: 0.09 });
        this.playTone({ freq: 1040, type: 'sine', duration: 0.08, delay: 0.02, gain: 0.04 });
        break;
      case 'moveO':
        this.playTone({ freq: 420, endFreq: 310, type: 'sine', duration: 0.14, gain: 0.1 });
        this.playTone({ freq: 630, type: 'triangle', duration: 0.09, delay: 0.02, gain: 0.045 });
        break;
      case 'matchFound':
        this.playTone({ freq: 440, type: 'triangle', duration: 0.12, gain: 0.075 });
        this.playTone({ freq: 554.37, type: 'triangle', duration: 0.12, delay: 0.08, gain: 0.075 });
        this.playTone({ freq: 659.25, type: 'sine', duration: 0.24, delay: 0.16, gain: 0.085 });
        break;
      case 'win':
        this.playTone({ freq: 523.25, type: 'triangle', duration: 0.14, gain: 0.085 });
        this.playTone({ freq: 659.25, type: 'triangle', duration: 0.14, delay: 0.09, gain: 0.085 });
        this.playTone({ freq: 783.99, type: 'triangle', duration: 0.16, delay: 0.18, gain: 0.09 });
        this.playTone({ freq: 1046.5, type: 'sine', duration: 0.36, delay: 0.27, gain: 0.09 });
        break;
      case 'lose':
        this.playTone({ freq: 392, endFreq: 330, type: 'triangle', duration: 0.22, gain: 0.075 });
        this.playTone({ freq: 311.13, endFreq: 246.94, type: 'sine', duration: 0.32, delay: 0.16, gain: 0.07 });
        break;
      case 'draw':
        this.playTone({ freq: 440, type: 'sine', duration: 0.2, gain: 0.065 });
        this.playTone({ freq: 554.37, type: 'sine', duration: 0.22, delay: 0.1, gain: 0.055 });
        break;
      case 'notify':
        this.playTone({ freq: 587.33, type: 'sine', duration: 0.1, gain: 0.055 });
        break;
      case 'error':
        this.playTone({ freq: 220, endFreq: 170, type: 'sawtooth', duration: 0.14, gain: 0.05 });
        break;
    }
  }
}

export const sound = new SoundEngine();
