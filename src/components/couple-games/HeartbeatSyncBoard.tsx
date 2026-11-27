import { useEffect, useState } from 'react';
import { Play, Timer } from 'lucide-react';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';
import { soundEngine } from '../../utils/sound';

interface BoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner: CouplePlayer | undefined;
  players: CouplePlayer[];
  isRoundOver: boolean;
  onAction: (action: CoupleActionPayload) => void;
}

export function HeartbeatSyncBoard({ round, partner, players, isRoundOver, onAction }: BoardProps) {
  const [elapsedDisplay, setElapsedDisplay] = useState(0);
  const startedAt = round.syncStartedAtMs ?? null;
  const target = round.targetSeconds ?? 5.0;

  useEffect(() => {
    if (round.stage !== 'running' || !startedAt || isRoundOver) {
      setElapsedDisplay(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      setElapsedDisplay((Date.now() - startedAt) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [round.stage, startedAt, isRoundOver]);

  const isBlind = round.stage === 'running' && elapsedDisplay >= 1.6;
  const myLockedTime = round.myElapsedSeconds;
  const progress = Math.min(1, elapsedDisplay / Math.max(1, target));
  const ringCircumference = 2 * Math.PI * 52;
  const dashOffset = ringCircumference * (1 - (isBlind ? 0 : progress));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#FF4E1A]">Blind Chrono Pulse Reflex</p>
          <h2 className="font-display text-xl font-bold text-slate-900">Target Window: {target.toFixed(2)}s</h2>
        </div>
        <p className="text-xs text-slate-500">Hides at 1.60s · Sync within 0.25s adds +2 pts</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-5">
        {round.stage === 'ready' ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-xs text-slate-500">
              Start together, watch the pulse until 1.60s, then lock silently right on {target.toFixed(2)}s.
            </p>
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                onAction({ kind: 'start_heartbeat_clock' });
              }}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-8 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#E63E0D] active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" /> Start Shared Chrono Clock
            </button>
          </div>
        ) : isRoundOver ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {players.map((p) => {
              const t = round.revealedTimings?.[p.id] ?? 0;
              const diff = Math.abs(t - target);
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs"
                >
                  <span className="font-bold text-slate-900">{p.displayName}</span>
                  <span className="font-mono font-bold text-[#FF4E1A] tabular-nums">
                    {t.toFixed(2)}s (Δ {diff.toFixed(2)}s)
                  </span>
                </div>
              );
            })}
          </div>
        ) : myLockedTime !== null && myLockedTime !== undefined ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Your Locked Beat</p>
              <p className="font-mono text-2xl font-bold text-emerald-600 tabular-nums">{myLockedTime.toFixed(2)}s</p>
            </div>
            <p className="text-xs font-medium text-slate-500">
              {round.partnerLocked
                ? 'Revealing sync delta...'
                : `Waiting for ${partner?.displayName ?? 'partner'} to lock...`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-4">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <svg className="h-28 w-28 -rotate-90" viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                  {!isBlind && (
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke="#FF4E1A"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={dashOffset}
                    />
                  )}
                </svg>
                <span className="absolute font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {isBlind ? '??.??' : `${elapsedDisplay.toFixed(2)}s`}
                </span>
              </div>
              <p className="max-w-[160px] text-xs font-medium text-slate-600">
                {isBlind ? 'Clock hidden! Count silently to the target...' : 'Catch the beat before 1.60s...'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playHeartbeatLock();
                onAction({ kind: 'lock_heartbeat' });
              }}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-8 py-3 text-base font-bold text-white shadow-md transition-transform hover:bg-[#E63E0D] active:scale-95 sm:w-auto"
            >
              <Timer className="h-5 w-5" /> Lock Beat!
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
