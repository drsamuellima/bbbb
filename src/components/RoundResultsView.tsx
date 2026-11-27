import { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { ArrowRight, Trophy } from 'lucide-react';
import type { PublicRoomState } from '../../shared/types';
import { soundEngine } from '../utils/sound';
import { PlayerAvatar } from './PlayerAvatar';

interface RoundResultsViewProps {
  room: PublicRoomState;
  onNextRound: () => void;
  onEndMatch: () => void;
}

export function RoundResultsView({ room, onNextRound, onEndMatch }: RoundResultsViewProps) {
  const round = room.currentRound;

  useEffect(() => {
    if (round?.status === 'won') {
      soundEngine.playSuccess();
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.6 },
      });
    }
  }, [round?.id, round?.status]);

  if (!round) return null;

  const questionsAsked = room.actions.filter(
    (a) => a.actionType === 'yes_no_question' || a.actionType === 'mcq_answer'
  );
  const guessesMade = room.actions.filter((a) => a.actionType === 'guess');
  const isFinalPlannedRound =
    room.settings.totalRounds !== null && round.roundNumber >= room.settings.totalRounds;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="animate-pop rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <div className="border-b border-slate-800 pb-6 text-center">
          <p className="text-sm font-semibold text-violet-300">
            Round {round.roundNumber} Complete · {round.category}
          </p>
          <p className="mt-3 text-sm text-slate-400">The secret word was</p>
          <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            {round.revealedWord}
          </h1>

          {round.status === 'won' ? (
            <div className="mt-4 inline-flex items-center gap-2 text-base font-semibold text-emerald-300">
              <Trophy className="h-5 w-5 text-amber-400" />
              {room.settings.gameMode === 'cooperative'
                ? `Team solved it! +${round.pointsAwarded} points each`
                : `${round.winnerName} wins this round (+${round.pointsAwarded} pts)`}
            </div>
          ) : (
            <p className="mt-4 text-base font-semibold text-slate-300">
              Round ended unanswered — 0 points awarded
            </p>
          )}

          {round.revealedExplanation && (
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-300">
              {round.revealedExplanation}
            </p>
          )}
        </div>

        {/* Updated Scoreboard */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {room.players.map((p) => {
            const isRoundWinner = round.winnerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-xl border p-4 ${
                  isRoundWinner ? 'border-emerald-500/50 bg-emerald-950/20' : 'border-slate-800 bg-[#0A1022]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="md" highlighted={isRoundWinner} />
                  <div>
                    <p className="font-display font-bold text-white">{p.displayName}</p>
                    <p className="text-xs text-slate-400">{p.locationLabel}</p>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-2xl font-bold text-white">{p.score} pts</p>
                  <p className="text-xs text-slate-400">{p.roundsWon} rounds won</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Round Breakdown */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
            <h2 className="font-display text-sm font-bold text-white">
              Hints ({round.hintsRevealed} of {round.maxHints} revealed)
            </h2>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-300">
              {(round.allHints ?? round.revealedHints).map((h, i) => (
                <li key={i} className={i < round.hintsRevealed ? 'text-slate-200' : 'text-slate-500'}>
                  <span className="font-mono font-bold">{i + 1}.</span> {h}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
            <h2 className="font-display text-sm font-bold text-white">Questions &amp; Guesses</h2>
            <div className="mt-2.5 space-y-2 text-xs text-slate-300">
              <p>Questions asked: <strong className="text-white tabular-nums">{questionsAsked.length}</strong></p>
              <p>Guesses submitted: <strong className="text-white tabular-nums">{guessesMade.length}</strong></p>
              {guessesMade.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                  {guessesMade.map((g) => (
                    <li key={g.id} className="flex items-center justify-between">
                      <span>{g.playerName}: &ldquo;{g.actionData.guessText}&rdquo;</span>
                      <span className={g.actionData.isCorrect ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                        {g.actionData.isCorrect ? 'Correct' : 'Wrong'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-6">
          <button
            type="button"
            onClick={onEndMatch}
            className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:border-slate-600 hover:text-white"
          >
            Finish Match Now
          </button>

          <button
            type="button"
            onClick={onNextRound}
            className="flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-7 py-3 text-base font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98]"
          >
            {isFinalPlannedRound ? 'View Final Results' : 'Next Round'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </main>
  );
}
