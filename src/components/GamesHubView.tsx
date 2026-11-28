import { useState } from 'react';
import {
  Box,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Grid3X3,
  Heart,
  Layers,
  MessageSquareHeart,
  Palette,
  Play,
  Puzzle,
  Radio,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { GAME_CATALOG } from '../../shared/gameCatalog';
import type { GameCatalogItem, GameCategory } from '../../shared/shortDistanceTypes';

interface GamesHubViewProps {
  onLaunchGame: (game: GameCatalogItem) => void;
  onJoinRoomCode: (code: string) => Promise<void>;
  onOpenRadio: () => void;
}

const CATEGORY_FILTERS: Array<{ id: 'all' | GameCategory; label: string }> = [
  { id: 'all', label: 'All Games' },
  { id: '3d-arcade', label: '3D Arcade' },
  { id: 'word-trivia', label: 'Word & Trivia' },
  { id: 'connection', label: 'Connection' },
  { id: 'board-party', label: 'Board & Draw' },
];

export function GameIcon({ gameId, className = 'w-5 h-5' }: { gameId: string; className?: string }) {
  switch (gameId) {
    case 'mini_golf':
      return <Target className={className} />;
    case 'crossy_hop':
      return <Zap className={className} />;
    case 'tower_stack':
      return <Layers className={className} />;
    case 'cup_pong':
      return <Flame className={className} />;
    case 'dice_duel':
      return <Box className={className} />;
    case 'word_battle':
      return <Crown className={className} />;
    case 'wavelength':
      return <Compass className={className} />;
    case 'connect_four':
    case 'tic_tac_toe':
      return <Grid3X3 className={className} />;
    case 'sketch_guess':
      return <Palette className={className} />;
    case 'memory_match':
      return <Puzzle className={className} />;
    case 'heartbeat_sync':
      return <Heart className={className} />;
    case 'would_you_rather':
    case 'this_or_that':
    case 'how_well_know_me':
      return <MessageSquareHeart className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export function GamesHubView({ onLaunchGame, onJoinRoomCode, onOpenRadio }: GamesHubViewProps) {
  const [filter, setFilter] = useState<'all' | GameCategory>('all');
  const [roomInput, setRoomInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const filtered =
    filter === 'all' ? GAME_CATALOG : GAME_CATALOG.filter((g) => g.category === filter);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomInput.trim()) return;
    setJoinError(null);
    setJoining(true);
    try {
      await onJoinRoomCode(roomInput.trim().toUpperCase());
      setRoomInput('');
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Room not found.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Spotlight Banner + Join Room */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 relative overflow-hidden rounded-3xl bg-[#121316] text-white p-5 sm:p-7 border border-[#23252C] shadow-lg flex flex-col justify-between min-h-[210px]">
          <img
            src="/src/assets/images/game_mini_golf_1795883694882.jpg"
            alt="Mini Golf 3D"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#121316] via-[#121316]/85 to-transparent" />

          <div className="relative z-10 max-w-lg">
            <div className="flex items-center gap-2 text-[#FF441F] font-mono text-xs font-bold uppercase tracking-wider mb-2">
              <Trophy className="w-4 h-4" />
              3D Arcade · Word Battle · Live Radio
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Play together across any distance
            </h2>
            <p className="text-xs sm:text-sm text-[#D1D5DB] mt-2 leading-relaxed">
              Challenge friends to 3D Mini-Golf, Crossy Hop, Word Battle, or keep your Walkie-Talkie Radio tuned in while you play.
            </p>
          </div>

          <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onLaunchGame(GAME_CATALOG[0])}
              className="min-h-[46px] px-5 rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-sm flex items-center gap-2 shadow-lg shadow-[#FF441F]/25 transition-all"
            >
              <Play className="w-4 h-4 fill-current" />
              Play Mini Golf 3D
            </button>
            <button
              type="button"
              onClick={onOpenRadio}
              className="min-h-[46px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 text-white font-display font-bold text-sm flex items-center gap-2 border border-white/20 transition-all"
            >
              <Radio className="w-4 h-4 text-[#10B981]" />
              Open Walkie Radio
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-3xl p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#121316]">
              <Gamepad2 className="w-5 h-5 text-[#FF441F]" />
              <h3 className="font-display font-bold text-base">Join Room by Code</h3>
            </div>
            <p className="text-xs text-[#64666E] mt-1">
              Got a 6-character room code from a friend? Enter it to jump straight into their match.
            </p>
          </div>

          <form onSubmit={handleJoin} className="mt-4 space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                maxLength={8}
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] font-mono text-sm font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
              />
              <button
                type="submit"
                disabled={joining}
                className="min-h-[44px] px-4 rounded-xl bg-[#121316] hover:bg-[#23252C] text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {joining ? '...' : 'Join'}
              </button>
            </div>
            {joinError && <p className="text-xs font-medium text-[#DC2626]">{joinError}</p>}
          </form>
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setFilter(cat.id)}
            className={`min-h-[44px] px-4 rounded-2xl font-display font-bold text-xs sm:text-sm whitespace-nowrap transition-all border ${
              filter === cat.id
                ? 'bg-[#121316] text-white border-[#121316]'
                : 'bg-white text-[#121316] border-[#E5E3DC] hover:bg-[#ECEAE2]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Games Grid with Real Pictures + Distinct Icons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((game) => (
          <button
            key={game.id}
            type="button"
            onClick={() => onLaunchGame(game)}
            className="group text-left bg-white border border-[#E5E3DC] hover:border-[#121316] rounded-3xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col"
          >
            <div className="relative h-36 sm:h-40 w-full overflow-hidden bg-[#121316]">
              <img
                src={game.coverImage}
                alt={game.title}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

              <div
                className="absolute top-3 left-3 w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-md"
                style={{ backgroundColor: game.accentColor }}
              >
                <GameIcon gameId={game.id} className="w-5 h-5" />
              </div>

              <span className="absolute top-3 right-3 font-mono text-[11px] font-bold uppercase tracking-wider text-white bg-black/55 px-2.5 py-1 rounded-xl">
                {game.is3D ? '3D LIVE' : `${game.defaultRounds} RDS`}
              </span>

              <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                <h3 className="font-display font-extrabold text-lg text-white leading-tight">
                  {game.title}
                </h3>
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-3 flex-1 w-full">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#121316] truncate">{game.subtitle}</p>
                <p className="text-[11px] text-[#64666E] mt-0.5 font-mono">{game.playersLabel}</p>
              </div>
              <span className="w-10 h-10 rounded-2xl bg-[#F6F5F1] group-hover:bg-[#FF441F] group-hover:text-white text-[#121316] flex items-center justify-center shrink-0 transition-colors">
                <Play className="w-4 h-4 fill-current" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
