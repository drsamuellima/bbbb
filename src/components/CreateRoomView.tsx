import { useEffect, useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import type { CustomWordPack, Difficulty, GameMode, PlayerProfile, RoomSettings } from '../../shared/types';
import { ProfileCustomizer } from './ProfileCustomizer';
import { GameCoverArt } from './GameCoverArt';
import { apiUrl, readJsonOrThrow } from '../utils/http';
import type { SessionState } from '../hooks/useGameSocket';

interface CreateRoomViewProps {
  session: SessionState | null;
  onBack: () => void;
  onCreate: (profile: Partial<PlayerProfile>, settings: Partial<RoomSettings>) => Promise<void>;
}

const DEFAULT_CATEGORIES = [
  'Random',
  'Geography',
  'Food',
  'Countries',
  'Cities',
  'History',
  'Science',
  'Medicine',
  'Animals',
  'Objects',
  'Movies',
  'General Knowledge',
];

export function CreateRoomView({ session, onBack, onCreate }: CreateRoomViewProps) {
  const [displayName, setDisplayName] = useState(session?.displayName ?? 'Player 1');
  const [avatar, setAvatar] = useState(session?.avatar ?? 'cartographer');
  const [locationLabel, setLocationLabel] = useState(session?.locationLabel ?? 'Malta 🇲🇹');

  const [difficulty, setDifficulty] = useState<Difficulty>('mixed');
  const [maxHints, setMaxHints] = useState<number>(5);
  const [gameMode, setGameMode] = useState<GameMode>('competitive');
  const [category, setCategory] = useState<string>('Random');
  const [totalRounds, setTotalRounds] = useState<number | null>(5);
  const [turnTimerSeconds, setTurnTimerSeconds] = useState<number | null>(null);
  const [difficultyProgression, setDifficultyProgression] = useState<boolean>(false);

  const [packs, setPacks] = useState<CustomWordPack[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) {
      setDisplayName(session.displayName);
      setAvatar(session.avatar);
      setLocationLabel(session.locationLabel);
    }
  }, [session]);

  useEffect(() => {
    fetch(apiUrl('/api/packs'))
      .then((r) => readJsonOrThrow<{ packs?: CustomWordPack[] }>(r))
      .then((data) => {
        if (Array.isArray(data.packs)) setPacks(data.packs);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError('Please enter your username.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate(
        { displayName: displayName.trim(), avatar, locationLabel: locationLabel.trim() || 'Global 🌍' },
        {
          difficulty,
          maxHints,
          gameMode,
          category,
          totalRounds,
          turnTimerSeconds,
          difficultyProgression,
        }
      );
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 flex min-h-[40px] items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xs">
        <div className="relative h-36 w-full sm:h-44">
          <GameCoverArt gameId="word_battle" alt="WORD BATTLE" className="h-full w-full" />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute inset-x-6 bottom-4 sm:inset-x-8">
            <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">WORD BATTLE Setup</p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold text-white sm:text-3xl">
              Create Private Match
            </h1>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <p className="text-sm text-slate-500">
            2 Players · Configure rules, hints, and category before inviting your partner.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 grid gap-8 lg:grid-cols-2">
          {/* Player 1 Profile */}
          <div className="space-y-5">
            <h2 className="border-b border-slate-100 pb-2 font-display text-lg font-extrabold text-slate-900">
              Player 1 Profile
            </h2>
            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
              nameLabel="Player 1 Username"
            />
          </div>

          {/* Match Configuration */}
          <div className="space-y-5">
            <h2 className="border-b border-slate-100 pb-2 font-display text-lg font-extrabold text-slate-900">
              Match Settings
            </h2>

            <div>
              <span className="mb-2 block text-sm font-bold text-slate-800">Game Mode</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'competitive', label: 'Competitive' },
                    { id: 'cooperative', label: 'Cooperative' },
                    { id: 'sudden_death', label: 'Sudden Death' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setGameMode(m.id)}
                    className={`min-h-[44px] rounded-2xl border-2 px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors sm:text-sm ${
                      gameMode === m.id
                        ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                        : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {gameMode === 'competitive' && 'First correct guess scores points based on hints revealed.'}
                {gameMode === 'cooperative' && 'Team up to crack the word together and share the round points.'}
                {gameMode === 'sudden_death' && 'One wrong guess immediately awards the round to your rival.'}
              </p>
            </div>

            <div>
              <label htmlFor="category-select" className="mb-2 block text-sm font-bold text-slate-800">
                Category
              </label>
              <select
                id="category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              >
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {packs.length > 0 && (
                  <optgroup label="Custom Word Packs">
                    {packs.map((p) => (
                      <option key={p.id} value={`pack:${p.id}`}>
                        {p.name} ({p.wordCount} words)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="mb-2 block text-sm font-bold text-slate-800">Difficulty</span>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
                >
                  <option value="easy">Easy</option>
                  <option value="mixed">Mixed</option>
                  <option value="hard">Hard</option>
                  <option value="expert">Expert</option>
                </select>
              </div>

              <div>
                <span className="mb-2 block text-sm font-bold text-slate-800">Rounds</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: '5', val: 5 },
                    { label: '10', val: 10 },
                    { label: '∞', val: null },
                  ].map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() => setTotalRounds(r.val)}
                      className={`min-h-[44px] rounded-2xl border-2 text-sm font-bold transition-colors ${
                        totalRounds === r.val
                          ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-bold text-slate-800">Maximum Hints per Round</span>
                <span className="font-mono font-extrabold text-[#FF4E1A] tabular-nums">{maxHints} hints</span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                step={1}
                value={maxHints}
                onChange={(e) => setMaxHints(Number(e.target.value))}
                className="w-full accent-[#FF4E1A]"
              />
              <div className="mt-1 flex justify-between text-xs text-slate-400 tabular-nums">
                <span>2</span>
                <span>5 (Default)</span>
                <span>8</span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5">
                <div>
                  <span className="block text-sm font-bold text-slate-900">30-Second Turn Timer</span>
                  <span className="text-xs text-slate-500">Auto-passes turn if time runs out</span>
                </div>
                <input
                  type="checkbox"
                  checked={turnTimerSeconds === 30}
                  onChange={(e) => setTurnTimerSeconds(e.target.checked ? 30 : null)}
                  className="h-5 w-5 accent-[#FF4E1A]"
                />
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5">
                <div>
                  <span className="block text-sm font-bold text-slate-900">Difficulty Progression</span>
                  <span className="text-xs text-slate-500">Words get harder as rounds advance</span>
                </div>
                <input
                  type="checkbox"
                  checked={difficultyProgression}
                  onChange={(e) => setDifficultyProgression(e.target.checked)}
                  className="h-5 w-5 accent-[#FF4E1A]"
                />
              </label>
            </div>
          </div>

          {error && (
            <div className="lg:col-span-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="lg:col-span-2 flex justify-end border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-8 py-3 text-base font-bold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:opacity-60 sm:w-auto"
            >
              <Play className="h-4 w-4 fill-current" />
              {submitting ? 'Creating Room...' : 'Create Waiting Room'}
            </button>
          </div>
        </form>
        </div>
      </div>
    </main>
  );
}
