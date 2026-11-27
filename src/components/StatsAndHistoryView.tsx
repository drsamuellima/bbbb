import { useEffect, useState } from 'react';
import { ArrowLeft, Save, Trophy } from 'lucide-react';
import type { MatchHistoryItem, PlayerCareerStats, PlayerProfile } from '../../shared/types';
import { readJsonOrThrow } from '../utils/http';
import { ProfileCustomizer } from './ProfileCustomizer';

interface StatsAndHistoryViewProps {
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onUpdateProfile: (updates: Partial<PlayerProfile>) => Promise<PlayerProfile>;
  onBack: () => void;
}

export function StatsAndHistoryView({ authFetch, onUpdateProfile, onBack }: StatsAndHistoryViewProps) {
  const [stats, setStats] = useState<PlayerCareerStats | null>(null);
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [recentGlobal, setRecentGlobal] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState('cartographer');
  const [locationLabel, setLocationLabel] = useState('Global 🌍');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await authFetch('/api/stats');
        const data = await readJsonOrThrow<{
          stats: PlayerCareerStats;
          history?: MatchHistoryItem[];
          recentGlobal?: MatchHistoryItem[];
        }>(res, 'Failed to load stats');
        if (active) {
          setStats(data.stats);
          setHistory(data.history ?? []);
          setRecentGlobal(data.recentGlobal ?? []);
          if (data.stats) {
            setDisplayName(data.stats.displayName);
            setAvatar(data.stats.avatar);
            setLocationLabel(data.stats.locationLabel);
          }
        }
      } catch {
        // Ignore
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [authFetch]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await onUpdateProfile({ displayName, avatar, locationLabel });
      setStats((prev) => (prev ? { ...prev, ...updated } : prev));
      setSavedMsg('Profile saved');
      window.setTimeout(() => setSavedMsg(null), 2500);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Home
      </button>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Career Stats & History */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">Player Statistics</h1>
                <p className="mt-1 text-sm text-slate-400">Career metrics across completed rooms</p>
              </div>
              <Trophy className="h-6 w-6 text-violet-400" />
            </div>

            {loading ? (
              <p className="mt-6 text-sm text-slate-400">Loading statistics...</p>
            ) : stats ? (
              <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 tabular-nums">
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Matches Played</dt>
                  <dd className="mt-1 font-mono text-2xl font-bold text-white">{stats.matchesPlayed}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Matches Won</dt>
                  <dd className="mt-1 font-mono text-2xl font-bold text-violet-300">{stats.matchesWon}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Total Points</dt>
                  <dd className="mt-1 font-mono text-2xl font-bold text-blue-300">{stats.totalPoints}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Rounds Won</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-white">{stats.roundsWon}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Guess Accuracy</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-white">{stats.accuracyPct}%</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                  <dt className="text-xs text-slate-400">Avg Hints Used</dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-white">{stats.avgHintsUsed || '—'}</dd>
                </div>
                <div className="col-span-2 rounded-xl border border-slate-800 bg-[#0A1022] p-4 sm:col-span-3">
                  <dt className="text-xs text-slate-400">Best Category</dt>
                  <dd className="mt-1 font-display text-lg font-bold text-white">
                    {stats.bestCategory ?? 'Play more rounds to unlock your top category'}
                  </dd>
                </div>
              </dl>
            ) : null}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <h2 className="font-display text-lg font-bold text-white">Your Match History</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">You have not completed any matches in this browser session yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-800">
                {history.map((m) => (
                  <li key={m.id} className="py-3 text-sm">
                    <div className="flex items-center justify-between font-semibold text-white">
                      <span>{m.players.map((p) => `${p.displayName} (${p.locationLabel})`).join(' vs ')}</span>
                      <span className="font-mono tabular-nums text-violet-300">
                        {m.players.map((p) => p.score).join(' – ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Room {m.roomCode} · {m.categoryLabel} · {m.roundsPlayed} rounds ·{' '}
                      {m.isTie ? 'Draw' : `Winner: ${m.winnerName}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {recentGlobal.length > 0 && (
              <div className="mt-6 border-t border-slate-800 pt-4">
                <h3 className="font-display text-sm font-semibold text-slate-300">Recent Completed Rooms</h3>
                <ul className="mt-2 divide-y divide-slate-800/60">
                  {recentGlobal.slice(0, 5).map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-2 text-xs text-slate-400">
                      <span>
                        {m.players.map((p) => p.displayName).join(' vs ')} · {m.categoryLabel}
                      </span>
                      <span className="font-mono tabular-nums">
                        {m.players.map((p) => p.score).join('–')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Right: Persistent Profile Settings */}
        <div className="lg:col-span-5">
          <form onSubmit={handleSaveProfile} className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 space-y-6">
            <div className="border-b border-slate-800 pb-4">
              <h2 className="font-display text-xl font-bold text-white">Player Profile</h2>
              <p className="mt-1 text-xs text-slate-400">Saved automatically to your guest session</p>
            </div>

            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <span className="text-xs font-medium text-emerald-400">{savedMsg ?? ''}</span>
              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
