import { useEffect, useState } from 'react';
import { Play, Search, Swords, Users, X } from 'lucide-react';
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
import { GameCoverArt } from './GameCoverArt';
import { ProfileCustomizer } from './ProfileCustomizer';

interface CoupleGamesHubViewProps {
  session: SessionState | null;
  initialSearch?: string;
  initialGameId?: CoupleGameId | null;
  onClearInitialGame?: () => void;
  onJoinCode: () => void;
  onCreateWordBattle: () => void;
  onOpenSoloStoryChain: () => void;
  onCreateCoupleRoom: (
    gameId: CoupleGameId,
    totalRounds: number,
    profile: Partial<PlayerProfile>,
    config: Partial<CoupleRoomConfig>
  ) => Promise<void>;
}

const CATEGORIES: Array<'All' | 'Arcade' | 'Word Duel' | CoupleGameCategory> = [
  'All',
  'Arcade',
  'Word Duel',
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
  initialSearch = '',
  initialGameId = null,
  onClearInitialGame,
  onJoinCode,
  onCreateWordBattle,
  onOpenSoloStoryChain,
  onCreateCoupleRoom,
}: CoupleGamesHubViewProps) {
  const [filter, setFilter] = useState<'All' | 'Word Duel' | CoupleGameCategory>('All');
  const [searchQuery, setSearchQuery] = useState(initialSearch);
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
    if (initialSearch) setSearchQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (initialGameId) {
      const match = COUPLE_GAMES_CATALOG.find((g) => g.id === initialGameId);
      if (match) {
        openGameSetup(match);
      }
      onClearInitialGame?.();
    }
  }, [initialGameId, onClearInitialGame]);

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

  const q = searchQuery.trim().toLowerCase();
  const showWordBattleCard =
    (filter === 'All' || filter === 'Word Duel') &&
    (!q ||
      'word battle'.includes(q) ||
      'deduction'.includes(q) ||
      'trivia'.includes(q) ||
      'hints'.includes(q));

  const visibleGames =
    filter === 'Word Duel'
      ? []
      : COUPLE_GAMES_CATALOG.filter((g) => {
          if (filter !== 'All' && g.category !== filter) return false;
          if (!q) return true;
          return (
            g.title.toLowerCase().includes(q) ||
            g.tagline.toLowerCase().includes(q) ||
            g.category.toLowerCase().includes(q) ||
            g.mechanicLabel.toLowerCase().includes(q)
          );
        });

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
      setError('Please enter your username.');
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
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
            Find a Game · Mobile Optimized
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Relationship &amp; Party Games
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            Play Word Battle or any of the {COUPLE_GAMES_CATALOG.length} relationship, arcade &amp; story games with wagers, lifelines, streaks, and live partner sync.
          </p>
        </div>

        <button
          type="button"
          onClick={onJoinCode}
          className="flex min-h-[44px] items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-800 shadow-xs hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
        >
          <Users className="h-4 w-4 text-[#FF4E1A]" /> Join by Code
        </button>
      </header>

      {/* Search + Category Filter Strip */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by game name, dynamics, or vibe..."
            className="min-h-[46px] w-full rounded-2xl border border-slate-200 bg-white pr-4 pl-11 text-sm font-medium text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-[#FF4E1A] focus:outline-none"
          />
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`min-h-[38px] shrink-0 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                filter === cat
                  ? 'bg-[#FF4E1A] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {cat === 'All' ? `All (${COUPLE_GAMES_CATALOG.length + 1})` : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Game Cards Grid with 16:9 Artwork Headers */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {showWordBattleCard && (
          <article className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-900/15 bg-slate-900 text-white shadow-md">
            <div>
              <GameCoverArt
                gameId="word_battle"
                alt="WORD BATTLE"
                className="aspect-[16/9] w-full transition-transform duration-300 group-hover:scale-105"
              />
              <div className="p-5 pb-3">
                <p className="text-xs font-semibold text-[#FF8A65]">
                  00. Word Duel · Progressive Clues &amp; Trivia
                </p>
                <h2 className="mt-1.5 font-display text-xl font-extrabold text-white">WORD BATTLE</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  Two-player competitive or co-op secret word duel with progressive hints, verified MCQs, Yes/No referee, and custom packs.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 px-5 py-4">
              <span className="font-mono text-xs text-slate-300">5 / 10 / ∞ rounds</span>
              <button
                type="button"
                onClick={onCreateWordBattle}
                className="flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-4 py-2 text-xs font-bold text-white whitespace-nowrap transition-transform hover:bg-[#E63E0D] active:scale-[0.98]"
              >
                <Swords className="h-3.5 w-3.5" /> Configure &amp; Play
              </button>
            </div>
          </article>
        )}

        {visibleGames.map((game) => (
          <article
            key={game.id}
            className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xs transition-all hover:border-[#FF4E1A]/50 hover:shadow-md"
          >
            <div>
              <GameCoverArt
                gameId={game.id}
                alt={game.title}
                className="aspect-[16/9] w-full transition-transform duration-300 group-hover:scale-105"
              />
              <div className="p-5 pb-3">
                <p className="text-xs font-semibold text-slate-500">
                  {String(game.number).padStart(2, '0')}.{' '}
                  <span className="text-[#FF4E1A]">{game.category}</span> · {game.mechanicLabel}
                </p>
                <h2 className="mt-1.5 font-display text-xl font-extrabold text-slate-900">{game.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{game.tagline}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3.5">
              <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                {game.defaultRounds} {game.id === 'sentence_chain' ? 'turns' : 'rounds'} default
              </span>
              <div className="flex items-center gap-2">
                {game.id === 'sentence_chain' && (
                  <button
                    type="button"
                    onClick={onOpenSoloStoryChain}
                    className="flex min-h-[42px] items-center gap-1 rounded-2xl border border-[#FF4E1A]/40 bg-[#FFF3EE] px-3 py-2 text-xs font-bold text-[#FF4E1A] whitespace-nowrap hover:bg-[#FFE6DC]"
                  >
                    Solo AI
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openGameSetup(game)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-4 py-2 text-xs font-bold text-white whitespace-nowrap transition-transform hover:bg-[#E63E0D] active:scale-[0.98]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> Play
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      {!showWordBattleCard && visibleGames.length === 0 && (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-display text-base font-bold text-slate-800">No matching games found</p>
          <p className="mt-1 text-xs text-slate-500">Try clearing your search or choosing &ldquo;All&rdquo; categories.</p>
        </div>
      )}

      {recentMatches.length > 0 && (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="font-display text-lg font-extrabold text-slate-900">Recent Couple Sessions</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {recentMatches.map((m) => (
              <div key={m.id} className="rounded-2xl border border-slate-100 bg-[#FAFAFB] px-4 py-3 text-sm">
                <div className="flex items-center justify-between font-bold text-slate-900">
                  <span>{m.gameTitle}</span>
                  <span className="font-mono text-xs text-[#FF4E1A] tabular-nums">
                    {m.players.map((p) => p.score).join('–')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {m.players.map((p) => p.displayName).join(' & ')} · {m.roundsPlayed} rounds ·{' '}
                  {m.isTie ? 'Draw' : `Winner: ${m.winnerName}`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mobile-Friendly Game Configuration Sheet */}
      {selectedGame && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl">
            <div className="relative h-40 w-full">
              <GameCoverArt gameId={selectedGame.id} alt={selectedGame.title} className="h-full w-full" />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setSelectedGame(null)}
                aria-label="Close setup"
                className="absolute top-3.5 right-3.5 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/90 text-slate-700 shadow-xs hover:bg-white hover:text-slate-950"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute inset-x-5 bottom-4">
                <p className="text-xs font-bold text-amber-300">
                  {selectedGame.category} · {selectedGame.mechanicLabel}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-extrabold text-white">{selectedGame.title}</h2>
              </div>
            </div>

            <div className="p-6 pt-4">
              <p className="text-sm leading-relaxed text-slate-600">{selectedGame.howToPlay}</p>

            <form onSubmit={handleLaunch} className="mt-6 space-y-5">
              <div>
                <span className="mb-2 block text-sm font-bold text-slate-900">Rounds</span>
                <div className="flex gap-2">
                  {selectedGame.roundOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setTotalRounds(opt)}
                      className={`min-h-[44px] flex-1 rounded-2xl border-2 font-mono text-sm font-bold ${
                        totalRounds === opt
                          ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {selectedGame.supportsThemes && (
                <div>
                  <span className="mb-2 block text-sm font-bold text-slate-900">Prompt Deck Theme</span>
                  <div className="grid grid-cols-4 gap-2">
                    {THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDeckTheme(t.id)}
                        className={`min-h-[42px] rounded-2xl border-2 text-xs font-bold ${
                          deckTheme === t.id
                            ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                            : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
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
                  <span className="mb-2 block text-sm font-bold text-slate-900">Game Dynamics</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVariant('tactical')}
                      className={`min-h-[44px] rounded-2xl border-2 px-3 py-2 text-xs font-bold ${
                        variant === 'tactical'
                          ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
                      }`}
                    >
                      {selectedGame.tacticalLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariant('standard')}
                      className={`min-h-[44px] rounded-2xl border-2 px-3 py-2 text-xs font-bold ${
                        variant === 'standard'
                          ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
                      }`}
                    >
                      Classic Rules
                    </button>
                  </div>
                </div>
              )}

              {selectedGame.supportsTimer && (
                <div>
                  <span className="mb-2 block text-sm font-bold text-slate-900">Turn Pace Guide</span>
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
                        className={`min-h-[42px] rounded-2xl border-2 text-xs font-bold ${
                          turnTimerSec === opt.val
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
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
                nameLabel="Your Username"
              />

              {error && (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                {selectedGame.id === 'sentence_chain' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGame(null);
                      onOpenSoloStoryChain();
                    }}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[#FF4E1A] bg-[#FFF3EE] px-4 py-3 text-sm font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
                  >
                    Play Solo with AI
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-3 text-base font-bold text-white shadow-sm hover:bg-[#E63E0D] disabled:opacity-50"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {submitting ? 'Opening Room...' : 'Create Live Room'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
