import { useEffect, useState } from 'react';
import { LogIn, Radio, RefreshCw, Users } from 'lucide-react';
import { COUPLE_GAMES_CATALOG } from '../../shared/coupleGames';
import type { LiveRoomListing } from '../../shared/social';
import { getAvatarImage } from '../utils/avatars';
import { GameCoverArt, type AnyGameId } from './GameCoverArt';

interface LiveRoomsSectionProps {
  rooms: LiveRoomListing[];
  onRefresh: () => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  compact?: boolean;
}

export function LiveRoomsSection({ rooms, onRefresh, onJoinRoom, compact = false }: LiveRoomsSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [joiningCode, setJoiningCode] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 4500);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleJoin(roomCode: string) {
    const clean = roomCode.trim().toUpperCase();
    if (!clean) return;
    setError(null);
    setJoiningCode(clean);
    try {
      await onJoinRoom(clean);
    } catch (err) {
      setError((err as Error).message);
      setJoiningCode(null);
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (manualCode.trim().length < 4) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    await handleJoin(manualCode);
  }

  const displayedRooms = compact ? rooms.slice(0, 6) : rooms;

  return (
    <main className={compact ? '' : 'mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8'}>
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <Radio className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">Live Rooms</h1>
              <p className="text-xs text-slate-500">
                Open lobbies waiting for a partner and active head-to-head matches.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex min-h-[38px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-[#FF4E1A] hover:text-[#FF4E1A] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {!compact && (
          <form
            onSubmit={handleManualSubmit}
            className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-100 bg-[#FAFAFB] p-3"
          >
            <input
              type="text"
              maxLength={8}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Have a room code? e.g. X7K9P2"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm font-bold tracking-wider text-slate-900 uppercase placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#FF4E1A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={joiningCode !== null || manualCode.trim().length < 4}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FF4E1A] px-4 py-2 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              {joiningCode && joiningCode === manualCode.trim().toUpperCase() ? 'Joining...' : 'Join by Code'}
            </button>
          </form>
        )}

        {error && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {displayedRooms.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-[#FAFAFB] px-5 py-9 text-center">
            <Users className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-bold text-slate-700">No live rooms open right now.</p>
            <p className="mt-1 text-xs text-slate-500">
              Start a WORD BATTLE room or any of the {COUPLE_GAMES_CATALOG.length} relationship, arcade &amp; story games from Find Game to appear here live.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {displayedRooms.map((item) => {
              const isOpen = item.status === 'waiting' && item.playerCount < 2;
              const coverId: AnyGameId =
                item.kind === 'word_battle'
                  ? 'word_battle'
                  : COUPLE_GAMES_CATALOG.find((g) => g.title === item.title)?.id ?? 'would_you_rather';
              return (
                <div
                  key={`${item.kind}-${item.roomCode}`}
                  className="flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/80 bg-[#FAFAFB] transition-colors hover:border-[#FF4E1A]/40"
                >
                  <div>
                    <div className="relative h-24 w-full">
                      <GameCoverArt gameId={coverId} alt={item.title} className="h-full w-full" />
                      <div
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent"
                        aria-hidden="true"
                      />
                      <span className="absolute top-2.5 right-3 rounded-lg bg-slate-950/65 px-2 py-0.5 font-mono text-[11px] font-extrabold tracking-wider text-white backdrop-blur-xs">
                        {item.roomCode}
                      </span>
                      <p className="absolute inset-x-3 bottom-2 truncate font-display text-sm font-extrabold text-white">
                        {item.title}
                      </p>
                    </div>

                    <div className="p-4 pb-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={getAvatarImage(item.hostAvatar)}
                          alt={item.hostName}
                          className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{item.hostName}</p>
                          <p className="truncate text-xs text-slate-500">{item.hostLocation}</p>
                        </div>
                      </div>
                      <p className="mt-2 truncate text-xs text-slate-500 capitalize">{item.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 px-4 py-3">
                    <span
                      className={`text-xs font-bold ${
                        isOpen ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {isOpen ? '1/2 · Open Seat' : `${item.playerCount}/2 · In Match`}
                    </span>

                    {isOpen ? (
                      <button
                        type="button"
                        disabled={joiningCode === item.roomCode}
                        onClick={() => handleJoin(item.roomCode)}
                        className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FF4E1A] px-3.5 py-1.5 text-xs font-bold text-white transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:opacity-60"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        {joiningCode === item.roomCode ? 'Joining...' : 'Join'}
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-slate-400">Full</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
