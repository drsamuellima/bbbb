import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarHeart,
  Feather,
  Flame,
  Gamepad2,
  Heart,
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
import { calculateDaysTogether, formatMetDateLabel } from './CoupleProfileCard';
import type { AppScreen } from './TopBar';

interface LandingViewProps {
  session: SessionState | null;
  liveRooms: LiveRoomListing[];
  friendState: FriendDashboardState | null;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onNavigate: (screen: AppScreen) => void;
  onQuickSelectCoupleGame: (gameId: CoupleGameId) => void;
  onOpenSoloStoryChain: () => void;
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
  image: string;
  gradient: string;
  accentText: string;
}> = [
  {
    kind: 'word_battle',
    title: 'Word Battle',
    subtitle: 'Secret word duel · 330+ clues & trivia checks',
    category: 'Word Duel',
    image: '/src/assets/images/spotlight_word_battle_1795805118902.jpg',
    gradient: 'from-slate-900 via-slate-800 to-[#3B1D14]',
    accentText: 'Flagship 2P Duel',
  },
  {
    kind: 'couple_game',
    gameId: 'sentence_chain',
    title: 'Sentence Chain',
    subtitle: 'Co-write a story one line at a time — Solo AI or 2P',
    category: 'Storytelling',
    image: '/src/assets/images/spotlight_sentence_chain_1795819899561.jpg',
    gradient: 'from-[#2A1F3D] via-[#3A274A] to-[#1D1B30]',
    accentText: 'New Mode',
  },
  {
    kind: 'couple_game',
    gameId: 'wavelength',
    title: 'Couple Wavelength',
    subtitle: 'Guide your partner on a live 0–100 spectrum dial',
    category: 'Mind Meld',
    image: '/src/assets/images/spotlight_wavelength_1795805119546.jpg',
    gradient: 'from-[#1F2437] via-[#2D3250] to-[#424769]',
    accentText: 'Top Pick',
  },
  {
    kind: 'couple_game',
    gameId: 'connect_four',
    title: 'Four-in-a-Row',
    subtitle: 'Tactical 7×6 gravity disc showdown together',
    category: 'Strategy',
    image: '/src/assets/images/spotlight_connect_four_1795805120061.jpg',
    gradient: 'from-[#1B2A4A] via-[#243B67] to-[#1D2D44]',
    accentText: 'Classic',
  },
  {
    kind: 'couple_game',
    gameId: 'heartbeat_sync',
    title: 'Heartbeat Sync',
    subtitle: 'Blind chrono pulse — lock within 0.25s together',
    category: 'Reflex',
    image: '/src/assets/images/spotlight_heartbeat_1795805119927.jpg',
    gradient: 'from-[#3D1C26] via-[#592330] to-[#2B1721]',
    accentText: 'Reflex',
  },
];

const TRENDING_IDS: CoupleGameId[] = [
  'sentence_chain',
  'would_you_rather',
  'sketch_guess',
  'emoji_charades',
  'tic_tac_toe',
  'memory_match',
];

const TRENDING_ACCENTS: Record<string, string> = {
  Connection: 'text-[#FF4E1A]',
  Creative: 'text-blue-600',
  Strategy: 'text-emerald-600',
  'Trivia & Words': 'text-amber-700',
  Reflex: 'text-rose-600',
};

