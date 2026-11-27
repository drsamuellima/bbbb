// Lightweight Web Audio API sound effects (zero external audio files needed)

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, durationMs: number, type: OscillatorType = 'sine', gainVal = 0.08, delayMs = 0) {
    const ctx = this.getContext();
    if (!ctx) return;

    const start = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + durationMs / 1000 + 0.02);
  }

  playTurnAlert() {
    this.playTone(587.33, 120, 'triangle', 0.07, 0);
    this.playTone(880, 160, 'triangle', 0.07, 90);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  }

  playHintReveal() {
    this.playTone(440, 110, 'sine', 0.06, 0);
    this.playTone(554.37, 140, 'sine', 0.05, 65);
  }

  playSuccess() {
    this.playTone(523.25, 130, 'triangle', 0.09, 0);
    this.playTone(659.25, 130, 'triangle', 0.09, 90);
    this.playTone(783.99, 180, 'triangle', 0.09, 180);
    this.playTone(1046.5, 280, 'triangle', 0.08, 270);
  }

  playMatchStreak(streak = 1) {
    const base = 523.25 * Math.pow(1.06, Math.min(streak, 6));
    this.playTone(base, 110, 'triangle', 0.08, 0);
    this.playTone(base * 1.25, 130, 'triangle', 0.08, 80);
    this.playTone(base * 1.5, 210, 'sine', 0.07, 165);
  }

  playCardFlip() {
    this.playTone(360, 50, 'sine', 0.05, 0);
    this.playTone(540, 65, 'triangle', 0.04, 35);
  }

  playDiscDrop() {
    this.playTone(280, 80, 'triangle', 0.07, 0);
    this.playTone(190, 95, 'sine', 0.06, 85);
  }

  playDialTick() {
    this.playTone(740, 32, 'sine', 0.03, 0);
  }

  playHeartbeatLock() {
    this.playTone(110, 90, 'sine', 0.1, 0);
    this.playTone(146.83, 140, 'sine', 0.09, 120);
  }

  playError() {
    this.playTone(220, 140, 'sawtooth', 0.05, 0);
    this.playTone(174.61, 200, 'sawtooth', 0.05, 110);
  }

  playTap() {
    this.playTone(520, 55, 'sine', 0.04, 0);
  }
}

export const soundEngine = new SoundEngine();
