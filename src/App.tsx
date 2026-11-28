import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Heart, Home, Radio, UserCircle2, Users } from 'lucide-react';
import type { CoupleGameId } from '../shared/coupleGames';
import { useWordBattle } from './hooks/useGameSocket';
import { TopBar, type AppScreen } from './components/TopBar';
import { LandingView } from './components/LandingView';
import { CoupleGamesHubView } from './components/CoupleGamesHubView';
import { CoupleRoomView } from './components/CoupleRoomView';
import { FriendsView } from './components/FriendsView';
import { LiveRoomsSection } from './components/LiveRoomsSection';
import { PartyLobbyView } from './components/PartyLobbyView';
import { CreateRoomView } from './components/CreateRoomView';
import { JoinRoomView } from './components/JoinRoomView';
import { WaitingRoomView } from './components/WaitingRoomView';
import { ActiveGameView } from './components/ActiveGameView';
import { RoundResultsView } from './components/RoundResultsView';
import { MatchResultsView } from './components/MatchResultsView';
import { StatsAndHistoryView } from './components/StatsAndHistoryView';
import { CustomPacksView } from './components/CustomPacksView';
import { HowToPlayModal } from './components/HowToPlayModal';
import { SoloStoryChainView } from './components/SoloStoryChainView';
import { getAvatarImage } from './utils/avatars';

