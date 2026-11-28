import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, Gamepad2, MessageCircle, Radio, User, Volume2 } from 'lucide-react';
import { getAvatarImage } from '../shared/gameCatalog';
import { CoupleGameArena } from './components/CoupleGameArena';
import { FriendsChatView } from './components/FriendsChatView';
import { GamesHubView } from './components/GamesHubView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { ProfileView } from './components/ProfileView';
import { RadioWalkieView } from './components/RadioWalkieView';
import { WordBattleArena } from './components/WordBattleArena';
import { useWalkieTalkie } from './hooks/useWalkieTalkie';
import { apiRequest, setInMemorySessionToken } from './lib/apiClient';
import type {
  CoupleRoomPublicState,
  GameCatalogItem,
  UserProfile,
  WordBattlePublicRoom,
} from '../shared/shortDistanceTypes';

type AppTab = 'games' | 'radio' | 'friends' | 'profile';

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('games');

  const [activeWordRoom, setActiveWordRoom] = useState<WordBattlePublicRoom | null>(null);
  const [activeCoupleRoom, setActiveCoupleRoom] = useState<CoupleRoomPublicState | null>(null);

  const [friendsSyncSignal, setFriendsSyncSignal] = useState(0);
  const [chatSyncSignal, setChatSyncSignal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ profile: UserProfile }>('/api/session', { method: 'POST', body: '{}' })
      .then((res) => {
        if (cancelled) return;
        setInMemorySessionToken(res.profile.sessionToken);
        setProfile(res.profile);

        const params = new URLSearchParams(window.location.search);
        const addCode = params.get('add');
        if (addCode) {
          void apiRequest('/api/friends/connect', {
            method: 'POST',
            body: JSON.stringify({ code: addCode }),
          })
            .then(() => {
              setFriendsSyncSignal((n) => n + 1);
            })
            .catch(() => {});
          window.history.replaceState({}, '', window.location.pathname);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'Unable to connect to ShortDistance server.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const walkieIdentity = useMemo(() => {
    if (!profile) return null;
    return {
      uid: profile.userId,
      code: profile.walkieCode,
      displayName: profile.displayName,
      avatarColor: profile.accentColor,
    };
  }, [profile?.userId, profile?.walkieCode, profile?.displayName, profile?.accentColor]);

  const handleServerAppEvent = useCallback(
    (ev: { type: 'room_updated' | 'chat_updated' | 'friends_updated'; roomCode?: string }) => {
      if (ev.type === 'friends_updated') {
        setFriendsSyncSignal((n) => n + 1);
      } else if (ev.type === 'chat_updated') {
        setChatSyncSignal((n) => n + 1);
      } else if (ev.type === 'room_updated' && ev.roomCode) {
        if (activeWordRoom?.roomCode === ev.roomCode) {
          void apiRequest<{ room: WordBattlePublicRoom }>(`/api/rooms/word-battle/${ev.roomCode}`)
            .then((r) => setActiveWordRoom(r.room))
            .catch(() => {});
        }
        if (activeCoupleRoom?.roomCode === ev.roomCode) {
          void apiRequest<{ room: CoupleRoomPublicState }>(`/api/rooms/couple/${ev.roomCode}`)
            .then((r) => setActiveCoupleRoom(r.room))
            .catch(() => {});
        }
      }
    },
    [activeWordRoom?.roomCode, activeCoupleRoom?.roomCode]
  );

  const walkie = useWalkieTalkie({
    identity: walkieIdentity,
    defaultStatus: profile?.radioAutoPlay === false ? 'dnd' : 'available',
    radioJoinSound: profile?.radioJoinSound ?? 'cb-chirp',
    onAppEvent: handleServerAppEvent,
  });

  const handleLaunchGame = async (game: GameCatalogItem) => {
    if (game.id === 'word_battle') {
      const res = await apiRequest<{ room: WordBattlePublicRoom }>('/api/rooms/word-battle', {
        method: 'POST',
        body: JSON.stringify({ category: 'All', totalRounds: game.defaultRounds }),
      });
      setActiveCoupleRoom(null);
      setActiveWordRoom(res.room);
      return;
    }
    const res = await apiRequest<{ room: CoupleRoomPublicState }>('/api/rooms/couple', {
      method: 'POST',
      body: JSON.stringify({ gameId: game.id, totalRounds: game.defaultRounds }),
    });
    setActiveWordRoom(null);
    setActiveCoupleRoom(res.room);
  };

  const handleJoinRoomCode = async (roomCode: string, gameIdHint?: string) => {
    if (gameIdHint === 'word_battle') {
      const res = await apiRequest<{ room: WordBattlePublicRoom }>('/api/rooms/word-battle/join', {
        method: 'POST',
        body: JSON.stringify({ roomCode }),
      });
      setActiveCoupleRoom(null);
      setActiveWordRoom(res.room);
      setActiveTab('games');
      return;
    }

    try {
      const res = await apiRequest<{ room: CoupleRoomPublicState }>('/api/rooms/couple/join', {
        method: 'POST',
        body: JSON.stringify({ roomCode }),
      });
      setActiveWordRoom(null);
      setActiveCoupleRoom(res.room);
      setActiveTab('games');
    } catch {
      const res = await apiRequest<{ room: WordBattlePublicRoom }>('/api/rooms/word-battle/join', {
        method: 'POST',
        body: JSON.stringify({ roomCode }),
      });
      setActiveCoupleRoom(null);
      setActiveWordRoom(res.room);
      setActiveTab('games');
    }
  };

  const handleStartWalkieWithFriend = (friendUid: string) => {
    walkie.setSelectedTargetUid(friendUid);
    setActiveTab('radio');
  };

  if (bootError) {
    return (
      <div className="min-h-dvh bg-[#F6F5F1] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-6 max-w-md text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FF441F]/10 text-[#FF441F] flex items-center justify-center">
            <Radio className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <p className="font-display font-bold text-lg text-[#121316]">Connection Issue</p>
            <p className="text-xs text-[#64666E] mt-1">{bootError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBootError(null);
              window.location.reload();
            }}
            className="w-full py-2.5 bg-[#FF441F] text-white rounded-xl text-xs font-bold hover:bg-[#E03A17] active:scale-95 transition-all"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-dvh bg-[#F6F5F1] flex items-center justify-center p-6">
        <p className="font-display font-bold text-sm text-[#64666E]">Loading ShortDistance...</p>
      </div>
    );
  }

  const isDnd = walkie.status === 'dnd';

  return (
    <div className="min-h-dvh bg-[#F6F5F1] text-[#121316] flex flex-col">
      {/* Compact Sticky Header (56px) */}
      <header className="sticky top-0 z-30 h-14 bg-[#F6F5F1]/90 backdrop-blur-md border-b border-[#E5E3DC]">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveWordRoom(null);
              setActiveCoupleRoom(null);
              setActiveTab('games');
            }}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <img
              src={getAvatarImage(profile.avatar)}
              alt={profile.displayName}
              className="w-9 h-9 rounded-xl object-cover border border-[#E5E3DC] shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display font-extrabold text-base tracking-tight leading-none">
                ShortDistance
              </p>
              <p className="text-[11px] text-[#64666E] mt-0.5 truncate">
                {profile.displayName} · <span className="font-mono">{profile.friendCode}</span>
              </p>
            </div>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center gap-1.5">
            {(
              [
                { id: 'games', label: 'Games', Icon: Gamepad2 },
                { id: 'radio', label: 'Walkie Radio', Icon: Radio },
                { id: 'friends', label: 'Friends & Chat', Icon: MessageCircle },
                { id: 'profile', label: 'Profile', Icon: User },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    if (id !== 'games') {
                      setActiveWordRoom(null);
                      setActiveCoupleRoom(null);
                    }
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl font-display font-bold text-xs flex items-center gap-1.5 transition-colors ${
                    active ? 'bg-[#121316] text-white' : 'text-[#121316] hover:bg-[#ECEAE2]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Quick Radio Availability + PWA Install */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={walkie.toggleAvailability}
              aria-pressed={isDnd}
              className={`min-h-[40px] px-3 rounded-xl font-display font-bold text-xs flex items-center gap-1.5 border transition-colors shrink-0 ${
                isDnd
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                  : 'bg-[#ECFDF5] text-[#065F46] border-[#10B981]/50'
              }`}
            >
              {isDnd ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isDnd ? 'Radio DND' : 'Radio Open'}</span>
              <span className="sm:hidden">{isDnd ? 'DND' : 'Open'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Background Live Speaker / Hands-Free Banner */}
      {(walkie.activeSpeaker || walkie.isHandsFreeLive) && activeTab !== 'radio' && (
        <div className="bg-[#121316] text-white border-b border-[#23252C]">
          <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Volume2 className="w-4 h-4 text-[#10B981] shrink-0" />
              <p className="text-xs sm:text-sm font-semibold truncate">
                {walkie.activeSpeaker
                  ? `${walkie.activeSpeaker.displayName} is speaking on Walkie Radio...`
                  : 'Hands-Free Mic is live across tabs & outside browser'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('radio')}
              className="min-h-[34px] px-3 rounded-xl bg-[#FF441F] text-white font-display font-bold text-xs shrink-0"
            >
              Open Radio
            </button>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-4 pb-24 md:pb-8">
        {activeTab === 'games' && activeWordRoom ? (
          <WordBattleArena
            profile={profile}
            room={activeWordRoom}
            onRoomUpdated={setActiveWordRoom}
            onExit={() => setActiveWordRoom(null)}
          />
        ) : activeTab === 'games' && activeCoupleRoom ? (
          <CoupleGameArena
            profile={profile}
            room={activeCoupleRoom}
            onRoomUpdated={setActiveCoupleRoom}
            onExit={() => setActiveCoupleRoom(null)}
          />
        ) : activeTab === 'games' ? (
          <GamesHubView
            onLaunchGame={(game) => void handleLaunchGame(game)}
            onJoinRoomCode={(code) => handleJoinRoomCode(code)}
            onOpenRadio={() => setActiveTab('radio')}
          />
        ) : activeTab === 'radio' ? (
          <RadioWalkieView
            walkieCode={profile.walkieCode}
            micPermission={walkie.micPermission}
            micError={walkie.micError}
            speakerUnlocked={walkie.speakerUnlocked}
            onRequestMic={walkie.requestMicAndUnlockAudio}
            onUnlockSpeaker={walkie.unlockSpeakerOnly}
            status={walkie.status}
            onToggleStatus={walkie.toggleAvailability}
            spatialAudioEnabled={walkie.spatialAudioEnabled}
            onToggleSpatialAudio={walkie.toggleSpatialAudio}
            onAuditionFriendSpatial={walkie.auditionFriendSpatial}
            transportMode={walkie.transportMode}
            isConnected={walkie.isConnected}
            friends={walkie.friends}
            onlineAvailableFriends={walkie.onlineAvailableFriends}
            selectedTargetUid={walkie.selectedTargetUid}
            onSelectTarget={walkie.setSelectedTargetUid}
            isTalking={walkie.isTalking}
            isHandsFreeLive={walkie.isHandsFreeLive}
            onToggleHandsFreeLive={walkie.toggleHandsFreeLive}
            pipSupported={walkie.pipSupported}
            pipActive={walkie.pipActive}
            onOpenFloatingRadio={walkie.openFloatingRadioWindow}
            notificationPermission={walkie.notificationPermission}
            onRequestNotifications={walkie.requestNotificationPermission}
            talkingSeconds={walkie.talkingSeconds}
            onStartTalking={walkie.startTalking}
            onStopTalking={walkie.stopTalking}
            activeSpeaker={walkie.activeSpeaker}
            waveformBars={walkie.waveformBars}
            audioLevel={walkie.audioLevel}
            activityLog={walkie.activityLog}
            onReplayEntry={walkie.replayActivityEntry}
            onAddFriendByCode={walkie.addFriendByCode}
            onRemoveFriend={walkie.removeFriend}
            friendFeedback={walkie.friendFeedback}
            onClearFeedback={walkie.clearFriendFeedback}
          />
        ) : activeTab === 'friends' ? (
          <FriendsChatView
            profile={profile}
            refreshSignal={friendsSyncSignal}
            chatSyncSignal={chatSyncSignal}
            onStartWalkieWithFriend={handleStartWalkieWithFriend}
            onJoinInviteRoom={(gameId, roomCode) => handleJoinRoomCode(roomCode, gameId)}
          />
        ) : (
          <ProfileView
            profile={profile}
            onProfileUpdated={setProfile}
            onOpenRadio={() => setActiveTab('radio')}
          />
        )}
      </main>

      <OfflineIndicator />

      {/* Fixed Mobile Bottom Tab Bar (Natural Thumb Zone) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E3DC] pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {(
            [
              { id: 'games', label: 'Games', Icon: Gamepad2 },
              { id: 'radio', label: 'Radio', Icon: Radio },
              { id: 'friends', label: 'Chat', Icon: MessageCircle },
              { id: 'profile', label: 'Profile', Icon: User },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            const hasLiveSpeaker = id === 'radio' && Boolean(walkie.activeSpeaker || walkie.isHandsFreeLive);
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  if (id !== 'games') {
                    setActiveWordRoom(null);
                    setActiveCoupleRoom(null);
                  }
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#FF441F]' : 'text-[#64666E]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-[22px] h-[22px]" />
                  {hasLiveSpeaker && (
                    <span className="w-2 h-2 rounded-full bg-[#10B981] absolute -top-0.5 -right-1" />
                  )}
                </div>
                <span className="text-[10px] font-bold tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
