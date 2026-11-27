import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Flame,
  Gamepad2,
  Layers,
  MessageCircle,
  Play,
  Radio,
  Search,
  Swords,
  Users,
} from 'lucide-react';
import { COUPLE_GAMES_CATALOG, type CoupleGameId } from '../../shared/coupleGames';
import type { FriendDashboardState, LiveRoomListing } from '../../shared/social';
import type { PlayerCareerStats } from '../../shared/types';
import type { SessionState } from '../hooks/useGameSocket';
import { getAvatarImage } from '../utils/avatars';
import { readJsonOrThrow } from '../utils/http';
import type { AppScreen } from './TopBar';

interface LandingViewProps {
  session: SessionState | null;
  liveRooms: LiveRoomListing[];
  friendState: FriendDashboardState | null;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onNavigate: (screen: AppScreen) => void;
  onQuickSelectCoupleGame: (gameId: CoupleGameId) => void;
  onSearchSubmit: (query: string) => void;
  onOpenFriendChat: (friendUserId: string) => void;
  onOpenHowToPlay: () => void;
}

const SPOTLIGHT_CARDS: Array<{
  kind: 'word_battle' | 'couple_game';
  gameId?: CoupleGameId;
  title: string;
  subtitle: string;
  category: string;
  gradient: string;
  accentText: string;
}> = [
  {
    kind: 'word_battle',
    title: 'Word Battle',
    subtitle: 'Secret word duel · 330+ clues & trivia checks',
    category: 'Word Duel',
    gradient: 'from-slate-900 via-slate-800 to-[#3B1D14]',
    accentText: 'Flagship 2P Duel',
  },
  {
    kind: 'couple_game',
    gameId: 'wavelength',
    title: 'Couple Wavelength',
    subtitle: 'Guide your partner on a live 0–100 spectrum dial',
    category: 'Mind Meld',
    gradient: 'from-[#1F2437] via-[#2D3250] to-[#424769]',
    accentText: 'Top Pick',
  },
  {
    kind: 'couple_game',
    gameId: 'connect_four',
    title: 'Four-in-a-Row',
    subtitle: 'Tactical 7×6 gravity disc showdown together',
    category: 'Strategy',
    gradient: 'from-[#1B2A4A] via-[#243B67] to-[#1D2D44]',
    accentText: 'Classic',
  },
  {
    kind: 'couple_game',
    gameId: 'heartbeat_sync',
    title: 'Heartbeat Sync',
    subtitle: 'Blind chrono pulse — lock within 0.25s together',
    category: 'Reflex',
    gradient: 'from-[#3D1C26] via-[#592330] to-[#2B1721]',
    accentText: 'Reflex',
  },
];

const TRENDING_IDS: CoupleGameId[] = [
  'would_you_rather',
  'sketch_guess',
  'emoji_charades',
  'tic_tac_toe',
  'how_well_know_me',
  'memory_match',
];

const TRENDING_TINTS: Record<string, string> = {
  Connection: 'bg-[#FFF3EE] text-[#FF4E1A]',
  Creative: 'bg-blue-50 text-blue-700',
  Strategy: 'bg-emerald-50 text-emerald-700',
  'Trivia & Words': 'bg-amber-50 text-amber-800',
  Reflex: 'bg-rose-50 text-rose-700',
};

