import { useEffect, useState } from 'react';
import { Award, Check, Copy, Radio, Save, Sparkles, Trophy, Users } from 'lucide-react';
import { AVATAR_OPTIONS, getAvatarImage } from '../../shared/gameCatalog';
import { apiRequest } from '../lib/apiClient';
import type { ProfileStats, UserProfile } from '../../shared/shortDistanceTypes';

interface ProfileViewProps {
  profile: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
  onOpenRadio: () => void;
}

const ACCENT_COLORS = ['#FF441F', '#10B981', '#2563EB', '#D97706', '#E11D48', '#0D9488'];
const MOOD_PRESETS = ['Ready to play', 'Walkie open', 'On a streak', 'Chilling', 'Busy later'];

export function ProfileView({ profile, onProfileUpdated, onOpenRadio }: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [locationLabel, setLocationLabel] = useState(profile.locationLabel);
  const [bio, setBio] = useState(profile.bio);
  const [mood, setMood] = useState(profile.mood);
  const [accentColor, setAccentColor] = useState(profile.accentColor);
  const [radioAutoPlay, setRadioAutoPlay] = useState(profile.radioAutoPlay);

  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    void apiRequest<{ stats: ProfileStats }>('/api/profile/stats')
      .then((res) => setStats(res.stats))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const res = await apiRequest<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          avatar,
          locationLabel,
          bio,
          mood,
          accentColor,
          radioAutoPlay,
        }),
      });
      onProfileUpdated(res.profile);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyFriendCode = async () => {
    try {
      await navigator.clipboard.writeText(profile.friendCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Profile Hero & Live Stats */}
      <div className="lg:col-span-5 space-y-4">
        <section className="bg-[#121316] text-white rounded-3xl p-6 border border-[#23252C] shadow-lg">
          <div className="flex items-center gap-4">
            <img
              src={getAvatarImage(avatar)}
              alt={displayName}
              className="w-20 h-20 rounded-3xl object-cover border-2 shrink-0"
              style={{ borderColor: accentColor }}
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-extrabold truncate">{displayName}</h2>
              <p className="text-xs text-[#A1A4AE] mt-0.5">{locationLabel} · {mood}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyFriendCode()}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs font-bold flex items-center gap-1.5 tabular-nums"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                  {profile.friendCode}
                </button>
                <span className="font-mono text-xs text-[#A1A4AE]">
                  Walkie #{profile.walkieCode}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">{bio}</p>

          <button
            type="button"
            onClick={onOpenRadio}
            className="mt-5 w-full min-h-[46px] rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Radio className="w-4 h-4" />
            Open Walkie-Talkie Radio
          </button>
        </section>

        {/* Stats Grid */}
        <section className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 shadow-sm">
            <Trophy className="w-5 h-5 text-[#FF441F] mb-2" />
            <p className="font-display text-2xl font-extrabold text-[#121316] tabular-nums">
              {stats?.totalPoints ?? 0}
            </p>
            <p className="text-xs text-[#64666E]">Total Points</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 shadow-sm">
            <Award className="w-5 h-5 text-[#10B981] mb-2" />
            <p className="font-display text-2xl font-extrabold text-[#121316] tabular-nums">
              {(stats?.wordBattlesWon ?? 0) + (stats?.coupleGamesWon ?? 0)}
            </p>
            <p className="text-xs text-[#64666E]">Rounds Won</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 shadow-sm">
            <Sparkles className="w-5 h-5 text-[#2563EB] mb-2" />
            <p className="font-display text-2xl font-extrabold text-[#121316] tabular-nums">
              {(stats?.wordBattlesPlayed ?? 0) + (stats?.coupleGamesPlayed ?? 0)}
            </p>
            <p className="text-xs text-[#64666E]">Matches Played</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 shadow-sm">
            <Users className="w-5 h-5 text-[#D97706] mb-2" />
            <p className="font-display text-2xl font-extrabold text-[#121316] tabular-nums">
              {stats?.friendsCount ?? 0}
            </p>
            <p className="text-xs text-[#64666E]">Connected Friends</p>
          </div>
        </section>
      </div>

      {/* Right: Full Profile Config Editor */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div>
          <h3 className="font-display font-extrabold text-xl text-[#121316]">
            Profile &amp; Radio Settings
          </h3>
          <p className="text-xs text-[#64666E] mt-0.5">
            Customize your portrait, call-sign, mood, and Walkie-Talkie radio behavior.
          </p>
        </div>

        {/* Avatar Picker */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-2.5">
            Avatar Portrait
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {AVATAR_OPTIONS.map((opt) => {
              const selected = avatar === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAvatar(opt.id)}
                  className={`p-2 rounded-2xl border text-center transition-all ${
                    selected
                      ? 'border-[#FF441F] bg-[#FFF3F0] ring-2 ring-[#FF441F]'
                      : 'border-[#E5E3DC] bg-[#F6F5F1] hover:bg-[#ECEAE2]'
                  }`}
                >
                  <img
                    src={opt.image}
                    alt={opt.label}
                    className="w-full h-20 object-cover rounded-xl mb-1.5"
                  />
                  <span className="font-display font-bold text-xs text-[#121316]">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={28}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
            />
          </div>
          <div>
            <label htmlFor="prof-loc" className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5">
              City / Label
            </label>
            <input
              id="prof-loc"
              type="text"
              maxLength={32}
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="prof-bio" className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5">
            Bio
          </label>
          <textarea
            id="prof-bio"
            rows={2}
            maxLength={120}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full p-3.5 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-2">
            Current Mood
          </span>
          <div className="flex flex-wrap gap-2">
            {MOOD_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setMood(preset)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                  mood === preset
                    ? 'bg-[#121316] text-white border-[#121316]'
                    : 'bg-[#F6F5F1] text-[#121316] border-[#E5E3DC]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-2">
              Radio Accent Color
            </span>
            <div className="flex items-center gap-2">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccentColor(c)}
                  aria-label={`Select accent color ${c}`}
                  className={`w-9 h-9 rounded-full ${
                    accentColor === c ? 'ring-2 ring-offset-2 ring-[#121316] scale-110' : 'opacity-80'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer bg-[#F6F5F1] border border-[#E5E3DC] rounded-2xl px-4 py-3">
            <input
              type="checkbox"
              checked={radioAutoPlay}
              onChange={(e) => setRadioAutoPlay(e.target.checked)}
              className="w-4 h-4 accent-[#FF441F]"
            />
            <span className="text-xs font-semibold text-[#121316]">
              Auto-play incoming radio voices
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          {savedNotice ? (
            <span className="text-xs font-bold text-[#059669] flex items-center gap-1.5">
              <Check className="w-4 h-4" /> Profile saved!
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] px-6 rounded-2xl bg-[#121316] hover:bg-[#FF441F] text-white font-display font-bold text-sm flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}
