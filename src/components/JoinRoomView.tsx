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
      setError('Please enter your display name.');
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
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Home
      </button>

      <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Join a Game Room</h1>
        <p className="mt-1 text-sm text-slate-400">
          Enter your 6-character invitation code and customize how you appear to your opponent.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-6">
          <div>
            <label htmlFor="room-code-input" className="mb-2 block text-sm font-medium text-slate-200">
              Room Code
            </label>
            <input
              id="room-code-input"
              type="text"
              maxLength={8}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="e.g. X7K9P2"
              className="min-h-[52px] w-full rounded-xl border border-slate-700 bg-[#0A1022] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.25em] text-white uppercase placeholder:tracking-normal placeholder:text-base placeholder:font-sans placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-800 pt-6">
            <ProfileCustomizer
              displayName={displayName}
              avatar={avatar}
              locationLabel={locationLabel}
              onChangeName={setDisplayName}
              onChangeAvatar={setAvatar}
              onChangeLocation={setLocationLabel}
              nameLabel="Player 2 Name"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-base font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? 'Joining Session...' : 'Join Match Room'}
          </button>
        </form>
      </div>
    </main>
  );
}
