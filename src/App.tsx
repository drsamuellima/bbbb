import { useState } from 'react';
import { Bell, BellOff, Database, Radio } from 'lucide-react';
import { ActivityFeed } from './components/ActivityFeed';
import { FirebaseSetupDrawer } from './components/FirebaseSetupDrawer';
import { FriendsStrip } from './components/FriendsStrip';
import { HoldToTalkButton } from './components/HoldToTalkButton';
import { StartupMicGate } from './components/StartupMicGate';
import { WaveformStage } from './components/WaveformStage';
import { useWalkieTalkie } from './hooks/useWalkieTalkie';

export default function App() {
  const {
    identity,
    updateProfile,
    micPermission,
    micError,
    speakerUnlocked,
    needsStartupGate,
    requestMicAndUnlockAudio,
    enterListenOnly,
    status,
    toggleAvailability,
    transportMode,
    isConnected,
    friends,
    onlineAvailableFriends,
    selectedTargetUid,
    setSelectedTargetUid,
    isTalking,
    talkingSeconds,
    startTalking,
    stopTalking,
    activeSpeaker,
    waveformBars,
    audioLevel,
    activityLog,
    replayActivityEntry,
    addFriendByCode,
    removeFriend,
    friendFeedback,
    clearFriendFeedback,
  } = useWalkieTalkie();

  const [showFirebaseDrawer, setShowFirebaseDrawer] = useState(false);

  if (needsStartupGate) {
    return (
      <StartupMicGate
        initialName={identity.displayName}
        initialColor={identity.avatarColor}
        walkieCode={identity.code}
        micPermission={micPermission}
        micError={micError}
        onEnableMic={async (name, color) => {
          updateProfile(name, color);
          return requestMicAndUnlockAudio(name);
        }}
        onListenOnly={enterListenOnly}
      />
    );
  }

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
    <div className="min-h-dvh bg-[#F6F5F1] text-[#121316] flex flex-col">
      {/* Compact Sticky Top App Bar (56px) */}
      <header className="sticky top-0 z-30 h-14 bg-[#F6F5F1]/90 backdrop-blur-md border-b border-[#E5E3DC]">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center font-display font-bold text-xs shrink-0"
              style={{ backgroundColor: identity.avatarColor }}
            >
              <Radio className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-base tracking-tight truncate">
                  Chirp
                </h1>
                <span className="font-mono text-[11px] font-semibold text-[#64666E] tabular-nums hidden sm:inline">
                  {identity.displayName} · {identity.code}
                </span>
              </div>
              <p className="text-[11px] text-[#64666E] leading-none mt-0.5 truncate">
                {isConnected
                  ? transportMode === 'firebase-rtdb'
                    ? 'Firebase RTDB Live'
                    : 'Real-Time Relay Live'
                  : 'Reconnecting...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Available / Do Not Disturb Hardware Toggle */}
            <button
              type="button"
              onClick={toggleAvailability}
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
              aria-label="Firebase Realtime Database config info"
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-[#E5E3DC] hover:bg-[#ECEAE2] flex items-center justify-center text-[#121316] transition-colors"
            >
              <Database className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Console */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-4 pb-safe">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          {/* Left Column (Desktop) / Top (Mobile): Online Friends */}
          <div className="lg:col-span-5 space-y-4">
            <FriendsStrip
              myCode={identity.code}
              friends={friends}
              selectedTargetUid={selectedTargetUid}
              onSelectTarget={setSelectedTargetUid}
              onAddFriendByCode={addFriendByCode}
              onRemoveFriend={removeFriend}
              friendFeedback={friendFeedback}
              onClearFeedback={clearFriendFeedback}
            />

            <div className="hidden lg:block">
              <ActivityFeed entries={activityLog} onReplay={replayActivityEntry} />
            </div>
          </div>

          {/* Right Column (Desktop) / Primary Ergonomic Console (Mobile): Waveform + Hold-to-Talk */}
          <div className="lg:col-span-7 space-y-4 sm:space-y-5">
            <WaveformStage
              isTalking={isTalking}
              talkingSeconds={talkingSeconds}
              targetLabel={targetLabel}
              activeSpeaker={activeSpeaker}
              status={status}
              waveformBars={waveformBars}
              speakerUnlocked={speakerUnlocked}
              onUnlockSpeaker={() => void enterListenOnly()}
            />

            <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-6 shadow-sm">
              <HoldToTalkButton
                isTalking={isTalking}
                talkingSeconds={talkingSeconds}
                audioLevel={audioLevel}
                targetLabel={targetLabel}
                micPermission={micPermission}
                hasReachableFriends={onlineAvailableFriends.length > 0}
                onStartTalking={startTalking}
                onStopTalking={stopTalking}
                onRequestMic={() => requestMicAndUnlockAudio()}
              />
            </div>

            <div className="lg:hidden">
              <ActivityFeed entries={activityLog} onReplay={replayActivityEntry} />
            </div>
          </div>
        </div>
      </main>

      <FirebaseSetupDrawer
        open={showFirebaseDrawer}
        onClose={() => setShowFirebaseDrawer(false)}
        transportMode={transportMode}
      />
    </div>
  );
}
