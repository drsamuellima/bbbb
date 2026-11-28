import { useState } from 'react';
import { ArrowLeft, Check, Copy, Crown, HelpCircle, Lightbulb, Send, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import type { UserProfile, WordBattlePublicRoom } from '../../shared/shortDistanceTypes';

interface WordBattleArenaProps {
  profile: UserProfile;
  room: WordBattlePublicRoom;
  onRoomUpdated: (room: WordBattlePublicRoom) => void;
  onExit: () => void;
}

export function WordBattleArena({
  profile,
  room,
  onRoomUpdated,
  onExit,
}: WordBattleArenaProps) {
  const [guessInput, setGuessInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const runAction = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ room: WordBattlePublicRoom; correct?: boolean }>(
        `/api/rooms/word-battle/${room.roomCode}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action, ...extra }),
        }
      );
      onRoomUpdated(res.room);
      if (action === 'submit_guess') {
        setFeedback(res.correct ? 'Spot on! Points awarded!' : 'Not quite — try another guess or hint.');
        if (res.correct) setGuessInput('');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#F6F5F1] hover:bg-[#ECEAE2] flex items-center justify-center text-[#121316]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#FF441F]" />
              <h2 className="font-display font-extrabold text-lg text-[#121316]">WORD BATTLE</h2>
            </div>
            <p className="text-xs text-[#64666E] font-mono tabular-nums">
              Round {room.currentRound}/{room.totalRounds} · {room.category}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="min-h-[44px] px-3.5 rounded-2xl bg-[#121316] text-white font-mono text-xs font-bold flex items-center gap-2 tabular-nums"
        >
          {copied ? <Check className="w-4 h-4 text-[#10B981]" /> : <Copy className="w-4 h-4" />}
          Room {room.roomCode}
        </button>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {room.players.map((p) => {
          const isMe = p.userId === profile.userId;
          const isTurn = p.userId === room.currentPlayerUserId;
          return (
            <div
              key={p.userId}
              className={`rounded-2xl border p-3.5 flex items-center justify-between ${
                isTurn ? 'bg-[#FFF3F0] border-[#FF441F]' : 'bg-white border-[#E5E3DC]'
              }`}
            >
              <div>
                <p className="font-display font-bold text-sm text-[#121316]">
                  {p.displayName} {isMe ? '(You)' : ''}
                </p>
                <p className="text-xs text-[#64666E]">
                  {p.roundsWon} rounds won
                </p>
              </div>
              <span className="font-display font-extrabold text-2xl text-[#121316] tabular-nums">
                {p.score}
              </span>
            </div>
          );
        })}
      </div>

      {/* Active Round Hints & Guess Deck */}
      <div className="bg-[#121316] text-white rounded-3xl p-5 sm:p-6 border border-[#23252C] space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#FF441F]">
            Clues ({room.hints.length}/5)
          </span>
          {room.lastActionSummary && (
            <span className="text-xs text-[#A1A4AE] truncate max-w-[65%]">
              {room.lastActionSummary}
            </span>
          )}
        </div>

        <ol className="space-y-2.5">
          {room.hints.map((hint, idx) => (
            <li
              key={idx}
              className="bg-[#1B1D23] border border-[#2A2D36] rounded-2xl p-3.5 text-sm text-white flex items-start gap-3"
            >
              <span className="w-6 h-6 rounded-lg bg-[#FF441F] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <span>{hint}</span>
            </li>
          ))}
        </ol>

        {room.activeMcq && room.status === 'active' && (
          <div className="bg-[#1F2430] border border-[#3B4254] rounded-2xl p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#10B981]">
              Bonus Trivia (+1 pt)
            </p>
            <p className="text-sm font-semibold">{room.activeMcq.question}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {room.activeMcq.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction('answer_mcq', { selectedIndex: idx })}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#121316] hover:bg-[#FF441F] text-left text-xs font-semibold transition-colors"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {room.status === 'active' ? (
          <div className="space-y-3 pt-1">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!guessInput.trim() || busy) return;
                void runAction('submit_guess', { guess: guessInput.trim() });
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                placeholder="Type your guess..."
                className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-white text-[#121316] font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
              />
              <button
                type="submit"
                disabled={busy || !guessInput.trim()}
                className="min-h-[48px] px-5 rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-sm flex items-center gap-2 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                Guess
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || room.hints.length >= 5}
                onClick={() => void runAction('reveal_hint')}
                className="min-h-[44px] px-4 rounded-xl bg-[#23252C] hover:bg-[#2F323B] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Lightbulb className="w-4 h-4 text-[#F59E0B]" />
                Reveal Next Hint
              </button>
              <button
                type="button"
                disabled={busy || Boolean(room.activeMcq)}
                onClick={() => void runAction('request_mcq')}
                className="min-h-[44px] px-4 rounded-xl bg-[#23252C] hover:bg-[#2F323B] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
              >
                <HelpCircle className="w-4 h-4 text-[#10B981]" />
                Bonus Trivia Question
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-[#ECFDF5] text-[#065F46] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#10B981]" />
              <p className="font-display font-extrabold text-lg">
                Answer: {room.revealedWord}
              </p>
            </div>
            {room.revealedExplanation && (
              <p className="text-xs leading-relaxed">{room.revealedExplanation}</p>
            )}
            {room.status === 'round_complete' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction('next_round')}
                className="min-h-[46px] px-5 rounded-xl bg-[#121316] text-white font-display font-bold text-sm"
              >
                Start Round {room.currentRound + 1}
              </button>
            ) : (
              <button
                type="button"
                onClick={onExit}
                className="min-h-[46px] px-5 rounded-xl bg-[#121316] text-white font-display font-bold text-sm"
              >
                Match Complete · Back to Hub
              </button>
            )}
          </div>
        )}

        {feedback && (
          <p className="text-xs font-semibold text-[#FDE68A]">{feedback}</p>
        )}
      </div>
    </div>
  );
}
