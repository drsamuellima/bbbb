import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, BarChart3, Heart, Layers, Play, Users } from 'lucide-react';
import { COUPLE_GAMES_CATALOG } from '../../shared/coupleGames';
import type { MatchHistoryItem, PlayerCareerStats } from '../../shared/types';
import { EMBLEM_IMAGE_SRC } from '../utils/avatars';
import { apiUrl, readJsonOrThrow } from '../utils/http';
import type { AppScreen } from './TopBar';
import type { BackendCapabilities } from '../lib/supabaseStatus';

interface LandingViewProps {
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onNavigate: (screen: AppScreen) => void;
  onOpenHowToPlay: () => void;
}

export function LandingView({ authFetch, onNavigate, onOpenHowToPlay }: LandingViewProps) {
  const [stats, setStats] = useState<PlayerCareerStats | null>(null);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryItem[]>([]);
  const [capabilities, setCapabilities] = useState<BackendCapabilities | null>(null);
  const [emblemErr, setEmblemErr] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [statsRes, healthRes] = await Promise.all([
          authFetch('/api/stats'),
          fetch(apiUrl('/api/health')),
        ]);
        if (statsRes.ok && active) {
          const data = await readJsonOrThrow<{
            stats: PlayerCareerStats;
            history?: MatchHistoryItem[];
            recentGlobal?: MatchHistoryItem[];
          }>(statsRes);
          setStats(data.stats);
          setRecentMatches(data.history?.length ? data.history.slice(0, 3) : (data.recentGlobal ?? []).slice(0, 3));
        }
        if (healthRes.ok && active) {
          setCapabilities(await readJsonOrThrow<BackendCapabilities>(healthRes));
        }
      } catch {
        // Ignore transient fetch errors on landing
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [authFetch]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      {/* Hero Split */}
      <section className="grid items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-center lg:col-span-7">
          <p className="text-sm font-medium text-violet-300">
            Two-Player Remote Duel · Real-Time Turns · {capabilities?.curatedWordCount ?? 330}+ Curated Words
          </p>
          <h1 className="mt-3 max-w-2xl font-display text-4xl font-extrabold tracking-tight text-white [text-wrap:balance] sm:text-5xl">
            Outsmart your rival with fewer hints.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
            Create a private room, send an invitation link anywhere in the world, and race to uncover the secret word
            using progressive clues, verified trivia checks, and sharp deduction.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-base font-semibold text-white shadow-lg shadow-violet-950/50 transition-transform hover:brightness-110 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              Create a Game
            </button>

            <button
              type="button"
              onClick={() => onNavigate('couple-games')}
              className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl border border-violet-500/50 bg-violet-600/15 px-5 py-3 text-base font-semibold text-violet-100 transition-colors hover:bg-violet-600/25"
            >
              <Heart className="h-4 w-4 text-rose-400" />
              15 Couple Games
            </button>

            <button
              type="button"
              onClick={() => onNavigate('join')}
              className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl border border-slate-700 bg-[#101831] px-6 py-3 text-base font-semibold text-white transition-colors hover:border-violet-500/60 hover:bg-[#162040]"
            >
              <Users className="h-4 w-4 text-blue-400" />
              Join a Game
            </button>

            <button
              type="button"
              onClick={onOpenHowToPlay}
              className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-medium text-slate-300 transition-colors hover:text-white"
            >
              <BookOpen className="h-4 w-4" />
              How to Play
            </button>
          </div>
        </div>

        {/* Hero Visual Crest Card */}
        <div className="lg:col-span-5">
          <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <div className="flex items-center gap-4">
              {!emblemErr ? (
                <img
                  src={EMBLEM_IMAGE_SRC}
                  alt="WORD BATTLE Shield Emblem"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemErr(true)}
                  className="h-20 w-20 shrink-0 rounded-2xl border border-slate-700/60 object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 font-display text-2xl font-bold text-white">
                  WB
                </div>
              )}
              <div>
                <h2 className="font-display text-xl font-bold text-white">Sample Match Board</h2>
                <p className="mt-1 text-sm text-slate-400">Geography · Hint 2 of 5</p>
              </div>
            </div>

            <div className="my-6 space-y-4 border-y border-slate-800/80 py-5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-200">Elena · Malta 🇲🇹</span>
                <span className="font-mono font-semibold text-violet-300 tabular-nums">11 pts</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-200">Marcus · London 🇬🇧</span>
                <span className="font-mono font-semibold text-blue-300 tabular-nums">9 pts</span>
              </div>
              <div className="pt-2">
                <div className="flex gap-2">
                  {['?', '?', '?', '?'].map((ch, idx) => (
                    <span
                      key={idx}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-[#070B19] font-mono text-lg font-bold text-slate-200"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-sm text-slate-300">
                  &ldquo;I am located in Southern Europe and famous for the Colosseum.&rdquo;
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>5 pts available before Hint 3</span>
              <span className="text-violet-300">Real-time WebSocket sync</span>
            </div>
          </div>
        </div>
      </section>

      {/* Secondary Row: Stats, Previous Games, Custom Packs */}
      <section className="mt-10 grid gap-6 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Your Career Record</h2>
              <BarChart3 className="h-5 w-5 text-violet-400" />
            </div>
            {stats ? (
              <dl className="mt-5 grid grid-cols-2 gap-4 tabular-nums">
                <div>
                  <dt className="text-xs text-slate-400">Matches Won</dt>
                  <dd className="mt-1 font-mono text-2xl font-bold text-white">{stats.matchesWon}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Total Points</dt>
                  <dd className="mt-1 font-mono text-2xl font-bold text-violet-300">{stats.totalPoints}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Accuracy</dt>
                  <dd className="mt-1 font-mono text-lg font-semibold text-slate-200">{stats.accuracyPct}%</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Avg Hints</dt>
                  <dd className="mt-1 font-mono text-lg font-semibold text-slate-200">{stats.avgHintsUsed || '—'}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-4 text-sm text-slate-400">Play your first match to build career statistics.</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className="mt-6 flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-violet-300 hover:text-violet-200"
          >
            View full statistics <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Recent Matches</h2>
              <Users className="h-5 w-5 text-blue-400" />
            </div>
            {recentMatches.length > 0 ? (
              <ul className="mt-4 divide-y divide-slate-800/80">
                {recentMatches.map((m) => (
                  <li key={m.id} className="py-2.5 text-sm">
                    <div className="flex items-center justify-between font-medium text-white">
                      <span className="truncate">{m.players.map((p) => p.displayName).join(' vs ')}</span>
                      <span className="ml-2 shrink-0 font-mono text-xs text-slate-400 tabular-nums">
                        {m.players.map((p) => p.score).join('–')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {m.categoryLabel} · {m.roundsPlayed} rounds · {m.isTie ? 'Draw' : `Winner: ${m.winnerName}`}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-400">
                No completed rooms yet. Challenge a friend to put your first match on the board.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className="mt-6 flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-blue-300 hover:text-blue-200"
          >
            Browse match archive <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Custom Word Packs</h2>
              <Layers className="h-5 w-5 text-violet-400" />
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Build themed word packs with custom hints, aliases, and explanations for inside jokes, classroom trivia, or
              specialty subjects—alongside 11 built-in categories.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('packs')}
            className="mt-6 flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-violet-300 hover:text-violet-200"
          >
            Create or manage packs <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 15 Online Couple Games Preview */}
      <section className="mt-10 rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <p className="text-xs font-medium text-rose-300">Live Two-Player Arcade</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">15 Online Couple Games</h2>
            <p className="mt-1 text-sm text-slate-400">
              Connection prompts, shared canvas sketching, Wavelength, Connect Four, Memory Match, and blind timing duels.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('couple-games')}
            className="flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:brightness-110"
          >
            Browse All 15 Games <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {COUPLE_GAMES_CATALOG.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onNavigate('couple-games')}
              className="rounded-xl border border-slate-800 bg-[#0A1022] px-3.5 py-3 text-left transition-colors hover:border-violet-500/50"
            >
              <span className="block text-xs text-slate-500">{String(g.number).padStart(2, '0')}. {g.category}</span>
              <span className="mt-1 block truncate font-display text-sm font-semibold text-white">{g.title}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Honest Backend Architecture Note */}
      {capabilities && (
        <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-3">
          <span>
            Live Engine: Express + WebSocket + SQLite ({capabilities.curatedWordCount} verified words)
            {capabilities.geminiEnabled ? ' · Gemini Yes/No Referee active' : ''}
          </span>
          <span>
            {capabilities.supabaseConfigured
              ? 'External Supabase keys detected'
              : 'Optional external Supabase env vars unset (using built-in real-time multiplayer server)'}
          </span>
        </footer>
      )}
    </main>
  );
}
