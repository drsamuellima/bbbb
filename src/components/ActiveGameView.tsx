import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Send,
  SkipForward,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import type { PublicRoomState } from '../../shared/types';
import type { SocketStatus } from '../hooks/useGameSocket';
import { soundEngine } from '../utils/sound';
import { InGameSocialPanel } from './InGameSocialPanel';
import { PlayerAvatar } from './PlayerAvatar';

interface ActiveGameViewProps {
  room: PublicRoomState;
  currentUserId: string;
  socketStatus: SocketStatus;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onRevealHint: () => void;
  onRequestMcq: () => void;
  onAnswerMcq: (mcqId: string, selectedIndex: number) => void;
  onAskYesNo: (question: string) => void;
  onSubmitGuess: (guess: string) => void;
  onPassTurn: () => void;
  onEndMatch: () => void;
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
}

function potentialPoints(hintsRevealed: number): number {
  if (hintsRevealed <= 1) return 6;
  if (hintsRevealed === 2) return 5;
  if (hintsRevealed === 3) return 4;
  if (hintsRevealed === 4) return 3;
  if (hintsRevealed === 5) return 2;
  return 1;
}

export function ActiveGameView({
  room,
  currentUserId,
  socketStatus,
  soundEnabled,
  onToggleSound,
  onRevealHint,
  onRequestMcq,
  onAnswerMcq,
  onAskYesNo,
  onSubmitGuess,
  onPassTurn,
  onEndMatch,
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
}: ActiveGameViewProps) {
  const [drawer, setDrawer] = useState<'none' | 'question' | 'guess'>('none');
  const [questionText, setQuestionText] = useState('');
  const [guessText, setGuessText] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const round = room.currentRound;
  const me = room.players.find((p) => p.userId === currentUserId);
  const p1 = room.players.find((p) => p.seat === 1) ?? room.players[0];
  const p2 = room.players.find((p) => p.seat === 2) ?? room.players[1];
  const activePlayer = room.players.find((p) => p.id === room.currentPlayerId);
  const isMyTurn = Boolean(me && room.currentPlayerId === me.id);

  useEffect(() => {
    const limit = room.settings.turnTimerSeconds;
    if (!limit || !room.turnStartedAt || room.status !== 'active') {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const elapsed = (Date.now() - new Date(room.turnStartedAt!).getTime()) / 1000;
      setSecondsLeft(Math.max(0, Math.ceil(limit - elapsed)));
    };
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [room.settings.turnTimerSeconds, room.turnStartedAt, room.status]);

  useEffect(() => {
    if (!isMyTurn) setDrawer('none');
  }, [isMyTurn]);

  if (!round) return null;

  const hintsRemaining = Math.max(0, round.maxHints - round.hintsRevealed);
  const currentPtsValue = potentialPoints(round.hintsRevealed);
  const hasPendingMcq = Boolean(round.activeMcq && round.activeMcq.selectedIndex === undefined);

  function handleQuestionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!questionText.trim() || !isMyTurn) return;
    soundEngine.playTap();
    onAskYesNo(questionText.trim());
    setQuestionText('');
    setDrawer('none');
  }

  function handleGuessSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!guessText.trim() || !isMyTurn) return;
    soundEngine.playTap();
    onSubmitGuess(guessText.trim());
    setGuessText('');
    setDrawer('none');
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-3 px-2.5 py-3 sm:gap-5 sm:px-6 sm:py-6">
      {/* Top Match Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-xs sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm">
        <div className="flex items-center gap-2 text-slate-600 sm:gap-3">
          <span className="font-mono font-bold text-slate-900">Room {room.roomCode}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="tabular-nums font-semibold">
            R{round.roundNumber}
            {room.settings.totalRounds ? `/${room.settings.totalRounds}` : ' · ∞'}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300">·</span>
          <span className="hidden sm:inline capitalize text-slate-500">
            {room.settings.gameMode.replace('_', ' ')}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {secondsLeft !== null && (
            <span
              className={`flex items-center gap-1 font-mono font-bold tabular-nums ${
                secondsLeft <= 8 ? 'text-rose-600' : 'text-[#FF4E1A]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {secondsLeft}s
            </span>
          )}

          <span className="flex items-center gap-1.5 text-slate-600">
            {socketStatus === 'connected' ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Live</span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                <span className="hidden sm:inline">Syncing</span>
              </>
            )}
          </span>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300 hover:text-slate-900"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={onEndMatch}
            className="min-h-[36px] rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 py-1 text-xs font-semibold text-slate-600 hover:border-slate-300 hover:text-slate-900"
          >
            End
          </button>
        </div>
      </div>

      {/* Live Scoreboard + Turn Indicator */}
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {[p1, p2].map((player, idx) => {
          if (!player) return null;
          const isTurn = room.currentPlayerId === player.id;
          const isSelf = player.userId === currentUserId;
          return (
            <div
              key={player.id}
              className={`flex items-center justify-between gap-2 rounded-2xl border bg-white p-2.5 shadow-xs transition-colors sm:gap-3 sm:p-4 ${
                isTurn
                  ? idx === 0
                    ? 'border-[#FF4E1A] bg-[#FFF9F6]'
                    : 'border-blue-500 bg-blue-50/40'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <PlayerAvatar avatarId={player.avatar} name={player.displayName} size="sm" highlighted={isTurn} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="truncate font-display text-xs font-bold text-slate-900 sm:text-base">
                      {player.displayName}
                    </span>
                    {isSelf && <span className="hidden text-xs text-slate-400 sm:inline">(You)</span>}
                  </div>
                  <p className="truncate text-[10px] text-slate-500 sm:text-xs">
                    {player.locationLabel}
                    {!player.connected && ' · Offline'}
                  </p>
                  <p className={`mt-0.5 text-[11px] font-bold sm:text-xs ${isTurn ? 'text-[#FF4E1A]' : 'text-slate-400'}`}>
                    {isTurn ? 'Active Turn' : 'Waiting'}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right tabular-nums">
                <span className="block font-mono text-xl font-extrabold text-slate-900 sm:text-3xl">{player.score}</span>
                <span className="text-[10px] text-slate-500 sm:text-xs">{player.roundsWon} won</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Turn Status & Last Action Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-xs">
        <span className="font-bold text-slate-900">
          {isMyTurn
            ? 'Your turn — choose a move below'
            : `Waiting for ${activePlayer?.displayName ?? 'opponent'}'s move...`}
        </span>
        {room.lastActionSummary && (
          <span className="text-xs text-slate-500">{room.lastActionSummary}</span>
        )}
      </div>

      {/* Live Social Bar: Partner Friend/Couple Pool + Quick Emotes + Match Chat */}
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

      {/* Main Arena: Word Pattern + Hints + Questions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="text-sm font-bold text-[#FF4E1A]">
              {round.category} · <span className="capitalize text-slate-600">{round.difficulty}</span>
            </div>
            <div className="font-mono text-xs font-bold text-blue-600 tabular-nums">
              {currentPtsValue} pts if solved · {hintsRemaining} hints left
            </div>
          </div>

          {/* Masked Word Tiles */}
          <div className="py-1">
            <p className="mb-2.5 text-xs font-semibold text-slate-500">
              Secret Word ({round.wordLength} characters)
            </p>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {round.wordPattern.map((ch, idx) =>
                ch === ' ' ? (
                  <span key={idx} className="w-3 sm:w-4" aria-hidden="true" />
                ) : (
                  <span
                    key={idx}
                    className={`flex h-10 w-8 items-center justify-center rounded-xl border font-mono text-base font-extrabold sm:h-12 sm:w-10 sm:text-lg ${
                      ch === '_'
                        ? 'border-slate-200 bg-[#FAFAFB] text-slate-400'
                        : 'border-[#FF4E1A]/40 bg-white text-slate-900 shadow-2xs'
                    }`}
                  >
                    {ch}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Progressive Hints List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>
                Hints Revealed ({round.hintsRevealed} of {round.maxHints})
              </span>
              <div className="flex gap-1">
                {Array.from({ length: round.maxHints }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 w-5 rounded-sm ${
                      idx < round.hintsRevealed ? 'bg-[#FF4E1A]' : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {round.revealedHints.map((hint, idx) => (
                <div
                  key={idx}
                  className="animate-pop rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-3 text-sm leading-relaxed text-slate-800"
                >
                  <span className="mr-2 font-mono text-xs font-bold text-[#FF4E1A]">
                    Hint {idx + 1}:
                  </span>
                  {hint}
                </div>
              ))}
            </div>
          </div>

          {/* Active Multiple Choice Card */}
          {round.activeMcq && (
            <div className="animate-pop rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="text-xs font-bold text-blue-700">Multiple-Choice Clue</p>
              <p className="mt-1 font-semibold text-slate-900">{round.activeMcq.question}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {round.activeMcq.options.map((opt, idx) => {
                  const answered = round.activeMcq!.selectedIndex !== undefined;
                  const isSelected = round.activeMcq!.selectedIndex === idx;
                  const isRight = round.activeMcq!.correctIndex === idx;
                  const letter = ['A', 'B', 'C', 'D'][idx];

                  let btnStyle = 'border-slate-200 bg-white text-slate-800 hover:border-[#FF4E1A]';
                  if (answered) {
                    if (isRight) {
                      btnStyle = 'border-emerald-400 bg-emerald-50 text-emerald-800';
                    } else if (isSelected) {
                      btnStyle = 'border-rose-400 bg-rose-50 text-rose-700';
                    } else {
                      btnStyle = 'border-slate-200 bg-white/60 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered || !isMyTurn}
                      onClick={() => {
                        soundEngine.playTap();
                        onAnswerMcq(round.activeMcq!.id, idx);
                      }}
                      className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${btnStyle}`}
                    >
                      <span className="font-mono text-xs font-bold">{letter}.</span>
                      <span className="flex-1">{opt}</span>
                      {answered && isRight && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                      {answered && isSelected && !isRight && <XCircle className="h-4 w-4 shrink-0 text-rose-600" />}
                    </button>
                  );
                })}
              </div>
              {round.activeMcq.selectedIndex !== undefined && (
                <p className="mt-2.5 text-xs font-semibold text-slate-600">
                  {round.activeMcq.isCorrect
                    ? 'Correct answer — use this clue to narrow down your guess.'
                    : 'Incorrect selection — the verified answer is highlighted above.'}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Live Move Log */}
        <div className="flex flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="border-b border-slate-100 pb-3 font-display text-base font-bold text-slate-900">
            Round Activity Log
          </h2>
          <div className="mt-3 max-h-[340px] flex-1 space-y-2.5 overflow-y-auto pr-1">
            {room.actions.length === 0 ? (
              <p className="text-sm text-slate-400">No questions or guesses submitted yet.</p>
            ) : (
              room.actions.map((act) => {
                if (act.actionType === 'round_start') return null;
                return (
                  <div
                    key={act.id}
                    className="rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2.5 text-xs sm:text-sm"
                  >
                    {act.actionType === 'reveal_hint' && (
                      <p className="text-slate-700">
                        <strong className="text-[#FF4E1A]">{act.playerName}</strong> revealed Hint {act.actionData.hintNumber}
                      </p>
                    )}
                    {act.actionType === 'yes_no_question' && (
                      <div>
                        <p className="text-slate-700">
                          <strong className="text-blue-600">{act.playerName}</strong> asked: &ldquo;{act.actionData.question}&rdquo;
                        </p>
                        <p className="mt-1 font-mono text-xs font-bold text-slate-900">
                          Answer: {act.actionData.answer}
                          {act.actionData.note && (
                            <span className="ml-2 font-sans font-normal text-slate-500">· {act.actionData.note}</span>
                          )}
                        </p>
                      </div>
                    )}
                    {act.actionType === 'mcq_request' && (
                      <p className="text-slate-700">
                        <strong className="text-blue-600">{act.playerName}</strong> requested a multiple-choice question
                      </p>
                    )}
                    {act.actionType === 'mcq_answer' && (
                      <p className="text-slate-700">
                        <strong className="text-blue-600">{act.playerName}</strong> answered MCQ:{' '}
                        <span className={act.actionData.isCorrect ? 'font-bold text-emerald-600' : 'font-bold text-rose-600'}>
                          {act.actionData.isCorrect ? 'Correct' : 'Incorrect'}
                        </span>
                      </p>
                    )}
                    {act.actionType === 'guess' && (
                      <p className="text-slate-800">
                        <strong>{act.playerName}</strong> guessed &ldquo;{act.actionData.guessText}&rdquo; —{' '}
                        <span className={act.actionData.isCorrect ? 'font-bold text-emerald-600' : 'font-semibold text-rose-600'}>
                          {act.actionData.isCorrect ? `Correct (+${act.actionData.pointsAwarded} pts)` : 'Incorrect'}
                        </span>
                      </p>
                    )}
                    {(act.actionType === 'pass' || act.actionType === 'timeout_pass') && (
                      <p className="text-slate-500">
                        <strong className="text-slate-700">{act.playerName}</strong>{' '}
                        {act.actionType === 'timeout_pass' ? 'ran out of time (auto-passed)' : 'passed the turn'}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Inline Question or Guess Input Drawer */}
      {drawer === 'question' && isMyTurn && (
        <form
          onSubmit={handleQuestionSubmit}
          className="animate-pop rounded-2xl border border-blue-200 bg-white p-4 shadow-sm"
        >
          <label htmlFor="yes-no-input" className="mb-2 block text-sm font-bold text-slate-900">
            Ask a Yes / No Question
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="yes-no-input"
              type="text"
              autoFocus
              maxLength={140}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="e.g. Is it in Europe? Does it use the euro? Is it an island?"
              className="min-h-[46px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 sm:flex-none"
              >
                <Send className="h-4 w-4" /> Ask
              </button>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="min-h-[46px] rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {drawer === 'guess' && isMyTurn && (
        <form
          onSubmit={handleGuessSubmit}
          className="animate-pop rounded-2xl border border-[#FF4E1A]/40 bg-white p-4 shadow-sm"
        >
          <label htmlFor="guess-input" className="mb-2 block text-sm font-bold text-slate-900">
            Submit Your Guess ({currentPtsValue} pts if right
            {room.settings.gameMode === 'sudden_death' ? ' · Wrong guess forfeits round!' : ''})
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="guess-input"
              type="text"
              autoFocus
              maxLength={80}
              value={guessText}
              onChange={(e) => setGuessText(e.target.value)}
              placeholder="Type the secret word..."
              className="min-h-[46px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#E63E0D] sm:flex-none"
              >
                <Send className="h-4 w-4" /> Submit Guess
              </button>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="min-h-[46px] rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Thumb-Friendly 5-Action Control Dock */}
      <div className="grid grid-cols-2 gap-2.5 pb-safe sm:grid-cols-5">
        <button
          type="button"
          disabled={!isMyTurn || hintsRemaining === 0}
          onClick={() => {
            soundEngine.playHintReveal();
            onRevealHint();
          }}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 whitespace-nowrap shadow-xs transition-colors hover:border-[#FF4E1A] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
        >
          <Lightbulb className="h-4 w-4 text-[#FF4E1A]" />
          Reveal Hint ({hintsRemaining})
        </button>

        <button
          type="button"
          disabled={!isMyTurn || hasPendingMcq}
          onClick={() => {
            soundEngine.playTap();
            onRequestMcq();
          }}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 whitespace-nowrap shadow-xs transition-colors hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
        >
          <ListChecks className="h-4 w-4 text-blue-600" />
          Multiple Choice
        </button>

        <button
          type="button"
          disabled={!isMyTurn}
          onClick={() => setDrawer((d) => (d === 'question' ? 'none' : 'question'))}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-semibold whitespace-nowrap shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm ${
            drawer === 'question'
              ? 'border-blue-500 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-900 hover:border-blue-400'
          }`}
        >
          <HelpCircle className="h-4 w-4 text-blue-600" />
          Ask Yes/No
        </button>

        <button
          type="button"
          disabled={!isMyTurn}
          onClick={() => setDrawer((d) => (d === 'guess' ? 'none' : 'guess'))}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-3 py-2.5 text-xs font-semibold text-white whitespace-nowrap shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
        >
          <Send className="h-4 w-4" />
          Make a Guess
        </button>

        <button
          type="button"
          disabled={!isMyTurn}
          onClick={() => {
            soundEngine.playTap();
            onPassTurn();
          }}
          className="col-span-2 flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2.5 text-xs font-semibold text-slate-600 whitespace-nowrap transition-colors hover:border-slate-300 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 sm:col-span-1 sm:text-sm"
        >
          <SkipForward className="h-4 w-4" />
          {hintsRemaining === 0 ? 'Pass / Skip' : 'Pass Turn'}
        </button>
      </div>
    </main>
  );
}