export function LandingView({
  session,
  liveRooms,
  friendState,
  authFetch,
  onNavigate,
  onQuickSelectCoupleGame,
  onSearchSubmit,
  onOpenFriendChat,
  onOpenHowToPlay,
}: LandingViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [stats, setStats] = useState<PlayerCareerStats | null>(null);

  useEffect(() => {
    let active = true;
    authFetch('/api/stats')
      .then((res) => (res.ok ? readJsonOrThrow<{ stats: PlayerCareerStats }>(res) : null))
      .then((data) => {
        if (active && data?.stats) setStats(data.stats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authFetch]);

  const trendingGames = TRENDING_IDS.map((id) => COUPLE_GAMES_CATALOG.find((g) => g.id === id)).filter(
    (g): g is NonNullable<typeof g> => Boolean(g)
  );
  const onlineFriends = (friendState?.friends ?? []).filter((f) => f.online);
  const openRoomsCount = liveRooms.filter((r) => r.status === 'waiting' && r.playerCount < 2).length;

  function handleSearchForm(e: React.FormEvent) {
    e.preventDefault();
    onSearchSubmit(searchInput.trim());
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      {/* Mobile-First Search + Hero Title Row (inspired by ShortDistance reference) */}
      <section className="space-y-5">
        <form onSubmit={handleSearchForm} className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-1/2 left-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#FF4E1A] text-white">
              <Search className="h-4 w-4" />
            </span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search relationship & word games..."
              className="min-h-[48px] w-full rounded-full border border-slate-200 bg-white pr-4 pl-12 text-sm font-medium text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-[#FF4E1A] focus:outline-none"
            />
          </div>
          {searchInput.trim() && (
            <button
              type="submit"
              className="min-h-[48px] shrink-0 rounded-full bg-[#FF4E1A] px-5 text-sm font-bold text-white shadow-xs hover:bg-[#E63E0D]"
            >
              Find
            </button>
          )}
        </form>

        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              ShortDistance
              <span className="block font-medium text-slate-500 text-xl sm:text-2xl">
                Play closer together
              </span>
            </h1>
          </div>

          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FF6A3D] to-[#FF4E1A] text-white shadow-md shadow-[#FF4E1A]/20 sm:h-20 sm:w-20">
            <svg viewBox="0 0 36 36" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M18 4L30 11v14L18 32 6 25V11L18 4z" strokeLinejoin="round" />
              <path d="M18 18l12-7M18 18v14M18 18L6 11" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </section>

      {/* Featured Horizontal Carousel (Swipeable on Mobile, Grid on Desktop) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">Featured Duels</h2>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className="flex items-center gap-1 text-xs font-bold text-[#FF4E1A] hover:text-[#E63E0D]"
          >
            All 16 Games <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {SPOTLIGHT_CARDS.map((card) => (
            <div
              key={card.title}
              className={`relative flex min-h-[210px] w-[78vw] max-w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br ${card.gradient} p-5 text-white shadow-md sm:w-auto sm:max-w-none`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-white/80">
                <span className="text-amber-300">{card.accentText}</span>
                <span>{card.category}</span>
              </div>

              <div className="my-3">
                <h3 className="font-display text-2xl font-extrabold tracking-tight text-white">
                  {card.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-white/80">{card.subtitle}</p>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-white/75">2 Players · Live</span>
                <button
                  type="button"
                  aria-label={`Play ${card.title}`}
                  onClick={() =>
                    card.kind === 'word_battle'
                      ? onNavigate('create')
                      : card.gameId && onQuickSelectCoupleGame(card.gameId)
                  }
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF4E1A] text-white shadow-md transition-transform hover:bg-[#E63E0D] active:scale-95"
                >
                  <Play className="h-5 w-5 fill-current" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Trending Relationship Games */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-display text-lg font-extrabold text-slate-900">
            Trending <Flame className="h-5 w-5 fill-[#FF4E1A] text-[#FF4E1A]" />
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className="text-xs font-bold text-slate-500 hover:text-slate-900"
          >
            Find a Game →
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {trendingGames.map((g) => {
            const catStyle = TRENDING_TINTS[g.category] ?? 'bg-slate-100 text-slate-700';
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onQuickSelectCoupleGame(g.id)}
                className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all hover:border-[#FF4E1A]/50 hover:shadow-md active:scale-[0.98]"
              >
                <div>
                  <span className={`inline-block rounded-lg px-2 py-0.5 text-[10px] font-bold ${catStyle}`}>
                    {g.category}
                  </span>
                  <h3 className="mt-2.5 font-display text-sm font-extrabold text-slate-900 leading-snug">
                    {g.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{g.mechanicLabel}</p>
                </div>
                <div className="mt-3 flex items-center justify-between pt-2 text-[11px] font-bold text-[#FF4E1A]">
                  <span>{g.defaultRounds} rounds</span>
                  <span>Play →</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Friends Online + Live Rooms Quick Strip */}
      <section className="grid gap-4 md:grid-cols-2">
        {/* Friends & Chat Preview */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#FF4E1A]" />
              <h2 className="font-display text-base font-extrabold text-slate-900">Friends &amp; Live Activity</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('friends')}
              className="text-xs font-bold text-[#FF4E1A] hover:text-[#E63E0D]"
            >
              Open Friends →
            </button>
          </div>

          {onlineFriends.length > 0 ? (
            <div className="mt-4 space-y-2.5">
              {onlineFriends.slice(0, 3).map((f) => (
                <div
                  key={f.userId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-[#FAFAFB] p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={getAvatarImage(f.avatar)}
                      alt={f.displayName}
                      className="h-9 w-9 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{f.displayName}</p>
                      <p className="truncate text-xs font-medium text-emerald-600">
                        {f.activityStatus === 'playing' && f.currentGameTitle
                          ? `Playing ${f.currentGameTitle}`
                          : 'Online now'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenFriendChat(f.userId)}
                    className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#FFF3EE] px-3 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> Chat
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#FAFAFB] p-4">
              <div>
                <p className="text-sm font-bold text-slate-800">
                  {friendState?.friends.length
                    ? `${friendState.friends.length} friend${friendState.friends.length === 1 ? '' : 's'} added`
                    : 'Connect with your partner'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add via Friend Code, see what they&apos;re playing, and chat live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('friends')}
                className="min-h-[40px] shrink-0 rounded-xl bg-[#FF4E1A] px-4 text-xs font-bold text-white hover:bg-[#E63E0D]"
              >
                Friends
              </button>
            </div>
          )}
        </div>

        {/* Live Rooms & Profile Snapshot */}
        <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-emerald-600" />
              <h2 className="font-display text-base font-extrabold text-slate-900">Live Rooms &amp; Quick Tools</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-rooms')}
              className="text-xs font-bold text-[#FF4E1A] hover:text-[#E63E0D]"
            >
              Browse Rooms →
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('live-rooms')}
              className="flex flex-col justify-between rounded-2xl bg-[#FAFAFB] p-3.5 text-left transition-colors hover:bg-[#FFF3EE]"
            >
              <span className="font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                {openRoomsCount}
              </span>
              <span className="mt-1 font-semibold text-slate-600">Open Live Rooms</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stats')}
              className="flex flex-col justify-between rounded-2xl bg-[#FAFAFB] p-3.5 text-left transition-colors hover:bg-[#FFF3EE]"
            >
              <span className="font-mono text-xl font-extrabold text-[#FF4E1A] tabular-nums">
                {stats?.matchesWon ?? 0}
              </span>
              <span className="mt-1 font-semibold text-slate-600">
                {session?.displayName ? `${session.displayName}'s Wins` : 'Matches Won'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 font-semibold text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
            >
              <Swords className="h-3.5 w-3.5" /> New Word Battle
            </button>
            <button
              type="button"
              onClick={() => onNavigate('packs')}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 font-semibold text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
            >
              <Layers className="h-3.5 w-3.5" /> Word Packs
            </button>
            <button
              type="button"
              onClick={onOpenHowToPlay}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 font-semibold text-slate-700 hover:border-slate-300"
            >
              <Gamepad2 className="h-3.5 w-3.5" /> How to Play
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
