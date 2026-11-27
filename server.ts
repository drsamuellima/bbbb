import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { seedCuratedWordBank } from './server/db.ts';
import { CURATED_CATEGORIES } from './server/wordBank.ts';
import {
  answerMcq,
  askYesNoQuestion,
  createCustomPack,
  createRoom,
  endMatchEarly,
  getMatchHistory,
  getOrCreateProfile,
  getPlayerCareerStats,
  getProfileByToken,
  getPublicRoomState,
  joinRoom,
  listCustomPacks,
  passTurn,
  requestMcq,
  revealNextHint,
  setPlayerConnection,
  startMatch,
  startNextRound,
  submitGuess,
  sweepExpiredTurns,
  triggerRematch,
  updateProfile,
  withRoomLock,
} from './server/gameEngine.ts';
import {
  createCoupleRoom,
  endCoupleMatch,
  getPublicCoupleRoomState,
  handleCoupleGameAction,
  isCoupleRoomCode,
  joinCoupleRoom,
  listCoupleHistory,
  nextCoupleRound,
  rematchCoupleGame,
  sendCoupleReaction,
  setCouplePlayerConnection,
  startCoupleMatch,
  switchCoupleGame,
  updateCoupleConfig,
  withCoupleLock,
} from './server/coupleEngine.ts';
import { COUPLE_GAMES_CATALOG } from './shared/coupleGames.ts';
import type { ClientWsMessage, PlayerProfile, ServerWsMessage } from './shared/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

