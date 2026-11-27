import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Save, Trophy, UserCircle2 } from 'lucide-react';
import type { MatchHistoryItem, PlayerCareerStats, PlayerProfile } from '../../shared/types';
import { readJsonOrThrow } from '../utils/http';
import { ProfileCustomizer } from './ProfileCustomizer';

interface StatsAndHistoryViewProps {
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  friendCode?: string;
  onUpdateProfile: (updates: Partial<PlayerProfile>) => Promise<PlayerProfile>;
  onBack: () => void;
}

export function StatsAndHistoryView({
  authFetch,
  friendCode,
  onUpdateProfile,
  onBack,
}: StatsAndHistoryViewProps) {
  const [stats, setStats] = useState<PlayerCareerStats | null>(null);
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [recentGlobal, setRecentGlobal] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState('cartographer');
  const [locationLabel, setLocationLabel] = useState('Global 🌍');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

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
    setSaveErr(null);
    if (!displayName.trim()) {
      setSaveErr('Please enter a username.');
      return;
    }
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await onUpdateProfile({
        displayName: displayName.trim(),
        avatar,
        locationLabel: locationLabel.trim() || 'Global 🌍',
      });
      setStats((prev) => (prev ? { ...prev, ...updated } : prev));
      setSavedMsg('Username & profile saved');
      window.setTimeout(() => setSavedMsg(null), 2500);
    } catch (err) {
      setSaveErr((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyCode() {
    if (!friendCode) return;
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 flex min-h-[40px] items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Home
      </button>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile Setup (First on mobile for quick username creation & editing) */}
        <div className="lg:order-2 lg:col-span-5 space-y-5">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h1 className="font-display text-xl font-extrabold text-slate-900">Your Profile</h1>
                <p className="mt-0.5 text-xs text-slate-500">Create and save your username &amp; avatar</p>
              </div>
              <UserCircle2 className="h-6 w-6 text-[#FF4E1A]" />
            </div>

            {friendCode && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2.5">
                <div>
                  <span className="block text-[11px] font-semibold text-slate-500">Your Friend Code</span>
                  <span className="font-mono text-base font-extrabold tracking-wider text-slate-900">
                    {friendCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
              nameLabel="Username"
            />

            {saveErr && (
              <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
                {saveErr}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-bold text-emerald-600">{savedMsg ?? ''}</span>
              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#E63E0D] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>

        {/* Career Stats & Match History */}
        <div className="lg:order-1 space-y-6 lg:col-span-7">
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
                  Player Statistics
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Career metrics across completed rooms</p>
              </div>
              <Trophy className="h-6 w-6 text-[#FF4E1A]" />
            </div>

            {loading ? (
              <p className="mt-6 text-sm text-slate-500">Loading statistics...</p>
            ) : stats ? (
              <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 tabular-nums">
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Matches Played</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold text-slate-900">{stats.matchesPlayed}</dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Matches Won</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold text-[#FF4E1A]">{stats.matchesWon}</dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Total Points</dt>
                  <dd className="mt-1 font-mono text-2xl font-extrabold text-blue-600">{stats.totalPoints}</dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Rounds Won</dt>
                  <dd className="mt-1 font-mono text-xl font-extrabold text-slate-900">{stats.roundsWon}</dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Guess Accuracy</dt>
                  <dd className="mt-1 font-mono text-xl font-extrabold text-slate-900">{stats.accuracyPct}%</dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4">
                  <dt className="text-xs font-medium text-slate-500">Avg Hints Used</dt>
                  <dd className="mt-1 font-mono text-xl font-extrabold text-slate-900">{stats.avgHintsUsed || '—'}</dd>
                </div>
                <div className="col-span-2 rounded-2xl border border-slate-100 bg-[#FAFAFB] p-4 sm:col-span-3">
                  <dt className="text-xs font-medium text-slate-500">Best Category</dt>
                  <dd className="mt-1 font-display text-base font-extrabold text-slate-900">
                    {stats.bestCategory ?? 'Play more rounds to unlock your top category'}
                  </dd>
                </div>
              </dl>
            ) : null}
          </section>

          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="font-display text-lg font-extrabold text-slate-900">Your Match History</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                You have not completed any matches in this profile yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {history.map((m) => (
                  <li key={m.id} className="py-3 text-sm">
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>{m.players.map((p) => `${p.displayName} (${p.locationLabel})`).join(' vs ')}</span>
                      <span className="font-mono tabular-nums text-[#FF4E1A]">
                        {m.players.map((p) => p.score).join(' – ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Room {m.roomCode} · {m.categoryLabel} · {m.roundsPlayed} rounds ·{' '}
                      {m.isTie ? 'Draw' : `Winner: ${m.winnerName}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {recentGlobal.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="font-display text-sm font-bold text-slate-700">Recent Completed Rooms</h3>
                <ul className="mt-2 divide-y divide-slate-100">
                  {recentGlobal.slice(0, 5).map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-2 text-xs text-slate-500">
                      <span>
                        {m.players.map((p) => p.displayName).join(' vs ')} · {m.categoryLabel}
                      </span>
                      <span className="font-mono font-bold text-slate-700 tabular-nums">
                        {m.players.map((p) => p.score).join('–')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
