import { useEffect, useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import type { CustomWordPack, Difficulty, GameMode, PlayerProfile, RoomSettings } from '../../shared/types';
import { ProfileCustomizer } from './ProfileCustomizer';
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
      setError('Please enter your display name.');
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
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Home
      </button>

      <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Create Private Match</h1>
        <p className="mt-1 text-sm text-slate-400">
          2 Players · Configure rules, hints, and category before inviting your opponent.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 grid gap-8 lg:grid-cols-2">
          {/* Player 1 Profile */}
          <div className="space-y-6">
            <h2 className="font-display text-lg font-semibold text-white border-b border-slate-800 pb-2">
              Player 1 Profile
            </h2>
            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
              nameLabel="Player 1 Name"
            />
          </div>

          {/* Match Configuration */}
          <div className="space-y-5">
            <h2 className="font-display text-lg font-semibold text-white border-b border-slate-800 pb-2">
              Match Settings
            </h2>

            <div>
              <span className="mb-2 block text-sm font-medium text-slate-200">Game Mode</span>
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
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                      gameMode === m.id
                        ? 'border-violet-500 bg-violet-600/20 text-white'
                        : 'border-slate-800 bg-[#0A1022] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                {gameMode === 'competitive' && 'First correct guess scores points based on hints revealed.'}
                {gameMode === 'cooperative' && 'Team up to crack the word together and share the round points.'}
                {gameMode === 'sudden_death' && 'One wrong guess immediately awards the round to your rival.'}
              </p>
            </div>

            <div>
              <label htmlFor="category-select" className="mb-2 block text-sm font-medium text-slate-200">
                Category
              </label>
              <select
                id="category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700/70 bg-[#0A1022] px-4 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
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
                <span className="mb-2 block text-sm font-medium text-slate-200">Difficulty</span>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700/70 bg-[#0A1022] px-3 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  <option value="easy">Easy</option>
                  <option value="mixed">Mixed</option>
                  <option value="hard">Hard</option>
                  <option value="expert">Expert</option>
                </select>
              </div>

              <div>
                <span className="mb-2 block text-sm font-medium text-slate-200">Rounds</span>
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
                      className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                        totalRounds === r.val
                          ? 'border-blue-500 bg-blue-600/20 text-white'
                          : 'border-slate-800 bg-[#0A1022] text-slate-300 hover:border-slate-700'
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
                <span className="font-medium text-slate-200">Maximum Hints per Round</span>
                <span className="font-mono font-bold text-violet-300 tabular-nums">{maxHints} hints</span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                step={1}
                value={maxHints}
                onChange={(e) => setMaxHints(Number(e.target.value))}
                className="w-full accent-violet-500"
              />
              <div className="mt-1 flex justify-between text-xs text-slate-500 tabular-nums">
                <span>2</span>
                <span>5 (Default)</span>
                <span>8</span>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-2.5">
                <div>
                  <span className="block text-sm font-medium text-white">30-Second Turn Timer</span>
                  <span className="text-xs text-slate-400">Auto-passes turn if time runs out</span>
                </div>
                <input
                  type="checkbox"
                  checked={turnTimerSeconds === 30}
                  onChange={(e) => setTurnTimerSeconds(e.target.checked ? 30 : null)}
                  className="h-5 w-5 accent-violet-500"
                />
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-2.5">
                <div>
                  <span className="block text-sm font-medium text-white">Difficulty Progression</span>
                  <span className="text-xs text-slate-400">Words get harder as rounds advance</span>
                </div>
                <input
                  type="checkbox"
                  checked={difficultyProgression}
                  onChange={(e) => setDifficultyProgression(e.target.checked)}
                  className="h-5 w-5 accent-blue-500"
                />
              </label>
            </div>
          </div>

          {error && (
            <div className="lg:col-span-2 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="lg:col-span-2 flex justify-end border-t border-slate-800 pt-5">
            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-3 text-base font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98] disabled:opacity-60 sm:w-auto"
            >
              <Play className="h-4 w-4 fill-current" />
              {submitting ? 'Creating Room...' : 'Create Waiting Room'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
