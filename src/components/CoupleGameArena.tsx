import { useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Eraser, Heart, Sparkles } from 'lucide-react';
import { getGameById } from '../../shared/gameCatalog';
import { apiRequest } from '../lib/apiClient';
import { GameIcon } from './GamesHubView';
import { ThreeDArcadeBoard } from './ThreeDArcadeBoards';
import type { CoupleRoomPublicState, UserProfile } from '../../shared/shortDistanceTypes';

interface CoupleGameArenaProps {
  profile: UserProfile;
  room: CoupleRoomPublicState;
  onRoomUpdated: (room: CoupleRoomPublicState) => void;
  onExit: () => void;
}

const PROMPT_DECK: Record<string, Array<{ q: string; a: string; b: string }>> = {
  would_you_rather: [
    { q: 'Which weekend trip sounds better?', a: 'Cozy mountain cabin', b: 'Sunny beach bungalow' },
    { q: 'Pick a superpower for a week:', a: 'Teleport anywhere', b: 'Pause time anytime' },
    { q: 'Late night snack run:', a: 'Loaded street tacos', b: 'Warm brownies & gelato' },
  ],
  this_or_that: [
    { q: 'Morning fuel:', a: 'Iced oat latte', b: 'Fresh matcha' },
    { q: 'Movie night vibe:', a: 'Chaotic comedy', b: 'Mind-bending thriller' },
    { q: 'Music on road trips:', a: 'Sing-along throwbacks', b: 'Chill lo-fi beats' },
  ],
  how_well_know_me: [
    { q: 'My go-to comfort order when tired?', a: 'Ramen / noodles', b: 'Pizza & fries' },
    { q: 'Ideal Sunday afternoon?', a: 'Long walk + coffee', b: 'Gaming marathon' },
  ],
};

