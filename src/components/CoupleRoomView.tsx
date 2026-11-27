import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  LogOut,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  COUPLE_GAMES_CATALOG,
  type CoupleActionPayload,
  type CoupleGameId,
  type CoupleRoomConfig,
  type PublicCoupleRoomState,
} from '../../shared/coupleGames';
import type { SocketStatus } from '../hooks/useGameSocket';
import { soundEngine } from '../utils/sound';
import { PlayerAvatar } from './PlayerAvatar';
import { ThreeArenaCanvas, type ThreeArenaHandle } from './ThreeArenaCanvas';
import { PromptSyncBoards } from './couple-games/PromptSyncBoards';
import { SpectrumAndClueBoards } from './couple-games/SpectrumAndClueBoards';
import { SketchBoard } from './couple-games/SketchBoard';
import { BoardGames } from './couple-games/BoardGames';
import { HeartbeatSyncBoard } from './couple-games/HeartbeatSyncBoard';

interface CoupleRoomViewProps {
  room: PublicCoupleRoomState;
  currentUserId: string;
  socketStatus: SocketStatus;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onUpdateConfig: (config: Partial<CoupleRoomConfig>, totalRounds?: number) => void;
  onStart: () => void;
  onAction: (action: CoupleActionPayload) => void;
  onSendReaction: (emoji: string) => void;
  onNextRound: () => void;
  onEndMatch: () => void;
  onRematch: () => void;
  onSwitchGame: (gameId: CoupleGameId, totalRounds?: number) => void;
  onLeave: () => void;
}

const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👏', '✨'];

