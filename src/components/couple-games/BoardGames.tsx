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

  // 1. Crown Tic-Tac-Toe
  if (round.gameId === 'tic_tac_toe') {
    const board = (round.board ?? []) as Array<number | null>;
    const winSet = new Set((round.winningCells ?? []) as number[]);
    const nextLift =
      round.moveQueues && round.moveQueues[me.seat]?.length === 3 ? round.moveQueues[me.seat][0] : -1;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? `Your turn (${me.seat === 1 ? 'X' : 'O'}) — tap an empty tile`
                : `Waiting for ${turnOwnerName} (${me.seat === 1 ? 'O' : 'X'})...`}
          </p>
          {round.moveQueues && (
            <span className="font-mono text-xs font-semibold text-[#FF4E1A]">
              Infinite Shift{nextLift >= 0 ? ` · #${nextLift + 1} lifts next` : ''}
            </span>
          )}
        </div>

        <div className="mx-auto grid max-w-[270px] grid-cols-3 gap-2 sm:max-w-[300px] sm:gap-2.5">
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
                className={`flex h-20 items-center justify-center rounded-2xl border-2 font-display text-3xl font-extrabold transition-all active:scale-95 sm:h-22 ${
                  isWinCell
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-600 shadow-sm'
                    : isNextLift
                      ? 'border-amber-400 bg-amber-50 text-amber-600 opacity-75'
                      : cell === 1
                        ? 'border-[#FF4E1A]/40 bg-[#FFF3EE] text-[#FF4E1A]'
                        : cell === 2
                          ? 'border-blue-400/50 bg-blue-50 text-blue-600'
                          : 'border-slate-200 bg-[#FAFAFB] text-slate-300 hover:border-[#FF4E1A]/60 disabled:hover:border-slate-200'
                }`}
              >
                {cell === 1 ? 'X' : cell === 2 ? 'O' : ''}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. Four-in-a-Row (Full interactive 7x6 2D gravity grid)
  if (round.gameId === 'connect_four') {
    const grid = (round.board ?? []) as Array<Array<number | null>>;
    const winCells = new Set(
      ((round.winningCells ?? []) as Array<[number, number]>).map(([r, c]) => `${r}:${c}`)
    );

    return (
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? `Your turn (${me.seat === 1 ? 'Orange' : 'Blue'}) — tap any column to drop`
                : `Waiting for ${turnOwnerName} to drop a disc...`}
          </p>
          <div className="flex items-center gap-3 text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#FF4E1A]" /> {players[0]?.displayName ?? 'P1'}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-blue-600" /> {players[1]?.displayName ?? 'P2'}
            </span>
          </div>
        </div>

        <div className="mx-auto max-w-md rounded-3xl bg-slate-900 p-2.5 shadow-md sm:p-3">
          {/* Column drop indicators */}
          <div className="mb-1.5 grid grid-cols-7 gap-1 sm:mb-2 sm:gap-1.5">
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
                  className="flex min-h-[34px] items-center justify-center rounded-xl bg-slate-800 font-mono text-xs font-bold text-slate-200 transition-colors hover:bg-[#FF4E1A] hover:text-white disabled:opacity-30"
                >
                  ↓
                </button>
              );
            })}
          </div>

          {/* 6x7 Interactive Board */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {grid.map((rowArr, rIdx) =>
              rowArr.map((cell, cIdx) => {
                const isWin = winCells.has(`${rIdx}:${cIdx}`);
                const colFull = grid[0]?.[cIdx] !== null;
                const isLast =
                  round.lastMove?.row === rIdx && round.lastMove?.col === cIdx;
                return (
                  <button
                    key={`${rIdx}-${cIdx}`}
                    type="button"
                    aria-label={`Row ${rIdx + 1} Column ${cIdx + 1}`}
                    disabled={!isMyTurn || colFull || isRoundOver}
                    onClick={() => {
                      soundEngine.playDiscDrop();
                      onAction({ kind: 'drop_disc', col: cIdx });
                    }}
                    className={`aspect-square w-full rounded-full transition-transform active:scale-95 ${
                      cell === 1
                        ? 'bg-[#FF4E1A] shadow-sm'
                        : cell === 2
                          ? 'bg-blue-500 shadow-sm'
                          : 'bg-slate-800 shadow-inner hover:bg-slate-700'
                    } ${isWin ? 'ring-4 ring-emerald-400' : isLast ? 'ring-2 ring-white' : ''}`}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Couple Memory Match
  if (round.gameId === 'memory_match') {
    const cards = round.cards ?? [];

    return (
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">
            {isRoundOver
              ? round.outcomeTitle
              : isMyTurn
                ? 'Your turn — tap cards to find matching pairs!'
                : `Waiting for ${turnOwnerName} to flip...`}
          </p>
          <div className="flex items-center gap-2">
            {(round.pairStreak ?? 0) > 0 && (
              <span className="font-mono text-xs font-bold text-[#FF4E1A]">
                {round.pairStreak}x Combo!
              </span>
            )}
            {round.awaitingClear && !isRoundOver && (
              <button
                type="button"
                onClick={() => onAction({ kind: 'clear_memory_mismatch' })}
                className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
              >
                Hide Mismatch
              </button>
            )}
          </div>
        </div>

        <div className="mx-auto grid max-w-sm grid-cols-4 gap-2 sm:gap-2.5">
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
                className={`flex aspect-square items-center justify-center rounded-2xl border-2 text-2xl transition-all active:scale-95 ${
                  card.matchedBy
                    ? owner?.seat === 1
                      ? 'border-[#FF4E1A] bg-[#FFF3EE]'
                      : 'border-blue-500 bg-blue-50'
                    : card.revealed
                      ? 'border-slate-300 bg-white shadow-sm'
                      : 'border-slate-200 bg-[#FAFAFB] hover:border-[#FF4E1A]/60'
                }`}
              >
                {card.revealed ? (
                  card.symbol
                ) : (
                  <span className="h-3 w-3 rounded-full bg-slate-200" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}