export default function App() {
  const {
    session,
    room,
    coupleRoom,
    liveRooms,
    friendState,
    partyLobby,
    socketStatus,
    toast,
    soundEnabled,
    setSoundEnabled,
    setFriendsPollFast,
    authFetch,
    updateMyProfile,
    createNewRoom,
    createCoupleGameRoom,
    joinExistingRoom,
    leaveRoom,
    sendAction,
    refreshLiveRooms,
    searchPlayers,
    sendFriendRequest,
    cancelFriendRequest,
    respondFriendRequest,
    removeFriend,
    fetchFriendChat,
    sendFriendChat,
    reactFriendChat,
    pingFriendTyping,
    respondChatGameInvite,
    sendCoupleRequest,
    respondCoupleRequest,
    updateCoupleDetails,
    unlinkCouple,
    fetchRoomChat,
    sendRoomChat,
    fetchRoomRelationship,
    requestJoinFriend,
    respondJoinRequest,
    updatePartyLobby,
    launchPartyLobby,
    leavePartyLobby,
  } = useWordBattle();

  const [screen, setScreen] = useState<AppScreen>('landing');
  const [inviteCode, setInviteCode] = useState<string>('');
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [preselectedCoupleGame, setPreselectedCoupleGame] = useState<CoupleGameId | null>(null);
  const [chatTargetFriendId, setChatTargetFriendId] = useState<string | null>(null);
  const [joinReqBusyId, setJoinReqBusyId] = useState<string | null>(null);
  const [coupleReqBusyId, setCoupleReqBusyId] = useState<string | null>(null);
  const handledAddFriendRef = useRef(false);

  // Detect ?join=ROOMCODE invitation links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    if (joinParam) {
      setInviteCode(joinParam.trim().toUpperCase());
      setScreen('join');
    }
  }, []);

  // Detect ?addFriend=WB-XXXXXX shareable friend invite links once session initializes
  useEffect(() => {
    if (!session || handledAddFriendRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const addFriendCode = params.get('addFriend');
    if (!addFriendCode) return;

    handledAddFriendRef.current = true;
    const cleaned = addFriendCode.trim().toUpperCase();
    params.delete('addFriend');
    const qs = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);

    if (cleaned && cleaned !== (session.friendCode ?? '').toUpperCase()) {
      void sendFriendRequest(cleaned).finally(() => {
        setScreen('friends');
      });
    } else {
      setScreen('friends');
    }
  }, [session, sendFriendRequest]);

  // Automatically enter room view when a room becomes active
  useEffect(() => {
    if (room || coupleRoom) {
      setScreen('room');
    }
  }, [room?.id, coupleRoom?.id]);

  // Automatically enter shared party lobby when a friend join request is accepted
  useEffect(() => {
    if (partyLobby && !room && !coupleRoom) {
      setScreen('party-lobby');
    }
  }, [partyLobby?.lobbyCode, room, coupleRoom]);

  // Speed up friend polling while viewing Friends & Chat, and refresh live rooms when opening Home/Live Rooms
  useEffect(() => {
    setFriendsPollFast(screen === 'friends');
    if (screen === 'live-rooms' || screen === 'landing') {
      void refreshLiveRooms();
    }
  }, [screen, setFriendsPollFast, refreshLiveRooms]);

  const pendingFriendCount = friendState?.incomingFriendRequests.length ?? 0;
  const pendingCoupleRequests = friendState?.incomingCoupleRequests ?? [];
  const pendingJoinRequests = (friendState?.incomingJoinRequests ?? []).filter(
    (r) => r.status === 'pending'
  );
  const friendBadgeCount =
    pendingFriendCount + pendingJoinRequests.length + pendingCoupleRequests.length;
  const liveRoomCount = liveRooms.length;

  function renderRoomScreen() {
    if (!session) return null;

    const roomSocialProps = {
      fetchRoomRelationship,
      fetchRoomChat,
      sendRoomChat,
      onSendFriendRequest: sendFriendRequest,
      onSendCoupleRequest: sendCoupleRequest,
    };

    if (coupleRoom) {
      return (
        <CoupleRoomView
          room={coupleRoom}
          currentUserId={session.userId}
          socketStatus={socketStatus}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onUpdateConfig={(config, totalRounds) =>
            sendAction({ type: 'couple_update_config', config, totalRounds })
          }
          onStart={() => sendAction({ type: 'couple_start' })}
          onAction={(action) => sendAction({ type: 'couple_action', action })}
          onSendReaction={(emoji) => sendAction({ type: 'couple_reaction', emoji })}
          onNextRound={() => sendAction({ type: 'couple_next_round' })}
          onEndMatch={() => sendAction({ type: 'couple_end_match' })}
          onRematch={() => sendAction({ type: 'couple_rematch' })}
          onSwitchGame={(gameId, totalRounds) =>
            sendAction({ type: 'couple_switch_game', gameId, totalRounds })
          }
          onLeave={() => {
            leaveRoom();
            setScreen('landing');
          }}
          {...roomSocialProps}
        />
      );
    }

    if (!room) return null;

    if (room.status === 'waiting') {
      return (
        <WaitingRoomView
          room={room}
          currentUserId={session.userId}
          onStartMatch={() => sendAction({ type: 'start_match' })}
          onLeave={() => {
            leaveRoom();
            setScreen('landing');
          }}
          {...roomSocialProps}
        />
      );
    }

    if (room.status === 'active') {
      return (
        <ActiveGameView
          room={room}
          currentUserId={session.userId}
          socketStatus={socketStatus}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onRevealHint={() => sendAction({ type: 'reveal_hint' })}
          onRequestMcq={() => sendAction({ type: 'request_mcq' })}
          onAnswerMcq={(mcqId, selectedIndex) => sendAction({ type: 'answer_mcq', mcqId, selectedIndex })}
          onAskYesNo={(question) => sendAction({ type: 'ask_yes_no', question })}
          onSubmitGuess={(guess) => sendAction({ type: 'submit_guess', guess })}
          onPassTurn={() => sendAction({ type: 'pass_turn' })}
          onEndMatch={() => sendAction({ type: 'end_match' })}
          {...roomSocialProps}
        />
      );
    }

    if (room.status === 'round_complete') {
      return (
        <RoundResultsView
          room={room}
          currentUserId={session.userId}
          onNextRound={() => sendAction({ type: 'next_round' })}
          onEndMatch={() => sendAction({ type: 'end_match' })}
          {...roomSocialProps}
        />
      );
    }

    return (
      <MatchResultsView
        room={room}
        currentUserId={session.userId}
        onRematch={() => sendAction({ type: 'rematch' })}
        onSuddenDeathTiebreaker={() => sendAction({ type: 'sudden_death_tiebreaker' })}
        onCreateNewRoom={() => {
          leaveRoom();
          setScreen('create');
        }}
        onBackToHome={() => {
          leaveRoom();
          setScreen('landing');
        }}
        {...roomSocialProps}
      />
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FAFAFB] text-slate-900">
      <TopBar
        activeScreen={screen}
        session={session}
        hasActiveRoom={Boolean(room || coupleRoom)}
        hasPartyLobby={Boolean(partyLobby)}
        friendBadgeCount={friendBadgeCount}
        liveRoomCount={liveRoomCount}
        onNavigate={(next) => setScreen(next)}
        onOpenHowToPlay={() => setHowToPlayOpen(true)}
      />

      {/* Global Incoming Couple Invite Banner */}
      {pendingCoupleRequests.length > 0 && screen !== 'friends' && (
        <div className="border-b border-rose-200 bg-rose-50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-2.5">
              <img
                src={getAvatarImage(pendingCoupleRequests[0].fromAvatar)}
                alt={pendingCoupleRequests[0].fromDisplayName}
                className="h-8 w-8 rounded-xl object-cover"
              />
              <p className="text-xs font-bold text-slate-900 sm:text-sm">
                <Heart className="mr-1 inline h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                {pendingCoupleRequests[0].fromDisplayName} wants to link as a Couple (Met{' '}
                {pendingCoupleRequests[0].metDate})!
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={coupleReqBusyId === pendingCoupleRequests[0].id}
                onClick={async () => {
                  const id = pendingCoupleRequests[0].id;
                  setCoupleReqBusyId(id);
                  try {
                    await respondCoupleRequest(id, true);
                  } finally {
                    setCoupleReqBusyId(null);
                  }
                }}
                className="min-h-[34px] rounded-xl bg-[#FF4E1A] px-3.5 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-60"
              >
                Accept Couple
              </button>
              <button
                type="button"
                disabled={coupleReqBusyId === pendingCoupleRequests[0].id}
                onClick={async () => {
                  const id = pendingCoupleRequests[0].id;
                  setCoupleReqBusyId(id);
                  try {
                    await respondCoupleRequest(id, false);
                  } finally {
                    setCoupleReqBusyId(null);
                  }
                }}
                className="min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Incoming Friend Join-Request Banner (when outside active match/friends view) */}
      {pendingJoinRequests.length > 0 && screen !== 'friends' && screen !== 'party-lobby' && (
        <div className="border-b border-emerald-200 bg-emerald-50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-2.5">
              <img
                src={getAvatarImage(pendingJoinRequests[0].fromAvatar)}
                alt={pendingJoinRequests[0].fromDisplayName}
                className="h-8 w-8 rounded-xl object-cover"
              />
              <p className="text-xs font-bold text-slate-900 sm:text-sm">
                {pendingJoinRequests[0].fromDisplayName} wants to join you in a Shared Lobby!
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={joinReqBusyId === pendingJoinRequests[0].id}
                onClick={async () => {
                  const id = pendingJoinRequests[0].id;
                  setJoinReqBusyId(id);
                  try {
                    await respondJoinRequest(id, true);
                    setScreen('party-lobby');
                  } finally {
                    setJoinReqBusyId(null);
                  }
                }}
                className="min-h-[34px] rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                Accept &amp; Open Lobby
              </button>
              <button
                type="button"
                disabled={joinReqBusyId === pendingJoinRequests[0].id}
                onClick={async () => {
                  const id = pendingJoinRequests[0].id;
                  setJoinReqBusyId(id);
                  try {
                    await respondJoinRequest(id, false);
                  } finally {
                    setJoinReqBusyId(null);
                  }
                }}
                className="min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed top-16 right-4 left-4 z-50 flex justify-center sm:left-auto">
          <div
            role="status"
            className={`animate-pop pointer-events-auto max-w-md rounded-2xl border px-4 py-2.5 text-sm font-semibold shadow-lg ${
              toast.level === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : toast.level === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : toast.level === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-[#FF4E1A]/30 bg-white text-slate-900'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <div className={screen !== 'room' ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8' : 'pb-[env(safe-area-inset-bottom)]'}>
        {screen === 'room' && (room || coupleRoom) ? (
          renderRoomScreen()
        ) : screen === 'party-lobby' && partyLobby && session ? (
          <PartyLobbyView
            lobby={partyLobby}
            currentUserId={session.userId}
            onUpdateSelection={updatePartyLobby}
            onLaunch={async () => {
              await launchPartyLobby();
              setScreen('room');
            }}
            onLeave={() => {
              leavePartyLobby();
              setScreen('landing');
            }}
          />
        ) : screen === 'story-chain' ? (
          <SoloStoryChainView
            session={session}
            friendState={friendState}
            authFetch={authFetch}
            onSendFriendChat={sendFriendChat}
            onPlayLiveWithPartner={() => {
              setPreselectedCoupleGame('sentence_chain');
              setSearchFilter('');
              setScreen('couple-games');
            }}
            onBack={() => setScreen('couple-games')}
          />
        ) : screen === 'couple-games' ? (
          <CoupleGamesHubView
            session={session}
            initialSearch={searchFilter}
            initialGameId={preselectedCoupleGame}
            onClearInitialGame={() => setPreselectedCoupleGame(null)}
            onJoinCode={() => setScreen('join')}
            onCreateWordBattle={() => setScreen('create')}
            onOpenSoloStoryChain={() => setScreen('story-chain')}
            onCreateCoupleRoom={async (gameId, totalRounds, profile, config) => {
              await createCoupleGameRoom(gameId, totalRounds, profile, config);
              setScreen('room');
            }}
          />
        ) : screen === 'friends' ? (
          <FriendsView
            session={session}
            friendState={friendState}
            initialChatFriendId={chatTargetFriendId}
            onClearInitialChatFriend={() => setChatTargetFriendId(null)}
            onSearchPlayers={searchPlayers}
            onSendFriendRequest={sendFriendRequest}
            onCancelFriendRequest={cancelFriendRequest}
            onRespondFriendRequest={respondFriendRequest}
            onRemoveFriend={removeFriend}
            onRequestJoinFriend={requestJoinFriend}
            onRespondJoinRequest={respondJoinRequest}
            onFetchChat={fetchFriendChat}
            onSendChat={sendFriendChat}
            onReactChat={reactFriendChat}
            onPingTyping={pingFriendTyping}
            onRespondChatGameInvite={respondChatGameInvite}
            onSendCoupleRequest={sendCoupleRequest}
            onRespondCoupleRequest={respondCoupleRequest}
            onUpdateCoupleDetails={updateCoupleDetails}
            onUnlinkCouple={unlinkCouple}
          />
        ) : screen === 'live-rooms' ? (
          <LiveRoomsSection
            rooms={liveRooms}
            onRefresh={refreshLiveRooms}
            onJoinRoom={async (roomCode) => {
              await joinExistingRoom(roomCode);
              setScreen('room');
            }}
          />
        ) : screen === 'create' ? (
          <CreateRoomView
            session={session}
            onBack={() => setScreen('couple-games')}
            onCreate={async (profile, settings) => {
              await createNewRoom(profile, settings);
              setScreen('room');
            }}
          />
        ) : screen === 'join' ? (
          <JoinRoomView
            session={session}
            initialRoomCode={inviteCode}
            onBack={() => setScreen('landing')}
            onJoin={async (code, profile) => {
              await joinExistingRoom(code, profile);
              if (window.location.search) {
                window.history.replaceState({}, '', window.location.pathname);
              }
              setScreen('room');
            }}
          />
        ) : screen === 'stats' ? (
          <StatsAndHistoryView
            authFetch={authFetch}
            friendCode={friendState?.myFriendCode ?? session?.friendCode}
            coupleProfile={friendState?.coupleProfile ?? null}
            incomingCoupleRequests={friendState?.incomingCoupleRequests ?? []}
            outgoingCoupleRequests={friendState?.outgoingCoupleRequests ?? []}
            friends={friendState?.friends ?? []}
            onRespondCoupleRequest={respondCoupleRequest}
            onSendCoupleRequest={sendCoupleRequest}
            onUpdateCoupleDetails={updateCoupleDetails}
            onUnlinkCouple={unlinkCouple}
            onOpenFriends={() => setScreen('friends')}
            onOpenSoloStoryChain={() => setScreen('story-chain')}
            onUpdateProfile={updateMyProfile}
            onBack={() => setScreen('landing')}
          />
        ) : screen === 'packs' ? (
          <CustomPacksView
            authFetch={authFetch}
            onBack={() => setScreen('landing')}
            onUseInNewGame={() => setScreen('create')}
          />
        ) : (
          <LandingView
            session={session}
            liveRooms={liveRooms}
            friendState={friendState}
            authFetch={authFetch}
            onNavigate={(next) => setScreen(next)}
            onQuickSelectCoupleGame={(gameId) => {
              setPreselectedCoupleGame(gameId);
              setSearchFilter('');
              setScreen('couple-games');
            }}
            onOpenSoloStoryChain={() => setScreen('story-chain')}
            onSearchSubmit={(query) => {
              setSearchFilter(query);
              setPreselectedCoupleGame(null);
              setScreen('couple-games');
            }}
            onOpenFriendChat={(friendUserId) => {
              setChatTargetFriendId(friendUserId);
              setScreen('friends');
            }}
            onOpenHowToPlay={() => setHowToPlayOpen(true)}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar with Live Rooms in the bottom-right corner */}
      {screen !== 'room' && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed right-0 bottom-0 left-0 z-30 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-5 border-t border-slate-200 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
        >
          <button
            type="button"
            onClick={() => setScreen('landing')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              screen === 'landing' ? 'text-[#FF4E1A]' : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full ${
                screen === 'landing' ? 'bg-[#FFF3EE]' : ''
              }`}
            >
              <Home className="h-4.5 w-4.5" />
            </span>
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('couple-games')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              screen === 'couple-games' || screen === 'create'
                ? 'text-[#FF4E1A]'
                : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full ${
                screen === 'couple-games' || screen === 'create' ? 'bg-[#FFF3EE]' : ''
              }`}
            >
              <Gamepad2 className="h-4.5 w-4.5" />
            </span>
            <span>Find Game</span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('friends')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              screen === 'friends' ? 'text-[#FF4E1A]' : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            <span
              className={`relative flex h-7 w-11 items-center justify-center rounded-full ${
                screen === 'friends' ? 'bg-[#FFF3EE]' : ''
              }`}
            >
              <Users className="h-4.5 w-4.5" />
              {friendBadgeCount > 0 && (
                <span className="absolute -top-0.5 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF4E1A] px-1 text-[9px] font-extrabold text-white">
                  {friendBadgeCount}
                </span>
              )}
            </span>
            <span>Friends</span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('stats')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              screen === 'stats' ? 'text-[#FF4E1A]' : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full ${
                screen === 'stats' ? 'bg-[#FFF3EE]' : ''
              }`}
            >
              <UserCircle2 className="h-4.5 w-4.5" />
            </span>
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('live-rooms')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              screen === 'live-rooms' || screen === 'join'
                ? 'text-[#FF4E1A]'
                : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            <span
              className={`relative flex h-7 w-11 items-center justify-center rounded-full ${
                screen === 'live-rooms' || screen === 'join' ? 'bg-[#FFF3EE]' : ''
              }`}
            >
              <Radio className="h-4.5 w-4.5" />
              {liveRoomCount > 0 && (
                <span className="absolute top-0 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
              )}
            </span>
            <span>Live Rooms</span>
          </button>
        </nav>
      )}

      <HowToPlayModal open={howToPlayOpen} onClose={() => setHowToPlayOpen(false)} />
    </div>
  );
}
