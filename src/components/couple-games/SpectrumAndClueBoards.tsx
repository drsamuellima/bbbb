import { useState } from 'react';
import { Delete, Heart, Lightbulb, Send, Sparkles } from 'lucide-react';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';
import { soundEngine } from '../../utils/sound';

interface BoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner: CouplePlayer | undefined;
  players: CouplePlayer[];
  isRoundOver: boolean;
  onDialPreviewChange?: (val: number) => void;
  onAction: (action: CoupleActionPayload) => void;
}

const EMOJI_PALETTE = [
  '❤️', '🌙', '☀️', '🍕', '🍣', '☕', '🥂', '✈️',
  '🏖️', '⛰️', '🏕️', '🎬', '🎤', '🎲', '🌹', '🕯️',
  '🌧️', '❄️', '🚗', '⛵', '🎡', '🏰', '🍦', '🥞',
  '👻', '💃', '🎸', '🗺️', '⏰', '🏡', '🌴', '✨',
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

export function SpectrumAndClueBoards({
  round,
  me,
  partner,
  players,
  isRoundOver,
  onDialPreviewChange,
  onAction,
}: BoardProps) {
  const [clueInput, setClueInput] = useState('');
  const [dialValue, setDialValue] = useState(50);
  const [selectedEmojis, setSelectedEmojis] = useState<string[]>([]);
  const [phraseGuess, setPhraseGuess] = useState('');
  const [hangmanWord, setHangmanWord] = useState('');
  const [hangmanClue, setHangmanClue] = useState('');

  const actorName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';
  const isActor = round.actorPlayerId === me.id;

  // 1. Couple Wavelength (2D Interactive SVG Spectrum Dial)
  if (round.gameId === 'wavelength') {
    const target = round.secretTarget;
    const guessPos = round.guessPosition;
    const activeVal =
      guessPos !== null && guessPos !== undefined
        ? guessPos
        : round.stage === 'guessing' && !isActor && !isRoundOver
          ? dialValue
          : 50;

    // Map 0..100 -> 180..360 deg (left to right semi-circle above center)
    const valToAngle = (val: number) => 180 + (Math.max(0, Math.min(100, val)) / 100) * 180;
    const needleTip = polarToCartesian(150, 140, 96, valToAngle(activeVal));
    const showNeedle =
      (round.stage === 'guessing' && !isActor && !isRoundOver) ||
      (guessPos !== null && guessPos !== undefined);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#FF4E1A]">
            Clue Giver: {actorName} · {isActor ? 'Guide your partner to the target' : 'Slide the spectrum dial'}
          </p>
          <span className="font-mono text-xs text-slate-500">
            0 — 100
          </span>
        </div>

        {/* 2D SVG Wavelength Semi-Circle Dial */}
        <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
          <svg viewBox="0 0 300 160" className="mx-auto w-full max-w-[300px] overflow-visible">
            {/* Base Track */}
            <path
              d={describeArc(150, 140, 108, 180, 360)}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="26"
              strokeLinecap="round"
            />

            {/* Target zones when visible (for Clue Giver or after reveal) */}
            {target !== null && target !== undefined && (
              <>
                <path
                  d={describeArc(
                    150,
                    140,
                    108,
                    valToAngle(Math.max(0, target - 15)),
                    valToAngle(Math.min(100, target + 15))
                  )}
                  fill="none"
                  stroke="#FDE68A"
                  strokeWidth="26"
                />
                <path
                  d={describeArc(
                    150,
                    140,
                    108,
                    valToAngle(Math.max(0, target - 5)),
                    valToAngle(Math.min(100, target + 5))
                  )}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="26"
                />
              </>
            )}

            {/* Needle */}
            {showNeedle && (
              <>
                <line
                  x1="150"
                  y1="140"
                  x2={needleTip.x}
                  y2={needleTip.y}
                  stroke="#FF4E1A"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <circle cx={needleTip.x} cy={needleTip.y} r="6" fill="#FF4E1A" />
              </>
            )}
            <circle cx="150" cy="140" r="10" fill="#111827" />
          </svg>

          <div className="mt-1 flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span className="max-w-[42%] truncate">{round.leftLabel}</span>
            <span className="font-mono text-[#FF4E1A] tabular-nums">
              {target !== null && target !== undefined
                ? `Target ${target}`
                : guessPos !== null && guessPos !== undefined
                  ? `Dial ${guessPos}`
                  : !isActor && round.stage === 'guessing'
                    ? `Dial ${dialValue}`
                    : '50'}
            </span>
            <span className="max-w-[42%] truncate text-right">{round.rightLabel}</span>
          </div>
        </div>

        {round.stage === 'giving_clue' ? (
          isActor ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAction({ kind: 'submit_clue', clue: clueInput });
                setClueInput('');
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={clueInput}
                maxLength={60}
                onChange={(e) => setClueInput(e.target.value)}
                placeholder={`Write a clue for target ${target ?? ''}...`}
                className="min-h-[46px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={!clueInput.trim()}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
              >
                <Send className="h-4 w-4" /> Send Clue
              </button>
            </form>
          ) : (
            <p className="text-center text-xs font-medium text-slate-500">
              Waiting for {actorName} to send a clue for the hidden target...
            </p>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-3">
              <span className="text-xs font-medium text-slate-500">{actorName}&apos;s Clue:</span>
              <span className="font-display text-lg font-bold text-slate-900">&ldquo;{round.clueText}&rdquo;</span>
            </div>

            {!isRoundOver && !isActor && (
              <div className="space-y-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={dialValue}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setDialValue(next);
                    onDialPreviewChange?.(next);
                    soundEngine.playDialTick();
                  }}
                  className="w-full accent-[#FF4E1A]"
                />
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                    Dial Position: {dialValue}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAction({ kind: 'submit_dial', position: dialValue })}
                    className="min-h-[46px] rounded-2xl bg-[#FF4E1A] px-6 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D]"
                  >
                    Lock Wavelength
                  </button>
                </div>
              </div>
            )}

            {!isRoundOver && isActor && (
              <p className="text-center text-xs font-medium text-slate-500">
                Waiting for {partner?.displayName ?? 'partner'} to aim the dial...
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // 2. Emoji Charades
  if (round.gameId === 'emoji_charades') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#FF4E1A]">
            Clue Giver: {actorName}
            {round.categoryTag ? ` · ${round.categoryTag}` : ''}
          </p>
          {isActor && round.secretPhrase && (
            <span className="rounded-xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-3 py-1 font-display text-sm font-bold text-[#FF4E1A]">
              Secret: {round.secretPhrase}
            </span>
          )}
        </div>

        {(round.clueEmojis?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-3.5">
            <p className="text-3xl tracking-wider">{round.clueEmojis?.join(' ')}</p>
            {round.revealedHintPattern && (
              <span className="font-mono text-sm font-bold tracking-[0.2em] text-blue-600">
                {round.revealedHintPattern}
              </span>
            )}
          </div>
        )}

        {round.stage === 'sending_emojis' && isActor && (
          <div className="space-y-3">
            <div className="flex min-h-[50px] items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2">
              <span className="text-xl tracking-wider text-slate-700">
                {selectedEmojis.length > 0 ? selectedEmojis.join(' ') : 'Tap emojis below to build story...'}
              </span>
              {selectedEmojis.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedEmojis((prev) => prev.slice(0, -1))}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
                >
                  <Delete className="h-3.5 w-3.5" /> Undo
                </button>
              )}
            </div>

            <div className="grid grid-cols-8 gap-1.5">
              {EMOJI_PALETTE.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setSelectedEmojis((prev) => (prev.length < 12 ? [...prev, em] : prev))}
                  className="flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white text-xl transition-transform hover:border-[#FF4E1A]/50 active:scale-90"
                >
                  {em}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={selectedEmojis.length === 0}
              onClick={() => {
                onAction({ kind: 'send_emojis', emojis: selectedEmojis });
                setSelectedEmojis([]);
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Send Emoji Puzzle
            </button>
          </div>
        )}

        {round.stage === 'sending_emojis' && !isActor && (
          <p className="text-center text-xs font-medium text-slate-500">
            Waiting for {actorName} to build the emoji clue...
          </p>
        )}

        {round.stage === 'guessing' && !isRoundOver && !isActor && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAction({ kind: 'submit_phrase_guess', guess: phraseGuess });
              setPhraseGuess('');
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={phraseGuess}
              onChange={(e) => setPhraseGuess(e.target.value)}
              placeholder={`Decode phrase (${4 - (round.guesses?.length ?? 0)} tries left)...`}
              className="min-h-[46px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              {!round.hintUsed && (
                <button
                  type="button"
                  onClick={() => onAction({ kind: 'reveal_phrase_hint' })}
                  className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Lightbulb className="h-3.5 w-3.5" /> Letter Hint
                </button>
              )}
              <button
                type="submit"
                disabled={!phraseGuess.trim()}
                className="min-h-[46px] flex-1 rounded-2xl bg-[#FF4E1A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50 sm:flex-none"
              >
                Guess
              </button>
            </div>
          </form>
        )}

        {(round.guesses?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {round.guesses?.map((g, i) => (
              <span
                key={i}
                className={`rounded-xl border px-3 py-1 text-xs font-semibold ${
                  g.correct
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
                }`}
              >
                {g.text}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 3. Partner Hangman
  if (round.gameId === 'partner_hangman') {
    if (round.stage === 'setting') {
      if (!isActor) {
        return (
          <div className="py-6 text-center">
            <p className="font-display text-lg font-bold text-slate-900">
              {actorName} is choosing a secret word for you...
            </p>
            <p className="mt-1 text-xs text-slate-500">Your A–Z keyboard unlocks as soon as they lock it in.</p>
          </div>
        );
      }

      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction({ kind: 'set_hangman_word', word: hangmanWord, clue: hangmanClue });
            setHangmanWord('');
            setHangmanClue('');
          }}
          className="space-y-3"
        >
          <p className="text-xs font-semibold text-[#FF4E1A]">Set a secret word or inside joke</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={hangmanWord}
              maxLength={26}
              onChange={(e) => setHangmanWord(e.target.value)}
              placeholder="Secret word (e.g. ESPRESSO)"
              className="min-h-[46px] rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={hangmanClue}
              maxLength={100}
              onChange={(e) => setHangmanClue(e.target.value)}
              placeholder="Optional clue (e.g. Sunday ritual)"
              className="min-h-[46px] rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={hangmanWord.replace(/[^a-zA-Z]/g, '').length < 2}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Lock Secret Word
          </button>
        </form>
      );
    }

    const wrongCount = round.wrongLetters?.length ?? 0;
    const maxWrong = round.maxWrong ?? 6;
    const heartsLeft = Math.max(0, maxWrong - wrongCount);
    const guessedSet = new Set(round.guessedLetters ?? []);
    const wrongSet = new Set(round.wrongLetters ?? []);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600">
            Clue from {actorName}: <span className="font-semibold text-slate-900">{round.customClue}</span>
          </p>
          <div className="flex items-center gap-2.5">
            {!isActor && !isRoundOver && !round.vowelLifelineUsed && (
              <button
                type="button"
                onClick={() => onAction({ kind: 'use_vowel_lifeline' })}
                className="flex min-h-[36px] items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5" /> Vowel Lifeline
              </button>
            )}
            <div className="flex items-center gap-1" aria-label={`${heartsLeft} of ${maxWrong} lives left`}>
              {Array.from({ length: maxWrong }).map((_, i) => (
                <Heart
                  key={i}
                  className={`h-4 w-4 ${
                    i < heartsLeft ? 'fill-[#FF4E1A] text-[#FF4E1A]' : 'text-slate-200'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-1.5 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-4">
          {(round.maskedWord ?? []).map((ch, idx) =>
            ch === ' ' ? (
              <span key={idx} className="w-3" />
            ) : (
              <span
                key={idx}
                className="flex h-10 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white font-mono text-lg font-bold text-slate-900 shadow-xs"
              >
                {ch}
              </span>
            )
          )}
        </div>

        {isActor && !isRoundOver && round.secretPhrase && (
          <p className="text-center text-xs text-slate-500">
            Your word: <span className="font-mono font-bold text-slate-900">{round.secretPhrase}</span> · Waiting for{' '}
            {partner?.displayName ?? 'partner'}...
          </p>
        )}

        {!isActor && !isRoundOver && (
          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
            {ALPHABET.map((letter) => {
              const used = guessedSet.has(letter);
              const isWrong = wrongSet.has(letter);
              return (
                <button
                  key={letter}
                  type="button"
                  disabled={used}
                  onClick={() => onAction({ kind: 'guess_letter', letter })}
                  className={`min-h-[42px] rounded-xl border font-mono text-xs font-bold transition-colors ${
                    isWrong
                      ? 'border-rose-200 bg-rose-50 text-rose-400'
                      : used
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-[#FF4E1A] hover:text-[#FF4E1A]'
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return null;
}
