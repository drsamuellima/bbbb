import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Play, Sparkles } from 'lucide-react';
import {
  COUPLE_GAMES_CATALOG,
  type CoupleDeckTheme,
  type CoupleGameId,
  type CoupleRoomConfig,
} from '../../shared/coupleGames';
import type { PartyLobbyState } from '../../shared/social';
import type { Difficulty, GameMode, RoomSettings } from '../../shared/types';
import { getAvatarImage } from '../utils/avatars';
import { GameCoverArt } from './GameCoverArt';

const WORD_BATTLE_CATEGORIES = [
  'Random',
  'Geography',
  'Countries',
  'Cities',
  'Food',
  'History',
  'Science',
  'Medicine',
  'Animals',
  'Objects',
  'Movies',
  'General Knowledge',
];

interface PartyLobbyViewProps {
  lobby: PartyLobbyState;
  currentUserId: string;
  onUpdateSelection: (patch: {
    selectedKind?: 'word_battle' | 'couple_game';
    selectedCoupleGameId?: CoupleGameId;
    wordBattleSettings?: Partial<RoomSettings>;
    coupleTotalRounds?: number;
    coupleConfig?: Partial<CoupleRoomConfig>;
  }) => Promise<void>;
  onLaunch: () => Promise<void>;
  onLeave: () => void;
}

