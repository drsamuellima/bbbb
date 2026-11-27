import { useEffect, useRef, useState } from 'react';
import { Eraser, Lightbulb, Send, Undo2 } from 'lucide-react';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData, SketchStroke } from '../../../shared/coupleGames';

interface BoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  players: CouplePlayer[];
  isRoundOver: boolean;
  onAction: (action: CoupleActionPayload) => void;
}

const COLORS = ['#F8FAFC', '#A78BFA', '#60A5FA', '#34D399', '#FBBF24', '#FB7185'];

export function SketchBoard({ round, me, players, isRoundOver, onAction }: BoardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<SketchStroke | null>(null);
  const [brushColor, setBrushColor] = useState('#F8FAFC');
  const [brushSize, setBrushSize] = useState(5);
  const [guessInput, setGuessInput] = useState('');

  const isDrawer = round.actorPlayerId === me.id;
  const drawerName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';

  function renderStrokes(strokes: SketchStroke[], preview?: SketchStroke | null) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#070B19';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const all = preview ? [...strokes, preview] : strokes;
    for (const s of all) {
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.points.length === 1) {
        const pt = s.points[0];
        ctx.beginPath();
        ctx.arc(pt.x * canvas.width, pt.y * canvas.height, s.size / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * canvas.width, s.points[0].y * canvas.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * canvas.width, s.points[i].y * canvas.height);
      }
      ctx.stroke();
    }
  }

  useEffect(() => {
    renderStrokes(round.strokes ?? [], activeStrokeRef.current);
  }, [round.strokes]);

  function toNormalizedPoint(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawer || isRoundOver) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toNormalizedPoint(e);
    const stroke: SketchStroke = { color: brushColor, size: brushSize, points: [pt] };
    activeStrokeRef.current = stroke;
    renderStrokes(round.strokes ?? [], stroke);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawer || isRoundOver || !activeStrokeRef.current) return;
    const pt = toNormalizedPoint(e);
    activeStrokeRef.current.points.push(pt);
    renderStrokes(round.strokes ?? [], activeStrokeRef.current);
  }

  function finishStroke() {
    if (!activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    onAction({ kind: 'draw_stroke', stroke: finished });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-violet-300">
            Artist: {drawerName}
            {round.categoryTag ? ` · ${round.categoryTag}` : ''}
          </p>
          {isDrawer && round.secretPhrase && (
            <p className="font-display text-lg font-bold text-white">Draw: {round.secretPhrase}</p>
          )}
          {!isDrawer && round.revealedHintPattern && (
            <p className="mt-0.5 font-mono text-xs font-bold tracking-[0.2em] text-blue-300">
              {round.revealedHintPattern}
            </p>
          )}
        </div>
        {isDrawer && !isRoundOver && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={(round.strokes?.length ?? 0) === 0}
              onClick={() => onAction({ kind: 'undo_stroke' })}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-[#0A1022] px-3 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={() => onAction({ kind: 'clear_canvas' })}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-[#0A1022] px-3 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <Eraser className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
        )}
      </div>

      {isDrawer && !isRoundOver && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0A1022] px-3 py-2">
          <div className="flex items-center gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => setBrushColor(c)}
                className={`h-7 w-7 rounded-full border-2 transition-transform ${
                  brushColor === c ? 'scale-110 border-white' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            {[3, 6, 12].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBrushSize(sz)}
                className={`min-h-[32px] rounded-lg border px-2 font-mono ${
                  brushSize === sz
                    ? 'border-violet-500 bg-violet-600/20 text-white'
                    : 'border-slate-800 text-slate-400'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Compact live drawing canvas synced directly to 3D Easel */}
      {isDrawer && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#070B19]">
          <canvas
            ref={canvasRef}
            width={720}
            height={360}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="aspect-[2/1] max-h-[210px] w-full touch-none cursor-crosshair"
          />
        </div>
      )}

      {!isDrawer && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#070B19]">
          <canvas
            ref={canvasRef}
            width={720}
            height={360}
            className="aspect-[2/1] max-h-[160px] w-full cursor-default"
          />
        </div>
      )}

      {!isDrawer && !isRoundOver && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction({ kind: 'submit_phrase_guess', guess: guessInput });
            setGuessInput('');
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={guessInput}
            onChange={(e) => setGuessInput(e.target.value)}
            placeholder={`Guess the sketch (${6 - (round.guesses?.length ?? 0)} tries left)...`}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          {!round.hintUsed && (
            <button
              type="button"
              onClick={() => onAction({ kind: 'reveal_phrase_hint' })}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Letter Hint
            </button>
          )}
          <button
            type="submit"
            disabled={!guessInput.trim()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Guess
          </button>
        </form>
      )}

      {(round.guesses?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {round.guesses?.map((g, i) => (
            <span
              key={i}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                g.correct
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-[#0A1022] text-slate-300'
              }`}
            >
              {g.playerName}: {g.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
