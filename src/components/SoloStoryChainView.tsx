import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Feather,
  Plus,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { SoloStorySession, StoryChainGenre } from '../../shared/coupleGames';
import type { DirectChatMessage, FriendDashboardState } from '../../shared/social';
import type { SessionState } from '../hooks/useGameSocket';
import { getAvatarImage } from '../utils/avatars';
import { readJsonOrThrow } from '../utils/http';
import { soundEngine } from '../utils/sound';
import { PlayerAvatar } from './PlayerAvatar';

interface SoloStoryChainViewProps {
  session: SessionState | null;
  friendState: FriendDashboardState | null;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onSendFriendChat: (
    friendUserId: string,
    payload: { text?: string; kind?: 'text' | 'milestone' }
  ) => Promise<DirectChatMessage[]>;
  onPlayLiveWithPartner: () => void;
  onBack: () => void;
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

function getArcStage(turnCount: number, maxTurns: number): string {
  if (turnCount <= 2) return 'Opening Hook';
  const ratio = turnCount / Math.max(1, maxTurns);
  if (ratio < 0.65) return 'Rising Action';
  if (ratio < 0.9) return 'Climax Window';
  return 'Resolution (Turns 12–16)';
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

export function SoloStoryChainView({
  session,
  friendState,
  authFetch,
  onSendFriendChat,
  onPlayLiveWithPartner,
  onBack,
}: SoloStoryChainViewProps) {
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<SoloStorySession[]>([]);
  const [activeStory, setActiveStory] = useState<SoloStorySession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [genre, setGenre] = useState<StoryChainGenre>('Mystery');
  const [maxTurns, setMaxTurns] = useState<number>(14);
  const [openingInput, setOpeningInput] = useState('');
  const [turnInput, setTurnInput] = useState('');
  const [compiledView, setCompiledView] = useState<string | null>(null);
  const [copiedStory, setCopiedStory] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharedToName, setSharedToName] = useState<string | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const loadStories = useCallback(async () => {
    try {
      const res = await authFetch('/api/story-chain');
      const data = await readJsonOrThrow<{
        aiConfigured: boolean;
        sessions: SoloStorySession[];
      }>(res, 'Failed to load story sessions');
      setAiConfigured(data.aiConfigured);
      setSessions(data.sessions ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadStories();
  }, [loadStories]);

  useEffect(() => {
    if (activeStory?.entries.length) {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeStory?.entries.length]);

  async function handleStartStory(useCustomOpening: boolean) {
    if (busy) return;
    if (useCustomOpening && !openingInput.trim()) {
      setError('Write an opening sentence or choose a genre for AI to open.');
      return;
    }
    setBusy(true);
    setError(null);
    setCompiledView(null);
    try {
      const res = await authFetch('/api/story-chain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          genre,
          maxTurns,
          openingInput: useCustomOpening ? openingInput.trim() : undefined,
        }),
      });
      const data = await readJsonOrThrow<{ session: SoloStorySession }>(res, 'Could not start story');
      soundEngine.playSuccess();
      setActiveStory(data.session);
      setOpeningInput('');
      setSessions((prev) => [data.session, ...prev.filter((s) => s.id !== data.session.id)]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitTurn(e: React.FormEvent, requestEnd = false) {
    e.preventDefault();
    if (!activeStory || busy) return;
    const raw = turnInput.trim();
    if (!raw) return;

    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/story-chain/${activeStory.id}/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: raw, requestEnd }),
      });
      const data = await readJsonOrThrow<{
        session: SoloStorySession;
        compiledOnly?: boolean;
        compiledParagraph?: string;
      }>(res, 'Could not submit turn');

      soundEngine.playTap();
      setActiveStory(data.session);
      setSessions((prev) => [data.session, ...prev.filter((s) => s.id !== data.session.id)]);
      setTurnInput('');
      if (data.compiledOnly && data.compiledParagraph) {
        setCompiledView(data.compiledParagraph);
      } else if (data.session.status === 'completed' && data.session.compiledStory) {
        soundEngine.playSuccess();
        setCompiledView(data.session.compiledStory);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompileNow() {
    if (!activeStory || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/story-chain/${activeStory.id}/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: 'COMPILE' }),
      });
      const data = await readJsonOrThrow<{
        session: SoloStorySession;
        compiledParagraph?: string;
      }>(res);
      setActiveStory(data.session);
      setCompiledView(
        data.compiledParagraph ??
          data.session.entries.map((entry) => entry.sentence.trim()).join(' ')
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSession(id: string) {
    try {
      await authFetch(`/api/story-chain/${id}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeStory?.id === id) {
        setActiveStory(null);
        setCompiledView(null);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleCopyStory(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStory(true);
      window.setTimeout(() => setCopiedStory(false), 1800);
    } catch {
      // Clipboard ignored
    }
  }

  async function handleShareToFriend(friendUserId: string, friendName: string, storyText: string) {
    try {
      await onSendFriendChat(friendUserId, {
        kind: 'milestone',
        text: `Our Sentence Chain Story (${activeStory?.genre ?? genre}): "${storyText}"`,
      });
      setSharedToName(friendName);
      setShareOpen(false);
      window.setTimeout(() => setSharedToName(null), 2600);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const friends = friendState?.friends ?? [];
  const draftSentenceCount = estimateSentenceCount(activeStory ? turnInput : openingInput);
  const compiledParagraph =
    compiledView ??
    activeStory?.compiledStory ??
    (activeStory ? activeStory.entries.map((e) => e.sentence.trim()).join(' ') : '');

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[40px] items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Games
        </button>

        <button
          type="button"
          onClick={onPlayLiveWithPartner}
          className="flex min-h-[40px] items-center gap-2 rounded-2xl border border-[#FF4E1A]/35 bg-[#FFF3EE] px-4 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
        >
          <Users className="h-3.5 w-3.5" /> Play 2-Player Live Room
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Main Collaborative Story Stage */}
        <div className="space-y-4 lg:col-span-8">
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
                  Collaborative Storytelling · Strict 1-Sentence Limit
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  Sentence Chain Story
                </h1>
              </div>

              {activeStory && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveStory(null);
                    setCompiledView(null);
                    setError(null);
                  }}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3.5 text-xs font-bold text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
                >
                  <Plus className="h-3.5 w-3.5" /> New Story
                </button>
              )}
            </div>

            {aiConfigured === false && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-semibold">
                  Server <code className="font-mono font-bold">GEMINI_API_KEY</code> is not set for Solo AI Partner turns. Add a server key to write with AI, or play Live 2-Player Sentence Chain with a friend!
                </p>
                <button
                  type="button"
                  onClick={onPlayLiveWithPartner}
                  className="min-h-[34px] shrink-0 rounded-xl bg-[#FF4E1A] px-3.5 font-bold text-white hover:bg-[#E63E0D]"
                >
                  Open 2-Player Room
                </button>
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            {!activeStory ? (
              /* Rule 3: New Story Setup (Choose Genre OR Open With Own Sentence) */
              <div className="mt-5 space-y-5">
                <div>
                  <span className="mb-2 block text-xs font-bold text-slate-700">
                    1. Pick a Genre / Theme
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {GENRES.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGenre(g)}
                        className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                          genre === g
                            ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                            : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-bold text-slate-700">
                    2. Story Length Target (Turns 12–16)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[12, 14, 16].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMaxTurns(n)}
                        className={`min-h-[42px] rounded-2xl border font-mono text-xs font-bold ${
                          maxTurns === n
                            ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                            : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
                        }`}
                      >
                        {n} Sentences
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                  <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
                    <div>
                      <p className="font-display text-sm font-extrabold text-slate-900">
                        Let AI Write Sentence #1
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Generates a compelling {genre === 'Random' ? 'surprise' : genre} opening sentence establishing a character, setting, and hook.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStartStory(false)}
                      className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-4 text-sm font-bold text-white shadow-xs hover:bg-[#E63E0D] disabled:opacity-50"
                    >
                      <Sparkles className="h-4 w-4" />
                      {busy ? 'Opening Story...' : `Start ${genre} Story`}
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleStartStory(true);
                    }}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4"
                  >
                    <div>
                      <p className="font-display text-sm font-extrabold text-slate-900">
                        Or Open With Your Own Sentence
                      </p>
                      <input
                        type="text"
                        value={openingInput}
                        onChange={(e) => setOpeningInput(e.target.value)}
                        placeholder="Write Sentence #1 — AI replies with #2..."
                        className="mt-2.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:outline-none"
                      />
                      {draftSentenceCount > 1 && (
                        <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
                          {draftSentenceCount} sentences detected — Rule 4 responds only to your first sentence.
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !openingInput.trim()}
                      className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[#FF4E1A] bg-white px-4 text-sm font-bold text-[#FF4E1A] hover:bg-[#FFF3EE] disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                      {busy ? 'Replying...' : 'Submit Sentence #1'}
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              /* Active / Completed Solo Story Stream */
              <div className="mt-4 space-y-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-600">
                      <Feather className="h-4 w-4 text-[#FF4E1A]" />
                      <span className="font-bold text-slate-900">{activeStory.genre}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-bold text-[#FF4E1A] tabular-nums">
                        Turn {activeStory.turnCount}/{activeStory.maxTurns}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        {activeStory.status === 'completed'
                          ? '[THE END]'
                          : getArcStage(activeStory.turnCount, activeStory.maxTurns)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        compiledView ? setCompiledView(null) : void handleCompileNow()
                      }
                      className={`flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 font-bold ${
                        compiledView
                          ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-[#FF4E1A]'
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {compiledView ? 'Hide Compiled View' : 'Compile Full Story'}
                    </button>
                  </div>

                  {/* Story Turn Progress Bar */}
                  {(() => {
                    const safeMax = Math.max(1, activeStory.maxTurns);
                    const pct =
                      activeStory.status === 'completed'
                        ? 100
                        : Math.min(100, Math.round((activeStory.turnCount / safeMax) * 100));
                    const remaining = Math.max(0, safeMax - activeStory.turnCount);
                    return (
                      <div className="space-y-1.5 rounded-2xl border border-slate-100 bg-[#FAFAFB] px-3.5 py-2.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 tabular-nums">
                          <span>
                            {activeStory.status === 'completed'
                              ? `Completed in ${activeStory.turnCount} turns`
                              : `${activeStory.turnCount} of ${activeStory.maxTurns} turns passed${remaining > 0 ? ` · ${remaining} to target` : ''}`}
                          </span>
                          <span
                            className={`font-mono font-bold ${
                              activeStory.status === 'completed' ? 'text-emerald-600' : 'text-[#FF4E1A]'
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Story turn progress"
                          aria-valuemin={0}
                          aria-valuemax={safeMax}
                          aria-valuenow={Math.min(activeStory.turnCount, safeMax)}
                          className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              activeStory.status === 'completed' ? 'bg-emerald-600' : 'bg-[#FF4E1A]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Rule 4 Out-of-Character Reminder */}
                {activeStory.lastReminder && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
                    {activeStory.lastReminder}
                  </div>
                )}

                {/* Compiled Paragraph Box (Rule 6: one clean paragraph without commentary) */}
                {compiledView && (
                  <section className="animate-pop rounded-2xl border border-[#FF4E1A]/30 bg-[#FFF9F6] p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FF4E1A]/15 pb-2.5">
                      <p className="text-xs font-extrabold tracking-wider text-[#FF4E1A] uppercase">
                        Compiled Paragraph
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyStory(compiledParagraph)}
                          className="flex min-h-[32px] items-center gap-1 rounded-xl border border-[#FF4E1A]/30 bg-white px-3 text-xs font-bold text-[#FF4E1A]"
                        >
                          {copiedStory ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedStory ? 'Copied' : 'Copy'}
                        </button>
                        {friends.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShareOpen((prev) => !prev)}
                            className="flex min-h-[32px] items-center gap-1 rounded-xl bg-[#FF4E1A] px-3 text-xs font-bold text-white hover:bg-[#E63E0D]"
                          >
                            <Share2 className="h-3.5 w-3.5" /> Share to Chat
                          </button>
                        )}
                      </div>
                    </div>

                    {shareOpen && friends.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3">
                        <span className="w-full text-[11px] font-bold text-slate-500">
                          Send compiled story to a friend:
                        </span>
                        {friends.map((f) => (
                          <button
                            key={f.userId}
                            type="button"
                            onClick={() =>
                              void handleShareToFriend(f.userId, f.displayName, compiledParagraph)
                            }
                            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFB] px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:border-[#FF4E1A]"
                          >
                            <img
                              src={getAvatarImage(f.avatar)}
                              alt={f.displayName}
                              className="h-5 w-5 rounded-md object-cover"
                            />
                            {f.displayName}
                          </button>
                        ))}
                      </div>
                    )}

                    {sharedToName && (
                      <p className="mt-2 text-xs font-bold text-emerald-600">
                        Shared story with {sharedToName} in chat!
                      </p>
                    )}

                    <p className="mt-3 text-sm leading-relaxed font-medium text-slate-900 sm:text-base">
                      {compiledParagraph}
                    </p>
                  </section>
                )}

                {/* Sentence-by-Sentence Feed */}
                <div className="max-h-[420px] space-y-2.5 overflow-y-auto rounded-2xl border border-slate-200/80 bg-[#FAFAFB] p-3.5 sm:p-4">
                  {activeStory.entries.map((entry) => {
                    const isAi = entry.authorType === 'ai';
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl border p-3.5 ${
                          isAi ? 'border-blue-200 bg-blue-50/60' : 'border-[#FF4E1A]/25 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-2">
                            {isAi ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600 text-white">
                                <Sparkles className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              <PlayerAvatar
                                avatarId={session?.avatar ?? 'cartographer'}
                                name={session?.displayName ?? 'You'}
                                size="sm"
                              />
                            )}
                            <span className={`font-bold ${isAi ? 'text-blue-700' : 'text-[#FF4E1A]'}`}>
                              {isAi ? 'AI Storyteller' : session?.displayName ?? 'You'}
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
                  })}
                  <div ref={feedEndRef} />
                </div>

                {/* Rule 5 Completed Offer */}
                {activeStory.status === 'completed' && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="text-sm font-bold text-emerald-900">
                      {activeStory.endingOffer ??
                        'Would you like to start a new story or display the full compiled text?'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setCompiledView(compiledParagraph)}
                        className="min-h-[38px] rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Display Full Compiled Story
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveStory(null);
                          setCompiledView(null);
                        }}
                        className="min-h-[38px] rounded-xl border border-emerald-300 bg-white px-4 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Start New Story
                      </button>
                    </div>
                  </div>
                )}

                {/* Input Bar (Active OR Compile command even after completion) */}
                <form onSubmit={(e) => void handleSubmitTurn(e, false)} className="space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={turnInput}
                      onChange={(e) => setTurnInput(e.target.value)}
                      placeholder={
                        activeStory.status === 'completed'
                          ? 'Type READ FULL STORY or COMPILE...'
                          : 'Write ONE sentence (or type READ FULL STORY / COMPILE)...'
                      }
                      className="min-h-[48px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || !turnInput.trim()}
                      className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 text-sm font-bold text-white hover:bg-[#E63E0D] disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                      {busy ? 'Thinking...' : 'Send'}
                    </button>
                  </div>

                  {activeStory.status === 'active' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          draftSentenceCount > 1 ? 'font-semibold text-amber-700' : 'text-slate-400'
                        }
                      >
                        {draftSentenceCount > 1
                          ? `${draftSentenceCount} sentences detected — Rule 4 keeps only your 1st sentence.`
                          : 'Strict 1-sentence turn · Natural ending around turns 12–16.'}
                      </span>
                      {activeStory.turnCount >= 6 && (
                        <button
                          type="button"
                          disabled={busy || !turnInput.trim()}
                          onClick={(e) => void handleSubmitTurn(e, true)}
                          className="min-h-[32px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-45"
                        >
                          Steer to [THE END] Now
                        </button>
                      )}
                    </div>
                  )}
                </form>
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar: Saved Story Archive & Quick Rules */}
        <aside className="space-y-4 lg:col-span-4">
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h2 className="font-display text-base font-extrabold text-slate-900">Saved Stories</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Resume active chains or compile finished manuscripts.
            </p>

            {loading ? (
              <p className="mt-4 text-xs text-slate-400">Loading archive...</p>
            ) : sessions.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFB] p-4 text-center text-xs text-slate-500">
                Your started &amp; finished stories will save here automatically.
              </div>
            ) : (
              <div className="mt-3 max-h-[380px] space-y-2 overflow-y-auto pr-1">
                {sessions.map((s) => {
                  const selected = activeStory?.id === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                        selected
                          ? 'border-[#FF4E1A] bg-[#FFF3EE]'
                          : 'border-slate-200 bg-[#FAFAFB] hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveStory(s);
                          setCompiledView(s.status === 'completed' ? s.compiledStory : null);
                          setError(null);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-extrabold text-slate-900">{s.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {s.genre} · {s.turnCount}/{s.maxTurns} turns ·{' '}
                          <span className={s.status === 'completed' ? 'font-bold text-emerald-600' : ''}>
                            {s.status === 'completed' ? '[THE END]' : 'In Progress'}
                          </span>
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete story"
                        onClick={() => void handleDeleteSession(s.id)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-white hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h2 className="font-display text-sm font-extrabold text-slate-900">House Rules</h2>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-600">
              <li>1. Strict one-sentence limit on every turn.</li>
              <li>2. Build directly on characters, tone, and plot.</li>
              <li>3. Pick a genre for an opening line, or write Sentence #1 yourself.</li>
              <li>4. Extra sentences trigger a reminder and only sentence #1 counts.</li>
              <li>5. Natural conclusion around turns 12–16 with [THE END].</li>
              <li>6. Type READ FULL STORY or COMPILE anytime for a clean paragraph.</li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
