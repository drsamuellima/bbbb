import { useEffect, useState } from 'react';
import { Check, Copy, LogOut, Play, Share2 } from 'lucide-react';
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import type { PublicRoomState } from '../../shared/types';
import { GameCoverArt } from './GameCoverArt';
import { InGameSocialPanel } from './InGameSocialPanel';
import { PlayerAvatar } from './PlayerAvatar';

interface WaitingRoomViewProps {
  room: PublicRoomState;
  currentUserId: string;
  onStartMatch: () => void;
  onLeave: () => void;
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
}

export function WaitingRoomView({
  room,
  currentUserId,
  onStartMatch,
  onLeave,
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
}: WaitingRoomViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [starting, setStarting] = useState(false);

  const isHost = room.hostUserId === currentUserId;
  const inviteUrl = `${window.location.origin}/?join=${room.roomCode}`;
  const player1 = room.players.find((p) => p.seat === 1) ?? room.players[0];
  const player2 = room.players.find((p) => p.seat === 2);
  const canStart = isHost && room.players.length >= 2 && !starting;

  useEffect(() => {
    if (room.status !== 'waiting') {
      setStarting(false);
    }
  }, [room.status]);

  function handleStartClick() {
    if (!canStart) return;
    setStarting(true);
    onStartMatch();
    window.setTimeout(() => setStarting(false), 3500);
  }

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
      // Clipboard fallback ignored cleanly
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xs">
        <div className="relative h-36 w-full sm:h-40">
          <GameCoverArt gameId="word_battle" alt="WORD BATTLE" className="h-full w-full" />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onLeave}
            className="absolute top-4 right-4 flex min-h-[38px] items-center gap-1.5 rounded-2xl bg-white/90 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-white hover:text-slate-950"
          >
            <LogOut className="h-3.5 w-3.5" /> Leave Room
          </button>
          <div className="absolute inset-x-6 bottom-4 sm:inset-x-8">
            <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">Private Lobby · WORD BATTLE</p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold text-white sm:text-3xl">
              {player2 ? 'Both players ready!' : 'Waiting for Player 2'}
            </h1>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <p className="border-b border-slate-100 pb-4 text-sm text-slate-500">
            {room.settings.categoryLabel} · {room.settings.difficulty} ·{' '}
            {room.settings.totalRounds ? `${room.settings.totalRounds} rounds` : 'Unlimited rounds'} ·{' '}
            {room.settings.maxHints} hints max
          </p>

        {/* Invitation Code & Shareable Link */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
            <span className="block text-xs font-semibold text-slate-500">Room Code</span>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="font-mono text-2xl font-extrabold tracking-[0.2em] text-slate-900">
                {room.roomCode}
              </span>
              <button
                type="button"
                onClick={() => copyText(room.roomCode, 'code')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
            <span className="block text-xs font-semibold text-slate-500">Invitation Link</span>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="truncate font-mono text-xs text-slate-600">{inviteUrl}</span>
              <button
                type="button"
                onClick={() => copyText(inviteUrl, 'link')}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-3 py-1.5 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
                {copiedLink ? 'Link Copied' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>

        {/* Player Cards */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {player1 && (
            <div className="flex items-center gap-4 rounded-2xl border border-[#FF4E1A]/40 bg-[#FFF3EE]/60 p-4">
              <PlayerAvatar avatarId={player1.avatar} name={player1.displayName} size="lg" highlighted />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#FF4E1A]">Player 1 · Host</p>
                <p className="truncate font-display text-lg font-extrabold text-slate-900">{player1.displayName}</p>
                <p className="truncate text-sm text-slate-500">{player1.locationLabel}</p>
              </div>
            </div>
          )}

          {player2 ? (
            <div className="animate-pop flex items-center gap-4 rounded-2xl border border-blue-300 bg-blue-50/70 p-4">
              <PlayerAvatar avatarId={player2.avatar} name={player2.displayName} size="lg" highlighted />
              <div className="min-w-0">
                <p className="text-xs font-bold text-blue-700">Player 2 · Challenger</p>
                <p className="truncate font-display text-lg font-extrabold text-slate-900">{player2.displayName}</p>
                <p className="truncate text-sm text-slate-500">{player2.locationLabel}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-[#FAFAFB] p-6 text-center">
              <div>
                <p className="font-display text-base font-bold text-slate-700">Waiting for opponent...</p>
                <p className="mt-1 text-xs text-slate-500">Share the room code or link above to invite Player 2</p>
              </div>
            </div>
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

        {/* Match Start Control */}
        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-6 sm:flex-row">
          <div className="text-sm text-slate-500">
            Mode:{' '}
            <span className="font-bold text-slate-900 capitalize">{room.settings.gameMode.replace('_', ' ')}</span>
            {room.settings.turnTimerSeconds ? ' · 30s turn clock' : ' · Untimed turns'}
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={handleStartClick}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-8 py-3 text-base font-bold text-white shadow-sm transition-transform hover:bg-[#E63E0D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <Play className="h-4 w-4 fill-current" />
              {starting ? 'Starting Match...' : player2 ? 'Start Match' : 'Waiting for Player 2...'}
            </button>
          ) : (
            <p className="text-sm font-bold text-blue-700">
              Waiting for {player1?.displayName ?? 'host'} to start the match...
            </p>
          )}
        </div>
        </div>
      </div>
    </main>
  );
}
