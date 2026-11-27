import { useEffect, useState } from 'react';
import { Check, Copy, LogOut, Play, Share2 } from 'lucide-react';
import type { PublicRoomState } from '../../shared/types';
import { PlayerAvatar } from './PlayerAvatar';

interface WaitingRoomViewProps {
  room: PublicRoomState;
  currentUserId: string;
  onStartMatch: () => void;
  onLeave: () => void;
}

export function WaitingRoomView({ room, currentUserId, onStartMatch, onLeave }: WaitingRoomViewProps) {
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
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <p className="text-sm font-medium text-violet-300">Private Lobby</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
              {player2 ? 'Both players ready!' : 'Waiting for Player 2'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {room.settings.categoryLabel} · {room.settings.difficulty} ·{' '}
              {room.settings.totalRounds ? `${room.settings.totalRounds} rounds` : 'Unlimited rounds'} ·{' '}
              {room.settings.maxHints} hints max
            </p>
          </div>

          <button
            type="button"
            onClick={onLeave}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0A1022] px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Leave Room
          </button>
        </div>

        {/* Invitation Code & Shareable Link */}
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
            <span className="block text-xs font-medium text-slate-400">Invitation Link</span>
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

        {/* Player Cards */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {player1 && (
            <div className="flex items-center gap-4 rounded-xl border border-violet-500/40 bg-[#0A1022] p-4">
              <PlayerAvatar avatarId={player1.avatar} name={player1.displayName} size="lg" highlighted />
              <div className="min-w-0">
                <p className="text-xs font-medium text-violet-300">Player 1 · Host</p>
                <p className="truncate font-display text-lg font-bold text-white">{player1.displayName}</p>
                <p className="truncate text-sm text-slate-400">{player1.locationLabel}</p>
              </div>
            </div>
          )}

          {player2 ? (
            <div className="animate-pop flex items-center gap-4 rounded-xl border border-blue-500/40 bg-[#0A1022] p-4">
              <PlayerAvatar avatarId={player2.avatar} name={player2.displayName} size="lg" highlighted />
              <div className="min-w-0">
                <p className="text-xs font-medium text-blue-300">Player 2 · Challenger</p>
                <p className="truncate font-display text-lg font-bold text-white">{player2.displayName}</p>
                <p className="truncate text-sm text-slate-400">{player2.locationLabel}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0A1022]/60 p-6 text-center">
              <div>
                <p className="font-display text-base font-semibold text-slate-300">Waiting for opponent...</p>
                <p className="mt-1 text-xs text-slate-500">Share the room code or link above to invite Player 2</p>
              </div>
            </div>
          )}
        </div>

        {/* Match Start Control */}
        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 sm:flex-row">
          <div className="text-sm text-slate-400">
            Mode: <span className="font-medium text-slate-200 capitalize">{room.settings.gameMode.replace('_', ' ')}</span>
            {room.settings.turnTimerSeconds ? ' · 30s turn clock' : ' · Untimed turns'}
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={handleStartClick}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-3 text-base font-semibold text-white transition-transform hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <Play className="h-4 w-4 fill-current" />
              {starting ? 'Starting Match...' : player2 ? 'Start Match' : 'Waiting for Player 2...'}
            </button>
          ) : (
            <p className="text-sm font-medium text-blue-300">
              Waiting for {player1?.displayName ?? 'host'} to start the match...
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
