import { useEffect, useState } from 'react';
import { Award, Check, Copy, Mic, Music2, Radio, Save, Sparkles, Trash2, Trophy, Users, Volume2 } from 'lucide-react';
import { AVATAR_OPTIONS, getAvatarImage } from '../../shared/gameCatalog';
import { apiRequest } from '../lib/apiClient';
import {
  playRadioJoinSound,
  RADIO_JOIN_SOUNDS,
  RADIO_SOUND_THEMES,
  type RadioSoundTheme,
} from '../lib/audioSfx';
import { PWAInstallButton } from './PWAInstallBanner';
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
  const [radioJoinSound, setRadioJoinSound] = useState(profile.radioJoinSound || 'cb-chirp');
  const [voiceToTextEnabled, setVoiceToTextEnabled] = useState(profile.voiceToTextEnabled ?? true);
  const [soundThemeFilter, setSoundThemeFilter] = useState<'All' | RadioSoundTheme>('All');
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'training' | 'success' | 'err'>('idle');
  const [voiceSecs, setVoiceSecs] = useState(0);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);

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
          radioJoinSound,
          voiceToTextEnabled,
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

  const handlePreviewSound = (soundId: string) => {
    setPreviewingId(soundId);
    void playRadioJoinSound(null, soundId);
    window.setTimeout(() => {
      setPreviewingId((cur) => (cur === soundId ? null : cur));
    }, 550);
  };

  const handleStartVoiceTraining = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceFeedback('Microphone is not supported in this browser.');
      setVoiceState('err');
      return;
    }
    setVoiceState('recording');
    setVoiceSecs(0);
    setVoiceFeedback(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        setVoiceState('training');
        setVoiceFeedback('Training AI voice persona with Gemini...');

        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) {
            setVoiceState('err');
            setVoiceFeedback('Failed to read voice recording.');
            return;
          }
          try {
            const res = await apiRequest<{ profile: UserProfile; voiceStylePrompt: string }>(
              '/api/profile/voice-train',
              {
                method: 'POST',
                body: JSON.stringify({ audioDataUrl: dataUrl }),
              }
            );
            onProfileUpdated(res.profile);
            setVoiceState('success');
            setVoiceFeedback(`Voice successfully trained! Style: "${res.voiceStylePrompt}"`);
          } catch (err) {
            setVoiceState('err');
            setVoiceFeedback(err instanceof Error ? err.message : 'Voice training failed.');
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorder.start();
      let s = 0;
      const timer = window.setInterval(() => {
        s += 1;
        setVoiceSecs(s);
        if (s >= 15) {
          window.clearInterval(timer);
          if (mediaRecorder.state === 'recording') {
            mediaRecorder.stop();
          }
        }
      }, 1000);

      (window as unknown as { __voiceTimer?: number; __voiceRecorder?: MediaRecorder }).__voiceTimer = timer;
      (window as unknown as { __voiceRecorder?: MediaRecorder }).__voiceRecorder = mediaRecorder;
    } catch (err) {
      setVoiceState('err');
      setVoiceFeedback(err instanceof Error ? err.message : 'Could not access microphone.');
    }
  };

  const handleResetVoice = async () => {
    try {
      const res = await apiRequest<{ profile: UserProfile }>('/api/profile/voice-reset', {
        method: 'POST',
      });
      onProfileUpdated(res.profile);
      setVoiceState('idle');
      setVoiceFeedback('Voice clip reset.');
    } catch (err) {
      setVoiceFeedback(err instanceof Error ? err.message : 'Could not reset voice.');
    }
  };

  const handleStopVoiceTrainingEarly = () => {
    const rec = (window as unknown as { __voiceRecorder?: MediaRecorder }).__voiceRecorder;
    const t = (window as unknown as { __voiceTimer?: number }).__voiceTimer;
    if (t) window.clearInterval(t);
    if (rec && rec.state === 'recording') {
      rec.stop();
    }
  };

  const filteredSounds =
    soundThemeFilter === 'All'
      ? RADIO_JOIN_SOUNDS
      : RADIO_JOIN_SOUNDS.filter((s) => s.theme === soundThemeFilter);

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
              <p className="text-xs text-[#A1A4AE] mt-0.5">
                {locationLabel} · {mood}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyFriendCode()}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs font-bold flex items-center gap-1.5 tabular-nums"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {profile.friendCode}
                </button>
                <span className="font-mono text-xs text-[#A1A4AE]">
                  Walkie #{profile.walkieCode}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">{bio}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenRadio}
              className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Radio className="w-4 h-4" />
              Open Walkie Radio
            </button>
            <PWAInstallButton />
          </div>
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

      {/* Right: Full Profile Config Editor + Radio Join Alert Sound Filter Picker */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div>
          <h3 className="font-display font-extrabold text-xl text-[#121316]">
            Profile &amp; Radio Settings
          </h3>
          <p className="text-xs text-[#64666E] mt-0.5">
            Customize your portrait, call-sign, mood, and custom radio join alert clips.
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
            <label
              htmlFor="prof-name"
              className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5"
            >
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
            <label
              htmlFor="prof-loc"
              className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5"
            >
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
          <label
            htmlFor="prof-bio"
            className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5"
          >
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

        {/* Custom Theme-Filtered Radio Join Alert Sounds */}
        <div className="border-t border-[#E5E3DC] pt-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Music2 className="w-4 h-4 text-[#FF441F]" />
              <span className="font-display font-bold text-sm text-[#121316]">
                Friend Joins Radio Alert Sound
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#64666E]">
              {RADIO_JOIN_SOUNDS.find((s) => s.id === radioJoinSound)?.name ?? 'CB Squelch Pop'}
            </span>
          </div>

          {/* Theme Filter Buttons */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {RADIO_SOUND_THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => setSoundThemeFilter(theme)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                  soundThemeFilter === theme
                    ? 'bg-[#121316] text-white border-[#121316]'
                    : 'bg-[#F6F5F1] text-[#64666E] border-[#E5E3DC] hover:text-[#121316]'
                }`}
              >
                {theme}
              </button>
            ))}
          </div>

          {/* Theme Audio Clip Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-0.5">
            {filteredSounds.map((sound) => {
              const selected = radioJoinSound === sound.id;
              const isPreviewing = previewingId === sound.id;
              return (
                <div
                  key={sound.id}
                  className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2 transition-all ${
                    selected
                      ? 'bg-[#FFF3F0] border-[#FF441F]'
                      : 'bg-[#F6F5F1] border-[#E5E3DC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRadioJoinSound(sound.id);
                      handlePreviewSound(sound.id);
                    }}
                    className="flex-1 min-w-0 min-h-[44px] text-left px-1"
                  >
                    <p className="font-display font-bold text-xs text-[#121316] truncate">
                      {sound.name}
                    </p>
                    <p className="text-[11px] text-[#64666E] truncate">
                      {sound.theme} · {sound.description}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePreviewSound(sound.id)}
                    aria-label={`Preview ${sound.name}`}
                    className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                      isPreviewing
                        ? 'bg-[#FF441F] text-white'
                        : 'bg-white border border-[#E5E3DC] text-[#121316] hover:bg-[#ECEAE2]'
                    }`}
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dedicated Voice Trainer Section */}
        <div className="border-t border-[#E5E3DC] pt-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#FF441F]" />
              <span className="font-display font-bold text-base text-[#121316]">
                Voice Trainer &amp; Voice-to-Text
              </span>
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-xl bg-[#F6F5F1] text-[#121316]">
              {profile.voiceTrained ? 'Trained Voice Active' : 'No Voice Recorded'}
            </span>
          </div>

          <div className="rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-display font-bold text-sm text-[#121316]">
                  Voice-to-Text Audio Rendering
                </p>
                <p className="text-xs text-[#64666E]">
                  Automatically synthesize sent &amp; received text messages in your trained voice.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceToTextEnabled}
                  onChange={(e) => setVoiceToTextEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-[#D6D3C9] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#E5E3DC] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#FF441F]" />
              </label>
            </div>

            {/* Recorded Voice Clips Manager */}
            <div className="border-t border-[#E5E3DC] pt-4 space-y-3">
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#64666E]">
                Recorded 15s Voice Sample &amp; Style
              </span>

              {profile.voiceTrained ? (
                <div className="bg-white border border-[#E5E3DC] rounded-2xl p-3 flex items-center justify-between gap-3 shadow-sm">
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FF441F]/15 text-[#FF441F] flex items-center justify-center shrink-0">
                      <Volume2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-xs text-[#121316] truncate">
                        Trained Voice Profile
                      </p>
                      <p className="text-[11px] text-[#64666E] truncate">
                        {profile.voiceStylePrompt || 'Warm expressive voice'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {profile.voiceClipSampleUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const aud = new Audio(profile.voiceClipSampleUrl);
                          void aud.play().catch(() => {});
                        }}
                        title="Play recorded voice sample"
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316] flex items-center justify-center transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleResetVoice()}
                      title="Delete / Reset trained voice"
                      className="min-w-[40px] min-h-[40px] rounded-xl text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#64666E]">
                  No voice clip recorded yet. Record a 15-second voice sample below to train your voice.
                </p>
              )}

              {voiceFeedback && (
                <p
                  className={`text-xs font-medium px-3 py-2 rounded-xl ${
                    voiceState === 'success'
                      ? 'bg-[#ECFDF5] text-[#059669] border border-[#10B981]/30'
                      : voiceState === 'err'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/30'
                        : 'bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/30'
                  }`}
                >
                  {voiceFeedback}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                {voiceState === 'recording' ? (
                  <button
                    type="button"
                    onClick={handleStopVoiceTrainingEarly}
                    className="flex-1 min-h-[46px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-display font-bold text-xs flex items-center justify-center gap-2 animate-pulse"
                  >
                    <Mic className="w-4 h-4" />
                    Recording 15s sample... ({voiceSecs}s / 15s) — Tap to Finish
                  </button>
                ) : voiceState === 'training' ? (
                  <button
                    type="button"
                    disabled
                    className="flex-1 min-h-[46px] rounded-xl bg-[#121316] text-white font-display font-bold text-xs flex items-center justify-center gap-2 opacity-75"
                  >
                    <Sparkles className="w-4 h-4 animate-spin text-[#FF441F]" />
                    Training Voice Persona with Gemini...
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartVoiceTraining()}
                    className="flex-1 min-h-[46px] rounded-xl bg-[#121316] hover:bg-[#FF441F] text-white font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    <Mic className="w-4 h-4 text-[#FF441F]" />
                    {profile.voiceTrained ? 'Re-record 15s Voice Sample' : 'Record 15s Voice Sample'}
                  </button>
                )}
              </div>
            </div>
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
                    accentColor === c
                      ? 'ring-2 ring-offset-2 ring-[#121316] scale-110'
                      : 'opacity-80'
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
              <Check className="w-4 h-4" /> Profile &amp; alert sound saved!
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
