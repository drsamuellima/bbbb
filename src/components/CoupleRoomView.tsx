import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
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
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import type { SocketStatus } from '../hooks/useGameSocket';
import { soundEngine } from '../utils/sound';
import { GameCoverArt } from './GameCoverArt';
import { InGameSocialPanel } from './InGameSocialPanel';
import { PlayerAvatar } from './PlayerAvatar';
import { PromptSyncBoards } from './couple-games/PromptSyncBoards';
import { SpectrumAndClueBoards } from './couple-games/SpectrumAndClueBoards';
import { SketchBoard } from './couple-games/SketchBoard';
import { BoardGames } from './couple-games/BoardGames';
import { HeartbeatSyncBoard } from './couple-games/HeartbeatSyncBoard';
import { SentenceChainBoard } from './couple-games/SentenceChainBoard';
import { CrossyHopBoard } from './couple-games/CrossyHopBoard';
import { MiniGolfBoard } from './couple-games/MiniGolfBoard';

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
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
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
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
}: CoupleRoomViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [timerLeft, setTimerLeft] = useState<number | null>(null);
  const [launching, setLaunching] = useState(false);
  const [visibleReaction, setVisibleReaction] = useState<PublicCoupleRoomState['lastReaction']>(null);

  const prevRoundStageRef = useRef<string | null>(null);

  const def = COUPLE_GAMES_CATALOG.find((g) => g.id === room.gameId);
  const isHost = room.hostUserId === currentUserId;
  const me = room.players.find((p) => p.userId === currentUserId) ?? room.players[0];
  const partner = room.players.find((p) => p.id !== me?.id);
  const inviteUrl = `${window.location.origin}/?join=${room.roomCode}`;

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
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="relative h-36 w-full sm:h-44">
            <GameCoverArt gameId={room.gameId} alt={room.gameTitle} className="h-full w-full" />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onLeave}
              className="absolute top-4 right-4 flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-white hover:text-slate-950"
            >
              <LogOut className="h-3.5 w-3.5" /> Leave
            </button>
            <div className="absolute inset-x-5 bottom-4 sm:inset-x-8">
              <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                {def?.category ?? 'Couple Game'} · {room.totalRounds}{' '}
                {room.gameId === 'sentence_chain' ? 'Turns' : 'Rounds'} · {room.config.deckTheme.toUpperCase()} Deck
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold text-white sm:text-3xl">{room.gameTitle}</h1>
            </div>
          </div>

          <div className="p-5 sm:p-8">
            <p className="border-b border-slate-100 pb-4 text-sm text-slate-600">{def?.howToPlay}</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5 sm:p-4">
              <span className="block text-xs font-semibold text-slate-500">Room Code</span>
              <div className="mt-2 flex items-center justify-between gap-2 sm:gap-3">
                <span className="font-mono text-xl font-bold tracking-[0.15em] text-slate-900 sm:text-2xl sm:tracking-[0.2em]">{room.roomCode}</span>
                <button
                  type="button"
                  onClick={() => copyText(room.roomCode, 'code')}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#FF4E1A]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy Code'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
              <span className="block text-xs font-semibold text-slate-500">Partner Invite Link</span>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="truncate font-mono text-xs text-slate-600">{inviteUrl}</span>
                <button
                  type="button"
                  onClick={() => copyText(inviteUrl, 'link')}
                  className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-3 py-1.5 text-xs font-semibold text-[#FF4E1A] hover:bg-[#FFE6DC]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {[p1, p2].map((player, idx) =>
              player ? (
                <div
                  key={player.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
                    idx === 0 ? 'border-[#FF4E1A]/40 bg-[#FFF9F6]' : 'border-blue-200 bg-blue-50/40'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <PlayerAvatar avatarId={player.avatar} name={player.displayName} size="lg" highlighted={idx === 0} />
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${idx === 0 ? 'text-[#FF4E1A]' : 'text-blue-600'}`}>
                        Player {player.seat} {player.seat === 1 ? '· Host' : '· Partner'}
                      </p>
                      <p className="truncate font-display text-lg font-bold text-slate-900">{player.displayName}</p>
                      <p className="truncate text-xs text-slate-500">{player.locationLabel}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-xs font-bold ${
                      player.ready ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  >
                    {player.ready ? 'READY' : 'WAITING'}
                  </span>
                </div>
              ) : (
                <div
                  key="empty"
                  className="flex items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-[#FAFAFB] p-6 text-center"
                >
                  <div>
                    <p className="font-display text-base font-bold text-slate-700">Waiting for your partner...</p>
                    <p className="mt-1 text-xs text-slate-500">Share the code or invite link above to join together</p>
                  </div>
                </div>
              )
            )}
          </div>

          <div className="mt-5">
            <InGameSocialPanel
              roomCode={room.roomCode}
              currentUserId={currentUserId}
              partnerCount={room.players.length}
              scoreSignature={room.players.map((p) => p.score).join(':')}
              fetchRoomRelationship={fetchRoomRelationship}
              fetchRoomChat={fetchRoomChat}
              sendRoomChat={sendRoomChat}
              onSendFriendRequest={onSendFriendRequest}
              onSendCoupleRequest={onSendCoupleRequest}
            />
          </div>

          {isHost && def && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">
                  {room.gameId === 'sentence_chain' ? 'Story Turns:' : 'Rounds:'}
                </span>
                {def.roundOptions.map((rOpt) => (
                  <button
                    key={rOpt}
                    type="button"
                    onClick={() => onUpdateConfig({}, rOpt)}
                    className={`min-h-[36px] rounded-xl border px-3 font-mono font-bold ${
                      room.totalRounds === rOpt
                        ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                        : 'border-slate-200 bg-white text-slate-600'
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
                  className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold ${
                    room.config.variant === 'tactical'
                      ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {room.config.variant === 'tactical' ? def.tacticalLabel : 'Classic Rules'}
                </button>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row">
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_ready' })}
              className={`min-h-[46px] w-full rounded-2xl border px-5 text-sm font-semibold transition-colors sm:w-auto ${
                me?.ready
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A]'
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
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-8 py-3 text-base font-semibold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:opacity-40 sm:w-auto"
              >
                <Play className="h-4 w-4 fill-current" />
                {launching ? 'Starting Match...' : p2 ? 'Start Match' : 'Waiting for Partner...'}
              </button>
            ) : (
              <p className="text-sm font-semibold text-blue-600">
                Waiting for {p1?.displayName ?? 'host'} to start the match...
              </p>
            )}
          </div>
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
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF4E1A] text-white shadow-sm">
              <Trophy className="h-7 w-7" />
            </div>
            <p className="mt-4 text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
              {room.gameTitle} · {room.currentRoundNumber} Rounds Played
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold text-slate-900">
              {isTie ? 'Perfectly Balanced Draw!' : `${winner?.displayName} Takes the Crown!`}
            </h1>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5">
              <p className="text-xs font-medium text-slate-500">Chemistry Score</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums">
                {summary?.compatibilityPct ?? 80}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5">
              <p className="text-xs font-medium text-slate-500">Sync Alignments</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#FF4E1A] tabular-nums">
                {room.syncMatchesCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5">
              <p className="text-xs font-medium text-slate-500">Best Streak</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-600 tabular-nums">
                {room.maxSyncStreak}x
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {room.players.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
                <div className="flex items-center gap-3">
                  <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="md" highlighted={winner?.id === p.id} />
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">{p.displayName}</p>
                    <p className="text-xs text-slate-500">
                      {p.locationLabel} · {p.roundsWon} rounds won
                    </p>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-2xl font-bold text-[#FF4E1A]">{p.score}</p>
                  <p className="text-xs text-slate-500">pts</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <InGameSocialPanel
              roomCode={room.roomCode}
              currentUserId={currentUserId}
              partnerCount={room.players.length}
              scoreSignature={room.players.map((p) => p.score).join(':')}
              fetchRoomRelationship={fetchRoomRelationship}
              fetchRoomChat={fetchRoomChat}
              sendRoomChat={sendRoomChat}
              onSendFriendRequest={onSendFriendRequest}
              onSendCoupleRequest={onSendCoupleRequest}
            />
          </div>

          {summary?.compiledStory && (
            <div className="mt-6 rounded-2xl border border-[#FF4E1A]/30 bg-[#FFF9F6] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FF4E1A]/15 pb-3">
                <div>
                  <p className="text-xs font-extrabold tracking-wider text-[#FF4E1A] uppercase">
                    [THE END] · Compiled {summary.storyGenre ?? 'Story'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {summary.storyEntries?.length ?? room.currentRoundNumber} collaborative sentences stitched into one clean paragraph
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(summary.compiledStory ?? '', 'link')}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#FF4E1A]/30 bg-white px-3.5 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFF3EE]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Story Copied' : 'Copy Full Story'}
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed font-medium text-slate-900 sm:text-base">
                {summary.compiledStory}
              </p>
            </div>
          )}

          {summary && summary.rounds.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-slate-100 pt-5">
              <p className="text-xs font-semibold text-slate-500">Round-by-Round Timeline</p>
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {summary.rounds.map((rItem) => (
                  <div
                    key={rItem.roundNumber}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        R{rItem.roundNumber}. {rItem.title}
                      </p>
                      {rItem.detail && <p className="truncate text-slate-500">{rItem.detail}</p>}
                    </div>
                    <span className={`shrink-0 font-mono font-bold ${rItem.aligned ? 'text-emerald-600' : 'text-slate-400'}`}>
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
              className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#E63E0D]"
            >
              <RotateCcw className="h-4 w-4" /> Rematch Same Game
            </button>
            <button
              type="button"
              onClick={() => setSwitchOpen(true)}
              className="flex min-h-[48px] items-center gap-2 rounded-2xl border border-[#FF4E1A]/40 bg-[#FFF3EE] px-6 py-3 text-sm font-semibold text-[#FF4E1A] hover:bg-[#FFE6DC]"
            >
              <Gamepad2 className="h-4 w-4" /> Switch Game (Keep Partner)
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="flex min-h-[48px] items-center gap-2 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-5 py-3 text-sm font-semibold text-slate-600 hover:text-slate-900"
            >
              Exit Room
            </button>
          </div>
        </div>

        {switchOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
            <div className="max-h-[88dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-4 shadow-xl sm:rounded-3xl sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">Switch Couple Game Together</h2>
                  <p className="text-xs text-slate-500">
                    Both you and {partner?.displayName ?? 'your partner'} stay connected in Room {room.roomCode}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSwitchOpen(false)}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-slate-500 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
                {COUPLE_GAMES_CATALOG.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSwitchOpen(false);
                      onSwitchGame(g.id, g.defaultRounds);
                    }}
                    className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-[#FAFAFB] text-left transition-colors hover:border-[#FF4E1A]"
                  >
                    <div>
                      <GameCoverArt
                        gameId={g.id}
                        alt={g.title}
                        className="aspect-[16/9] w-full transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="p-3.5 pb-2">
                        <p className="text-[11px] font-semibold text-[#FF4E1A]">{g.category}</p>
                        <p className="mt-0.5 font-display text-sm font-bold text-slate-900">{g.title}</p>
                      </div>
                    </div>
                    <p className="px-3.5 pb-3 font-mono text-[11px] text-slate-500">{g.defaultRounds} rounds →</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    );
  }

  // 3. Active & Round-Complete Mobile-First 2D Game Room
  const round = room.roundData;
  const isRoundOver = room.status === 'round_complete';

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-2.5 px-2.5 py-2.5 sm:gap-4 sm:px-6 sm:py-6">
      {/* Compact Header Telemetry Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-xs sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs sm:gap-2.5">
          <span className="truncate font-display text-sm font-extrabold text-slate-900">{room.gameTitle}</span>
          <span className="text-slate-300">·</span>
          <span className="font-mono font-bold text-[#FF4E1A] tabular-nums">
            {room.gameId === 'sentence_chain'
              ? `T${Math.min((room.roundData?.storyEntries?.length ?? 0) + 1, room.totalRounds)}/${room.totalRounds}`
              : `R${room.currentRoundNumber}/${room.totalRounds}`}
          </span>
          {room.syncStreak > 0 && (
            <>
              <span className="text-slate-300">·</span>
              <span className="flex items-center gap-1 font-mono font-bold text-amber-600 tabular-nums">
                <Flame className="h-3.5 w-3.5" /> {room.syncStreak}x
              </span>
            </>
          )}
          {timerLeft !== null && (
            <>
              <span className="text-slate-300">·</span>
              <span className={`flex items-center gap-1 font-mono font-bold tabular-nums ${timerLeft <= 7 ? 'text-rose-600' : 'text-blue-600'}`}>
                <Clock className="h-3.5 w-3.5" /> {timerLeft}s
              </span>
            </>
          )}
          <span className="hidden text-slate-400 sm:inline">
            · {socketStatus === 'connected' ? 'Live' : 'Syncing'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label="Toggle sound"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-slate-600 hover:text-slate-900"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onEndMatch}
            className="min-h-[36px] rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs font-semibold text-slate-600 hover:border-slate-300 hover:text-slate-900"
          >
            End
          </button>
        </div>
      </header>

      {/* Compact 2-Player Score Strip */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {room.players.map((p, idx) => (
          <div
            key={p.id}
            className={`flex items-center justify-between gap-2 rounded-2xl border bg-white p-2.5 shadow-xs sm:gap-2.5 sm:p-3 ${
              idx === 0 ? 'border-[#FF4E1A]/35' : 'border-blue-200'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <PlayerAvatar avatarId={p.avatar} name={p.displayName} size="sm" highlighted={p.userId === currentUserId} />
              <div className="min-w-0">
                <p className="truncate font-display text-xs font-bold text-slate-900 sm:text-sm">{p.displayName}</p>
                <p className="truncate text-[10px] text-slate-500 sm:text-[11px]">{p.locationLabel}</p>
              </div>
            </div>
            <span className={`font-mono text-lg font-extrabold tabular-nums sm:text-xl ${idx === 0 ? 'text-[#FF4E1A]' : 'text-blue-600'}`}>
              {p.score}
            </span>
          </div>
        ))}
      </div>

      {/* Live Social Bar: Couple Pool + Quick Friend/Couple + In-Game Chat */}
      <InGameSocialPanel
        roomCode={room.roomCode}
        currentUserId={currentUserId}
        partnerCount={room.players.length}
        scoreSignature={room.players.map((p) => p.score).join(':')}
        fetchRoomRelationship={fetchRoomRelationship}
        fetchRoomChat={fetchRoomChat}
        sendRoomChat={sendRoomChat}
        onSendFriendRequest={onSendFriendRequest}
        onSendCoupleRequest={onSendCoupleRequest}
        onExternalEmote={onSendReaction}
      />

      {/* Floating Partner Reaction */}
      {visibleReaction && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-40 -translate-x-1/2">
          <div className="animate-pop flex items-center gap-2 rounded-2xl border border-[#FF4E1A]/30 bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-lg">
            <span className="text-xl">{visibleReaction.emoji}</span>
            <span>{visibleReaction.playerName}</span>
          </div>
        </div>
      )}

      {/* Main Interactive 2D Game Card */}
      {round && me && (
        <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
          {/* Reaction Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
            <p className="truncate text-xs font-medium text-slate-500">
              {room.lastActionSummary ?? 'Live Match Active'}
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
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-sm transition-transform hover:scale-110 active:scale-95"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 sm:p-6">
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

            {round.gameId === 'sentence_chain' && (
              <SentenceChainBoard
                round={round}
                me={me}
                partner={partner}
                config={room.config}
                isMatchOver={false}
                onAction={onAction}
              />
            )}

            {round.gameId === 'crossy_hop' && partner && (
              <CrossyHopBoard
                round={round}
                me={me}
                partner={partner}
                onAction={onAction}
              />
            )}

            {round.gameId === 'mini_golf' && partner && (
              <MiniGolfBoard
                round={round}
                me={me}
                partner={partner}
                onAction={onAction}
              />
            )}

            {isRoundOver && (
              <div className="animate-pop mt-5 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row">
                <div>
                  <p className="flex items-center gap-1.5 font-display text-base font-bold text-emerald-700">
                    <Sparkles className="h-4 w-4 text-emerald-600" /> {round.outcomeTitle}
                  </p>
                  {round.outcomeDetail && <p className="text-xs text-slate-600">{round.outcomeDetail}</p>}
                </div>
                <button
                  type="button"
                  onClick={onNextRound}
                  className="flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#E63E0D] sm:w-auto"
                >
                  {room.currentRoundNumber >= room.totalRounds ? 'See Final Results' : 'Next Round'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
