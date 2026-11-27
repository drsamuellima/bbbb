import { useState } from 'react';
import { EMBLEM_IMAGE_SRC } from '../utils/avatars';

export type AppScreen =
  | 'landing'
  | 'couple-games'
  | 'create'
  | 'join'
  | 'room'
  | 'stats'
  | 'packs';

interface TopBarProps {
  activeScreen: AppScreen;
  hasActiveRoom: boolean;
  onNavigate: (screen: AppScreen) => void;
  onOpenHowToPlay: () => void;
}

export function TopBar({ activeScreen, hasActiveRoom, onNavigate, onOpenHowToPlay }: TopBarProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B19]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Brand Mark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400"
        >
          {!logoFailed ? (
            <img
              src={EMBLEM_IMAGE_SRC}
              alt="WORD BATTLE crest"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="h-8 w-8 rounded-lg border border-slate-700/60 object-cover"
            />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 font-display text-sm font-bold text-white">
              WB
            </span>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            WORD BATTLE
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              activeScreen === 'landing' ? 'text-white underline decoration-violet-400 underline-offset-8' : ''
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              activeScreen === 'couple-games' ? 'text-white underline decoration-violet-400 underline-offset-8' : ''
            }`}
          >
            15 Couple Games
          </button>
          <button
            type="button"
            onClick={onOpenHowToPlay}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
          >
            How to Play
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              activeScreen === 'stats' ? 'text-white underline decoration-violet-400 underline-offset-8' : ''
            }`}
          >
            Statistics
          </button>
          <button
            type="button"
            onClick={() => onNavigate('packs')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              activeScreen === 'packs' ? 'text-white underline decoration-violet-400 underline-offset-8' : ''
            }`}
          >
            Word Packs
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          {hasActiveRoom ? (
            <button
              type="button"
              onClick={() => onNavigate('room')}
              className="min-h-[40px] whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98]"
            >
              Return to Match
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="min-h-[40px] whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98]"
            >
              Create Game
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
