import { useEffect, useState } from 'react';
import { ArrowLeft, Play, Users, X } from 'lucide-react';
import {
  COUPLE_GAMES_CATALOG,
  type CoupleDeckTheme,
  type CoupleGameCategory,
  type CoupleGameDefinition,
  type CoupleGameId,
  type CoupleHistoryItem,
  type CoupleRoomConfig,
  type CoupleVariantMode,
} from '../../shared/coupleGames';
import type { PlayerProfile } from '../../shared/types';
import type { SessionState } from '../hooks/useGameSocket';
import { apiUrl, readJsonOrThrow } from '../utils/http';
import { ProfileCustomizer } from './ProfileCustomizer';

interface CoupleGamesHubViewProps {
  session: SessionState | null;
  onBack: () => void;
  onJoinCode: () => void;
  onCreateCoupleRoom: (
    gameId: CoupleGameId,
    totalRounds: number,
    profile: Partial<PlayerProfile>,
    config: Partial<CoupleRoomConfig>
  ) => Promise<void>;
}

const CATEGORIES: Array<'All' | CoupleGameCategory> = [
  'All',
  'Connection',
  'Creative',
  'Strategy',
  'Trivia & Words',
  'Reflex',
];

const THEMES: Array<{ id: CoupleDeckTheme; label: string }> = [
  { id: 'mixed', label: 'Mixed' },
  { id: 'playful', label: 'Playful' },
  { id: 'deep', label: 'Deep' },
  { id: 'travel', label: 'Travel' },
];