export function CoupleRoomView({
  room,
  currentUserId,
  socketStatus,
  soundEnabled,
  onToggleSound,
  onUpdateConfig,
  onStart,
  onAction,
  onSendReaction,
  onNextRound,
  onEndMatch,
  onRematch,
  onSwitchGame,
  onLeave,
}: CoupleRoomViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [dialPreview, setDialPreview] = useState(50);
  const [timerLeft, setTimerLeft] = useState<number | null>(null);
  const [launching, setLaunching] = useState(false);
  const [visibleReaction, setVisibleReaction] = useState<PublicCoupleRoomState['lastReaction']>(null);

  const arenaRef = useRef<ThreeArenaHandle | null>(null);
  const prevRoundStageRef = useRef<string | null>(null);

  const def = COUPLE_GAMES_CATALOG.find((g) => g.id === room.gameId);
  const isHost = room.hostUserId === currentUserId;
  const me = room.players.find((p) => p.userId === currentUserId) ?? room.players[0];
  const partner = room.players.find((p) => p.id !== me?.id);
  const inviteUrl = `${window.location.origin}/?join=${room.roomCode}`;

  // Keyboard shortcut 'H' to toggle Zen Mode HUD over 3D arena
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setHudHidden((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Round completion confetti & streak chimes
  useEffect(() => {
    const sig = `${room.status}:${room.currentRoundNumber}`;
    if (prevRoundStageRef.current === sig) return;
    prevRoundStageRef.current = sig;

    if (room.status === 'round_complete') {
      if (room.syncStreak > 0) {
        soundEngine.playMatchStreak(room.syncStreak);
      } else {
        soundEngine.playSuccess();
      }
    } else if (room.status === 'completed') {
      soundEngine.playSuccess();
      confetti({ particleCount: 80, spread: 72, origin: { y: 0.62 } });
    }
  }, [room.status, room.currentRoundNumber, room.syncStreak]);

  // Show incoming partner reaction briefly
  useEffect(() => {
    if (!room.lastReaction) return;
    const age = Date.now() - room.lastReaction.createdAtMs;
    if (age > 6000) return;
    setVisibleReaction(room.lastReaction);
    const id = window.setTimeout(() => {
      setVisibleReaction((curr) => (curr?.id === room.lastReaction?.id ? null : curr));
    }, 3200);
    return () => window.clearTimeout(id);
  }, [room.lastReaction?.id]);

  // Optional turn/round pace indicator
  useEffect(() => {
    const sec = room.config?.turnTimerSec ?? 0;
    const started = room.roundData?.roundStartedAtMs;
    if (!sec || !started || room.status !== 'active') {
      setTimerLeft(null);
      return;
    }
    const update = () => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setTimerLeft(Math.max(0, sec - elapsed));
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [room.config?.turnTimerSec, room.roundData?.roundStartedAtMs, room.status]);

  async function copyText(text: string, type: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      // Clipboard unsupported
    }
  }

  // 1. Waiting Lobby
  if (room.status === 'waiting') {
    const p1 = room.players.find((p) => p.seat === 1) ?? room.players[0];
    const p2 = room.players.find((p) => p.seat === 2);

    return (
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
            <div>
              <p className="text-sm font-medium text-violet-300">
                {def?.category ?? 'Couple Game'} · {room.totalRounds} Rounds · {room.config.deckTheme.toUpperCase()} Deck
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">{room.gameTitle}</h1>
              <p className="mt-1.5 text-sm text-slate-400">{def?.howToPlay}</p>
            </div>
            <button
              type="button"
              onClick={onLeave}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0A1022] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Leave
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
              <span className="block text-xs font-medium text-slate-400">Room Code</span>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="font-mono text-2xl font-bold tracking-[0.2em] text-white">{room.roomCode}</span>
                <button
                  type="button"
                  onClick={() => copyText(room.roomCode, 'code')}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-violet-500"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy Code'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
              <span className="block text-xs font-medium text-slate-400">Partner Invite Link</span>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="truncate font-mono text-xs text-slate-300">{inviteUrl}</span>
                <button
                  type="button"
                  onClick={() => copyText(inviteUrl, 'link')}
                  className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/15 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/25"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {[p1, p2].map((player, idx) =>
              player ? (
                <div
                  key={player.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
                    idx === 0 ? 'border-violet-500/40 bg-[#0A1022]' : 'border-blue-500/40 bg-[#0A1022]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <PlayerAvatar avatarId={player.avatar} name={player.displayName} size="lg" highlighted />
                    <div className="min-w-0">
                      <p className={`text-xs font-medium ${idx === 0 ? 'text-violet-300' : 'text-blue-300'}`}>
                        Player {player.seat} {player.seat === 1 ? '· Host' : '· Partner'}
                      </p>
                      <p className="truncate font-display text-lg font-bold text-white">{player.displayName}</p>
                      <p className="truncate text-xs text-slate-400">{player.locationLabel}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-xs font-bold ${
                      player.ready ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {player.ready ? 'READY' : 'WAITING'}
                  </span>
                </div>
              ) : (
                <div
                  key="empty"
                  className="flex items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0A1022]/60 p-6 text-center"
                >
                  <div>
                    <p className="font-display text-base font-semibold text-slate-300">Waiting for your partner...</p>
                    <p className="mt-1 text-xs text-slate-500">Share the code or invite link above to join together</p>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Live Host Lobby Controls */}
          {isHost && def && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A1022] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-400">Rounds:</span>
                {def.roundOptions.map((rOpt) => (
                  <button
                    key={rOpt}
                    type="button"
                    onClick={() => onUpdateConfig({}, rOpt)}
                    className={`min-h-[34px] rounded-lg border px-2.5 font-mono font-bold ${
                      room.totalRounds === rOpt
                        ? 'border-violet-500 bg-violet-600/20 text-white'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    {rOpt}
                  </button>
                ))}
              </div>

              {def.tacticalLabel && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      variant: room.config.variant === 'tactical' ? 'standard' : 'tactical',
                    })
                  }
                  className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold ${
                    room.config.variant === 'tactical'
                      ? 'border-violet-500 bg-violet-600/20 text-violet-200'
                      : 'border-slate-800 text-slate-400'
                  }`}
                >
                  {room.config.variant === 'tactical' ? def.tacticalLabel : 'Classic Rules'}
                </button>
              )}
            </div>
          )}

          <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 sm:flex-row">
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_ready' })}
              className={`min-h-[46px] w-full rounded-xl border px-5 text-sm font-semibold transition-colors sm:w-auto ${
                me?.ready
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-100'
                  : 'border-slate-700 bg-[#0A1022] text-slate-200 hover:border-violet-500'
              }`}
            >
              {me?.ready ? 'Ready! (Tap to Unready)' : 'Mark Myself Ready'}
            </button>

            {isHost ? (
              <button
                type="button"
                disabled={!p2 || launching}
                onClick={() => {
                  if (!p2 || launching) return;
                  setLaunching(true);
                  onStart();
                  window.setTimeout(() => setLaunching(false), 3500);
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-3 text-base font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98] disabled:opacity-40 sm:w-auto"
              >
                <Play className="h-4 w-4 fill-current" />
                {launching ? 'Launching 3D Arena...' : p2 ? 'Launch 3D Arena' : 'Waiting for Partner...'}
              </button>
            ) : (
              <p className="text-sm font-medium text-blue-300">
                Waiting for {p1?.displayName ?? 'host'} to launch the 3D Arena...
              </p>
            )}
          </div>
        </div>
      </main>
    );
  }

  // 2. Completed Match Summary + In-Room Switch Game
  if (room.status === 'completed') {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    const isTie = sorted.length >= 2 && sorted[0].score === sorted[1].score;
    const winner = isTie ? null : sorted[0];
    const summary = room.matchSummary;

    return (
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 text-white">
              <Trophy className="h-7 w-7" />
            </div>
            <p className="mt-4 text-sm font-medium text-violet-300">
              {room.gameTitle} · {room.currentRoundNumber} Rounds Played
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold text-white">
              {isTie ? 'Perfectly Balanced Draw!' : `${winner?.displayName} Takes the Crown!`}
            </h1>
          </div>

          {/* Match Metrics Bar */}
          <div className="mt-6 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3.5">
              <p className="text-xs text-slate-400">Chemistry Score</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                {summary?.compatibilityPct ?? 80}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3.5">
              <p className="text-xs text-slate-400">Sync Alignments</p>
              <p className="mt-1 font-mono text-2xl font-bold text-violet-300 tabular-nums">
                {room.syncMatchesCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3.5">
              <p className="text-xs text-slate-400">Best Streak</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {room.maxSyncStreak}x
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {room.players.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0A1022] p-4">
                <div className="flex items-center gap-3">
                  <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="md" highlighted={winner?.id === p.id} />
                  <div>
                    <p className="font-display text-base font-bold text-white">{p.displayName}</p>
                    <p className="text-xs text-slate-400">
                      {p.locationLabel} · {p.roundsWon} rounds won
                    </p>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-2xl font-bold text-violet-300">{p.score}</p>
                  <p className="text-xs text-slate-400">pts</p>
                </div>
              </div>
            ))}
          </div>

          {/* Round-by-Round Breakdown */}
          {summary && summary.rounds.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-slate-800 pt-5">
              <p className="text-xs font-semibold text-slate-400">Round-by-Round Timeline</p>
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {summary.rounds.map((rItem) => (
                  <div
                    key={rItem.roundNumber}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0A1022] px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white">
                        R{rItem.roundNumber}. {rItem.title}
                      </p>
                      {rItem.detail && <p className="truncate text-slate-400">{rItem.detail}</p>}
                    </div>
                    <span className={`shrink-0 font-mono font-bold ${rItem.aligned ? 'text-emerald-300' : 'text-slate-400'}`}>
                      {rItem.aligned ? 'SYNCED' : 'PLAYED'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onRematch}
              className="flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-sm font-semibold text-white"
            >
              <RotateCcw className="h-4 w-4" /> Rematch Same Game
            </button>
            <button
              type="button"
              onClick={() => setSwitchOpen(true)}
              className="flex min-h-[48px] items-center gap-2 rounded-xl border border-violet-500/50 bg-violet-600/15 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-600/25"
            >
              <Gamepad2 className="h-4 w-4 text-violet-300" /> Switch Game (Keep Partner)
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium text-slate-400 hover:text-white"
            >
              Exit Room
            </button>
          </div>
        </div>

        {/* In-Room Game Switcher Modal */}
        {switchOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
            <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Switch Couple Game Together</h2>
                  <p className="text-xs text-slate-400">
                    Both you and {partner?.displayName ?? 'your partner'} stay connected in Room {room.roomCode}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSwitchOpen(false)}
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-800 bg-[#0A1022] text-slate-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {COUPLE_GAMES_CATALOG.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSwitchOpen(false);
                      onSwitchGame(g.id, g.defaultRounds);
                    }}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0A1022] p-3.5 text-left transition-colors hover:border-violet-500"
                  >
                    <div>
                      <p className="text-[11px] font-medium text-violet-300">{g.category}</p>
                      <p className="mt-0.5 font-display text-sm font-bold text-white">{g.title}</p>
                    </div>
                    <p className="mt-2 font-mono text-[11px] text-slate-400">{g.defaultRounds} rounds →</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    );
  }

  // 3. Active & Round-Complete Full-Viewport 3D Arena
  const round = room.roundData;
  const isRoundOver = room.status === 'round_complete';

  return (
    <div className="relative h-[calc(100vh-56px)] w-full overflow-hidden bg-[#090f20]">
      {/* Live WebGL 3D Arena Stage (always rendered cleanly behind lightweight opaque overlays — zero backdrop-blur) */}
      <ThreeArenaCanvas
        ref={arenaRef}
        room={room}
        currentUserId={currentUserId}
        dialPreview={dialPreview}
        onAction={onAction}
        className="h-full w-full"
      />

      {/* Top Floating Scoreboard & Telemetry Bar */}
      {!hudHidden && (
        <header className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl border border-slate-700/80 bg-[#0B1225]/92 px-3.5 py-2 text-xs">
            <span className="font-display font-bold text-white">{room.gameTitle}</span>
            <span className="text-slate-500">·</span>
            <span className="font-mono text-violet-300 tabular-nums">
              R{room.currentRoundNumber}/{room.totalRounds}
            </span>
            {room.syncStreak > 0 && (
              <>
                <span className="text-slate-500">·</span>
                <span className="flex items-center gap-1 font-mono font-bold text-amber-300 tabular-nums">
                  <Flame className="h-3.5 w-3.5" /> {room.syncStreak}x Streak
                </span>
              </>
            )}
            {timerLeft !== null && (
              <>
                <span className="text-slate-500">·</span>
                <span className={`flex items-center gap-1 font-mono font-bold tabular-nums ${timerLeft <= 7 ? 'text-rose-400' : 'text-blue-300'}`}>
                  <Clock className="h-3.5 w-3.5" /> {timerLeft}s
                </span>
              </>
            )}
            <span className="hidden text-slate-400 md:inline">
              · {socketStatus === 'connected' ? 'Live' : 'Syncing'}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {/* Compact Player Score Pills inside solid surface */}
            <div className="flex items-center gap-3 rounded-xl border border-slate-700/80 bg-[#0B1225]/92 px-3.5 py-1.5">
              {room.players.map((p, idx) => (
                <div key={p.id} className="flex items-center gap-2 text-xs">
                  <span className={idx === 0 ? 'font-semibold text-violet-300' : 'font-semibold text-blue-300'}>
                    {p.displayName}
                  </span>
                  <span className="font-mono text-base font-bold text-white tabular-nums">{p.score}</span>
                  {idx === 0 && room.players.length > 1 && <span className="text-slate-600">|</span>}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label="Toggle sound"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-700/80 bg-[#0B1225]/92 text-slate-300 hover:text-white"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onEndMatch}
              className="min-h-[38px] rounded-xl border border-slate-700/80 bg-[#0B1225]/92 px-3 text-xs font-semibold text-slate-300 hover:text-white"
            >
              End
            </button>
          </div>
        </header>
      )}

      {/* Floating Partner Reaction Toast */}
      {visibleReaction && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2">
          <div className="animate-pop flex items-center gap-2 rounded-xl border border-violet-500/60 bg-[#0B1225]/95 px-4 py-2 text-sm font-semibold text-white">
            <span className="text-xl">{visibleReaction.emoji}</span>
            <span>{visibleReaction.playerName}</span>
          </div>
        </div>
      )}

      {/* Top-Right Camera Presets & Zen HUD Toggle */}
      <div className="absolute right-3 bottom-[calc(100%-98px)] z-20 hidden items-center gap-1.5 sm:flex">
        {!hudHidden && (
          <>
            <button
              type="button"
              onClick={() => arenaRef.current?.setCameraView('default')}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0B1225]/92 px-2.5 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              <Camera className="h-3 w-3" /> 3D
            </button>
            <button
              type="button"
              onClick={() => arenaRef.current?.setCameraView('top')}
              className="min-h-[32px] rounded-lg border border-slate-700/80 bg-[#0B1225]/92 px-2.5 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              Top
            </button>
            <button
              type="button"
              onClick={() => arenaRef.current?.setCameraView('side')}
              className="min-h-[32px] rounded-lg border border-slate-700/80 bg-[#0B1225]/92 px-2.5 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              Angle
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setHudHidden((h) => !h)}
          title="Toggle HUD (H)"
          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0B1225]/92 px-2.5 text-[11px] font-medium text-slate-200 hover:border-violet-400"
        >
          {hudHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{hudHidden ? 'Show HUD (H)' : 'Hide HUD'}</span>
        </button>
      </div>

      {/* Collapsible Bottom Interactive Control Dock */}
      {!hudHidden && round && me && (
        <section className="pointer-events-none absolute right-0 bottom-3 left-0 z-20 mx-auto max-w-4xl px-3">
          <div className="pointer-events-auto rounded-2xl border border-slate-700/85 bg-[#0B1225]/94 shadow-2xl">
            {/* Compact Dock Header Bar with Reaction Emojis + Collapse Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 px-4 py-2">
              <p className="truncate text-xs font-medium text-slate-300">
                {room.lastActionSummary ?? 'Live 3D Match Active'}
              </p>
              <div className="flex items-center gap-1.5">
                {REACTION_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      soundEngine.playTap();
                      onSendReaction(em);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#070B19] text-sm transition-transform hover:scale-110"
                  >
                    {em}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setDockCollapsed((c) => !c)}
                  className="ml-1 flex h-7 items-center gap-1 rounded-lg border border-slate-700 bg-[#070B19] px-2 text-xs text-slate-300 hover:text-white"
                >
                  {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  <span>{dockCollapsed ? 'Controls' : 'Collapse'}</span>
                </button>
              </div>
            </div>

            {!dockCollapsed && (
              <div className="max-h-[48vh] overflow-y-auto p-4 sm:p-5">
                {['would_you_rather', 'this_or_that', 'whos_most_likely', 'how_well_know_me', 'truth_or_bluff', 'two_truths_lie', 'finish_sentence'].includes(round.gameId) && (
                  <PromptSyncBoards
                    round={round}
                    me={me}
                    partner={partner}
                    players={room.players}
                    isRoundOver={isRoundOver}
                    onAction={onAction}
                  />
                )}

                {['wavelength', 'emoji_charades', 'partner_hangman'].includes(round.gameId) && (
                  <SpectrumAndClueBoards
                    round={round}
                    me={me}
                    partner={partner}
                    players={room.players}
                    isRoundOver={isRoundOver}
                    onDialPreviewChange={setDialPreview}
                    onAction={onAction}
                  />
                )}

                {round.gameId === 'sketch_guess' && (
                  <SketchBoard
                    round={round}
                    me={me}
                    players={room.players}
                    isRoundOver={isRoundOver}
                    onAction={onAction}
                  />
                )}

                {['tic_tac_toe', 'connect_four', 'memory_match'].includes(round.gameId) && (
                  <BoardGames
                    round={round}
                    me={me}
                    players={room.players}
                    isRoundOver={isRoundOver}
                    onAction={onAction}
                  />
                )}

                {round.gameId === 'heartbeat_sync' && (
                  <HeartbeatSyncBoard
                    round={round}
                    me={me}
                    partner={partner}
                    players={room.players}
                    isRoundOver={isRoundOver}
                    onAction={onAction}
                  />
                )}

                {isRoundOver && (
                  <div className="animate-pop mt-4 flex flex-col items-center justify-between gap-3 border-t border-slate-800 pt-4 sm:flex-row">
                    <div>
                      <p className="flex items-center gap-1.5 font-display text-base font-bold text-emerald-300">
                        <Sparkles className="h-4 w-4" /> {round.outcomeTitle}
                      </p>
                      {round.outcomeDetail && <p className="text-xs text-slate-300">{round.outcomeDetail}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={onNextRound}
                      className="flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white transition-transform hover:brightness-110 sm:w-auto"
                    >
                      {room.currentRoundNumber >= room.totalRounds ? 'See Final Results' : 'Next Round'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
