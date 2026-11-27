import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Check, PlusCircle, RotateCcw, Share2, Swords, Trophy } from 'lucide-react';
import type { PublicRoomState } from '../../shared/types';
import { soundEngine } from '../utils/sound';
import { PlayerAvatar } from './PlayerAvatar';

interface MatchResultsViewProps {
  room: PublicRoomState;
  onRematch: () => void;
  onSuddenDeathTiebreaker: () => void;
  onCreateNewRoom: () => void;
  onBackToHome: () => void;
}

export function MatchResultsView({
  room,
  onRematch,
  onSuddenDeathTiebreaker,
  onCreateNewRoom,
  onBackToHome,
}: MatchResultsViewProps) {
  const [shared, setShared] = useState(false);
  const summary = room.matchSummary;

  useEffect(() => {
    soundEngine.playSuccess();
    confetti({ particleCount: 95, spread: 80, origin: { y: 0.55 } });
  }, []);

  if (!summary) return null;

  const winner = summary.winnerPlayerId
    ? summary.players.find((p) => p.playerId === summary.winnerPlayerId)
    : null;

  async function handleShare() {
    if (!summary) return;
    const lines = [
      `WORD BATTLE · Match Results (${room.settings.categoryLabel})`,
      ...summary.players.map((p) => `${p.displayName} (${p.locationLabel}): ${p.score} pts · ${p.roundsWon} rounds won`),
      summary.isTie ? 'Result: Draw!' : `Winner: ${winner?.displayName}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setShared(true);
      window.setTimeout(() => setShared(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="animate-pop rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <div className="border-b border-slate-800 pb-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 text-white">
            <Trophy className="h-7 w-7" />
          </div>
          <p className="mt-4 text-sm font-medium text-violet-300">
            Match Complete · {summary.totalRoundsPlayed} Rounds · {room.settings.categoryLabel}
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
            {summary.isTie
              ? 'Match Drawn!'
              : room.settings.gameMode === 'cooperative'
                ? 'Co-Op Victory!'
                : `${winner?.displayName} Wins the Battle!`}
          </h1>
        </div>

        {/* Detailed Player Cards */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {summary.players.map((p) => {
            const isChamp = summary.winnerPlayerId === p.playerId;
            return (
              <div
                key={p.playerId}
                className={`rounded-2xl border p-5 ${
                  isChamp ? 'border-violet-500 bg-violet-950/20' : 'border-slate-800 bg-[#0A1022]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="lg" highlighted={isChamp} />
                    <div>
                      <p className="font-display text-lg font-bold text-white">{p.displayName}</p>
                      <p className="text-xs text-slate-400">{p.locationLabel}</p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-mono text-3xl font-bold text-white">{p.score}</p>
                    <p className="text-xs text-slate-400">total pts</p>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-4 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-slate-400">Rounds Won</dt>
                    <dd className="font-mono font-semibold text-white">{p.roundsWon}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Correct Guesses</dt>
                    <dd className="font-mono font-semibold text-white">
                      {p.correctGuesses} / {p.totalGuesses}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Accuracy</dt>
                    <dd className="font-mono font-semibold text-violet-300">{p.accuracyPct}%</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Avg Hints Used</dt>
                    <dd className="font-mono font-semibold text-blue-300">{p.avgHintsUsed || '—'}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-slate-400">Best Category</dt>
                    <dd className="font-medium text-slate-200">{p.bestCategory ?? 'None recorded'}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>

        {/* Category Breakdown */}
        {summary.categoryBreakdown.length > 0 && (
          <div className="mt-6 rounded-xl border border-slate-800 bg-[#0A1022] p-4">
            <h2 className="font-display text-sm font-bold text-white">Category Summary</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {summary.categoryBreakdown.map((c) => (
                <div key={c.category} className="flex items-center justify-between text-xs text-slate-300 border-b border-slate-800/70 pb-1.5 sm:border-b-0">
                  <span>{c.category}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {c.won}/{c.played} solved · {c.points} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 pt-6">
          {summary.isTie && (
            <button
              type="button"
              onClick={onSuddenDeathTiebreaker}
              className="flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-600 px-6 py-3 text-sm font-semibold text-white hover:bg-amber-500"
            >
              <Swords className="h-4 w-4" />
              Sudden-Death Tiebreaker
            </button>
          )}

          <button
            type="button"
            onClick={onRematch}
            className="flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-sm font-semibold text-white hover:brightness-110"
          >
            <RotateCcw className="h-4 w-4" />
            Rematch / Play Again
          </button>

          <button
            type="button"
            onClick={onCreateNewRoom}
            className="flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-700 bg-[#0A1022] px-5 py-3 text-sm font-semibold text-white hover:border-violet-500"
          >
            <PlusCircle className="h-4 w-4 text-violet-300" />
            Create New Room
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-700 bg-[#0A1022] px-5 py-3 text-sm font-semibold text-slate-200 hover:border-blue-400"
          >
            {shared ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4 text-blue-300" />}
            {shared ? 'Copied Summary' : 'Share Results'}
          </button>

          <button
            type="button"
            onClick={onBackToHome}
            className="min-h-[48px] rounded-xl px-4 py-3 text-sm font-medium text-slate-400 hover:text-white"
          >
            Home
          </button>
        </div>
      </div>
    </main>
  );
}