export function PartyLobbyView({
  lobby,
  currentUserId,
  onUpdateSelection,
  onLaunch,
  onLeave,
}: PartyLobbyViewProps) {
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCoupleDef =
    COUPLE_GAMES_CATALOG.find((g) => g.id === lobby.selectedCoupleGameId) ?? COUPLE_GAMES_CATALOG[0];
  const wb = lobby.wordBattleSettings ?? {};

  async function handleLaunch() {
    setError(null);
    setLaunching(true);
    try {
      await onLaunch();
    } catch (err) {
      setError((err as Error).message);
      setLaunching(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onLeave}
          className="flex min-h-[40px] items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Leave Shared Lobby
        </button>

        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs">
          <span>Party Lobby</span>
          <span className="font-mono font-extrabold tracking-wider text-[#FF4E1A]">{lobby.lobbyCode}</span>
        </div>
      </div>

      {/* Seated Players Banner */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-wider text-emerald-600 uppercase">
              Both Friends Connected Live
            </p>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Choose What to Play Together
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Pick WORD BATTLE or any of the {COUPLE_GAMES_CATALOG.length} relationship &amp; story games — selections sync live for both of you before launching.
            </p>
          </div>
          {lobby.updatedByName && (
            <span className="text-xs text-slate-500">
              Last adjusted by <strong className="text-slate-800">{lobby.updatedByName}</strong>
            </span>
          )}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {lobby.players.map((p) => (
            <div
              key={p.userId}
              className={`flex items-center justify-between rounded-2xl border p-3.5 ${
                p.userId === currentUserId
                  ? 'border-[#FF4E1A]/40 bg-[#FFF3EE]'
                  : 'border-slate-200 bg-[#FAFAFB]'
              }`}
            >
              <div className="flex items-center gap-3">
                <img
                  src={getAvatarImage(p.avatar)}
                  alt={p.displayName}
                  className="h-11 w-11 rounded-2xl border border-slate-200 object-cover"
                />
                <div>
                  <p className="font-extrabold text-slate-900">
                    {p.displayName} {p.userId === currentUserId ? '(You)' : ''}
                  </p>
                  <p className="text-xs text-slate-500">{p.locationLabel}</p>
                </div>
              </div>
              <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                <CheckCircle2 className="h-4 w-4" /> Ready
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Mode Switcher: WORD BATTLE vs 15 Couple Games */}
      <section className="mt-5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void onUpdateSelection({ selectedKind: 'word_battle' })}
            className={`flex items-center gap-3.5 rounded-2xl border-2 p-3 text-left transition-colors ${
              lobby.selectedKind === 'word_battle'
                ? 'border-[#FF4E1A] bg-[#FFF3EE] text-slate-900'
                : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
            }`}
          >
            <GameCoverArt gameId="word_battle" alt="Word Battle" className="h-14 w-20 shrink-0 rounded-xl" />
            <div>
              <p className="font-display text-base font-extrabold text-slate-900">WORD BATTLE</p>
              <p className="text-xs text-slate-500">Real-time competitive word deduction</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void onUpdateSelection({ selectedKind: 'couple_game' })}
            className={`flex items-center gap-3.5 rounded-2xl border-2 p-3 text-left transition-colors ${
              lobby.selectedKind === 'couple_game'
                ? 'border-[#FF4E1A] bg-[#FFF3EE] text-slate-900'
                : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
            }`}
          >
            <GameCoverArt
              gameId={selectedCoupleDef.id}
              alt={selectedCoupleDef.title}
              className="h-14 w-20 shrink-0 rounded-xl"
            />
            <div>
              <p className="font-display text-base font-extrabold text-slate-900">
                {COUPLE_GAMES_CATALOG.length} Couple &amp; Arcade Games
              </p>
              <p className="text-xs text-slate-500">Crossy Hop, Mini Golf, Sentence Chain, Wavelength &amp; more</p>
            </div>
          </button>
        </div>

        {/* Game Configuration Panel */}
        {lobby.selectedKind === 'word_battle' ? (
          <div className="mt-6 space-y-5 border-t border-slate-100 pt-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Category</label>
                <select
                  value={wb.category ?? 'Random'}
                  onChange={(e) =>
                    void onUpdateSelection({
                      wordBattleSettings: {
                        category: e.target.value,
                        categoryLabel: e.target.value,
                      },
                    })
                  }
                  className="min-h-[42px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                >
                  {WORD_BATTLE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Difficulty</label>
                <select
                  value={wb.difficulty ?? 'mixed'}
                  onChange={(e) =>
                    void onUpdateSelection({
                      wordBattleSettings: { difficulty: e.target.value as Difficulty },
                    })
                  }
                  className="min-h-[42px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2 text-sm font-medium text-slate-900 capitalize focus:border-[#FF4E1A] focus:outline-none"
                >
                  <option value="easy">Easy</option>
                  <option value="mixed">Mixed</option>
                  <option value="hard">Hard</option>
                  <option value="expert">Expert</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Game Mode</label>
                <select
                  value={wb.gameMode ?? 'competitive'}
                  onChange={(e) =>
                    void onUpdateSelection({
                      wordBattleSettings: { gameMode: e.target.value as GameMode },
                    })
                  }
                  className="min-h-[42px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2 text-sm font-medium text-slate-900 capitalize focus:border-[#FF4E1A] focus:outline-none"
                >
                  <option value="competitive">Competitive</option>
                  <option value="cooperative">Cooperative</option>
                  <option value="sudden_death">Sudden Death</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Rounds</label>
                <select
                  value={wb.totalRounds === null ? 'unlimited' : String(wb.totalRounds ?? 5)}
                  onChange={(e) =>
                    void onUpdateSelection({
                      wordBattleSettings: {
                        totalRounds: e.target.value === 'unlimited' ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[42px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                >
                  <option value="5">5 Rounds</option>
                  <option value="10">10 Rounds</option>
                  <option value="unlimited">Unlimited</option>
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-5 border-t border-slate-100 pt-6">
            <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {COUPLE_GAMES_CATALOG.map((g) => {
                const selected = g.id === lobby.selectedCoupleGameId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      void onUpdateSelection({
                        selectedCoupleGameId: g.id,
                        coupleTotalRounds: g.defaultRounds,
                      })
                    }
                    className={`overflow-hidden rounded-2xl border-2 text-left transition-all ${
                      selected
                        ? 'border-[#FF4E1A] bg-[#FFF3EE] text-slate-900 shadow-xs'
                        : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <GameCoverArt gameId={g.id} alt={g.title} className="aspect-[16/9] w-full" />
                    <div className="px-3 py-2">
                      <span className={`block text-[10px] font-bold ${selected ? 'text-[#FF4E1A]' : 'text-slate-400'}`}>
                        {String(g.number).padStart(2, '0')}. {g.category}
                      </span>
                      <span className="mt-0.5 block truncate font-display text-xs font-extrabold">{g.title}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
              <div className="flex max-w-lg items-center gap-3.5">
                <GameCoverArt
                  gameId={selectedCoupleDef.id}
                  alt={selectedCoupleDef.title}
                  className="hidden h-16 w-24 shrink-0 rounded-xl sm:block"
                />
                <div>
                  <p className="font-display text-sm font-extrabold text-slate-900">{selectedCoupleDef.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{selectedCoupleDef.howToPlay}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500">
                    {selectedCoupleDef.id === 'sentence_chain' ? 'Turns' : 'Rounds'}
                  </label>
                  <select
                    value={lobby.coupleTotalRounds}
                    onChange={(e) =>
                      void onUpdateSelection({ coupleTotalRounds: Number(e.target.value) })
                    }
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900"
                  >
                    {selectedCoupleDef.roundOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt} {selectedCoupleDef.id === 'sentence_chain' ? 'turns' : 'rounds'}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCoupleDef.supportsThemes && (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">Deck Theme</label>
                    <select
                      value={lobby.coupleConfig.deckTheme ?? 'mixed'}
                      onChange={(e) =>
                        void onUpdateSelection({
                          coupleConfig: { deckTheme: e.target.value as CoupleDeckTheme },
                        })
                      }
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 capitalize"
                    >
                      <option value="mixed">Mixed</option>
                      <option value="playful">Playful</option>
                      <option value="deep">Deep</option>
                      <option value="travel">Travel</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Sparkles className="h-4 w-4 text-[#FF4E1A]" />
            <span>
              Launching{' '}
              <strong className="text-slate-900">
                {lobby.selectedKind === 'word_battle' ? 'WORD BATTLE' : selectedCoupleDef.title}
              </strong>{' '}
              loads both players straight into Round 1.
            </span>
          </div>

          <button
            type="button"
            disabled={launching}
            onClick={handleLaunch}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-3 text-base font-bold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:opacity-60 sm:w-auto"
          >
            <Play className="h-4 w-4 fill-current" />
            {launching ? 'Launching Match...' : 'Launch Match Together'}
          </button>
        </div>
      </section>
    </main>
  );
}
