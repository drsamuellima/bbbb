import { useEffect, useState } from 'react';
import { useWordBattle } from './hooks/useGameSocket';
import { TopBar, type AppScreen } from './components/TopBar';
import { LandingView } from './components/LandingView';
import { CoupleGamesHubView } from './components/CoupleGamesHubView';
import { CoupleRoomView } from './components/CoupleRoomView';
import { CreateRoomView } from './components/CreateRoomView';
import { JoinRoomView } from './components/JoinRoomView';
import { WaitingRoomView } from './components/WaitingRoomView';
import { ActiveGameView } from './components/ActiveGameView';
import { RoundResultsView } from './components/RoundResultsView';
import { MatchResultsView } from './components/MatchResultsView';
import { StatsAndHistoryView } from './components/StatsAndHistoryView';
import { CustomPacksView } from './components/CustomPacksView';
import { HowToPlayModal } from './components/HowToPlayModal';

export default function App() {
  const {
    session,
    room,
    coupleRoom,
    socketStatus,
    toast,
    soundEnabled,
    setSoundEnabled,
    authFetch,
    updateMyProfile,
    createNewRoom,
    createCoupleGameRoom,
    joinExistingRoom,
    leaveRoom,
    sendAction,
  } = useWordBattle();

  const [screen, setScreen] = useState<AppScreen>('landing');
  const [inviteCode, setInviteCode] = useState<string>('');
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);

  // Detect ?join=ROOMCODE invitation links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    if (joinParam) {
      setInviteCode(joinParam.trim().toUpperCase());
      setScreen('join');
    }
  }, []);

  // Automatically enter room view when a room becomes active
  useEffect(() => {
    if (room || coupleRoom) {
      setScreen('room');
    }
  }, [room?.id, coupleRoom?.id]);

  function renderRoomScreen() {
    if (!session) return null;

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
        />
      );
    }

    if (room.status === 'round_complete') {
      return (
        <RoundResultsView
          room={room}
          onNextRound={() => sendAction({ type: 'next_round' })}
          onEndMatch={() => sendAction({ type: 'end_match' })}
        />
      );
    }

    return (
      <MatchResultsView
        room={room}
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
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#070B19] text-slate-100">
      <TopBar
        activeScreen={screen}
        hasActiveRoom={Boolean(room || coupleRoom)}
        onNavigate={(next) => setScreen(next)}
        onOpenHowToPlay={() => setHowToPlayOpen(true)}
      />

      {/* Global Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed top-16 right-4 left-4 z-50 flex justify-center sm:left-auto">
          <div
            role="status"
            className={`animate-pop pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-sm font-medium shadow-xl ${
              toast.level === 'error'
                ? 'border-rose-500/60 bg-rose-950/95 text-rose-100'
                : toast.level === 'warning'
                  ? 'border-amber-500/60 bg-amber-950/95 text-amber-100'
                  : toast.level === 'success'
                    ? 'border-emerald-500/60 bg-emerald-950/95 text-emerald-100'
                    : 'border-violet-500/60 bg-[#121A36] text-violet-100'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <div className={screen !== 'room' ? 'pb-16 md:pb-0' : ''}>
        {screen === 'room' && (room || coupleRoom) ? (
          renderRoomScreen()
        ) : screen === 'couple-games' ? (
          <CoupleGamesHubView
            session={session}
            onBack={() => setScreen('landing')}
            onJoinCode={() => setScreen('join')}
            onCreateCoupleRoom={async (gameId, totalRounds, profile, config) => {
              await createCoupleGameRoom(gameId, totalRounds, profile, config);
              setScreen('room');
            }}
          />
        ) : screen === 'create' ? (
          <CreateRoomView
            session={session}
            onBack={() => setScreen('landing')}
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
            authFetch={authFetch}
            onNavigate={(next) => setScreen(next)}
            onOpenHowToPlay={() => setHowToPlayOpen(true)}
          />
        )}
      </div>

      {/* Mobile Bottom Nav when outside active match */}
      {screen !== 'room' && (
        <nav className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t border-slate-800/90 bg-[#070B19]/95 backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={() => setScreen('landing')}
            className={`min-h-[48px] py-2 text-xs font-medium ${screen === 'landing' ? 'text-violet-300' : 'text-slate-400'}`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => setScreen('couple-games')}
            className={`min-h-[48px] py-2 text-xs font-medium ${screen === 'couple-games' ? 'text-violet-300' : 'text-slate-400'}`}
          >
            Couples
          </button>
          <button
            type="button"
            onClick={() => setScreen('create')}
            className={`min-h-[48px] py-2 text-xs font-medium ${screen === 'create' ? 'text-violet-300' : 'text-slate-400'}`}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setScreen('join')}
            className={`min-h-[48px] py-2 text-xs font-medium ${screen === 'join' ? 'text-violet-300' : 'text-slate-400'}`}
          >
            Join
          </button>
          <button
            type="button"
            onClick={() => setScreen('stats')}
            className={`min-h-[48px] py-2 text-xs font-medium ${screen === 'stats' ? 'text-violet-300' : 'text-slate-400'}`}
          >
            Stats
          </button>
        </nav>
      )}

      <HowToPlayModal open={howToPlayOpen} onClose={() => setHowToPlayOpen(false)} />
    </div>
  );
}
