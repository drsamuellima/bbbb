import { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { ArrowRight, Trophy } from 'lucide-react';
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import type { PublicRoomState } from '../../shared/types';
import { soundEngine } from '../utils/sound';
import { InGameSocialPanel } from './InGameSocialPanel';
import { PlayerAvatar } from './PlayerAvatar';

interface RoundResultsViewProps {
  room: PublicRoomState;
  currentUserId: string;
  onNextRound: () => void;
  onEndMatch: () => void;
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
}

export function RoundResultsView({
  room,
  currentUserId,
  onNextRound,
  onEndMatch,
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
}: RoundResultsViewProps) {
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
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="animate-pop rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="border-b border-slate-100 pb-6 text-center">
          <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
            Round {round.roundNumber} Complete · {round.category}
          </p>
          <p className="mt-3 text-sm text-slate-500">The secret word was</p>
          <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            {round.revealedWord}
          </h1>

          {round.status === 'won' ? (
            <div className="mt-4 inline-flex items-center gap-2 text-base font-bold text-emerald-700">
              <Trophy className="h-5 w-5 text-amber-500" />
              {room.settings.gameMode === 'cooperative'
                ? `Team solved it! +${round.pointsAwarded} points each`
                : `${round.winnerName} wins this round (+${round.pointsAwarded} pts)`}
            </div>
          ) : (
            <p className="mt-4 text-base font-bold text-slate-600">
              Round ended unanswered — 0 points awarded
            </p>
          )}

          {round.revealedExplanation && (
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-600">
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
                className={`flex items-center justify-between rounded-2xl border p-4 ${
                  isRoundWinner
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-slate-200 bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="md" highlighted={isRoundWinner} />
                  <div>
                    <p className="font-display font-extrabold text-slate-900">{p.displayName}</p>
                    <p className="text-xs text-slate-500">{p.locationLabel}</p>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-2xl font-extrabold text-slate-900">{p.score} pts</p>
                  <p className="text-xs text-slate-500">{p.roundsWon} rounds won</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5">
          <InGameSocialPanel
            roomCode={room.roomCode}
            currentUserId={currentUserId}
            partnerCount={room.players.length}
            scoreSignature={room.players.map((p) => p.score).join(':')}
            fetchRoomRelationship={fetchRoomRelationship}
            fetchRoomChat={fetchRoomChat}
            sendRoomChat={sendRoomChat}
            onSendFriendRequest={onSendFriendRequest}
            onSendCoupleRequest={onSendCoupleRequest}
          />
        </div>

        {/* Round Breakdown */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
            <h2 className="font-display text-sm font-extrabold text-slate-900">
              Hints ({round.hintsRevealed} of {round.maxHints} revealed)
            </h2>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed">
              {(round.allHints ?? round.revealedHints).map((h, i) => (
                <li key={i} className={i < round.hintsRevealed ? 'font-medium text-slate-800' : 'text-slate-400'}>
                  <span className="font-mono font-bold">{i + 1}.</span> {h}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
            <h2 className="font-display text-sm font-extrabold text-slate-900">Questions &amp; Guesses</h2>
            <div className="mt-2.5 space-y-2 text-xs text-slate-600">
              <p>
                Questions asked: <strong className="text-slate-900 tabular-nums">{questionsAsked.length}</strong>
              </p>
              <p>
                Guesses submitted: <strong className="text-slate-900 tabular-nums">{guessesMade.length}</strong>
              </p>
              {guessesMade.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2">
                  {guessesMade.map((g) => (
                    <li key={g.id} className="flex items-center justify-between">
                      <span>
                        {g.playerName}: &ldquo;{g.actionData.guessText}&rdquo;
                      </span>
                      <span className={g.actionData.isCorrect ? 'font-bold text-emerald-700' : 'text-rose-600'}>
                        {g.actionData.isCorrect ? 'Correct' : 'Wrong'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
          <button
            type="button"
            onClick={onEndMatch}
            className="min-h-[44px] rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-sm font-bold text-slate-700 hover:border-slate-300 hover:text-slate-900"
          >
            Finish Match Now
          </button>

          <button
            type="button"
            onClick={onNextRound}
            className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#FF4E1A] px-7 py-3 text-base font-bold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98]"
          >
            {isFinalPlannedRound ? 'View Final Results' : 'Next Round'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </main>
  );
}
