import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Copy, Feather, Send, Sparkles, Wand2 } from 'lucide-react';
import type {
  CoupleActionPayload,
  CouplePlayer,
  CoupleRoomConfig,
  CoupleRoundPublicData,
  StoryChainGenre,
} from '../../../shared/coupleGames';
import { soundEngine } from '../../utils/sound';
import { PlayerAvatar } from '../PlayerAvatar';

interface SentenceChainBoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner?: CouplePlayer;
  config: CoupleRoomConfig;
  isMatchOver: boolean;
  onAction: (action: CoupleActionPayload) => void;
}

const GENRES: StoryChainGenre[] = [
  'Random',
  'Mystery',
  'Sci-Fi',
  'Fantasy',
  'Cozy Romance',
  'Adventure',
  'Comedy',
  'Thriller',
];

function getArcLabel(turnCount: number, targetTurns: number): string {
  if (turnCount === 0) return 'Opening Hook';
  const ratio = turnCount / Math.max(1, targetTurns);
  if (ratio < 0.3) return 'Setup & Hook';
  if (ratio < 0.7) return 'Rising Action';
  if (ratio < 0.9) return 'Climax';
  return 'Resolution';
}

function estimateSentenceCount(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  const upper = cleaned.replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').toUpperCase();
  if (upper === 'COMPILE' || upper === 'READ FULL STORY') return 1;
  const normalized = cleaned
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc)\./gi, '$1')
    .replace(/\d\.\d/g, '0')
    .replace(/\.{3}/g, '');
  const parts = normalized.match(/[^.!?]+(?:[.!?]+["'”’)]*)?|[^.!?]+$/g) ?? [];
  return parts.map((p) => p.trim()).filter(Boolean).length;
}

export function SentenceChainBoard({
  round,
  me,
  partner,
  config,
  isMatchOver,
  onAction,
}: SentenceChainBoardProps) {
  const [input, setInput] = useState('');
  const [showCompiled, setShowCompiled] = useState(false);
  const [copiedCompiled, setCopiedCompiled] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const prevLenRef = useRef(0);

  const entries = round.storyEntries ?? [];
  const targetTurns = round.storyTargetTurns ?? 14;
  const genre = round.storyGenre ?? 'Random';
  const isMyTurn = !isMatchOver && !round.storyEnded && round.actorPlayerId === me.id;
  const aiCoAuthorEnabled = config.variant === 'tactical';
  const arcLabel = getArcLabel(entries.length, targetTurns);
  const draftSentenceCount = estimateSentenceCount(input);
  const compiledText =
    round.storyCompiled ??
    (entries.length > 0 ? entries.map((e) => e.sentence.trim()).join(' ') : '');

  useEffect(() => {
    if (entries.length > prevLenRef.current) {
      soundEngine.playTap();
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    prevLenRef.current = entries.length;
    setAiBusy(false);
  }, [entries.length]);

  useEffect(() => {
    if (round.storyCompiled) {
      setShowCompiled(true);
    }
  }, [round.storyCompiled]);

  function handleSubmit(e: React.FormEvent, requestEnd = false) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;

    const upper = trimmed.replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').toUpperCase();
    if (upper === 'COMPILE' || upper === 'READ FULL STORY') {
      onAction({ kind: 'compile_story' });
      setShowCompiled(true);
      setInput('');
      return;
    }

    if (!isMyTurn) return;
    soundEngine.playTap();
    onAction({
      kind: 'submit_story_sentence',
      text: trimmed,
      requestEnd,
    });
    setInput('');
  }

  async function handleCopyCompiled() {
    if (!compiledText) return;
    try {
      await navigator.clipboard.writeText(compiledText);
      setCopiedCompiled(true);
      window.setTimeout(() => setCopiedCompiled(false), 1800);
    } catch {
      // Clipboard unsupported
    }
  }

  return (
    <div className="space-y-4">
      {/* Story Arc & Pacing Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-600">
          <Feather className="h-4 w-4 text-[#FF4E1A]" />
          <span className="font-bold text-slate-900">{genre}</span>
          <span className="text-slate-300">·</span>
          <span className="font-mono font-bold text-[#FF4E1A] tabular-nums">
            Turn {Math.min(entries.length + (round.storyEnded ? 0 : 1), targetTurns)}/{targetTurns}
          </span>
          <span className="text-slate-300">·</span>
          <span className="text-slate-600">{arcLabel}</span>
          {aiCoAuthorEnabled && (
            <>
              <span className="text-slate-300">·</span>
              <span className="font-semibold text-blue-600">AI Co-Author Ready</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!showCompiled) {
                  onAction({ kind: 'compile_story' });
                }
                setShowCompiled((prev) => !prev);
              }}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                showCompiled
                  ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {showCompiled ? 'Hide Full Story' : 'Read Full Story'}
            </button>
          )}
        </div>
      </div>

      {/* Genre Picker before Sentence #1 */}
      {entries.length === 0 && !isMatchOver && (
        <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5">
          <p className="text-xs font-bold text-slate-700">
            Choose a Genre or Write Sentence #1 Directly
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  onAction({ kind: 'set_story_genre', genre: g });
                }}
                className={`min-h-[34px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                  genre === g
                    ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Compiled Full Story Paragraph (Rule 6: clean paragraph without commentary) */}
      {showCompiled && compiledText && (
        <section className="animate-pop rounded-2xl border border-[#FF4E1A]/30 bg-[#FFF9F6] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#FF4E1A]/15 pb-2.5">
            <p className="text-xs font-extrabold tracking-wider text-[#FF4E1A] uppercase">
              Compiled Story · {entries.length} Sentence{entries.length === 1 ? '' : 's'}
            </p>
            <button
              type="button"
              onClick={handleCopyCompiled}
              className="flex min-h-[32px] items-center gap-1 rounded-xl border border-[#FF4E1A]/30 bg-white px-3 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFF3EE]"
            >
              {copiedCompiled ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCompiled ? 'Copied' : 'Copy Paragraph'}
            </button>
          </div>
          <p className="mt-3 text-sm leading-relaxed font-medium text-slate-900 sm:text-base">
            {compiledText}
          </p>
        </section>
      )}

      {/* Rule 4 Reminder Banner */}
      {round.storyRuleReminder && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          {round.storyRuleReminder}
        </div>
      )}

      {/* Manuscript Chain Feed */}
      <div className="max-h-[340px] space-y-2.5 overflow-y-auto rounded-2xl border border-slate-200/80 bg-[#FAFAFB] p-3.5 sm:p-4">
        {entries.length === 0 ? (
          <div className="py-8 text-center">
            <p className="font-display text-base font-bold text-slate-800">
              Your blank page awaits Sentence #1
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Strict rule: strictly ONE sentence per turn. Build toward a climax by turns 12–16!
            </p>
          </div>
        ) : (
          entries.map((entry) => {
            const isAi = entry.authorType === 'ai';
            const isMe = entry.authorId === me.id;
            return (
              <div
                key={entry.id}
                className={`rounded-2xl border p-3.5 ${
                  isAi
                    ? 'border-blue-200 bg-blue-50/70'
                    : isMe
                      ? 'border-[#FF4E1A]/25 bg-white'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    {isAi ? (
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600 text-white">
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <PlayerAvatar
                        avatarId={entry.authorAvatar ?? 'cartographer'}
                        name={entry.authorName}
                        size="sm"
                      />
                    )}
                    <span
                      className={`font-bold ${
                        isAi ? 'text-blue-700' : isMe ? 'text-[#FF4E1A]' : 'text-slate-900'
                      }`}
                    >
                      {entry.authorName}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-400 tabular-nums">
                    #{entry.turnNumber}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed font-medium text-slate-900">
                  {entry.sentence}
                </p>

                {entry.isEnding && (
                  <p className="mt-2 font-mono text-xs font-extrabold tracking-widest text-[#FF4E1A]">
                    [THE END]
                  </p>
                )}
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Turn Controls */}
      {!round.storyEnded && !isMatchOver && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={`font-bold ${isMyTurn ? 'text-[#FF4E1A]' : 'text-blue-600'}`}>
              {isMyTurn
                ? `Your Turn (#${entries.length + 1}) — write strictly 1 sentence`
                : `Waiting for ${partner?.displayName ?? 'partner'} to write Sentence #${entries.length + 1}...`}
            </span>

            {aiCoAuthorEnabled && (
              <button
                type="button"
                disabled={aiBusy || !round.storyAiAvailable}
                title={
                  round.storyAiAvailable
                    ? 'Let AI Co-Author add the next single sentence'
                    : 'Server GEMINI_API_KEY required for AI Co-Author turns'
                }
                onClick={() => {
                  setAiBusy(true);
                  soundEngine.playTap();
                  onAction({
                    kind: 'trigger_ai_story_turn',
                    requestEnd: entries.length + 1 >= 12 && entries.length + 1 >= targetTurns,
                  });
                }}
                className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {aiBusy
                  ? 'Writing...'
                  : round.storyAiAvailable
                    ? 'AI Co-Author Turn'
                    : 'AI Co-Author (Needs Key)'}
              </button>
            )}
          </div>

          <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isMyTurn
                    ? 'Write ONE sentence (or type COMPILE / READ FULL STORY)...'
                    : 'Wait for your turn — or type COMPILE to read the story...'
                }
                className="min-h-[48px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  !input.trim() ||
                  (!isMyTurn &&
                    !['COMPILE', 'READ FULL STORY'].includes(
                      input.trim().replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').toUpperCase()
                    ))
                }
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#E63E0D] disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
                Submit Line
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className={draftSentenceCount > 1 ? 'font-semibold text-amber-700' : 'text-slate-400'}>
                {draftSentenceCount > 1
                  ? `${draftSentenceCount} sentences detected — Rule 4 keeps only your 1st sentence.`
                  : 'Rule 1: Strictly one sentence per turn (+2 pts; +1 pt if Rule 4 triggers).'}
              </span>

              {isMyTurn && entries.length >= 4 && (
                <button
                  type="button"
                  disabled={!input.trim()}
                  onClick={(e) => handleSubmit(e, true)}
                  className="min-h-[34px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-45"
                >
                  Submit &amp; Mark [THE END]
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
