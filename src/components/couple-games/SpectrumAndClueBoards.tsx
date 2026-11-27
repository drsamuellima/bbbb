import { useState } from 'react';
import { Delete, Lightbulb, Send, Sparkles } from 'lucide-react';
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

  // 1. Couple Wavelength
  if (round.gameId === 'wavelength') {
    const target = round.secretTarget;
    const guessPos = round.guessPosition;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-violet-300">
            Clue Giver: {actorName} · {isActor ? 'Guide your partner to the target' : 'Rotate the 3D dial'}
          </p>
          <span className="font-mono text-xs text-slate-400">
            {round.leftLabel} (0) — (100) {round.rightLabel}
          </span>
        </div>

        {/* Compact Spectrum Indicator */}
        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3">
          <div className="relative h-6 w-full overflow-hidden rounded-lg border border-slate-700/60 bg-gradient-to-r from-blue-950 via-slate-900 to-violet-950">
            {target !== null && target !== undefined && (
              <>
                <div
                  className="absolute top-0 bottom-0 bg-emerald-500/20"
                  style={{ left: `${Math.max(0, target - 15)}%`, width: '30%' }}
                />
                <div
                  className="absolute top-0 bottom-0 bg-emerald-400/45"
                  style={{ left: `${Math.max(0, target - 5)}%`, width: '10%' }}
                />
                <div
                  className="absolute top-0 bottom-0 w-1 -translate-x-1/2 bg-emerald-300"
                  style={{ left: `${target}%` }}
                />
              </>
            )}

            {round.stage === 'guessing' && !isActor && !isRoundOver && (
              <div
                className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 bg-white shadow"
                style={{ left: `${dialValue}%` }}
              />
            )}
            {guessPos !== null && guessPos !== undefined && (
              <div
                className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 bg-amber-300"
                style={{ left: `${guessPos}%` }}
              />
            )}
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-xs text-slate-400 tabular-nums">
            <span>{round.leftLabel}</span>
            {target !== null && target !== undefined && <span className="text-emerald-300">Target: {target}</span>}
            {guessPos !== null && guessPos !== undefined && <span className="text-amber-300">Dial: {guessPos}</span>}
            <span>{round.rightLabel}</span>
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
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!clueInput.trim()}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-4 w-4" /> Send Clue
              </button>
            </form>
          ) : (
            <p className="text-center text-xs text-slate-400">
              Waiting for {actorName} to send a clue for the hidden target...
            </p>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-2.5">
              <span className="text-xs text-slate-400">{actorName}&apos;s Clue:</span>
              <span className="font-display text-lg font-bold text-white">&ldquo;{round.clueText}&rdquo;</span>
            </div>

            {!isRoundOver && !isActor && (
              <div className="space-y-2.5">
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
                  className="w-full accent-violet-500"
                />
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm text-slate-200 tabular-nums">3D Dial Angle: {dialValue}</span>
                  <button
                    type="button"
                    onClick={() => onAction({ kind: 'submit_dial', position: dialValue })}
                    className="min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white"
                  >
                    Lock Wavelength
                  </button>
                </div>
              </div>
            )}

            {!isRoundOver && isActor && (
              <p className="text-center text-xs text-slate-400">
                Waiting for {partner?.displayName ?? 'partner'} to aim the 3D dial...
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
          <p className="text-xs font-medium text-violet-300">
            Clue Giver: {actorName}
            {round.categoryTag ? ` · Category: ${round.categoryTag}` : ''}
          </p>
          {isActor && round.secretPhrase && (
            <span className="rounded-lg border border-violet-500/40 bg-violet-950/40 px-3 py-1 font-display text-sm font-bold text-white">
              Secret: {round.secretPhrase}
            </span>
          )}
        </div>

        {(round.clueEmojis?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-3">
            <p className="text-3xl tracking-wider">{round.clueEmojis?.join(' ')}</p>
            {round.revealedHintPattern && (
              <span className="font-mono text-sm font-bold tracking-[0.2em] text-blue-300">
                {round.revealedHintPattern}
              </span>
            )}
          </div>
        )}

        {round.stage === 'sending_emojis' && isActor && (
          <div className="space-y-3">
            <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0A1022] px-3.5 py-2">
              <span className="text-xl tracking-wider">
                {selectedEmojis.length > 0 ? selectedEmojis.join(' ') : 'Tap emojis below to build story...'}
              </span>
              {selectedEmojis.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedEmojis((prev) => prev.slice(0, -1))}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 hover:text-white"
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
                  className="flex min-h-[40px] items-center justify-center rounded-lg border border-slate-800 bg-[#0A1022] text-lg transition-transform hover:border-slate-600 active:scale-95"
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
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Send Emoji Puzzle
            </button>
          </div>
        )}

        {round.stage === 'sending_emojis' && !isActor && (
          <p className="text-center text-xs text-slate-400">
            Waiting for {actorName} to build the emoji clue...
          </p>
        )}

        {round.stage === 'guessing' && !isRoundOver && !isActor && (
          <div className="space-y-2.5">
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
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {!round.hintUsed && (
                <button
                  type="button"
                  onClick={() => onAction({ kind: 'reveal_phrase_hint' })}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <Lightbulb className="h-3.5 w-3.5" /> Letter Hint
                </button>
              )}
              <button
                type="submit"
                disabled={!phraseGuess.trim()}
                className="min-h-[44px] rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Guess
              </button>
            </form>
          </div>
        )}

        {(round.guesses?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {round.guesses?.map((g, i) => (
              <span
                key={i}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  g.correct
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-[#0A1022] text-slate-300'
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
          <div className="py-4 text-center">
            <p className="font-display text-lg font-semibold text-white">
              {actorName} is choosing a secret word for you...
            </p>
            <p className="mt-1 text-xs text-slate-400">Your A–Z keyboard will unlock as soon as they lock it in.</p>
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
          <p className="text-xs font-medium text-violet-300">Set a secret word or inside joke</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={hangmanWord}
              maxLength={26}
              onChange={(e) => setHangmanWord(e.target.value)}
              placeholder="Secret word (e.g. ESPRESSO)"
              className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0A1022] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
            <input
              type="text"
              value={hangmanClue}
              maxLength={100}
              onChange={(e) => setHangmanClue(e.target.value)}
              placeholder="Optional clue (e.g. Sunday ritual)"
              className="min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0A1022] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={hangmanWord.replace(/[^a-zA-Z]/g, '').length < 2}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Lock Secret Word
          </button>
        </form>
      );
    }

    const wrongCount = round.wrongLetters?.length ?? 0;
    const maxWrong = round.maxWrong ?? 6;
    const guessedSet = new Set(round.guessedLetters ?? []);
    const wrongSet = new Set(round.wrongLetters ?? []);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-slate-400">
              Clue from {actorName}: <span className="font-medium text-violet-200">{round.customClue}</span>
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {!isActor && !isRoundOver && !round.vowelLifelineUsed && (
              <button
                type="button"
                onClick={() => onAction({ kind: 'use_vowel_lifeline' })}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-500/40 bg-blue-600/15 px-2.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/25"
              >
                <Sparkles className="h-3.5 w-3.5" /> Vowel Lifeline
              </button>
            )}
            <p className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
              Crystals intact: {Math.max(0, maxWrong - wrongCount)} / {maxWrong}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#0A1022] px-3 py-3">
          {(round.maskedWord ?? []).map((ch, idx) =>
            ch === ' ' ? (
              <span key={idx} className="w-3" />
            ) : (
              <span
                key={idx}
                className="flex h-9 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#0E152B] font-mono text-lg font-bold text-white"
              >
                {ch}
              </span>
            )
          )}
        </div>

        {isActor && !isRoundOver && round.secretPhrase && (
          <p className="text-center text-xs text-slate-400">
            Your word: <span className="font-mono font-bold text-slate-200">{round.secretPhrase}</span> · Waiting for{' '}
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
                  className={`min-h-[38px] rounded-lg border font-mono text-xs font-bold transition-colors ${
                    isWrong
                      ? 'border-rose-500/40 bg-rose-950/30 text-rose-300/60'
                      : used
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                        : 'border-slate-700 bg-[#0A1022] text-white hover:border-violet-500'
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
