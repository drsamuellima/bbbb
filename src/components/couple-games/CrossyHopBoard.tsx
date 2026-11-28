import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Flag, Play, RotateCcw } from 'lucide-react';
import {
  CROSSY_COLS,
  getCrossyLaneItems,
  isRailWarningActive,
  type CrossyLaneSpec,
} from '../../../shared/arcadeGames';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';

interface CrossyHopBoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner: CouplePlayer;
  onAction: (action: CoupleActionPayload) => void | Promise<void>;
}

const LOGICAL_W = 360;
const LOGICAL_H = 480;
const TILE = LOGICAL_W / CROSSY_COLS; // 40px square tiles

export function CrossyHopBoard({ round, me, partner, onAction }: CrossyHopBoardProps) {
  const course = round.crossyCourse;
  const serverStates = round.crossyStates ?? {};
  const serverMe = serverStates[me.id];
  const serverPartner = serverStates[partner.id];

  const [localPos, setLocalPos] = useState<{ x: number; y: number }>(() => ({
    x: serverMe?.x ?? (me.seat === 1 ? 3 : 5),
    y: serverMe?.y ?? 0,
  }));
  const [localCoins, setLocalCoins] = useState<number>(serverMe?.coins ?? 0);
  const [collectedKeys, setCollectedKeys] = useState<Set<string>>(() => new Set());
  const [localStatus, setLocalStatus] = useState<'alive' | 'finished' | 'crashed'>(
    serverMe?.status ?? 'alive'
  );
  const [crashReason, setCrashReason] = useState<string | null>(null);
  const [hopAnimAt, setHopAnimAt] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const localPosRef = useRef(localPos);
  const localFloatXRef = useRef(localPos.x);
  const localStatusRef = useRef(localStatus);
  const localCoinsRef = useRef(localCoins);
  const collectedRef = useRef(collectedKeys);
  const startClockRef = useRef<number>(round.syncStartedAtMs ?? Date.now());
  const pendingSendRef = useRef<number | null>(null);

  localPosRef.current = localPos;
  localStatusRef.current = localStatus;
  localCoinsRef.current = localCoins;
  collectedRef.current = collectedKeys;

  // Reset local state cleanly on new round or course seed
  useEffect(() => {
    const startX = serverMe?.x ?? (me.seat === 1 ? 3 : 5);
    const startY = serverMe?.y ?? 0;
    setLocalPos({ x: startX, y: startY });
    localFloatXRef.current = startX;
    setLocalCoins(serverMe?.coins ?? 0);
    setCollectedKeys(new Set());
    setLocalStatus(serverMe?.status ?? 'alive');
    setCrashReason(null);
  }, [round.roundNumber, course?.seed]);

  useEffect(() => {
    if (round.syncStartedAtMs) {
      startClockRef.current = round.syncStartedAtMs;
    }
  }, [round.syncStartedAtMs]);

  // Sync terminal status from server if resolved
  useEffect(() => {
    if (serverMe && serverMe.status !== 'alive' && localStatus === 'alive') {
      setLocalStatus(serverMe.status);
    }
  }, [serverMe?.status, localStatus]);

  const isRunning = round.stage === 'running';
  const totalRows = course?.totalRows ?? 24;

  const laneByRow = useMemo(() => {
    const map = new Map<number, CrossyLaneSpec>();
    for (const lane of course?.lanes ?? []) {
      map.set(lane.row, lane);
    }
    return map;
  }, [course]);

  function getElapsedSec(): number {
    if (!round.syncStartedAtMs) return 0;
    return Math.max(0, (Date.now() - round.syncStartedAtMs) / 1000);
  }

  function emitStep(x: number, y: number, coins: number, status: 'alive' | 'finished' | 'crashed') {
    if (pendingSendRef.current) {
      window.clearTimeout(pendingSendRef.current);
      pendingSendRef.current = null;
    }
    if (status !== 'alive') {
      void onAction({ kind: 'crossy_step', x, y, coins, status });
      return;
    }
    pendingSendRef.current = window.setTimeout(() => {
      void onAction({ kind: 'crossy_step', x, y, coins, status });
    }, 45);
  }

  function triggerCrash(reason: string, atX: number, atY: number) {
    if (localStatusRef.current !== 'alive') return;
    setLocalStatus('crashed');
    setCrashReason(reason);
    localStatusRef.current = 'crashed';
    emitStep(atX, atY, localCoinsRef.current, 'crashed');
  }

  function attemptHop(dx: number, dy: number) {
    if (!course) return;
    if (!isRunning) {
      void onAction({ kind: 'start_arcade_round' });
      return;
    }
    if (localStatusRef.current !== 'alive') return;

    const cur = localPosRef.current;
    const baseCol = Math.round(localFloatXRef.current);
    const nx = Math.max(0, Math.min(CROSSY_COLS - 1, baseCol + dx));
    const ny = Math.max(0, Math.min(totalRows, cur.y + dy));
    if (nx === baseCol && ny === cur.y) return;

    const targetLane = laneByRow.get(ny);
    if (targetLane?.kind === 'grass' && targetLane.trees.includes(nx)) {
      return; // Tree blocks movement cleanly
    }

    const elapsed = getElapsedSec();

    // Check coin pickup
    let nextCoins = localCoinsRef.current;
    const coinMatch = course.coins.find((c) => c.x === nx && c.y === ny);
    if (coinMatch) {
      const key = `${coinMatch.x},${coinMatch.y}`;
      if (!collectedRef.current.has(key)) {
        const updated = new Set(collectedRef.current);
        updated.add(key);
        setCollectedKeys(updated);
        nextCoins += 1;
        setLocalCoins(nextCoins);
      }
    }

    setLocalPos({ x: nx, y: ny });
    localFloatXRef.current = nx;
    setHopAnimAt(performance.now());

    // Immediate finish check
    if (ny >= totalRows) {
      setLocalStatus('finished');
      localStatusRef.current = 'finished';
      emitStep(nx, ny, nextCoins, 'finished');
      return;
    }

    // Immediate hazard check on landing
    if (targetLane) {
      if (targetLane.kind === 'road' || targetLane.kind === 'rail') {
        const items = getCrossyLaneItems(targetLane, elapsed);
        const hit = items.some((it) => nx + 0.72 > it.start && nx + 0.28 < it.end);
        if (hit) {
          triggerCrash(targetLane.kind === 'rail' ? 'Express train!' : 'Clipped by traffic!', nx, ny);
          return;
        }
      } else if (targetLane.kind === 'river') {
        const logs = getCrossyLaneItems(targetLane, elapsed);
        const onLog = logs.some((it) => nx + 0.78 > it.start && nx + 0.22 < it.end);
        if (!onLog) {
          triggerCrash('Splashed into the river!', nx, ny);
          return;
        }
      }
    }

    emitStep(nx, ny, nextCoins, 'alive');
  }

  // Keyboard support
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') attemptHop(0, 1);
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') attemptHop(0, -1);
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') attemptHop(-1, 0);
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') attemptHop(1, 0);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Main 60fps canvas animation & continuous collision loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !course) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;

    let rafId = 0;
    let lastFrameMs = performance.now();
    let smoothCameraRow = Math.max(0, localPosRef.current.y - 3);

    function frame(now: number) {
      if (!ctx || !course) return;
      const dt = Math.min(0.05, (now - lastFrameMs) / 1000);
      lastFrameMs = now;

      const elapsed = round.syncStartedAtMs ? Math.max(0, (Date.now() - round.syncStartedAtMs) / 1000) : 0;

      // Ride log + continuous road/rail/water collision while alive & running
      if (isRunning && localStatusRef.current === 'alive') {
        const curY = localPosRef.current.y;
        const lane = laneByRow.get(curY);
        if (lane) {
          if (lane.kind === 'river') {
            localFloatXRef.current += lane.dir * lane.speed * dt;
            if (localFloatXRef.current < -0.45 || localFloatXRef.current > CROSSY_COLS - 0.55) {
              triggerCrash('Carried off the river edge!', Math.round(localFloatXRef.current), curY);
            } else {
              const logs = getCrossyLaneItems(lane, elapsed);
              const px = localFloatXRef.current;
              const onLog = logs.some((it) => px + 0.78 > it.start && px + 0.22 < it.end);
              if (!onLog) {
                triggerCrash('Slipped off the log!', Math.round(px), curY);
              }
            }
          } else if (lane.kind === 'road' || lane.kind === 'rail') {
            const items = getCrossyLaneItems(lane, elapsed);
            const px = localFloatXRef.current;
            const hit = items.some((it) => px + 0.72 > it.start && px + 0.28 < it.end);
            if (hit) {
              triggerCrash(lane.kind === 'rail' ? 'Express train!' : 'Hit by traffic!', Math.round(px), curY);
            }
          }
        }
      }

      // Smooth camera tracking
      const targetCam = Math.max(0, Math.min(totalRows - 7, localPosRef.current.y - 3.2));
      smoothCameraRow += (targetCam - smoothCameraRow) * Math.min(1, dt * 8);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

      const visibleMinRow = Math.floor(smoothCameraRow) - 1;
      const visibleMaxRow = Math.ceil(smoothCameraRow + LOGICAL_H / TILE) + 1;

      const rowToScreenY = (row: number) => LOGICAL_H - (row - smoothCameraRow + 1) * TILE;

      // Draw lanes
      for (let r = visibleMinRow; r <= visibleMaxRow; r++) {
        if (r < 0 || r > totalRows) continue;
        const lane = laneByRow.get(r);
        if (!lane) continue;
        const yTop = rowToScreenY(r);

        if (lane.kind === 'grass') {
          ctx.fillStyle = r % 2 === 0 ? '#86EFAC' : '#6EE7B7';
          ctx.fillRect(0, yTop, LOGICAL_W, TILE + 1);
          // Subtle tile grid texture
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          for (let c = 0; c < CROSSY_COLS; c++) {
            if ((c + r) % 2 === 0) ctx.fillRect(c * TILE, yTop, TILE, TILE);
          }
          // Trees
          for (const tc of lane.trees) {
            const cx = tc * TILE + TILE / 2;
            const cy = yTop + TILE / 2;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
            ctx.beginPath();
            ctx.ellipse(cx, cy + 12, 12, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#92400E';
            ctx.fillRect(cx - 4, cy + 2, 8, 11);
            ctx.fillStyle = '#15803D';
            ctx.beginPath();
            ctx.arc(cx, cy - 3, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#22C55E';
            ctx.beginPath();
            ctx.arc(cx - 3, cy - 6, 8, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (lane.kind === 'road') {
          ctx.fillStyle = '#334155';
          ctx.fillRect(0, yTop, LOGICAL_W, TILE + 1);
          ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
          for (let x = 8; x < LOGICAL_W; x += 28) {
            ctx.fillRect(x, yTop + TILE / 2 - 1.5, 14, 3);
          }
          const items = getCrossyLaneItems(lane, elapsed);
          for (const it of items) {
            const vx = it.start * TILE;
            const vw = (it.end - it.start) * TILE;
            const vy = yTop + 6;
            const vh = TILE - 12;
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath();
            ctx.roundRect(vx + 2, vy + 3, vw, vh, 6);
            ctx.fill();

            ctx.fillStyle =
              lane.variant === 'truck' ? '#F97316' : lane.variant === 'taxi' ? '#FACC15' : '#38BDF8';
            ctx.beginPath();
            ctx.roundRect(vx, vy, vw, vh, 6);
            ctx.fill();

            // Windshield & headlights
            ctx.fillStyle = '#0F172A';
            const cabOffset = lane.dir === 1 ? vw - 16 : 6;
            ctx.fillRect(vx + cabOffset, vy + 4, 10, vh - 8);
            ctx.fillStyle = '#FEF08A';
            const lightX = lane.dir === 1 ? vx + vw - 3 : vx;
            ctx.fillRect(lightX, vy + 3, 3, 5);
            ctx.fillRect(lightX, vy + vh - 8, 3, 5);
          }
        } else if (lane.kind === 'river') {
          ctx.fillStyle = '#0EA5E9';
          ctx.fillRect(0, yTop, LOGICAL_W, TILE + 1);
          // Ripples
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          const waveShift = ((elapsed * 22 * lane.dir) % 60 + 60) % 60;
          for (let wx = -60 + waveShift; wx < LOGICAL_W + 40; wx += 60) {
            ctx.fillRect(wx, yTop + 10, 22, 2.5);
            ctx.fillRect(wx + 24, yTop + 28, 16, 2.5);
          }
          const logs = getCrossyLaneItems(lane, elapsed);
          for (const it of logs) {
            const lx = it.start * TILE;
            const lw = (it.end - it.start) * TILE;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
            ctx.beginPath();
            ctx.roundRect(lx + 1, yTop + 8, lw, TILE - 13, 8);
            ctx.fill();
            ctx.fillStyle = '#9A5B25';
            ctx.beginPath();
            ctx.roundRect(lx, yTop + 6, lw, TILE - 12, 8);
            ctx.fill();
            ctx.fillStyle = '#B47236';
            ctx.fillRect(lx + 8, yTop + 12, lw - 16, 4);
            ctx.fillRect(lx + 12, yTop + 24, lw - 24, 3);
          }
        } else if (lane.kind === 'rail') {
          ctx.fillStyle = '#475569';
          ctx.fillRect(0, yTop, LOGICAL_W, TILE + 1);
          // Sleepers
          ctx.fillStyle = '#78350F';
          for (let x = 6; x < LOGICAL_W; x += 18) {
            ctx.fillRect(x, yTop + 5, 7, TILE - 10);
          }
          // Steel rails
          ctx.fillStyle = '#CBD5E1';
          ctx.fillRect(0, yTop + 9, LOGICAL_W, 3);
          ctx.fillRect(0, yTop + TILE - 12, LOGICAL_W, 3);

          const warn = isRailWarningActive(lane, elapsed);
          if (warn && Math.floor(now / 150) % 2 === 0) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
            ctx.fillRect(0, yTop, LOGICAL_W, TILE);
          }
          // Signal light
          ctx.fillStyle = warn && Math.floor(now / 160) % 2 === 0 ? '#EF4444' : '#334155';
          ctx.beginPath();
          ctx.arc(14, yTop + TILE / 2, 5, 0, Math.PI * 2);
          ctx.fill();

          const trains = getCrossyLaneItems(lane, elapsed);
          for (const it of trains) {
            const tx = it.start * TILE;
            const tw = (it.end - it.start) * TILE;
            ctx.fillStyle = '#DC2626';
            ctx.beginPath();
            ctx.roundRect(tx, yTop + 4, tw, TILE - 8, 6);
            ctx.fill();
            ctx.fillStyle = '#FEF08A';
            for (let wx = tx + 16; wx < tx + tw - 18; wx += 28) {
              ctx.fillRect(wx, yTop + 11, 16, TILE - 22);
            }
          }
        } else if (lane.kind === 'finish') {
          for (let c = 0; c < CROSSY_COLS; c++) {
            for (let half = 0; half < 2; half++) {
              ctx.fillStyle = (c + half) % 2 === 0 ? '#0F172A' : '#FFFFFF';
              ctx.fillRect(c * TILE + half * (TILE / 2), yTop, TILE / 2, TILE / 2);
              ctx.fillStyle = (c + half + 1) % 2 === 0 ? '#0F172A' : '#FFFFFF';
              ctx.fillRect(c * TILE + half * (TILE / 2), yTop + TILE / 2, TILE / 2, TILE / 2);
            }
          }
        }
      }

      // Draw uncollected coins
      for (const coin of course.coins) {
        const key = `${coin.x},${coin.y}`;
        if (collectedRef.current.has(key)) continue;
        if (coin.y < visibleMinRow || coin.y > visibleMaxRow) continue;
        const cx = coin.x * TILE + TILE / 2;
        const cy = rowToScreenY(coin.y) + TILE / 2;
        const pulse = 1 + Math.sin(now / 180) * 0.1;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(cx, cy, 9 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(cx, cy, 6 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw Partner avatar on board
      if (serverPartner) {
        const py = rowToScreenY(serverPartner.y) + TILE / 2;
        const px = serverPartner.x * TILE + TILE / 2;
        drawHopper(ctx, px, py, '#2563EB', '#93C5FD', partner.displayName.slice(0, 2).toUpperCase(), serverPartner.status === 'crashed', 0);
      }

      // Draw My avatar on board
      const hopAge = (now - hopAnimAt) / 140;
      const bounce = hopAge >= 0 && hopAge < 1 ? Math.sin(hopAge * Math.PI) * 7 : 0;
      const myPx = localFloatXRef.current * TILE + TILE / 2;
      const myPy = rowToScreenY(localPosRef.current.y) + TILE / 2;
      drawHopper(ctx, myPx, myPy, '#FF4E1A', '#FDBA74', me.displayName.slice(0, 2).toUpperCase(), localStatusRef.current === 'crashed', bounce);

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [course, isRunning, laneByRow, serverPartner, me.displayName, partner.displayName, totalRows, hopAnimAt]);

  function handleCanvasTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }

  function handleCanvasTouchEnd(e: React.TouchEvent) {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) {
      attemptHop(0, 1); // quick tap hops forward!
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) {
      attemptHop(dx > 0 ? 1 : -1, 0);
    } else {
      attemptHop(0, dy < 0 ? 1 : -1);
    }
  }

  const myProgressPct = Math.round(((serverMe?.maxRow ?? localPos.y) / totalRows) * 100);
  const partnerProgressPct = Math.round(((serverPartner?.maxRow ?? 0) / totalRows) * 100);

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Live Dual-Progress Strip */}
      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/80 bg-[#FAFAFB] p-2.5 sm:p-3">
        <div>
          <div className="flex items-center justify-between text-[11px] font-bold sm:text-xs">
            <span className="truncate text-[#FF4E1A]">You · {localCoins}🪙</span>
            <span className="font-mono text-slate-600 tabular-nums">
              {localPos.y}/{totalRows}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-[#FF4E1A] transition-all" style={{ width: `${myProgressPct}%` }} />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] font-bold sm:text-xs">
            <span className="truncate text-blue-600">
              {partner.displayName} · {serverPartner?.coins ?? 0}🪙
            </span>
            <span className="font-mono text-slate-600 tabular-nums">
              {serverPartner?.y ?? 0}/{totalRows}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${partnerProgressPct}%` }} />
          </div>
        </div>
      </div>

      {/* Playfield Canvas (Height-Aware on Phone so Canvas + D-Pad Fit Together) */}
      <div className="relative mx-auto w-full max-w-[min(340px,calc((100dvh-22rem)*0.75))] min-w-[225px] overflow-hidden rounded-3xl border-2 border-slate-200 bg-slate-900 shadow-sm sm:max-w-[360px]">
        <canvas
          ref={canvasRef}
          onTouchStart={handleCanvasTouchStart}
          onTouchEnd={handleCanvasTouchEnd}
          className="block aspect-[3/4] w-full touch-none select-none"
        />

        {!isRunning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 p-5 text-center backdrop-blur-[2px]">
            <p className="font-display text-lg font-extrabold text-white sm:text-xl">24-Lane Arcade Dash</p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
              Swipe or use the D-Pad to dodge traffic, ride river logs, and beat {partner.displayName} to the checkered flag.
            </p>
            <button
              type="button"
              onClick={() => onAction({ kind: 'start_arcade_round' })}
              className="mt-4 flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 text-sm font-bold text-white shadow-md hover:bg-[#E63E0D]"
            >
              <Play className="h-4 w-4 fill-current" /> Start Live Race
            </button>
          </div>
        )}

        {isRunning && localStatus !== 'alive' && (
          <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/20 bg-slate-950/85 p-3 text-center text-white backdrop-blur-sm">
            {localStatus === 'finished' ? (
              <p className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-emerald-400 sm:text-sm">
                <Flag className="h-4 w-4" /> Finish Line Reached!
              </p>
            ) : (
              <p className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-rose-400 sm:text-sm">
                <RotateCcw className="h-4 w-4" /> {crashReason ?? 'Wiped Out!'}
              </p>
            )}
            <p className="mt-0.5 text-[11px] text-slate-300 sm:text-xs">
              Waiting for {partner.displayName} to finish or crash...
            </p>
          </div>
        )}
      </div>

      {/* Responsive Thumb D-Pad for Mobile Ergonomics */}
      <div className="mx-auto flex max-w-[260px] flex-col items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={() => attemptHop(0, 1)}
          disabled={isRunning && localStatus !== 'alive'}
          aria-label="Hop Forward"
          className="flex h-12 w-20 items-center justify-center rounded-2xl bg-[#FF4E1A] text-white shadow-xs active:scale-95 disabled:opacity-40 sm:h-13"
        >
          <ArrowUp className="h-6 w-6" />
        </button>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => attemptHop(-1, 0)}
            disabled={isRunning && localStatus !== 'alive'}
            aria-label="Hop Left"
            className="flex h-11 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xs active:scale-95 disabled:opacity-40 sm:h-12"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => attemptHop(0, -1)}
            disabled={isRunning && localStatus !== 'alive'}
            aria-label="Hop Back"
            className="flex h-11 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xs active:scale-95 disabled:opacity-40 sm:h-12"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => attemptHop(1, 0)}
            disabled={isRunning && localStatus !== 'alive'}
            aria-label="Hop Right"
            className="flex h-11 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xs active:scale-95 disabled:opacity-40 sm:h-12"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function drawHopper(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bodyColor: string,
  accentColor: string,
  initials: string,
  crashed: boolean,
  bouncePx: number
) {
  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const y = cy - bouncePx;
  ctx.globalAlpha = crashed ? 0.55 : 1;

  // Blocky body
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.roundRect(cx - 13, y - 13, 26, 26, 7);
  ctx.fill();

  // Top highlight band
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(cx - 10, y - 11, 20, 7, 4);
  ctx.fill();

  // Eyes or X when crashed
  ctx.fillStyle = '#FFFFFF';
  if (crashed) {
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', cx, y + 3);
  } else {
    ctx.font = '800 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, y + 4);
  }
  ctx.restore();
}
