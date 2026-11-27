import { useEffect, useState } from 'react';
import { ArrowLeft, LogIn } from 'lucide-react';
import type { PlayerProfile } from '../../shared/types';
import type { SessionState } from '../hooks/useGameSocket';
import { ProfileCustomizer } from './ProfileCustomizer';

interface JoinRoomViewProps {
  session: SessionState | null;
  initialRoomCode?: string;
  onBack: () => void;
  onJoin: (roomCode: string, profile: Partial<PlayerProfile>) => Promise<void>;
}

export function JoinRoomView({ session, initialRoomCode = '', onBack, onJoin }: JoinRoomViewProps) {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [displayName, setDisplayName] = useState(session?.displayName ?? 'Player 2');
  const [avatar, setAvatar] = useState(session?.avatar ?? 'archivist');
  const [locationLabel, setLocationLabel] = useState(session?.locationLabel ?? 'London 🇬🇧');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRoomCode) setRoomCode(initialRoomCode.toUpperCase());
  }, [initialRoomCode]);

  useEffect(() => {
    if (session) {
      setDisplayName(session.displayName);
      setAvatar(session.avatar === 'cartographer' ? 'archivist' : session.avatar);
      setLocationLabel(session.locationLabel === 'Global 🌍' ? 'London 🇬🇧' : session.locationLabel);
    }
  }, [session]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanCode = roomCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setError('Enter a valid room code from your host.');
      return;
    }
    if (!displayName.trim()) {
      setError('Please enter your username.');
      return;
    }
    setSubmitting(true);
    try {
      await onJoin(cleanCode, {
        displayName: displayName.trim(),
        avatar,
        locationLabel: locationLabel.trim() || 'Global 🌍',
      });
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 flex min-h-[40px] items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
        <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">Room Invite</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
          Join a Game Room
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter your 6-character invitation code and customize how you appear to your partner.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-6">
          <div>
            <label htmlFor="room-code-input" className="mb-2 block text-sm font-bold text-slate-800">
              Room Code
            </label>
            <input
              id="room-code-input"
              type="text"
              maxLength={8}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="e.g. X7K9P2"
              className="min-h-[54px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.25em] text-slate-900 uppercase placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-100 pt-6">
            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
              nameLabel="Your Username"
            />
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-3 text-base font-bold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? 'Joining Session...' : 'Join Match Room'}
          </button>
        </form>
      </div>
    </main>
  );
}
