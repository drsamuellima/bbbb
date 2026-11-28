import { useState } from 'react';
import { getAvatarImage } from '../utils/avatars';
import type { SessionState } from '../hooks/useGameSocket';

export type AppScreen =
  | 'landing'
  | 'couple-games'
  | 'friends'
  | 'live-rooms'
  | 'stats'
  | 'create'
  | 'join'
  | 'room'
  | 'packs'
  | 'party-lobby'
  | 'story-chain';

interface TopBarProps {
  activeScreen: AppScreen;
  session: SessionState | null;
  hasActiveRoom: boolean;
  hasPartyLobby: boolean;
  friendBadgeCount: number;
  liveRoomCount: number;
  onNavigate: (screen: AppScreen) => void;
  onOpenHowToPlay: () => void;
}

export function TopBar({
  activeScreen,
  session,
  hasActiveRoom,
  hasPartyLobby,
  friendBadgeCount,
  liveRoomCount,
  onNavigate,
  onOpenHowToPlay,
}: TopBarProps) {
  const [avatarErr, setAvatarErr] = useState(false);
  const avatarSrc = getAvatarImage(session?.avatar ?? 'cartographer');
  const initial = (session?.displayName?.trim()[0] || 'P').toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        {/* Zone 1: ShortDistance Brand Mark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4E1A] sm:gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF4E1A] text-white shadow-xs">
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" strokeLinejoin="round" />
              <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-lg">
            ShortDistance
          </span>
        </button>

        {/* Zone 2: Desktop Single-Line Navigation */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-500">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
              activeScreen === 'landing' ? 'text-[#FF4E1A]' : ''
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
              activeScreen === 'couple-games' || activeScreen === 'create' || activeScreen === 'story-chain' ? 'text-[#FF4E1A]' : ''
            }`}
          >
            Find Game
          </button>
          <button
            type="button"
            onClick={() => onNavigate('friends')}
            className={`relative flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
              activeScreen === 'friends' ? 'text-[#FF4E1A]' : ''
            }`}
          >
            Friends &amp; Chat
            {friendBadgeCount > 0 && (
              <span className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#FF4E1A] px-1 text-[10px] font-bold text-white">
                {friendBadgeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('live-rooms')}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
              activeScreen === 'live-rooms' || activeScreen === 'join' ? 'text-[#FF4E1A]' : ''
            }`}
          >
            Live Rooms
            {liveRoomCount > 0 && (
              <span className="font-mono text-xs font-bold text-emerald-600 tabular-nums">
                ({liveRoomCount})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
              activeScreen === 'stats' ? 'text-[#FF4E1A]' : ''
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={onOpenHowToPlay}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
          >
            Rules
          </button>
        </nav>

        {/* Zone 3: Primary Action or Profile Avatar */}
        <div className="flex shrink-0 items-center gap-2">
          {hasActiveRoom ? (
            <button
              type="button"
              onClick={() => onNavigate('room')}
              className="min-h-[38px] whitespace-nowrap shrink-0 rounded-xl bg-[#FF4E1A] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#E63E0D] sm:px-4 sm:text-sm"
            >
              Return to Match
            </button>
          ) : hasPartyLobby ? (
            <button
              type="button"
              onClick={() => onNavigate('party-lobby')}
              className="min-h-[38px] whitespace-nowrap shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 sm:px-4 sm:text-sm"
            >
              Shared Lobby
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('stats')}
              aria-label="Open Profile"
              className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#FAFAFB] p-0.5 pr-2.5 transition-colors hover:border-[#FF4E1A]/50 sm:gap-2"
            >
              {!avatarErr ? (
                <img
                  src={avatarSrc}
                  alt={session?.displayName ?? 'Player'}
                  onError={() => setAvatarErr(true)}
                  className="h-8 w-8 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF3EE] text-xs font-bold text-[#FF4E1A]">
                  {initial}
                </span>
              )}
              <span className="max-w-[78px] truncate text-xs font-bold text-slate-800 sm:max-w-[110px]">
                {session?.displayName ?? 'Profile'}
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