export function CoupleGameArena({
  profile,
  room,
  onRoomUpdated,
  onExit,
}: CoupleGameArenaProps) {
  const game = getGameById(room.gameId);
  const [copied, setCopied] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  const [wavelengthVal, setWavelengthVal] = useState(50);
  const [wavelengthTarget] = useState(() => 20 + Math.floor(Math.random() * 60));
  const [tttBoard, setTttBoard] = useState<number[]>(() => Array(9).fill(0));
  const [c4Board, setC4Board] = useState<number[]>(() => Array(42).fill(0));
  const [turnVal, setTurnVal] = useState<1 | 2>(1);
  const [memoryCards, setMemoryCards] = useState(() => {
    const syms = ['🔥', '🎯', '🎧', '🚀', '💎', '⚡'];
    return [...syms, ...syms]
      .sort(() => Math.random() - 0.5)
      .map((sym, idx) => ({ id: idx, sym, flipped: false, matched: false }));
  });
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [pulseHits, setPulseHits] = useState(0);
  const [textDraft, setTextDraft] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const sendScoreDelta = async (points: number, summary: string, wonRound = false, advanceRound = false) => {
    try {
      const res = await apiRequest<{ room: CoupleRoomPublicState }>(
        `/api/rooms/couple/${room.roomCode}/action`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'score_delta',
            points,
            summary,
            wonRound,
            advanceRound,
          }),
        }
      );
      onRoomUpdated(res.room);
    } catch {
      // Non-fatal
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleFlipCard = (id: number) => {
    const target = memoryCards[id];
    if (target.flipped || target.matched || pickedIds.length >= 2) return;
    const next = memoryCards.map((c) => (c.id === id ? { ...c, flipped: true } : c));
    const nextPicked = [...pickedIds, id];
    setMemoryCards(next);
    setPickedIds(nextPicked);

    if (nextPicked.length === 2) {
      const [a, b] = nextPicked;
      if (next[a].sym === next[b].sym) {
        const matched = next.map((c) => (c.id === a || c.id === b ? { ...c, matched: true } : c));
        setMemoryCards(matched);
        setPickedIds([]);
        void sendScoreDelta(2, `Matched ${next[a].sym} pair in Memory Match!`, matched.every((m) => m.matched));
      } else {
        window.setTimeout(() => {
          setMemoryCards((prev) =>
            prev.map((c) => (c.id === a || c.id === b ? { ...c, flipped: false } : c))
          );
          setPickedIds([]);
        }, 650);
      }
    }
  };

  const handleDropC4 = (col: number) => {
    for (let r = 5; r >= 0; r--) {
      const idx = r * 7 + col;
      if (c4Board[idx] === 0) {
        const next = [...c4Board];
        next[idx] = turnVal;
        setC4Board(next);
        setTurnVal(turnVal === 1 ? 2 : 1);
        void sendScoreDelta(1, `${profile.displayName} dropped disc in column ${col + 1}`);
        break;
      }
    }
  };

  const handleTttClick = (idx: number) => {
    if (tttBoard[idx] !== 0) return;
    const next = [...tttBoard];
    next[idx] = turnVal;
    setTttBoard(next);
    setTurnVal(turnVal === 1 ? 2 : 1);
    void sendScoreDelta(1, `${profile.displayName} placed mark on tile ${idx + 1}`);
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#FF441F';
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const deck = PROMPT_DECK[room.gameId] ?? PROMPT_DECK.would_you_rather;
  const activePrompt = deck[promptIdx % deck.length];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#F6F5F1] hover:bg-[#ECEAE2] flex items-center justify-center text-[#121316]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div
            className="w-10 h-10 rounded-2xl text-white flex items-center justify-center"
            style={{ backgroundColor: game.accentColor }}
          >
            <GameIcon gameId={game.id} className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-extrabold text-lg text-[#121316]">{game.title}</h2>
            <p className="text-xs text-[#64666E] font-mono tabular-nums">
              Round {room.currentRound}/{room.totalRounds}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="min-h-[44px] px-3.5 rounded-2xl bg-[#121316] text-white font-mono text-xs font-bold flex items-center gap-2 tabular-nums"
        >
          {copied ? <Check className="w-4 h-4 text-[#10B981]" /> : <Copy className="w-4 h-4" />}
          Room {room.roomCode}
        </button>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {room.players.map((p) => (
          <div
            key={p.userId}
            className="bg-white border border-[#E5E3DC] rounded-2xl p-3.5 flex items-center justify-between"
          >
            <div>
              <p className="font-display font-bold text-sm text-[#121316]">
                {p.displayName} {p.userId === profile.userId ? '(You)' : ''}
              </p>
              <p className="text-xs text-[#64666E]">{p.roundsWon} rounds won</p>
            </div>
            <span className="font-display font-extrabold text-2xl text-[#121316] tabular-nums">
              {p.score}
            </span>
          </div>
        ))}
      </div>

      {/* Game-Specific Board */}
      {game.is3D ? (
        <ThreeDArcadeBoard
          gameId={room.gameId}
          onScorePoints={(pts, summary, won) => void sendScoreDelta(pts, summary, won, won)}
        />
      ) : room.gameId === 'wavelength' ? (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-6 space-y-5">
          <div className="flex justify-between font-display font-bold text-sm text-[#121316]">
            <span>Cold / Chill</span>
            <span>Hot / Chaotic</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={wavelengthVal}
            onChange={(e) => setWavelengthVal(Number(e.target.value))}
            className="w-full accent-[#7C3AED]"
          />
          <div className="flex items-center justify-between">
            <span className="font-mono text-sm font-bold text-[#7C3AED] tabular-nums">
              Dial: {wavelengthVal}%
            </span>
            <button
              type="button"
              onClick={() => {
                const diff = Math.abs(wavelengthVal - wavelengthTarget);
                const pts = diff <= 10 ? 4 : diff <= 20 ? 2 : 1;
                void sendScoreDelta(pts, `Wavelength dial ${wavelengthVal}% vs target ${wavelengthTarget}% (+${pts} pts)`, pts >= 2, true);
              }}
              className="min-h-[46px] px-5 rounded-2xl bg-[#121316] text-white font-display font-bold text-sm"
            >
              Lock In Dial
            </button>
          </div>
        </div>
      ) : room.gameId === 'connect_four' ? (
        <div className="bg-[#121316] rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {Array.from({ length: 7 }).map((_, col) => (
              <button
                key={col}
                type="button"
                onClick={() => handleDropC4(col)}
                className="min-h-[40px] rounded-xl bg-[#23252C] hover:bg-[#FF441F] text-white font-mono text-xs font-bold"
              >
                ↓ {col + 1}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 bg-[#1D4ED8] p-2.5 rounded-2xl">
            {c4Board.map((cell, idx) => (
              <div
                key={idx}
                className={`aspect-square rounded-full ${
                  cell === 1 ? 'bg-[#FF441F]' : cell === 2 ? 'bg-[#FACC15]' : 'bg-[#0F172A]'
                }`}
              />
            ))}
          </div>
        </div>
      ) : room.gameId === 'tic_tac_toe' ? (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-6 flex flex-col items-center gap-4">
          <div className="grid grid-cols-3 gap-2.5 w-64">
            {tttBoard.map((cell, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleTttClick(idx)}
                className="aspect-square rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] font-display font-extrabold text-3xl text-[#121316]"
              >
                {cell === 1 ? 'X' : cell === 2 ? 'O' : ''}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setTttBoard(Array(9).fill(0))}
            className="min-h-[44px] px-4 rounded-xl bg-[#121316] text-white text-xs font-bold"
          >
            Reset Grid
          </button>
        </div>
      ) : room.gameId === 'memory_match' ? (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-5 grid grid-cols-4 gap-2.5">
          {memoryCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => handleFlipCard(card.id)}
              className={`aspect-square rounded-2xl border font-display text-2xl flex items-center justify-center transition-all ${
                card.flipped || card.matched
                  ? 'bg-[#FFF3F0] border-[#FF441F]'
                  : 'bg-[#121316] text-white border-[#23252C]'
              }`}
            >
              {card.flipped || card.matched ? card.sym : '?'}
            </button>
          ))}
        </div>
      ) : room.gameId === 'sketch_guess' ? (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-sm text-[#121316]">
              Draw Prompt: Sunset Sailboat
            </span>
            <button
              type="button"
              onClick={clearCanvas}
              className="min-h-[40px] px-3 rounded-xl bg-[#F6F5F1] text-xs font-semibold flex items-center gap-1.5"
            >
              <Eraser className="w-4 h-4" /> Clear
            </button>
          </div>
          <canvas
            ref={canvasRef}
            width={520}
            height={260}
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={() => {
              drawingRef.current = false;
            }}
            onPointerLeave={() => {
              drawingRef.current = false;
            }}
            className="w-full h-60 rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] touch-none"
          />
          <button
            type="button"
            onClick={() => void sendScoreDelta(2, `${profile.displayName} submitted a sketch!`, true, true)}
            className="w-full min-h-[46px] rounded-2xl bg-[#FF441F] text-white font-display font-bold text-sm"
          >
            Submit Sketch (+2 pts)
          </button>
        </div>
      ) : room.gameId === 'heartbeat_sync' ? (
        <div className="bg-[#121316] text-white rounded-3xl p-7 flex flex-col items-center gap-4 text-center">
          <button
            type="button"
            onClick={() => {
              const next = pulseHits + 1;
              setPulseHits(next);
              void sendScoreDelta(1, `${profile.displayName} synced beat #${next}`, next % 5 === 0);
            }}
            className="w-36 h-36 rounded-full bg-[#E11D48] hover:bg-[#BE123C] active:scale-95 text-white flex flex-col items-center justify-center gap-1 shadow-xl shadow-[#E11D48]/30 transition-transform"
          >
            <Heart className="w-9 h-9 fill-current" />
            <span className="font-display font-extrabold text-sm">TAP BEAT</span>
          </button>
          <p className="font-mono text-xs text-[#A1A4AE] tabular-nums">
            Beats synced: {pulseHits}
          </p>
        </div>
      ) : room.gameId === 'sentence_chain' || room.gameId === 'two_truths_lie' || room.gameId === 'emoji_charades' ? (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-[#FF441F]">
            <Sparkles className="w-4 h-4" />
            <span className="font-display font-bold text-sm">{game.title} Prompt</span>
          </div>
          <p className="text-sm text-[#64666E]">
            {room.gameId === 'sentence_chain'
              ? 'Add the next hilarious line to continue your shared story.'
              : room.gameId === 'two_truths_lie'
                ? 'Write two true facts and one sneaky lie for your friend to spot.'
                : 'Send an emoji clue sequence for your friend to decode.'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!textDraft.trim()) return;
              void sendScoreDelta(2, `${profile.displayName}: ${textDraft.trim()}`, true, true);
              setTextDraft('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder="Write your line..."
              className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] text-sm"
            />
            <button
              type="submit"
              className="min-h-[48px] px-5 rounded-2xl bg-[#121316] text-white font-display font-bold text-sm"
            >
              Send
            </button>
          </form>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E3DC] rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="font-display font-extrabold text-lg text-[#121316]">{activePrompt.q}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[activePrompt.a, activePrompt.b].map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setPromptIdx((i) => i + 1);
                  void sendScoreDelta(2, `${profile.displayName} picked "${opt}"`, true, true);
                }}
                className="min-h-[64px] p-4 rounded-2xl bg-[#F6F5F1] hover:bg-[#121316] hover:text-white border border-[#E5E3DC] font-display font-bold text-sm text-left transition-colors"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
