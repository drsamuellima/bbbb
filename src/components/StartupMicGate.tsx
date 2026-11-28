import { useState } from 'react';
import { Mic, Radio, ShieldCheck, Volume2 } from 'lucide-react';
import type { MicPermissionState } from '../hooks/useWalkieTalkie';

interface StartupMicGateProps {
  initialName: string;
  initialColor: string;
  walkieCode: string;
  micPermission: MicPermissionState;
  micError: string | null;
  onEnableMic: (displayName: string, avatarColor: string) => Promise<boolean>;
  onListenOnly: () => Promise<void>;
}

const SWATCHES = ['#FF441F', '#10B981', '#2563EB', '#D97706', '#E11D48', '#0D9488'];

export function StartupMicGate({
  initialName,
  initialColor,
  walkieCode,
  micPermission,
  micError,
  onEnableMic,
  onListenOnly,
}: StartupMicGateProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [requesting, setRequesting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequesting(true);
    await onEnableMic(name, color);
    setRequesting(false);
  };

  return (
    <div className="min-h-dvh bg-[#F6F5F1] text-[#121316] flex flex-col justify-between p-5 sm:p-8">
      <header className="max-w-lg mx-auto w-full flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#121316] text-white flex items-center justify-center shadow-sm">
            <Radio className="w-5 h-5 text-[#FF441F]" />
          </div>
          <div>
            <p className="font-display font-extrabold text-lg leading-none tracking-tight">Chirp</p>
            <p className="text-xs text-[#64666E] mt-0.5">Live Push-to-Talk</p>
          </div>
        </div>
        <span className="font-mono text-xs font-semibold text-[#64666E] bg-white border border-[#E5E3DC] rounded-xl px-3 py-1.5 tabular-nums">
          ID {walkieCode}
        </span>
      </header>

      <main className="max-w-lg mx-auto w-full my-auto py-6">
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#FF441F]/10 text-[#FF441F] flex items-center justify-center mb-5">
            <Mic className="w-7 h-7" />
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#121316]">
            Turn on your walkie-talkie
          </h1>
          <p className="text-sm sm:text-base text-[#64666E] mt-2 leading-relaxed">
            Chirp lets friends speak straight through your speaker without ringing. Allow microphone access now so your voice transmits the instant you hold the button, and your speaker is ready for incoming chirps.
          </p>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#121316]">
            <div className="flex items-start gap-2.5 bg-[#F6F5F1] rounded-2xl p-3.5">
              <Volume2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Instant Speaker Play</p>
                <p className="text-[#64666E] mt-0.5">No call ring or accept tap needed when Available.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 bg-[#F6F5F1] rounded-2xl p-3.5">
              <ShieldCheck className="w-4 h-4 text-[#FF441F] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Muted Until Held</p>
                <p className="text-[#64666E] mt-0.5">Mic stays off unless Hold to Talk is pressed.</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="walkie-name" className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-1.5">
                Your Call-Sign
              </label>
              <input
                id="walkie-name"
                type="text"
                maxLength={24}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex"
                className="w-full h-12 px-4 rounded-2xl border border-[#E5E3DC] bg-[#F6F5F1] text-[#121316] font-semibold text-base focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#64666E] mb-2">
                Signal Color
              </span>
              <div className="flex items-center gap-2.5">
                {SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-label={`Select color ${swatch}`}
                    className={`w-10 h-10 rounded-full transition-transform ${
                      color === swatch ? 'scale-110 ring-2 ring-offset-2 ring-[#121316]' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            {micError && (
              <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-xs text-[#991B1B] font-medium">
                {micError}
              </div>
            )}

            <button
              type="submit"
              disabled={requesting}
              className="w-full min-h-[52px] rounded-2xl bg-[#FF441F] hover:bg-[#E63814] active:scale-[0.98] text-white font-display font-bold text-base flex items-center justify-center gap-2.5 shadow-lg shadow-[#FF441F]/25 transition-all disabled:opacity-60"
            >
              <Mic className="w-5 h-5" />
              {requesting ? 'Requesting Microphone...' : 'Allow Microphone & Go Live'}
            </button>

            {micPermission === 'denied' && (
              <button
                type="button"
                onClick={() => void onListenOnly()}
                className="w-full min-h-[46px] rounded-2xl bg-[#121316] text-white font-semibold text-sm hover:bg-[#23252B] transition-colors"
              >
                Continue in Listen-Only Mode
              </button>
            )}
          </form>
        </div>
      </main>

      <footer className="max-w-lg mx-auto w-full text-center text-xs text-[#64666E]">
        Toggle Available / Do Not Disturb anytime inside the app.
      </footer>
    </div>
  );
}
