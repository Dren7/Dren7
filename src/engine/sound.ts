const CUSTOM_MP3_PATH =
  '/assets/aistudio/X-COOL_X_LEGENDARIS__SLOWED___REVERB__MP3_160K__e1d44b5f.mp3';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private decodedBuffer: AudioBuffer | null = null;
  private loadingBuffer = false;
  private enabled = true;
  private userUnlocked = false;
  private lastKeyClickAt = 0;
  private intensity = 1.0;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      if (this.audioEl && !this.audioEl.paused) {
        this.audioEl.pause();
      }
    } else if (this.userUnlocked) {
      this.ensureTrackPlaying();
    }
  }

  setIntensity(intensity: number) {
    this.intensity = Math.max(1.0, Math.min(1.5, intensity));
    if (this.audioEl) {
      this.audioEl.playbackRate = Math.min(1.12, 1 + (this.intensity - 1) * 0.22);
      this.audioEl.volume = Math.min(0.68, 0.42 + (this.intensity - 1) * 0.35);
    }
  }

  unlockAndPlay() {
    this.userUnlocked = true;
    if (this.enabled) {
      this.ensureTrackPlaying();
      void this.ensureBufferLoaded();
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private ensureTrackPlaying() {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!this.audioEl) {
      const audio = new Audio(CUSTOM_MP3_PATH);
      audio.loop = true;
      audio.volume = 0.45;
      audio.preload = 'auto';
      this.audioEl = audio;
    }
    this.audioEl.playbackRate = Math.min(1.12, 1 + (this.intensity - 1) * 0.22);
    if (this.audioEl.paused) {
      void this.audioEl.play().catch(() => {
        // Browser autoplay prevented until next user gesture
      });
    }
  }

  private async ensureBufferLoaded() {
    if (this.decodedBuffer || this.loadingBuffer || typeof window === 'undefined') return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.loadingBuffer = true;
    try {
      const res = await fetch(CUSTOM_MP3_PATH);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      this.decodedBuffer = await ctx.decodeAudioData(arr);
    } catch {
      // Ignore decode errors
    } finally {
      this.loadingBuffer = false;
    }
  }

  private playMp3Cue(offsetSec: number, durationSec: number, volume: number) {
    this.userUnlocked = true;
    if (!this.enabled) return;

    this.ensureTrackPlaying();
    const ctx = this.getContext();
    if (!ctx) return;

    if (!this.decodedBuffer) {
      void this.ensureBufferLoaded();
      return;
    }

    const safeOffset = Math.min(
      Math.max(0, offsetSec),
      Math.max(0, this.decodedBuffer.duration - 0.1)
    );
    const safeDuration = Math.min(durationSec, this.decodedBuffer.duration - safeOffset);
    if (safeDuration <= 0.02) return;

    const source = ctx.createBufferSource();
    source.buffer = this.decodedBuffer;
    source.playbackRate.value = Math.min(1.15, 1 + (this.intensity - 1) * 0.25);

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const boostedVol = Math.min(0.8, volume * (0.9 + this.intensity * 0.1));
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(boostedVol, now + 0.015);
    gain.gain.setValueAtTime(boostedVol, now + Math.max(0.02, safeDuration - 0.06));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(now, safeOffset, safeDuration);
  }

  keyClick() {
    const now = performance.now();
    if (now - this.lastKeyClickAt < 55) return;
    this.lastKeyClickAt = now;
    this.playMp3Cue(0.55, 0.09, 0.22);
  }

  commandOk() {
    this.playMp3Cue(8.3, 0.28, 0.35);
  }

  commandErr() {
    this.playMp3Cue(4.2, 0.36, 0.42);
  }

  incidentAlert() {
    this.playMp3Cue(10.0, 0.75, 0.55);
  }

  levelClear() {
    this.playMp3Cue(16.0, 1.4, 0.55);
  }
}

export const soundFx = new SoundEngine();
