import { useEffect } from 'react';
import { Mic, MicOff } from 'lucide-react';
import type { MicPermissionState } from '../hooks/useWalkieTalkie';

interface HoldToTalkButtonProps {
  isTalking: boolean;
  talkingSeconds: number;
  audioLevel: number;
  targetLabel: string;
  micPermission: MicPermissionState;
  hasReachableFriends: boolean;
  onStartTalking: () => Promise<void>;
  onStopTalking: () => void;
  onRequestMic: () => Promise<boolean>;
}

export function HoldToTalkButton({
  isTalking,
  talkingSeconds,
  audioLevel,
  targetLabel,
  micPermission,
  hasReachableFriends,
  onStartTalking,
  onStopTalking,
  onRequestMic,
}: HoldToTalkButtonProps) {
  // Desktop Spacebar hold-to-talk shortcut (ignored while typing in an input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      void onStartTalking();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      onStopTalking();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onStartTalking, onStopTalking]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (micPermission === 'denied' || micPermission === 'unsupported') {
      void onRequestMic();
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic clicks
    }
    void onStartTalking();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    onStopTalking();
  };

  const ringScale = isTalking ? 1 + Math.min(0.28, audioLevel * 0.45) : 1;

  return (
    <div className="flex flex-col items-center justify-center py-3 sm:py-5 select-none">
      <div className="relative flex items-center justify-center">
        {/* Real-time acoustic ring scaled directly by microphone level */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full transition-transform duration-75 pointer-events-none"
          style={{
            transform: `scale(${ringScale})`,
            backgroundColor: isTalking ? 'rgba(255, 68, 31, 0.22)' : 'rgba(18, 19, 22, 0.06)',
          }}
        />

        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onContextMenu={(e) => e.preventDefault()}
          className={`ptt-surface relative w-40 h-40 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center gap-2 transition-transform duration-100 shadow-xl ${
            micPermission === 'denied' || micPermission === 'unsupported'
              ? 'bg-[#2A2C34] text-white border-4 border-[#40434F]'
              : isTalking
                ? 'bg-[#FF441F] text-white scale-95 shadow-[#FF441F]/40 border-4 border-[#FF856D]'
                : 'bg-[#121316] hover:bg-[#1D1F25] text-white border-4 border-[#2D303A] shadow-[#121316]/25'
          }`}
        >
          {micPermission === 'denied' || micPermission === 'unsupported' ? (
            <>
              <MicOff className="w-9 h-9 text-[#F59E0B]" />
              <span className="font-display font-bold text-sm">Enable Mic</span>
            </>
          ) : (
            <>
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-colors ${
                  isTalking ? 'bg-white text-[#FF441F]' : 'bg-[#FF441F] text-white'
                }`}
              >
                <Mic className="w-7 h-7" />
              </div>
              <span className="font-display font-extrabold text-base tracking-tight">
                {isTalking ? 'TRANSMITTING' : 'HOLD TO TALK'}
              </span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-white/75 tabular-nums">
                {isTalking ? `0:${String(talkingSeconds).padStart(2, '0')} · RELEASE` : targetLabel}
              </span>
            </>
          )}
        </button>
      </div>

      <p className="mt-4 text-xs text-[#64666E] text-center">
        {isTalking
          ? 'Keep holding to stream live audio — release to send.'
          : hasReachableFriends
            ? 'Press and hold button (or Spacebar) to talk straight through speaker.'
            : 'Add a friend above to send live audio straight to their speaker.'}
      </p>
    </div>
  );
}
