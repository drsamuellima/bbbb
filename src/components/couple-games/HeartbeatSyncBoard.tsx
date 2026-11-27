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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-violet-300">Blind Chrono-Pendulum Reflex</p>
          <h2 className="font-display text-xl font-bold text-white">Target Window: {target.toFixed(2)}s</h2>
        </div>
        <p className="text-xs text-slate-400">Hides at 1.60s · Within 0.25s of partner adds +2 Sync Bonus</p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
        {round.stage === 'ready' ? (
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              onAction({ kind: 'start_heartbeat_clock' });
            }}
            className="mx-auto flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-2.5 text-sm font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-current" /> Start Shared Chrono Clock
          </button>
        ) : isRoundOver ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {players.map((p) => {
              const t = round.revealedTimings?.[p.id] ?? 0;
              const diff = Math.abs(t - target);
              return (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070B19] px-3.5 py-2 text-xs">
                  <span className="font-semibold text-white">{p.displayName}</span>
                  <span className="font-mono font-bold text-violet-300 tabular-nums">
                    {t.toFixed(2)}s (Δ {diff.toFixed(2)}s)
                  </span>
                </div>
              );
            })}
          </div>
        ) : myLockedTime !== null && myLockedTime !== undefined ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-400">Your Locked Beat</p>
              <p className="font-mono text-2xl font-bold text-emerald-300 tabular-nums">{myLockedTime.toFixed(2)}s</p>
            </div>
            <p className="text-xs text-slate-400">
              {round.partnerLocked
                ? 'Revealing sync delta...'
                : `Waiting for ${partner?.displayName ?? 'partner'} to lock...`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div>
              <div className="font-mono text-3xl font-bold text-white tabular-nums">
                {isBlind ? '??.??s' : `${elapsedDisplay.toFixed(2)}s`}
              </div>
              <p className="text-xs text-slate-400">
                {isBlind ? 'Count silently to the pendulum swing...' : 'Watch the rhythm...'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playHeartbeatLock();
                onAction({ kind: 'lock_heartbeat' });
              }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-violet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition-transform active:scale-95 sm:w-auto"
            >
              <Timer className="h-4 w-4" /> Lock Beat!
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
