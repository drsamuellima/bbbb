// Synthesized walkie-talkie SFX & theme-filtered friend-join alert clips via Web Audio API

export type RadioSoundTheme =
  | 'Retro Radio'
  | 'Arcade Synth'
  | 'Cozy Chimes'
  | 'Sci-Fi Beacon'
  | 'Silent';

export interface RadioJoinSoundOption {
  id: string;
  name: string;
  theme: RadioSoundTheme;
  description: string;
}

export const RADIO_SOUND_THEMES: Array<'All' | RadioSoundTheme> = [
  'All',
  'Retro Radio',
  'Arcade Synth',
  'Cozy Chimes',
  'Sci-Fi Beacon',
  'Silent',
];

export const RADIO_JOIN_SOUNDS: RadioJoinSoundOption[] = [
  {
    id: 'cb-chirp',
    name: 'CB Squelch Pop',
    theme: 'Retro Radio',
    description: 'Classic analog walkie crackle and two-step chirp',
  },
  {
    id: 'walkie-dual',
    name: 'Dispatch Dual-Beep',
    theme: 'Retro Radio',
    description: 'Tight FM dispatcher twin pulse',
  },
  {
    id: 'coin-ping',
    name: '8-Bit Coin Ring',
    theme: 'Arcade Synth',
    description: 'Bright chiptune double-note chime',
  },
  {
    id: 'synth-rise',
    name: 'Neon Power-Up',
    theme: 'Arcade Synth',
    description: 'Snappy 3-note retro synth arpeggio',
  },
  {
    id: 'crystal-bell',
    name: 'Crystal Doorbell',
    theme: 'Cozy Chimes',
    description: 'Warm bell harmonics when friends tune in',
  },
  {
    id: 'marimba-tap',
    name: 'Warm Marimba',
    theme: 'Cozy Chimes',
    description: 'Soft wooden major-third pluck',
  },
  {
    id: 'subspace-ping',
    name: 'Subspace Sonar',
    theme: 'Sci-Fi Beacon',
    description: 'Resonant radar sweep beacon',
  },
  {
    id: 'airlock-chime',
    name: 'Airlock Ready',
    theme: 'Sci-Fi Beacon',
    description: 'Clean futuristic triad chime',
  },
  {
    id: 'silent',
    name: 'Silent (Visual Only)',
    theme: 'Silent',
    description: 'Show online status without playing an alert clip',
  },
];

function scheduleTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startOffset: number;
    duration: number;
    peakGain?: number;
  }
): void {
  const now = ctx.currentTime + opts.startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freqStart, now);
  if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(opts.freqEnd, now + opts.duration * 0.85);
  }
  const peak = opts.peakGain ?? 0.08;
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + opts.duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.01);
}

export async function playRadioJoinSound(
  existingCtx: AudioContext | null,
  soundId: string
): Promise<void> {
  if (!soundId || soundId === 'silent') return;

  let ctx = existingCtx;
  let createdTemp = false;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    createdTemp = true;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;

    switch (soundId) {
      case 'cb-chirp':
        scheduleTone(ctx, { type: 'triangle', freqStart: 780, freqEnd: 1240, startOffset: 0, duration: 0.08, peakGain: 0.09 });
        scheduleTone(ctx, { type: 'sine', freqStart: 1380, startOffset: 0.09, duration: 0.1, peakGain: 0.075 });
        break;
      case 'walkie-dual':
        scheduleTone(ctx, { type: 'square', freqStart: 960, startOffset: 0, duration: 0.06, peakGain: 0.045 });
        scheduleTone(ctx, { type: 'square', freqStart: 1180, startOffset: 0.09, duration: 0.07, peakGain: 0.045 });
        break;
      case 'coin-ping':
        scheduleTone(ctx, { type: 'square', freqStart: 988, startOffset: 0, duration: 0.07, peakGain: 0.05 });
        scheduleTone(ctx, { type: 'square', freqStart: 1319, startOffset: 0.075, duration: 0.22, peakGain: 0.055 });
        break;
      case 'synth-rise':
        scheduleTone(ctx, { type: 'sawtooth', freqStart: 523, startOffset: 0, duration: 0.08, peakGain: 0.045 });
        scheduleTone(ctx, { type: 'sawtooth', freqStart: 659, startOffset: 0.07, duration: 0.08, peakGain: 0.045 });
        scheduleTone(ctx, { type: 'sawtooth', freqStart: 784, startOffset: 0.14, duration: 0.16, peakGain: 0.05 });
        break;
      case 'crystal-bell':
        scheduleTone(ctx, { type: 'sine', freqStart: 1046, startOffset: 0, duration: 0.26, peakGain: 0.08 });
        scheduleTone(ctx, { type: 'sine', freqStart: 1568, startOffset: 0.12, duration: 0.34, peakGain: 0.07 });
        break;
      case 'marimba-tap':
        scheduleTone(ctx, { type: 'triangle', freqStart: 587, startOffset: 0, duration: 0.14, peakGain: 0.09 });
        scheduleTone(ctx, { type: 'triangle', freqStart: 740, startOffset: 0.11, duration: 0.2, peakGain: 0.085 });
        break;
      case 'subspace-ping':
        scheduleTone(ctx, { type: 'sine', freqStart: 1420, freqEnd: 620, startOffset: 0, duration: 0.32, peakGain: 0.08 });
        break;
      case 'airlock-chime':
        scheduleTone(ctx, { type: 'sine', freqStart: 660, startOffset: 0, duration: 0.1, peakGain: 0.07 });
        scheduleTone(ctx, { type: 'sine', freqStart: 880, startOffset: 0.09, duration: 0.1, peakGain: 0.07 });
        scheduleTone(ctx, { type: 'sine', freqStart: 1320, startOffset: 0.18, duration: 0.22, peakGain: 0.075 });
        break;
      default:
        scheduleTone(ctx, { type: 'triangle', freqStart: 880, freqEnd: 1220, startOffset: 0, duration: 0.09, peakGain: 0.075 });
    }

    if (createdTemp) {
      window.setTimeout(() => {
        void ctx?.close().catch(() => {});
      }, 650);
    }
  } catch {
    // Ignore audio synthesis errors
  }
}

export function playPttKeyDownChirp(ctx: AudioContext | null): void {
  if (!ctx || ctx.state !== 'running') return;
  try {
    scheduleTone(ctx, {
      type: 'triangle',
      freqStart: 880,
      freqEnd: 1340,
      startOffset: 0,
      duration: 0.075,
      peakGain: 0.075,
    });
  } catch {
    // Ignore
  }
}

export function playPttRogerBeep(ctx: AudioContext | null): void {
  if (!ctx || ctx.state !== 'running') return;
  try {
    scheduleTone(ctx, { type: 'sine', freqStart: 1440, startOffset: 0, duration: 0.05, peakGain: 0.065 });
    scheduleTone(ctx, { type: 'sine', freqStart: 1080, startOffset: 0.045, duration: 0.07, peakGain: 0.065 });
  } catch {
    // Ignore
  }
}

export function playIncomingSquelch(ctx: AudioContext | null): void {
  if (!ctx || ctx.state !== 'running') return;
  try {
    scheduleTone(ctx, {
      type: 'sine',
      freqStart: 760,
      freqEnd: 1160,
      startOffset: 0,
      duration: 0.07,
      peakGain: 0.055,
    });
  } catch {
    // Ignore
  }
}
