import { BellOff, Headphones, Mic, Radio, Volume2 } from 'lucide-react';
import { formatPanPosition } from '../lib/spatialAudio';
import type { ActiveSpeakerInfo } from '../hooks/useWalkieTalkie';
import type { AvailabilityStatus, FriendView } from '../../shared/walkieTypes';

interface WaveformStageProps {
  isTalking: boolean;
  talkingSeconds: number;
  targetLabel: string;
  activeSpeaker: ActiveSpeakerInfo | null;
  status: AvailabilityStatus;
  waveformBars: number[];
  speakerUnlocked: boolean;
  onUnlockSpeaker: () => void;
  spatialAudioEnabled: boolean;
  friends: FriendView[];
  selectedTargetUid: string | 'ALL';
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function WaveformStage({
  isTalking,
  talkingSeconds,
  targetLabel,
  activeSpeaker,
  status,
  waveformBars,
  speakerUnlocked,
  onUnlockSpeaker,
  spatialAudioEnabled,
  friends,
  selectedTargetUid,
}: WaveformStageProps) {
  const isDnd = status === 'dnd';
  const mode = isTalking ? 'tx' : activeSpeaker ? 'rx' : isDnd ? 'dnd' : 'idle';

  const focusedFriend =
    activeSpeaker
      ? friends.find((f) => f.uid === activeSpeaker.uid) ?? null
      : selectedTargetUid !== 'ALL'
        ? friends.find((f) => f.uid === selectedTargetUid) ?? null
        : null;

  const activePan = activeSpeaker
    ? activeSpeaker.spatialPan
    : focusedFriend
      ? focusedFriend.spatialPan
      : 0;

  return (
    <section
      aria-live="polite"
      className="bg-[#121316] text-white rounded-3xl p-5 sm:p-6 border border-[#23252C] shadow-lg"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 font-display font-bold text-sm"
            style={{
              backgroundColor:
                mode === 'tx'
                  ? '#FF441F'
                  : mode === 'rx'
                    ? activeSpeaker?.avatarColor ?? '#10B981'
                    : mode === 'dnd'
                      ? '#2A2315'
                      : '#1E2028',
              color: mode === 'dnd' ? '#F59E0B' : '#FFFFFF',
            }}
          >
            {mode === 'tx' ? (
              <Mic className="w-5 h-5" />
            ) : mode === 'rx' ? (
              <Volume2 className="w-5 h-5" />
            ) : mode === 'dnd' ? (
              <BellOff className="w-5 h-5" />
            ) : (
              <Radio className="w-5 h-5 text-[#10B981]" />
            )}
          </div>

          <div className="min-w-0">
            <p className="font-display font-bold text-base sm:text-lg truncate">
              {mode === 'tx'
                ? `Talking to ${targetLabel}`
                : mode === 'rx'
                  ? `${activeSpeaker?.displayName} is talking`
                  : mode === 'dnd'
                    ? 'Do Not Disturb active'
                    : `Tuned in · ${targetLabel}`}
            </p>
            <p className="text-xs text-[#A1A4AE] truncate">
              {mode === 'tx'
                ? 'Live voice streaming — release to stop'
                : mode === 'rx'
                  ? activeSpeaker?.mode === 'webrtc-live'
                    ? 'Playing live through your speaker'
                    : 'Auto-playing instant voice message'
                  : mode === 'dnd'
                    ? 'Incoming voices are muted until you switch back'
                    : 'Incoming voices auto-play immediately through speaker'}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          {mode === 'tx' ? (
            <span className="font-mono text-sm font-bold text-[#FF441F] tabular-nums">
              {formatDuration(talkingSeconds)}
            </span>
          ) : mode === 'rx' ? (
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#10B981]">
              LIVE RX
            </span>
          ) : (
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#6E7280]">
              {isDnd ? 'MUTED' : 'OPEN'}
            </span>
          )}
        </div>
      </div>

      {/* Live 28-bar audio frequency waveform */}
      <div className="mt-5 h-20 sm:h-24 bg-[#191B20] rounded-2xl px-3 sm:px-4 flex items-center justify-between gap-1 sm:gap-1.5 border border-[#262932]">
        {waveformBars.map((level, idx) => {
          const heightPct = Math.max(8, Math.round(level * 100));
          const barColor =
            mode === 'tx'
              ? '#FF441F'
              : mode === 'rx'
                ? '#10B981'
                : mode === 'dnd'
                  ? '#3A352A'
                  : '#2E323D';
          return (
            <div
              key={idx}
              className="flex-1 rounded-full transition-[height,background-color] duration-75"
              style={{
                height: `${heightPct}%`,
                backgroundColor: barColor,
              }}
            />
          );
        })}
      </div>

      {/* Stereo Soundstage Spatial Field */}
      <div className="mt-3.5 pt-3 border-t border-[#23252C] space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A4AE]">
          <span className="inline-flex items-center gap-1.5 font-medium text-white/90">
            <Headphones className="w-3.5 h-3.5 text-[#FF441F]" />
            {spatialAudioEnabled ? 'Spatial Soundstage' : 'Centered Mono Audio'}
          </span>
          <span className="font-mono tabular-nums truncate">
            {!spatialAudioEnabled
              ? 'All friends centered'
              : activeSpeaker
                ? `${activeSpeaker.displayName} · ${formatPanPosition(activePan)} · Closeness ${activeSpeaker.friendshipStrength}%`
                : focusedFriend
                  ? `${focusedFriend.displayName} · ${formatPanPosition(focusedFriend.spatialPan)} · Closeness ${focusedFriend.friendshipStrength}%`
                  : friends.length > 0
                    ? 'Closer friends pan toward center'
                    : 'Add friends to hear stereo depth'}
          </span>
        </div>

        <div className="relative h-6 flex items-center select-none">
          <span className="font-mono text-[10px] text-[#6E7280] w-4 text-left shrink-0">L</span>
          <div className="relative flex-1 h-1.5 mx-2 rounded-full bg-[#23252C]">
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-0.5 h-3 bg-[#3A3E4A]"
            />
            {friends.map((friend) => {
              const pct = spatialAudioEnabled ? 50 + friend.spatialPan * 50 : 50;
              const isActive = activeSpeaker?.uid === friend.uid;
              const isFocus = selectedTargetUid === friend.uid;
              return (
                <div
                  key={friend.uid}
                  title={`${friend.displayName} · ${formatPanPosition(friend.spatialPan)} · Closeness ${friend.friendshipStrength}%`}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#121316] transition-[left,transform] duration-300"
                  style={{
                    left: `${Math.max(4, Math.min(96, pct))}%`,
                    width: isActive ? '14px' : isFocus ? '12px' : '9px',
                    height: isActive ? '14px' : isFocus ? '12px' : '9px',
                    backgroundColor: isActive
                      ? '#10B981'
                      : friend.online
                        ? friend.avatarColor
                        : '#525663',
                    opacity: friend.online ? 1 : 0.45,
                  }}
                />
              );
            })}
          </div>
          <span className="font-mono text-[10px] text-[#6E7280] w-4 text-right shrink-0">R</span>
        </div>
      </div>

      {!speakerUnlocked && (
        <button
          type="button"
          onClick={onUnlockSpeaker}
          className="mt-3 w-full min-h-[44px] rounded-xl bg-[#FF441F]/15 hover:bg-[#FF441F]/25 border border-[#FF441F]/40 text-[#FF7A5C] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <Volume2 className="w-4 h-4" />
          Tap here once to unlock automatic speaker playback
        </button>
      )}
    </section>
  );
}