export function LandingView({
  session,
  liveRooms,
  friendState,
  authFetch,
  onNavigate,
  onQuickSelectCoupleGame,
  onOpenSoloStoryChain,
  onSearchSubmit,
  onOpenFriendChat,
  onOpenHowToPlay,
}: LandingViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [stats, setStats] = useState<PlayerCareerStats | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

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
  const coupleProfile = friendState?.coupleProfile ?? null;

  function handleSearchForm(e: React.FormEvent) {
    e.preventDefault();
    onSearchSubmit(searchInput.trim());
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      {/* Mobile-First Search + Hero Title Row */}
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
              <span className="block text-xl font-medium text-slate-500 sm:text-2xl">
                Play closer together
              </span>
            </h1>
          </div>

          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FF6A3D] to-[#FF4E1A] text-white shadow-[0_10px_28px_rgba(255,78,26,0.28)] sm:h-20 sm:w-20">
            <svg viewBox="0 0 36 36" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M18 4L30 11v14L18 32 6 25V11L18 4z" strokeLinejoin="round" />
              <path d="M18 18l12-7M18 18v14M18 18L6 11" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </section>

      {/* Couple Profile Snapshot Banner (if linked) */}
      {coupleProfile && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200/80 bg-gradient-to-r from-[#FFF3EE] via-white to-rose-50/70 p-4 shadow-[0_6px_24px_rgba(255,78,26,0.08)] sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex -space-x-2">
              <img
                src={getAvatarImage(coupleProfile.partnerA.avatar)}
                alt={coupleProfile.partnerA.displayName}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-2xl border-2 border-white object-cover shadow-xs"
              />
              <img
                src={getAvatarImage(coupleProfile.partnerB.avatar)}
                alt={coupleProfile.partnerB.displayName}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-2xl border-2 border-white object-cover shadow-xs"
              />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#FF4E1A] uppercase">
                <Heart className="h-3 w-3 fill-current" /> Linked Couple · {calculateDaysTogether(coupleProfile.metDate)} Days Together
              </p>
              <p className="truncate font-display text-lg font-extrabold text-slate-900">
                {coupleProfile.coupleName}
              </p>
              <p className="text-xs text-slate-500">
                <CalendarHeart className="mr-1 inline h-3.5 w-3.5 text-rose-500" />
                Met {formatMetDateLabel(coupleProfile.metDate)} · {coupleProfile.matchesPlayedTogether} shared matches
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right tabular-nums">
              <p className="text-[11px] font-semibold text-slate-500">Couple Pool</p>
              <p className="font-mono text-2xl font-extrabold text-[#FF4E1A]">
                {coupleProfile.combinedPoints} pts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('friends')}
              className="min-h-[42px] rounded-2xl bg-[#FF4E1A] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#E63E0D]"
            >
              Chat &amp; Play
            </button>
          </div>
        </section>
      )}

      {/* Featured Horizontal Carousel with Bespoke Game Artwork */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">Featured Duels</h2>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className="flex items-center gap-1 text-xs font-bold text-[#FF4E1A] hover:text-[#E63E0D]"
          >
            All {COUPLE_GAMES_CATALOG.length + 1} Games <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-5">
          {SPOTLIGHT_CARDS.map((card) => {
            const imgBroken = Boolean(brokenImages[card.title]);
            return (
              <div
                key={card.title}
                onClick={() =>
                  card.kind === 'word_battle'
                    ? onNavigate('create')
                    : card.gameId && onQuickSelectCoupleGame(card.gameId)
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (card.kind === 'word_battle') onNavigate('create');
                    else if (card.gameId) onQuickSelectCoupleGame(card.gameId);
                  }
                }}
                className={`group relative flex min-h-[240px] w-[78vw] max-w-[310px] shrink-0 cursor-pointer snap-start flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br ${card.gradient} p-5 text-white shadow-[0_12px_28px_rgba(15,23,42,0.16)] transition-transform duration-150 hover:-translate-y-0.5 sm:w-auto sm:max-w-none`}
              >
                {!imgBroken && (
                  <img
                    src={card.image}
                    alt={`${card.title} artwork`}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImages((prev) => ({ ...prev, [card.title]: true }))}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/45 to-slate-950/30"
                  aria-hidden="true"
                />

                <div className="relative z-10 flex items-center justify-between text-xs font-bold text-white/90">
                  <span className="text-amber-300">{card.accentText}</span>
                  <span>{card.category}</span>
                </div>

                <div className="relative z-10 mt-auto pt-10">
                  <h3 className="font-display text-2xl font-extrabold tracking-tight text-white">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/85">{card.subtitle}</p>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-white/80">2 Players · Live</span>
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF4E1A] text-white shadow-md transition-transform group-hover:scale-105 group-active:scale-95">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trending Relationship Games (Zero-pill clean editorial cards) */}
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
            const accent = TRENDING_ACCENTS[g.category] ?? 'text-slate-600';
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onQuickSelectCoupleGame(g.id)}
                className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all hover:border-[#FF4E1A]/50 hover:shadow-md active:scale-[0.98]"
              >
                <div>
                  <span className={`block text-[11px] font-extrabold tracking-wide uppercase ${accent}`}>
                    {g.category}
                  </span>
                  <h3 className="mt-2 font-display text-sm leading-snug font-extrabold text-slate-900">
                    {g.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{g.mechanicLabel}</p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-bold text-[#FF4E1A]">
                  <span className="font-mono tabular-nums">
                    {g.defaultRounds}{g.id === 'sentence_chain' ? 'T' : 'R'}
                  </span>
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
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-sm font-bold text-slate-900">
                        <span className="truncate">{f.displayName}</span>
                        {f.isCouplePartner && <Heart className="h-3 w-3 shrink-0 fill-rose-500 text-rose-500" />}
                      </p>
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
                    className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[#FFF3EE] px-3 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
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
                  Share your Friend Link, invite to games in chat &amp; pool Couple Points.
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
              onClick={onOpenSoloStoryChain}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FF4E1A]/35 bg-[#FFF3EE] px-3 font-semibold text-[#FF4E1A] hover:bg-[#FFE6DC]"
            >
              <Feather className="h-3.5 w-3.5" /> AI Story Chain
            </button>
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
