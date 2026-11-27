import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Check, PlusCircle, RotateCcw, Share2, Swords, Trophy } from 'lucide-react';
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import type { PublicRoomState } from '../../shared/types';
import { soundEngine } from '../utils/sound';
import { InGameSocialPanel } from './InGameSocialPanel';
import { PlayerAvatar } from './PlayerAvatar';

interface MatchResultsViewProps {
  room: PublicRoomState;
  currentUserId: string;
  onRematch: () => void;
  onSuddenDeathTiebreaker: () => void;
  onCreateNewRoom: () => void;
  onBackToHome: () => void;
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
}

export function MatchResultsView({
  room,
  currentUserId,
  onRematch,
  onSuddenDeathTiebreaker,
  onCreateNewRoom,
  onBackToHome,
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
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
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="animate-pop rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="border-b border-slate-100 pb-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF4E1A] text-white shadow-sm">
            <Trophy className="h-7 w-7" />
          </div>
          <p className="mt-4 text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
            Match Complete · {summary.totalRoundsPlayed} Rounds · {room.settings.categoryLabel}
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-slate-900 sm:text-4xl">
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
                className={`rounded-3xl border p-5 ${
                  isChamp ? 'border-[#FF4E1A]/40 bg-[#FFF3EE]/60' : 'border-slate-200 bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="lg" highlighted={isChamp} />
                    <div>
                      <p className="font-display text-lg font-extrabold text-slate-900">{p.displayName}</p>
                      <p className="text-xs text-slate-500">{p.locationLabel}</p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-mono text-3xl font-extrabold text-slate-900">{p.score}</p>
                    <p className="text-xs text-slate-500">total pts</p>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200/80 pt-4 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-slate-500">Rounds Won</dt>
                    <dd className="font-mono font-bold text-slate-900">{p.roundsWon}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Correct Guesses</dt>
                    <dd className="font-mono font-bold text-slate-900">
                      {p.correctGuesses} / {p.totalGuesses}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Accuracy</dt>
                    <dd className="font-mono font-bold text-[#FF4E1A]">{p.accuracyPct}%</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Avg Hints Used</dt>
                    <dd className="font-mono font-bold text-blue-600">{p.avgHintsUsed || '—'}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-slate-500">Best Category</dt>
                    <dd className="font-bold text-slate-800">{p.bestCategory ?? 'None recorded'}</dd>
                  </div>
                </dl>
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

        {/* Category Breakdown */}
        {summary.categoryBreakdown.length > 0 && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
            <h2 className="font-display text-sm font-extrabold text-slate-900">Category Summary</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {summary.categoryBreakdown.map((c) => (
                <div
                  key={c.category}
                  className="flex items-center justify-between border-b border-slate-200/70 pb-1.5 text-xs text-slate-700 sm:border-b-0"
                >
                  <span className="font-semibold">{c.category}</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {c.won}/{c.played} solved · {c.points} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 pt-6">
          {summary.isTie && (
            <button
              type="button"
              onClick={onSuddenDeathTiebreaker}
              className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-amber-500 px-6 py-3 text-sm font-bold text-white hover:bg-amber-600"
            >
              <Swords className="h-4 w-4" />
              Sudden-Death Tiebreaker
            </button>
          )}

          <button
            type="button"
            onClick={onRematch}
            className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#E63E0D]"
          >
            <RotateCcw className="h-4 w-4" />
            Rematch / Play Again
          </button>

          <button
            type="button"
            onClick={onCreateNewRoom}
            className="flex min-h-[48px] items-center gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-5 py-3 text-sm font-bold text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
          >
            <PlusCircle className="h-4 w-4 text-[#FF4E1A]" />
            Create New Room
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="flex min-h-[48px] items-center gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-5 py-3 text-sm font-bold text-slate-800 hover:border-blue-400"
          >
            {shared ? <Check className="h-4 w-4 text-emerald-600" /> : <Share2 className="h-4 w-4 text-blue-600" />}
            {shared ? 'Copied Summary' : 'Share Results'}
          </button>

          <button
            type="button"
            onClick={onBackToHome}
            className="min-h-[48px] rounded-2xl px-4 py-3 text-sm font-bold text-slate-500 hover:text-slate-900"
          >
            Home
          </button>
        </div>
      </div>
    </main>
  );
}
