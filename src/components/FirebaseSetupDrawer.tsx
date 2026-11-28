import { Database, X } from 'lucide-react';
import { FIREBASE_ENV_KEYS, isFirebaseConfigured } from '../lib/firebaseConfig';
import type { TransportMode } from '../../shared/walkieTypes';

interface FirebaseSetupDrawerProps {
  open: boolean;
  onClose: () => void;
  transportMode: TransportMode;
}

export function FirebaseSetupDrawer({ open, onClose, transportMode }: FirebaseSetupDrawerProps) {
  if (!open) return null;

  const configured = isFirebaseConfigured();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 border border-[#E5E3DC] shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-[#D6D3C9] rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FF441F]/10 text-[#FF441F] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-lg text-[#121316]">
                Firebase Realtime Database &amp; WebRTC
              </h3>
              <p className="text-xs text-[#64666E]">
                Active transport:{' '}
                <span className="font-mono font-semibold text-[#121316]">
                  {transportMode === 'firebase-rtdb'
                    ? 'Firebase RTDB + WebRTC'
                    : 'Local WebSocket Relay + WebRTC'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close configuration details"
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#F6F5F1] flex items-center justify-center text-[#64666E]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs text-[#64666E] leading-relaxed">
          <div className="rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] p-4">
            <p className="font-semibold text-[#121316] mb-1">
              {configured
                ? 'Firebase RTDB is active'
                : 'Using built-in WebSocket relay until Firebase config is added'}
            </p>
            <p>
              To connect your own Firebase Realtime Database for signaling, friend connections, and presence, set these environment variables in <code className="font-mono text-[#121316]">.env</code> or replace the placeholders in <code className="font-mono text-[#121316]">src/lib/firebaseConfig.ts</code>:
            </p>
            <ul className="mt-2.5 space-y-1 font-mono text-[11px] text-[#121316]">
              {FIREBASE_ENV_KEYS.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-[#121316] text-white p-4 font-mono text-[11px] space-y-1">
            <p className="text-[#A1A4AE] mb-1.5">// Firebase RTDB Schema Paths</p>
            <p>/presence/&#123;uid&#125; &rarr; online, status, isTalking</p>
            <p>/codes/&#123;code&#125; &rarr; friend lookup directory</p>
            <p>/friends/&#123;uid&#125;/&#123;friendUid&#125; &rarr; friend graph</p>
            <p>/signals/&#123;toUid&#125;/&#123;id&#125; &rarr; WebRTC SDP &amp; ICE</p>
            <p>/voiceClips/&#123;toUid&#125;/&#123;id&#125; &rarr; fallback PTT audio</p>
          </div>
        </div>
      </div>
    </div>
  );
}
