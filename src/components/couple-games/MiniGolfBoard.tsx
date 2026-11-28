import { useEffect, useRef, useState } from 'react';
import { Check, Flag, Sparkles } from 'lucide-react';
import {
  GOLF_BALL_RADIUS,
  GOLF_CUP_RADIUS,
  GOLF_HEIGHT,
  GOLF_MAX_STROKES,
  GOLF_WIDTH,
  MINI_GOLF_COURSES,
} from '../../../shared/arcadeGames';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';

interface MiniGolfBoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner: CouplePlayer;
  onAction: (action: CoupleActionPayload) => void | Promise<void>;
}

export function MiniGolfBoard({ round, me, partner, onAction }: MiniGolfBoardProps) {
  const holeIdx = round.golfHoleIndex ?? 0;
  const course = MINI_GOLF_COURSES[holeIdx] ?? MINI_GOLF_COURSES[0];
  const golfStates = round.golfStates ?? {};
  const serverMe = golfStates[me.id];
  const serverPartner = golfStates[partner.id];

  const [strokes, setStrokes] = useState<number>(serverMe?.strokes ?? 0);
  const [sunk, setSunk] = useState<boolean>(Boolean(serverMe?.sunk));
  const [moving, setMoving] = useState<boolean>(false);
  const [hazardNote, setHazardNote] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballRef = useRef<{ x: number; y: number; vx: number; vy: number }>({
    x: serverMe?.x ?? course.tee.x,
    y: serverMe?.y ?? course.tee.y,
    vx: 0,
    vy: 0,
  });
  const originRef = useRef<{ x: number; y: number }>({
    x: serverMe?.x ?? course.tee.x,
    y: serverMe?.y ?? course.tee.y,
  });
  const dragRef = useRef<{ active: boolean; curX: number; curY: number }>({
    active: false,
    curX: 0,
    curY: 0,
  });
  const strokesRef = useRef(strokes);
  const sunkRef = useRef(sunk);
  const movingRef = useRef(moving);
  strokesRef.current = strokes;
  sunkRef.current = sunk;
  movingRef.current = moving;

  // Reset on new round/hole
  useEffect(() => {
    const startX = serverMe?.x ?? course.tee.x + (me.seat === 1 ? -12 : 12);
    const startY = serverMe?.y ?? course.tee.y;
    ballRef.current = { x: startX, y: startY, vx: 0, vy: 0 };
    originRef.current = { x: startX, y: startY };
    setStrokes(serverMe?.strokes ?? 0);
    setSunk(Boolean(serverMe?.sunk));
    setMoving(false);
    setHazardNote(null);
  }, [round.roundNumber, holeIdx]);

  // Keep synced with server terminal state
  useEffect(() => {
    if (serverMe?.sunk && !sunk) {
      setSunk(true);
      setMoving(false);
    }
  }, [serverMe?.sunk, sunk]);

  function canvasCoords(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * GOLF_WIDTH,
      y: ((clientY - rect.top) / rect.height) * GOLF_HEIGHT,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (sunkRef.current || movingRef.current) return;
    const pt = canvasCoords(e.clientX, e.clientY);
    const b = ballRef.current;
    const dist = Math.hypot(pt.x - b.x, pt.y - b.y);
    // Allow starting drag within generous 44px radius around the player's ball
    if (dist <= 46) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { active: true, curX: pt.x, curY: pt.y };
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current.active) return;
    const pt = canvasCoords(e.clientX, e.clientY);
    dragRef.current.curX = pt.x;
    dragRef.current.curY = pt.y;
  }

  function handlePointerUp() {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    const b = ballRef.current;
    const dx = b.x - dragRef.current.curX;
    const dy = b.y - dragRef.current.curY;
    const pull = Math.hypot(dx, dy);
    if (pull < 8) return; // Cancel micro-taps cleanly

    const clampedPull = Math.min(110, pull);
    const powerScale = 0.135; // Max launch speed ~14.8 px/frame
    const vx = (dx / pull) * clampedPull * powerScale;
    const vy = (dy / pull) * clampedPull * powerScale;

    originRef.current = { x: b.x, y: b.y };
    b.vx = vx;
    b.vy = vy;
    const nextStroke = strokesRef.current + 1;
    strokesRef.current = nextStroke;
    setStrokes(nextStroke);
    setMoving(true);
    movingRef.current = true;
    setHazardNote(null);
  }

  // 60fps Golf Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = GOLF_WIDTH * dpr;
    canvas.height = GOLF_HEIGHT * dpr;

    let rafId = 0;

    function tickPhysics() {
      const b = ballRef.current;
      if (!movingRef.current || sunkRef.current) return;

      const subSteps = 3;
      for (let s = 0; s < subSteps; s++) {
        b.x += b.vx / subSteps;
        b.y += b.vy / subSteps;

        // Walls AABB collision
        for (const w of course.walls) {
          const closestX = Math.max(w.x, Math.min(b.x, w.x + w.w));
          const closestY = Math.max(w.y, Math.min(b.y, w.y + w.h));
          const dx = b.x - closestX;
          const dy = b.y - closestY;
          const dist = Math.hypot(dx, dy);
          if (dist < GOLF_BALL_RADIUS && dist > 0.0001) {
            const nx = dx / dist;
            const ny = dy / dist;
            b.x += nx * (GOLF_BALL_RADIUS - dist);
            b.y += ny * (GOLF_BALL_RADIUS - dist);
            const dot = b.vx * nx + b.vy * ny;
            if (dot < 0) {
              b.vx = (b.vx - 2 * dot * nx) * 0.82;
              b.vy = (b.vy - 2 * dot * ny) * 0.82;
            }
          }
        }

        // Circular pinball bumpers
        for (const bmp of course.bumpers) {
          const dx = b.x - bmp.x;
          const dy = b.y - bmp.y;
          const dist = Math.hypot(dx, dy);
          const minDist = bmp.r + GOLF_BALL_RADIUS;
          if (dist < minDist && dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            b.x = bmp.x + nx * minDist;
            b.y = bmp.y + ny * minDist;
            const dot = b.vx * nx + b.vy * ny;
            if (dot < 0) {
              b.vx = (b.vx - 2 * dot * nx) * 1.05;
              b.vy = (b.vy - 2 * dot * ny) * 1.05;
            }
          }
        }
      }

      // Boost pads
      for (const pad of course.boostPads) {
        if (b.x >= pad.x && b.x <= pad.x + pad.w && b.y >= pad.y && b.y <= pad.y + pad.h) {
          b.vx += pad.vx * 0.14;
          b.vy += pad.vy * 0.14;
        }
      }

      // Water hazard check
      for (const wat of course.waterHazards) {
        if (b.x >= wat.x && b.x <= wat.x + wat.w && b.y >= wat.y && b.y <= wat.y + wat.h) {
          b.vx = 0;
          b.vy = 0;
          b.x = originRef.current.x;
          b.y = originRef.current.y;
          movingRef.current = false;
          setMoving(false);
          setHazardNote('Water hazard! Ball reset to previous lie.');
          const forcedSunk = strokesRef.current >= GOLF_MAX_STROKES;
          if (forcedSunk) {
            sunkRef.current = true;
            setSunk(true);
          }
          void onAction({
            kind: 'golf_putt',
            x: b.x,
            y: b.y,
            strokes: strokesRef.current,
            sunk: forcedSunk,
          });
          return;
        }
      }

      // Cup capture check
      const distToCup = Math.hypot(b.x - course.cup.x, b.y - course.cup.y);
      const speed = Math.hypot(b.vx, b.vy);
      if (distToCup <= GOLF_CUP_RADIUS && speed < 8.6) {
        b.x = course.cup.x;
        b.y = course.cup.y;
        b.vx = 0;
        b.vy = 0;
        movingRef.current = false;
        sunkRef.current = true;
        setMoving(false);
        setSunk(true);
        void onAction({
          kind: 'golf_putt',
          x: course.cup.x,
          y: course.cup.y,
          strokes: strokesRef.current,
          sunk: true,
        });
        return;
      }

      // Friction (heavier on sand traps)
      const inSand = course.sandTraps.some(
        (s) => b.x >= s.x && b.x <= s.x + s.w && b.y >= s.y && b.y <= s.y + s.h
      );
      const friction = inSand ? 0.905 : 0.974;
      b.vx *= friction;
      b.vy *= friction;

      // Ball came to rest
      if (Math.hypot(b.vx, b.vy) < 0.14) {
        b.vx = 0;
        b.vy = 0;
        movingRef.current = false;
        setMoving(false);
        const forcedSunk = strokesRef.current >= GOLF_MAX_STROKES;
        if (forcedSunk) {
          sunkRef.current = true;
          setSunk(true);
        }
        void onAction({
          kind: 'golf_putt',
          x: b.x,
          y: b.y,
          strokes: strokesRef.current,
          sunk: forcedSunk,
        });
      }
    }

    function render(now: number) {
      if (!ctx) return;
      tickPhysics();

      ctx.save();
      ctx.scale(dpr, dpr);

      // Two-tone striped fairway turf
      const stripeH = 30;
      for (let y = 0; y < GOLF_HEIGHT; y += stripeH) {
        ctx.fillStyle = Math.floor(y / stripeH) % 2 === 0 ? '#4ADE80' : '#22C55E';
        ctx.fillRect(0, y, GOLF_WIDTH, stripeH);
      }

      // Sand traps
      for (const s of course.sandTraps) {
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, 16);
        ctx.fill();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Water hazards
      for (const w of course.waterHazards) {
        ctx.fillStyle = '#0284C7';
        ctx.beginPath();
        ctx.roundRect(w.x, w.y, w.w, w.h, 14);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        const wave = Math.sin(now / 400) * 6;
        ctx.fillRect(w.x + 14 + wave, w.y + 20, Math.max(20, w.w - 36), 3);
        ctx.fillRect(w.x + 18 - wave, w.y + w.h - 26, Math.max(18, w.w - 42), 3);
      }

      // Boost pads
      for (const p of course.boostPads) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, p.h, 10);
        ctx.fill();
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Arrow chevron
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (Math.abs(p.vx) > Math.abs(p.vy)) {
          ctx.moveTo(cx - 6, cy - 8);
          ctx.lineTo(cx + 6, cy);
          ctx.lineTo(cx - 6, cy + 8);
        } else {
          ctx.moveTo(cx - 8, cy + 5);
          ctx.lineTo(cx, cy - 6);
          ctx.lineTo(cx + 8, cy + 5);
        }
        ctx.stroke();
      }

      // Tee marker
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(course.tee.x, course.tee.y, 18, 0, Math.PI * 2);
      ctx.fill();

      // Cup & flag
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(course.cup.x, course.cup.y, GOLF_CUP_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Flagpole (subtle when ball near)
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(course.cup.x, course.cup.y);
      ctx.lineTo(course.cup.x, course.cup.y - 30);
      ctx.stroke();
      ctx.fillStyle = '#FF4E1A';
      ctx.beginPath();
      ctx.moveTo(course.cup.x, course.cup.y - 30);
      ctx.lineTo(course.cup.x + 18, course.cup.y - 23);
      ctx.lineTo(course.cup.x, course.cup.y - 16);
      ctx.closePath();
      ctx.fill();

      // Cedar wood walls
      for (const w of course.walls) {
        ctx.fillStyle = '#78350F';
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(w.x + 2, w.y + 2, Math.max(0, w.w - 4), Math.max(0, w.h - 4));
      }

      // Bumpers
      for (const bmp of course.bumpers) {
        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, bmp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, bmp.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }

      // Partner Ball (Cobalt Blue)
      if (serverPartner && !serverPartner.sunk) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(serverPartner.x + 2, serverPartner.y + 3, GOLF_BALL_RADIUS, GOLF_BALL_RADIUS * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(serverPartner.x, serverPartner.y, GOLF_BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Drag Aim Slingshot Preview
      const b = ballRef.current;
      if (dragRef.current.active && !sunkRef.current) {
        const dx = b.x - dragRef.current.curX;
        const dy = b.y - dragRef.current.curY;
        const pull = Math.hypot(dx, dy);
        if (pull >= 8) {
          const len = Math.min(110, pull);
          const ux = dx / pull;
          const uy = dy / pull;
          const endX = b.x + ux * (len * 1.45);
          const endY = b.y + uy * (len * 1.45);

          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(endX, endY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = len > 85 ? '#EF4444' : len > 45 ? '#FACC15' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(endX, endY, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // My Ball (Coral White Ring)
      if (!sunkRef.current) {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(b.x + 2, b.y + 3, GOLF_BALL_RADIUS, GOLF_BALL_RADIUS * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();

        if (!movingRef.current) {
          // Subtle pulse target ring so player knows where to drag from
          const rPulse = GOLF_BALL_RADIUS + 6 + Math.sin(now / 250) * 2;
          ctx.strokeStyle = 'rgba(255, 78, 26, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, rPulse, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(b.x, b.y, GOLF_BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FF4E1A';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    }

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [course, serverPartner, onAction]);

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Hole & Strokes Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-[#FAFAFB] px-3 py-2 sm:px-3.5 sm:py-2.5">
        <div>
          <p className="font-display text-sm font-extrabold text-slate-900">{course.name}</p>
          <p className="text-[11px] font-semibold text-slate-500 sm:text-xs">
            Par {course.par} · Drag back from your coral ball to putt
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-xs font-bold tabular-nums sm:gap-3">
          <span className="text-[#FF4E1A]">
            You: {strokes}/{GOLF_MAX_STROKES} {sunk ? '⛳' : ''}
          </span>
          <span className="text-slate-300">|</span>
          <span className="text-blue-600">
            {partner.displayName}: {serverPartner?.strokes ?? 0}/{GOLF_MAX_STROKES}{' '}
            {serverPartner?.sunk ? '⛳' : ''}
          </span>
        </div>
      </div>

      {/* Golf Course Canvas (Fits Full Tee-to-Cup Height on Phone) */}
      <div className="relative mx-auto w-full max-w-[min(350px,calc((100dvh-16rem)*0.666))] min-w-[225px] overflow-hidden rounded-3xl border-2 border-amber-900/20 bg-emerald-600 shadow-sm sm:max-w-[360px]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block aspect-[2/3] w-full touch-none select-none cursor-crosshair"
        />

        {hazardNote && !sunk && (
          <div className="pointer-events-none absolute inset-x-4 top-4 rounded-2xl bg-slate-950/85 px-3 py-2 text-center text-xs font-bold text-amber-300">
            {hazardNote}
          </div>
        )}

        {sunk && (
          <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/20 bg-slate-950/85 p-3.5 text-center text-white backdrop-blur-sm">
            <p className="flex items-center justify-center gap-1.5 text-sm font-extrabold text-emerald-400">
              {strokes === 1 ? (
                <>
                  <Sparkles className="h-4 w-4 text-amber-300" /> Hole-in-One! (+2 Ace Bonus)
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" /> Sunk in {strokes} {strokes === 1 ? 'stroke' : 'strokes'}!
                </>
              )}
            </p>
            <p className="mt-0.5 flex items-center justify-center gap-1 text-xs text-slate-300">
              <Flag className="h-3.5 w-3.5" />
              {serverPartner?.sunk
                ? 'Scoring hole...'
                : `Waiting for ${partner.displayName} to finish this hole...`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
