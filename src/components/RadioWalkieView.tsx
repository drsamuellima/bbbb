import { useState } from 'react';
import { Bell, BellOff, Database, Mic, Radio, ShieldCheck, Volume2 } from 'lucide-react';
import { ActivityFeed } from './ActivityFeed';
import { FirebaseSetupDrawer } from './FirebaseSetupDrawer';
import { FriendsStrip } from './FriendsStrip';
import { HoldToTalkButton } from './HoldToTalkButton';
import { WaveformStage } from './WaveformStage';
import type { ActiveSpeakerInfo, MicPermissionState } from '../hooks/useWalkieTalkie';
import type {
  AvailabilityStatus,
  FriendView,
  TransportMode,
  VoiceActivityEntry,
} from '../../shared/walkieTypes';

interface RadioWalkieViewProps {
  walkieCode: string;
  micPermission: MicPermissionState;
  micError: string | null;
  speakerUnlocked: boolean;
  onRequestMic: () => Promise<boolean>;
  onUnlockSpeaker: () => Promise<void>;
  status: AvailabilityStatus;
  onToggleStatus: () => void;
  transportMode: TransportMode;
  isConnected: boolean;
  friends: FriendView[];
  onlineAvailableFriends: FriendView[];
  selectedTargetUid: string | 'ALL';
  onSelectTarget: (uid: string | 'ALL') => void;
  isTalking: boolean;
  talkingSeconds: number;
  onStartTalking: () => Promise<void>;
  onStopTalking: () => void;
  activeSpeaker: ActiveSpeakerInfo | null;
  waveformBars: number[];
  audioLevel: number;
  activityLog: VoiceActivityEntry[];
  onReplayEntry: (entry: VoiceActivityEntry) => Promise<void>;
  onAddFriendByCode: (code: string) => Promise<void>;
  onRemoveFriend: (uid: string) => Promise<void>;
  friendFeedback: { type: 'ok' | 'err'; text: string } | null;
  onClearFeedback: () => void;
}

export function RadioWalkieView({
  walkieCode,
  micPermission,
  micError,
  speakerUnlocked,
  onRequestMic,
  onUnlockSpeaker,
  status,
  onToggleStatus,
  transportMode,
  isConnected,
  friends,
  onlineAvailableFriends,
  selectedTargetUid,
  onSelectTarget,
  isTalking,
  talkingSeconds,
  onStartTalking,
  onStopTalking,
  activeSpeaker,
  waveformBars,
  audioLevel,
  activityLog,
  onReplayEntry,
  onAddFriendByCode,
  onRemoveFriend,
  friendFeedback,
  onClearFeedback,
}: RadioWalkieViewProps) {
  const [showFirebaseDrawer, setShowFirebaseDrawer] = useState(false);

  const targetFriend =
    selectedTargetUid === 'ALL'
      ? null
      : friends.find((f) => f.uid === selectedTargetUid) ?? null;

  const targetLabel = targetFriend
    ? targetFriend.displayName
    : onlineAvailableFriends.length > 0
      ? `All Online (${onlineAvailableFriends.length})`
      : 'All Friends';

  const isDnd = status === 'dnd';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Radio Top Status Strip */}
      <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#121316] text-white flex items-center justify-center shrink-0">
            <Radio className="w-5 h-5 text-[#FF441F]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-extrabold text-lg text-[#121316]">
                Walkie-Talkie Radio
              </h2>
              <span className="font-mono text-xs font-semibold text-[#64666E] tabular-nums">
                #{walkieCode}
              </span>
            </div>
            <p className="text-xs text-[#64666E]">
              {isConnected
                ? transportMode === 'firebase-rtdb'
                  ? 'Live via Firebase RTDB + WebRTC'
                  : 'Live via WebRTC + WebSocket Relay'
                : 'Connecting radio signaling...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleStatus}
            aria-pressed={isDnd}
            className={`min-h-[44px] px-3.5 rounded-2xl font-display font-bold text-xs sm:text-sm flex items-center gap-2 border transition-all ${
              isDnd
                ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                : 'bg-[#ECFDF5] text-[#065F46] border-[#10B981]/50 hover:bg-[#D1FAE5]'
            }`}
          >
            {isDnd ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            <span>{isDnd ? 'Do Not Disturb' : 'Available'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFirebaseDrawer(true)}
            aria-label="Firebase RTDB configuration info"
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] hover:bg-[#ECEAE2] flex items-center justify-center text-[#121316]"
          >
            <Database className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Startup / Inline Microphone Permission & Speaker Autoplay Prompt */}
      {micPermission !== 'granted' && (
        <div className="bg-[#121316] text-white rounded-3xl p-5 sm:p-6 border border-[#262932] shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#FF441F]">
                <Mic className="w-5 h-5" />
                <span className="font-display font-bold text-base text-white">
                  Enable Microphone &amp; Instant Speaker
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#A1A4AE] leading-relaxed">
                Grant mic permission once to speak live with friends and unlock automatic speaker playback without answering calls. Your mic stays muted unless Hold to Talk is pressed.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-[#D1D5DB]">
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5 text-[#10B981]" /> Instant Auto-Play
                </span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FF441F]" /> Muted Until Held
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onRequestMic()}
              className="min-h-[48px] px-5 rounded-2xl bg-[#FF441F] hover:bg-[#E63814] active:scale-[0.98] text-white font-display font-bold text-sm flex items-center justify-center gap-2 shrink-0 shadow-lg shadow-[#FF441F]/25 transition-all"
            >
              <Mic className="w-4 h-4" />
              Allow Mic &amp; Tune In
            </button>
          </div>

          {micError && (
            <p className="mt-3 text-xs font-medium text-[#FCA5A5] bg-[#7F1D1D]/40 border border-[#DC2626]/40 rounded-xl px-3 py-2">
              {micError}
            </p>
          )}
        </div>
      )}

      {/* Main Walkie-Talkie Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="lg:col-span-5 space-y-4">
          <FriendsStrip
            myCode={walkieCode}
            friends={friends}
            selectedTargetUid={selectedTargetUid}
            onSelectTarget={onSelectTarget}
            onAddFriendByCode={onAddFriendByCode}
            onRemoveFriend={onRemoveFriend}
            friendFeedback={friendFeedback}
            onClearFeedback={onClearFeedback}
          />

          <div className="hidden lg:block">
            <ActivityFeed entries={activityLog} onReplay={onReplayEntry} />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <WaveformStage
            isTalking={isTalking}
            talkingSeconds={talkingSeconds}
            targetLabel={targetLabel}
            activeSpeaker={activeSpeaker}
            status={status}
            waveformBars={waveformBars}
            speakerUnlocked={speakerUnlocked}
            onUnlockSpeaker={() => void onUnlockSpeaker()}
          />

          <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-6 shadow-sm">
            <HoldToTalkButton
              isTalking={isTalking}
              talkingSeconds={talkingSeconds}
              audioLevel={audioLevel}
              targetLabel={targetLabel}
              micPermission={micPermission}
              hasReachableFriends={onlineAvailableFriends.length > 0}
              onStartTalking={onStartTalking}
              onStopTalking={onStopTalking}
              onRequestMic={onRequestMic}
            />
          </div>

          <div className="lg:hidden">
            <ActivityFeed entries={activityLog} onReplay={onReplayEntry} />
          </div>
        </div>
      </div>

      <FirebaseSetupDrawer
        open={showFirebaseDrawer}
        onClose={() => setShowFirebaseDrawer(false)}
        transportMode={transportMode}
      />
    </div>
  );
}