// Seed curated 330+ word bank on startup
const totalCuratedWords = seedCuratedWordBank();
console.log(`[WORD BATTLE] Curated word bank ready (${totalCuratedWords} entries across ${CURATED_CATEGORIES.length} categories).`);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function setGuestSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `wb_guest=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=2592000',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function resolveCallerProfile(req: Request): PlayerProfile | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const profile = getProfileByToken(token);
    if (profile) return profile;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.wb_guest) {
    return getProfileByToken(cookies.wb_guest);
  }
  return null;
}

// --- API Routes ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    curatedWordCount: totalCuratedWords,
    categories: CURATED_CATEGORIES,
    geminiEnabled: Boolean(process.env.GEMINI_API_KEY),
    supabaseConfigured: Boolean(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY),
  });
});

app.post('/api/session', (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const profile = getOrCreateProfile(bearer ?? cookies.wb_guest ?? null);
    setGuestSessionCookie(req, res, profile.sessionToken);
    res.json({
      userId: profile.userId,
      displayName: profile.displayName,
      avatar: profile.avatar,
      locationLabel: profile.locationLabel,
      sessionToken: profile.sessionToken,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.patch('/api/profile', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const updated = updateProfile(profile.userId, {
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      avatar: typeof req.body?.avatar === 'string' ? req.body.avatar : undefined,
      locationLabel: typeof req.body?.locationLabel === 'string' ? req.body.locationLabel : undefined,
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/rooms', (req, res) => {
  try {
    let profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });

    if (req.body?.profile) {
      profile = updateProfile(profile.userId, req.body.profile);
    }

    const room = createRoom(profile, req.body?.settings ?? {});
    res.status(201).json({ room });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/rooms/join', async (req, res) => {
  try {
    let profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });

    const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
    if (!roomCode) return res.status(400).json({ error: 'Room code is required' });

    if (req.body?.profile) {
      profile = updateProfile(profile.userId, req.body.profile);
    }

    const room = await withRoomLock(roomCode, () => joinRoom(profile!, roomCode));
    broadcastRoomState(room.roomCode, room);
    res.json({ room });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/rooms/:roomCode', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const room = getPublicRoomState(req.params.roomCode);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json({ room });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/packs', (_req, res) => {
  try {
    res.json({ packs: listCustomPacks(), categories: CURATED_CATEGORIES });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/packs', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const pack = createCustomPack(
      profile,
      String(req.body?.name ?? ''),
      String(req.body?.description ?? ''),
      Array.isArray(req.body?.words) ? req.body.words : []
    );
    res.status(201).json({ pack });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/stats', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const stats = getPlayerCareerStats(profile);
    const history = getMatchHistory(profile.userId);
    const recentGlobal = getMatchHistory();
    res.json({ stats, history, recentGlobal });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 15 Online Couple Games API Routes ---

app.get('/api/couple-games', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    res.json({
      games: COUPLE_GAMES_CATALOG,
      history: listCoupleHistory(profile?.userId),
      recentGlobal: listCoupleHistory(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/couple-rooms', (req, res) => {
  try {
    let profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    if (req.body?.profile) {
      profile = updateProfile(profile.userId, req.body.profile);
    }
    const gameId = String(req.body?.gameId ?? '');
    const totalRounds = typeof req.body?.totalRounds === 'number' ? req.body.totalRounds : undefined;
    const config = req.body?.config && typeof req.body.config === 'object' ? req.body.config : undefined;
    const coupleRoom = createCoupleRoom(profile, gameId, totalRounds, config);
    res.status(201).json({ coupleRoom });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/couple-rooms/join', async (req, res) => {
  try {
    let profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
    if (!roomCode) return res.status(400).json({ error: 'Room code is required' });
    if (req.body?.profile) {
      profile = updateProfile(profile.userId, req.body.profile);
    }
    const coupleRoom = await withCoupleLock(roomCode, () => joinCoupleRoom(profile!, roomCode));
    broadcastCoupleRoomState(coupleRoom.roomCode);
    res.json({ coupleRoom });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/rooms/join-any', async (req, res) => {
  try {
    let profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
    if (!roomCode) return res.status(400).json({ error: 'Room code is required' });
    if (req.body?.profile) {
      profile = updateProfile(profile.userId, req.body.profile);
    }
    if (isCoupleRoomCode(roomCode)) {
      const coupleRoom = await withCoupleLock(roomCode, () => joinCoupleRoom(profile!, roomCode));
      broadcastCoupleRoomState(coupleRoom.roomCode);
      res.json({ kind: 'couple_game', coupleRoom });
      return;
    }
    const room = await withRoomLock(roomCode, () => joinRoom(profile!, roomCode));
    broadcastRoomState(room.roomCode, room);
    res.json({ kind: 'word_battle', room });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/couple-rooms/:roomCode', (req, res) => {
  try {
    const profile = resolveCallerProfile(req);
    if (!profile) return res.status(401).json({ error: 'Session required' });
    const coupleRoom = getPublicCoupleRoomState(req.params.roomCode, profile.userId);
    if (!coupleRoom) return res.status(404).json({ error: 'Room not found' });
    res.json({ coupleRoom });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- HTTP + WebSocket Server ---

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface SocketMeta {
  ws: WebSocket;
  roomCode: string | null;
  roomType: 'word_battle' | 'couple_game' | null;
  userId: string | null;
}

const roomSubscribers = new Map<string, Set<SocketMeta>>();
const coupleSubscribers = new Map<string, Set<SocketMeta>>();

function sendWs(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(roomCode: string, roomState: ReturnType<typeof getPublicRoomState>, previousPlayerId?: string | null): void {
  if (!roomState) return;
  const code = roomCode.toUpperCase();
  const subs = roomSubscribers.get(code);
  if (!subs) return;

  for (const sub of subs) {
    sendWs(sub.ws, { type: 'room_state', room: roomState });
    if (
      roomState.status === 'active' &&
      roomState.currentPlayerId &&
      roomState.currentPlayerId !== previousPlayerId
    ) {
      const activePlayer = roomState.players.find((p) => p.id === roomState.currentPlayerId);
      if (activePlayer) {
        sendWs(sub.ws, {
          type: 'turn_alert',
          playerId: activePlayer.id,
          displayName: activePlayer.displayName,
        });
      }
    }
  }
}

function broadcastCoupleRoomState(roomCode: string): void {
  const code = roomCode.toUpperCase();
  const subs = coupleSubscribers.get(code);
  if (!subs) return;
  for (const sub of subs) {
    const tailored = getPublicCoupleRoomState(code, sub.userId);
    if (tailored) {
      sendWs(sub.ws, { type: 'couple_room_state', room: tailored });
    }
  }
}

function detachSubscriber(meta: SocketMeta): void {
  if (meta.roomCode && meta.roomType === 'word_battle') {
    const subs = roomSubscribers.get(meta.roomCode);
    if (subs) {
      subs.delete(meta);
      if (subs.size === 0) roomSubscribers.delete(meta.roomCode);
    }
    if (meta.userId) {
      const stillConnected =
        subs && Array.from(subs).some((s) => s.userId === meta.userId && s.ws.readyState === WebSocket.OPEN);
      if (!stillConnected) {
        const updated = setPlayerConnection(meta.roomCode, meta.userId, false);
        if (updated) broadcastRoomState(meta.roomCode, updated);
      }
    }
  } else if (meta.roomCode && meta.roomType === 'couple_game') {
    const subs = coupleSubscribers.get(meta.roomCode);
    if (subs) {
      subs.delete(meta);
      if (subs.size === 0) coupleSubscribers.delete(meta.roomCode);
    }
    if (meta.userId) {
      const stillConnected =
        subs && Array.from(subs).some((s) => s.userId === meta.userId && s.ws.readyState === WebSocket.OPEN);
      if (!stillConnected) {
        const changed = setCouplePlayerConnection(meta.roomCode, meta.userId, false);
        if (changed) broadcastCoupleRoomState(meta.roomCode);
      }
    }
  }
}

wss.on('connection', (ws) => {
  const meta: SocketMeta = { ws, roomCode: null, roomType: null, userId: null };

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as ClientWsMessage;

      if (msg.type === 'ping') {
        sendWs(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'join_room_channel') {
        const profile = getProfileByToken(msg.token);
        if (!profile) {
          sendWs(ws, { type: 'error', message: 'Invalid player session token.' });
          return;
        }
        const code = msg.roomCode.trim().toUpperCase();
        const existingRoom = getPublicRoomState(code);
        if (!existingRoom) {
          sendWs(ws, { type: 'error', message: 'Room not found.' });
          return;
        }

        if (meta.roomCode && (meta.roomCode !== code || meta.roomType !== 'word_battle')) {
          detachSubscriber(meta);
        }

        meta.roomCode = code;
        meta.roomType = 'word_battle';
        meta.userId = profile.userId;
        if (!roomSubscribers.has(code)) {
          roomSubscribers.set(code, new Set());
        }
        roomSubscribers.get(code)!.add(meta);

        const isParticipant = existingRoom.players.some((p) => p.userId === profile.userId);
        if (isParticipant) {
          const updated = setPlayerConnection(code, profile.userId, true);
          broadcastRoomState(code, updated);
        } else {
          sendWs(ws, { type: 'room_state', room: existingRoom });
        }
        return;
      }

      if (msg.type === 'couple_join_channel') {
        const profile = getProfileByToken(msg.token);
        if (!profile) {
          sendWs(ws, { type: 'error', message: 'Invalid player session token.' });
          return;
        }
        const code = msg.roomCode.trim().toUpperCase();
        const existingCouple = getPublicCoupleRoomState(code, profile.userId);
        if (!existingCouple) {
          sendWs(ws, { type: 'error', message: 'Couple game room not found.' });
          return;
        }

        if (meta.roomCode && (meta.roomCode !== code || meta.roomType !== 'couple_game')) {
          detachSubscriber(meta);
        }

        meta.roomCode = code;
        meta.roomType = 'couple_game';
        meta.userId = profile.userId;
        if (!coupleSubscribers.has(code)) {
          coupleSubscribers.set(code, new Set());
        }
        coupleSubscribers.get(code)!.add(meta);

        const isParticipant = existingCouple.players.some((p) => p.userId === profile.userId);
        if (isParticipant) {
          setCouplePlayerConnection(code, profile.userId, true);
          broadcastCoupleRoomState(code);
        } else {
          sendWs(ws, { type: 'couple_room_state', room: existingCouple });
        }
        return;
      }

      if (!meta.roomCode || !meta.userId) {
        sendWs(ws, { type: 'error', message: 'Connect to a room channel first.' });
        return;
      }

      const code = meta.roomCode;
      const userId = meta.userId;

      if (meta.roomType === 'couple_game') {
        await withCoupleLock(code, async () => {
          switch (msg.type) {
            case 'couple_update_config':
              updateCoupleConfig(code, userId, msg.config, msg.totalRounds);
              break;
            case 'couple_start':
              startCoupleMatch(code, userId);
              break;
            case 'couple_action':
              handleCoupleGameAction(code, userId, msg.action);
              break;
            case 'couple_reaction':
              sendCoupleReaction(code, userId, msg.emoji);
              break;
            case 'couple_next_round':
              nextCoupleRound(code, userId);
              break;
            case 'couple_end_match':
              endCoupleMatch(code, userId);
              break;
            case 'couple_rematch':
              rematchCoupleGame(code, userId);
              break;
            case 'couple_switch_game':
              switchCoupleGame(code, userId, msg.gameId, msg.totalRounds, msg.config);
              break;
            default:
              throw new Error('Unsupported couple game action.');
          }
          broadcastCoupleRoomState(code);
        });
        return;
      }

      await withRoomLock(code, async () => {
        const before = getPublicRoomState(code);
        const prevTurnPlayer = before?.currentPlayerId ?? null;
        let after = before;

        switch (msg.type) {
          case 'start_match':
            after = startMatch(code, userId);
            break;
          case 'reveal_hint':
            after = revealNextHint(code, userId);
            break;
          case 'request_mcq':
            after = requestMcq(code, userId);
            break;
          case 'answer_mcq':
            after = answerMcq(code, userId, msg.mcqId, msg.selectedIndex);
            break;
          case 'ask_yes_no':
            after = await askYesNoQuestion(code, userId, msg.question);
            break;
          case 'submit_guess':
            after = submitGuess(code, userId, msg.guess);
            break;
          case 'pass_turn':
            after = passTurn(code, userId, false);
            break;
          case 'next_round':
            after = startNextRound(code, userId);
            break;
          case 'end_match':
            after = endMatchEarly(code, userId);
            break;
          case 'rematch':
            after = triggerRematch(code, userId, false);
            break;
          case 'sudden_death_tiebreaker':
            after = triggerRematch(code, userId, true);
            break;
          default:
            throw new Error('Unsupported action.');
        }

        if (after) {
          broadcastRoomState(code, after, prevTurnPlayer);
        }
      });
    } catch (err) {
      sendWs(ws, { type: 'error', message: (err as Error).message });
    }
  });

  ws.on('close', () => {
    detachSubscriber(meta);
  });
});

// 1-second sweep for optional 30-second turn timers
setInterval(() => {
  try {
    const expiredRooms = sweepExpiredTurns();
    for (const room of expiredRooms) {
      broadcastRoomState(room.roomCode, room, null);
    }
  } catch {
    // Ignore timer sweep errors
  }
}, 1000);

// --- Vite Middleware (Dev) or Static Dist (Prod) ---

async function attachFrontend() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[WORD BATTLE] Server listening on http://0.0.0.0:${PORT}`);
  });
}

attachFrontend().catch((err) => {
  console.error('Failed to start WORD BATTLE server:', err);
  process.exit(1);
});