export function CoupleGamesHubView({
  session,
  onBack,
  onJoinCode,
  onCreateCoupleRoom,
}: CoupleGamesHubViewProps) {
  const [filter, setFilter] = useState<'All' | CoupleGameCategory>('All');
  const [selectedGame, setSelectedGame] = useState<CoupleGameDefinition | null>(null);
  const [totalRounds, setTotalRounds] = useState<number>(5);
  const [deckTheme, setDeckTheme] = useState<CoupleDeckTheme>('mixed');
  const [variant, setVariant] = useState<CoupleVariantMode>('tactical');
  const [turnTimerSec, setTurnTimerSec] = useState<number>(0);
  const [displayName, setDisplayName] = useState(session?.displayName ?? 'Player 1');
  const [avatar, setAvatar] = useState(session?.avatar ?? 'cartographer');
  const [locationLabel, setLocationLabel] = useState(session?.locationLabel ?? 'Malta 🇲🇹');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentMatches, setRecentMatches] = useState<CoupleHistoryItem[]>([]);

  useEffect(() => {
    if (session) {
      setDisplayName(session.displayName);
      setAvatar(session.avatar);
      setLocationLabel(session.locationLabel);
    }
  }, [session]);

  useEffect(() => {
    fetch(apiUrl('/api/couple-games'))
      .then((r) => readJsonOrThrow<{ recentGlobal?: CoupleHistoryItem[] }>(r))
      .then((data) => {
        if (Array.isArray(data.recentGlobal)) {
          setRecentMatches(data.recentGlobal.slice(0, 4));
        }
      })
      .catch(() => {});
  }, []);

  const visibleGames =
    filter === 'All'
      ? COUPLE_GAMES_CATALOG
      : COUPLE_GAMES_CATALOG.filter((g) => g.category === filter);

  function openGameSetup(game: CoupleGameDefinition) {
    setSelectedGame(game);
    setTotalRounds(game.defaultRounds);
    setDeckTheme('mixed');
    setVariant('tactical');
    setTurnTimerSec(0);
    setError(null);
  }

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGame) return;
    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreateCoupleRoom(
        selectedGame.id,
        totalRounds,
        {
          displayName: displayName.trim(),
          avatar,
          locationLabel: locationLabel.trim() || 'Global 🌍',
        },
        {
          deckTheme,
          variant,
          turnTimerSec,
        }
      );
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </button>

        <button
          type="button"
          onClick={onJoinCode}
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#0E152B] px-4 py-2 text-sm font-semibold text-white hover:border-violet-500"
        >
          <Users className="h-4 w-4 text-blue-400" /> Join Partner&apos;s Code
        </button>
      </div>

      <header className="mt-6">
        <p className="text-sm font-medium text-violet-300">15 Real-Time 3D Couple Games · Private Invite Links</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white [text-wrap:balance] sm:text-4xl">
          Play together inside interactive 3D arenas.
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
          Choose any of 15 full end-to-end multiplayer experiences featuring live Three.js 3D boards, wagers, lifelines,
          combo streaks, and instant game switching inside the same room.
        </p>
      </header>

      <div className="mt-6 flex w-fit flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-[#0A1022] p-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
              filter === cat
                ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {cat === 'All' ? `All (${COUPLE_GAMES_CATALOG.length})` : cat}
          </button>
        ))}
      </div>

      <section className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleGames.map((game) => (
          <article
            key={game.id}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0E152B] p-5 transition-colors hover:border-violet-500/50"
          >
            <div>
              <p className="text-xs font-medium text-slate-400">
                {String(game.number).padStart(2, '0')}. {game.category} · {game.mechanicLabel}
              </p>
              <h2 className="mt-2 font-display text-xl font-bold text-white">{game.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{game.tagline}</p>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-4">
              <span className="font-mono text-xs text-slate-400 tabular-nums">{game.defaultRounds} rounds default</span>
              <button
                type="button"
                onClick={() => openGameSetup(game)}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Configure & Play
              </button>
            </div>
          </article>
        ))}
      </section>

      {recentMatches.length > 0 && (
        <section className="mt-10 rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
          <h2 className="font-display text-lg font-bold text-white">Recent Couple Sessions</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {recentMatches.map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-3 text-sm">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span>{m.gameTitle}</span>
                  <span className="font-mono text-xs text-violet-300 tabular-nums">
                    {m.players.map((p) => p.score).join('–')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {m.players.map((p) => p.displayName).join(' & ')} · {m.roundsPlayed} rounds ·{' '}
                  {m.isTie ? 'Draw' : `Winner: ${m.winnerName}`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedGame && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <p className="text-xs font-medium text-violet-300">
                  {selectedGame.category} · {selectedGame.mechanicLabel}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">{selectedGame.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGame(null)}
                aria-label="Close setup"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-800 bg-[#0A1022] text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-300">{selectedGame.howToPlay}</p>

            <form onSubmit={handleLaunch} className="mt-6 space-y-5">
              <div>
                <span className="mb-2 block text-sm font-medium text-slate-200">Rounds</span>
                <div className="flex gap-2">
                  {selectedGame.roundOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setTotalRounds(opt)}
                      className={`min-h-[44px] flex-1 rounded-xl border font-mono text-sm font-bold ${
                        totalRounds === opt
                          ? 'border-violet-500 bg-violet-600/20 text-white'
                          : 'border-slate-800 bg-[#0A1022] text-slate-300'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {selectedGame.supportsThemes && (
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-200">Prompt Deck Theme</span>
                  <div className="grid grid-cols-4 gap-2">
                    {THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDeckTheme(t.id)}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                          deckTheme === t.id
                            ? 'border-violet-500 bg-violet-600/20 text-white'
                            : 'border-slate-800 bg-[#0A1022] text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedGame.tacticalLabel && (
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-200">Rule Mode</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVariant('tactical')}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                        variant === 'tactical'
                          ? 'border-violet-500 bg-violet-600/20 text-white'
                          : 'border-slate-800 bg-[#0A1022] text-slate-300'
                      }`}
                    >
                      {selectedGame.tacticalLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariant('standard')}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                        variant === 'standard'
                          ? 'border-violet-500 bg-violet-600/20 text-white'
                          : 'border-slate-800 bg-[#0A1022] text-slate-300'
                      }`}
                    >
                      Classic Rules
                    </button>
                  </div>
                </div>
              )}

              {selectedGame.supportsTimer && (
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-200">Turn Pace Guide</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { val: 0, label: 'Relaxed' },
                      { val: 25, label: '25s Pace' },
                      { val: 45, label: '45s Pace' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setTurnTimerSec(opt.val)}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                          turnTimerSec === opt.val
                            ? 'border-blue-500 bg-blue-600/20 text-white'
                            : 'border-slate-800 bg-[#0A1022] text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <ProfileCustomizer
                displayName={displayName}
                avatar={avatar}
                locationLabel={locationLabel}
                onChangeName={setDisplayName}
                onChangeAvatar={setAvatar}
                onChangeLocation={setLocationLabel}
                nameLabel="Your Display Name"
              />

              {error && (
                <p className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-sm text-rose-200">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-base font-semibold text-white disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                {submitting ? 'Opening 3D Arena...' : 'Create 3D Couple Room'}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
