// Spatial audio stereo panning & proximity math driven by friendship interaction frequency

function hashUid(uid: string): number {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Converts a total interaction count (voice clips, live talks, chats, shared games)
 * into a bounded 12..100 friendship strength percentage.
 */
export function computeFriendshipStrength(interactionCount: number): number {
  const safeCount = Math.max(0, Number.isFinite(interactionCount) ? interactionCount : 0);
  const raw = 12 + Math.log2(1 + safeCount) * 16.5;
  return Math.max(12, Math.min(100, Math.round(raw)));
}

/**
 * Computes stereo pan in [-0.62, +0.62] from a friend's UID and friendship strength.
 * Stronger / more frequent friends sit nearer center (±0.07); newer friends sit wider across
 * the stereo field (±0.60) while maintaining clear left/right separation per friend.
 */
export function computeFriendPan(friendUid: string, friendshipStrength: number): number {
  const h = hashUid(friendUid);
  const side = h % 2 === 0 ? -1 : 1;
  const microOffset = ((h >>> 3) % 7) * 0.012;
  const strengthNorm = Math.max(0, Math.min(1, friendshipStrength / 100));
  const spread = 0.07 + (1 - strengthNorm) * 0.51 + microOffset;
  return Number(Math.max(-0.68, Math.min(0.68, side * spread)).toFixed(3));
}

/**
 * Subtle distance attenuation gain (0.85..1.0) so frequent friends feel slightly closer.
 */
export function computeProximityGain(friendshipStrength: number): number {
  const strengthNorm = Math.max(0, Math.min(1, friendshipStrength / 100));
  return Number((0.85 + strengthNorm * 0.15).toFixed(3));
}

export function formatPanPosition(pan: number): string {
  const absPct = Math.round(Math.abs(pan) * 100);
  if (absPct <= 3) return 'Center';
  const dir = pan < 0 ? 'Left' : 'Right';
  return absPct <= 18 ? `Near ${dir} ${absPct}%` : `${dir} ${absPct}%`;
}

/**
 * Plays a short stereo-panned test beacon through a real Web Audio StereoPannerNode
 * so the user can immediately hear a friend's spatial stereo position.
 */
export async function playSpatialTestTone(
  existingCtx: AudioContext | null,
  pan: number,
  friendshipStrength: number
): Promise<void> {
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

    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(computeProximityGain(friendshipStrength), now);

    panner.connect(masterGain);
    masterGain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(620, now);
    osc1.frequency.exponentialRampToValueAtTime(940, now + 0.08);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.exponentialRampToValueAtTime(0.09, now + 0.015);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc1.connect(g1);
    g1.connect(panner);
    osc1.start(now);
    osc1.stop(now + 0.12);

    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1180, now + 0.11);
    g2.gain.setValueAtTime(0.001, now + 0.11);
    g2.gain.exponentialRampToValueAtTime(0.075, now + 0.125);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc2.connect(g2);
    g2.connect(panner);
    osc2.start(now + 0.11);
    osc2.stop(now + 0.26);

    if (createdTemp) {
      window.setTimeout(() => {
        void ctx?.close().catch(() => {});
      }, 450);
    }
  } catch {
    // Ignore audio synthesis errors
  }
}
