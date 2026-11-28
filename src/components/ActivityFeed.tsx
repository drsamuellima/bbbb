import { ArrowDownLeft, ArrowUpRight, BellOff, Play } from 'lucide-react';
import type { VoiceActivityEntry } from '../../shared/walkieTypes';

interface ActivityFeedProps {
  entries: VoiceActivityEntry[];
  onReplay: (entry: VoiceActivityEntry) => Promise<void>;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(ms: number): string {
  if (!ms) return 'live';
  const sec = Math.max(1, Math.round(ms / 1000));
  return `${sec}s`;
}

export function ActivityFeed({ entries, onReplay }: ActivityFeedProps) {
  return (
    <section className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display font-bold text-base text-[#121316]">Recent Chirps</h2>
        <span className="font-mono text-xs text-[#64666E] tabular-nums">{entries.length}</span>
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-[#64666E] py-4 text-center">
          Hold to Talk to send a live voice stream, or wait for a friend to speak through your speaker.
        </p>
      ) : (
        <ul className="divide-y divide-[#F0EEE8] max-h-60 overflow-y-auto">
          {entries.map((entry) => (
            <li key={entry.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: entry.peerColor }}
                >
                  {entry.direction === 'incoming' ? (
                    <ArrowDownLeft className="w-4 h-4" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-[#121316] truncate">
                      {entry.direction === 'incoming' ? entry.peerName : `To ${entry.peerName}`}
                    </p>
                    {entry.missedBecauseDnd && (
                      <BellOff className="w-3.5 h-3.5 text-[#D97706] shrink-0" aria-label="Muted during Do Not Disturb" />
                    )}
                  </div>
                  <p className="text-xs text-[#64666E] font-mono tabular-nums">
                    {formatTime(entry.createdAt)} · {formatDuration(entry.durationMs)}
                    {entry.missedBecauseDnd ? ' · Missed (DND)' : ''}
                  </p>
                </div>
              </div>

              {entry.audioDataUrl && (
                <button
                  type="button"
                  onClick={() => void onReplay(entry)}
                  aria-label={`Play voice message from ${entry.peerName}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316] flex items-center justify-center transition-colors shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
