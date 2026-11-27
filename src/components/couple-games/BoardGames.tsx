import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';
import { soundEngine } from '../../utils/sound';

interface BoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  players: CouplePlayer[];
  isRoundOver: boolean;
  onAction: (action: CoupleActionPayload) => void;
}

export function BoardGames({ round, me, players, isRoundOver, onAction }: BoardProps) {
  const isMyTurn = round.actorPlayerId === me.id;
  const turnOwnerName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';

  // 1. 3D Crown Tic-Tac-Toe
  if (round.gameId === 'tic_tac_toe') {
    const board = (round.board ?? []) as Array<number | null>;
    const winSet = new Set((round.winningCells ?? []) as number[]);
    const nextLift =
      round.moveQueues && round.moveQueues[me.seat]?.length === 3 ? round.moveQueues[me.seat][0] : -1;

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-300">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? `Your turn (${me.seat === 1 ? 'X' : 'O'}) — click 3D board tiles or grid below`
                : `Waiting for ${turnOwnerName} (${me.seat === 1 ? 'O' : 'X'})...`}
          </p>
          {round.moveQueues && (
            <span className="font-mono text-xs text-violet-300">
              Infinite Shift (3-piece limit{nextLift >= 0 ? ` · oldest #${nextLift + 1} lifts next` : ''})
            </span>
          )}
        </div>

        <div className="mx-auto grid max-w-[260px] grid-cols-3 gap-2">
          {board.map((cell, idx) => {
            const isWinCell = winSet.has(idx);
            const isNextLift = idx === nextLift;
            return (
              <button
                key={idx}
                type="button"
                disabled={!isMyTurn || cell !== null || isRoundOver}
                onClick={() => {
                  soundEngine.playTap();
                  onAction({ kind: 'place_mark', index: idx });
                }}
                className={`flex h-16 items-center justify-center rounded-xl border font-display text-2xl font-extrabold transition-all ${
                  isWinCell
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : isNextLift
                      ? 'border-amber-400/50 bg-amber-500/10 text-amber-200 opacity-65'
                      : cell === 1
                        ? 'border-violet-500/40 bg-violet-600/15 text-violet-300'
                        : cell === 2
                          ? 'border-blue-500/40 bg-blue-600/15 text-blue-300'
                          : 'border-slate-800 bg-[#0A1022] text-slate-500 hover:border-slate-600 disabled:hover:border-slate-800'
                }`}
              >
                {cell === 1 ? 'X' : cell === 2 ? 'O' : idx + 1}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. Four-in-a-Row 3D
  if (round.gameId === 'connect_four') {
    const grid = (round.board ?? []) as Array<Array<number | null>>;

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-300">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? `Your turn (${me.seat === 1 ? 'Violet' : 'Blue'}) — click any 3D column or drop button`
                : `Waiting for ${turnOwnerName} to drop a disc...`}
          </p>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {[0, 1, 2, 3, 4, 5, 6].map((col) => {
            const colFull = grid[0]?.[col] !== null;
            return (
              <button
                key={col}
                type="button"
                disabled={!isMyTurn || colFull || isRoundOver}
                onClick={() => {
                  soundEngine.playDiscDrop();
                  onAction({ kind: 'drop_disc', col });
                }}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0A1022] font-mono text-xs font-bold text-slate-200 transition-colors hover:border-violet-400 hover:text-white disabled:opacity-35"
              >
                ↓ {col + 1}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. Couple Memory Match
  if (round.gameId === 'memory_match') {
    const cards = round.cards ?? [];

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-slate-200">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? 'Your turn — click 3D floating cards or slots below!'
                : `Waiting for ${turnOwnerName} to flip...`}
          </p>
          <div className="flex items-center gap-2">
            {(round.pairStreak ?? 0) > 0 && (
              <span className="font-mono text-xs font-bold text-amber-300">
                {round.pairStreak}x Combo!
              </span>
            )}
            {round.awaitingClear && !isRoundOver && (
              <button
                type="button"
                onClick={() => onAction({ kind: 'clear_memory_mismatch' })}
                className="min-h-[34px] rounded-lg border border-slate-700 bg-[#0A1022] px-3 text-xs font-medium text-slate-300 hover:text-white"
              >
                Reset Mismatch
              </button>
            )}
          </div>
        </div>

        <div className="mx-auto grid max-w-md grid-cols-4 gap-2">
          {cards.map((card) => {
            const owner = card.matchedBy ? players.find((p) => p.id === card.matchedBy) : null;
            const disabled =
              !isMyTurn ||
              card.matchedBy !== null ||
              (round.flippedIndices?.includes(card.id) && !round.awaitingClear) ||
              isRoundOver;
            return (
              <button
                key={card.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  soundEngine.playCardFlip();
                  onAction({ kind: 'flip_card', index: card.id });
                }}
                className={`flex min-h-[44px] items-center justify-center rounded-xl border text-lg transition-all ${
                  card.matchedBy
                    ? owner?.seat === 1
                      ? 'border-violet-500/60 bg-violet-600/20'
                      : 'border-blue-500/60 bg-blue-600/20'
                    : card.revealed
                      ? 'border-slate-500 bg-[#141D3B]'
                      : 'border-slate-800 bg-[#0A1022] hover:border-violet-500/60'
                }`}
              >
                {card.revealed ? card.symbol : <span className="font-mono text-xs text-slate-500">#{card.id + 1}</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}
