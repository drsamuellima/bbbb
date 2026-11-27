import express, { type Request, type Response } from 'express';
import { ensureCuratedWordBankSeeded } from './db.ts';
import { CURATED_CATEGORIES } from './wordBank.ts';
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
} from './gameEngine.ts';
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
} from './coupleEngine.ts';
import { COUPLE_GAMES_CATALOG } from '../shared/coupleGames.ts';
import type { ClientWsMessage, PlayerProfile, PublicRoomState } from '../shared/types.ts';

export interface AppSyncCallbacks {
  onRoomUpdated?: (roomCode: string, room: PublicRoomState, previousPlayerId?: string | null) => void;
  onCoupleRoomUpdated?: (roomCode: string) => void;
}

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

function extractCallerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.wb_guest) {
    return cookies.wb_guest;
  }
  return null;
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

function resolveCallerProfile(req: Request, res?: Response, autoProvision = false): PlayerProfile | null {
  const token = extractCallerToken(req);
  if (token) {
    const existing = getProfileByToken(token);
    if (existing) return existing;
    if (/^[a-zA-Z0-9_-]{24,128}$/.test(token)) {
      const hydrated = getOrCreateProfile(token);
      if (res) setGuestSessionCookie(req, res, hydrated.sessionToken);
      return hydrated;
    }
  }
  if (autoProvision) {
    const created = getOrCreateProfile(null);
    if (res) setGuestSessionCookie(req, res, created.sessionToken);
    return created;
  }
  return null;
}

export function createExpressApp(callbacks: AppSyncCallbacks = {}) {
  const totalCuratedWords = ensureCuratedWordBankSeeded();
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
  );

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Support optional cross-origin frontend (e.g., Vercel frontend -> Cloud Run backend via VITE_API_URL)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigin = process.env.CORS_ORIGIN;
    if (origin && (!allowedOrigin || allowedOrigin === '*' || allowedOrigin === origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // --- API Routes ---

  app.get('/api/health', (_req, res) => {
    const count = ensureCuratedWordBankSeeded();
    res.json({
      ok: true,
      curatedWordCount: count || totalCuratedWords,
      categories: CURATED_CATEGORIES,
      geminiEnabled: Boolean(process.env.GEMINI_API_KEY),
      supabaseConfigured: Boolean(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY),
      runtime: isServerless ? 'serverless' : 'node',
    });
  });

  app.post('/api/session', (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      const token = extractCallerToken(req);
      const profile = getOrCreateProfile(token);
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
      const profile = resolveCallerProfile(req, res, true);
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
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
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
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
      if (!roomCode) return res.status(400).json({ error: 'Room code is required' });

      if (req.body?.profile) {
        profile = updateProfile(profile.userId, req.body.profile);
      }

      const room = await withRoomLock(roomCode, () => joinRoom(profile!, roomCode));
      callbacks.onRoomUpdated?.(room.roomCode, room);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/rooms/:roomCode', (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      const expired = sweepExpiredTurns();
      for (const expRoom of expired) {
        callbacks.onRoomUpdated?.(expRoom.roomCode, expRoom, null);
      }

      let room = getPublicRoomState(code);
      if (!room) return res.status(404).json({ error: 'Room not found' });

      const me = room.players.find((p) => p.userId === profile.userId);
      if (me && !me.connected) {
        const updated = setPlayerConnection(code, profile.userId, true);
        if (updated) {
          room = updated;
          callbacks.onRoomUpdated?.(code, updated);
        }
      }

      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/rooms/:roomCode/action', async (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      const msg = req.body as ClientWsMessage;
      if (!msg || typeof msg.type !== 'string') {
        return res.status(400).json({ error: 'Action type is required' });
      }

      const result = await withRoomLock(code, async () => {
        const before = getPublicRoomState(code);
        const prevTurnPlayer = before?.currentPlayerId ?? null;
        let after = before;

        switch (msg.type) {
          case 'start_match':
            after = startMatch(code, profile.userId);
            break;
          case 'reveal_hint':
            after = revealNextHint(code, profile.userId);
            break;
          case 'request_mcq':
            after = requestMcq(code, profile.userId);
            break;
          case 'answer_mcq':
            after = answerMcq(code, profile.userId, msg.mcqId, msg.selectedIndex);
            break;
          case 'ask_yes_no':
            after = await askYesNoQuestion(code, profile.userId, msg.question);
            break;
          case 'submit_guess':
            after = submitGuess(code, profile.userId, msg.guess);
            break;
          case 'pass_turn':
            after = passTurn(code, profile.userId, false);
            break;
          case 'next_round':
            after = startNextRound(code, profile.userId);
            break;
          case 'end_match':
            after = endMatchEarly(code, profile.userId);
            break;
          case 'rematch':
            after = triggerRematch(code, profile.userId, false);
            break;
          case 'sudden_death_tiebreaker':
            after = triggerRematch(code, profile.userId, true);
            break;
          default:
            throw new Error('Unsupported action.');
        }

        if (after) {
          callbacks.onRoomUpdated?.(code, after, prevTurnPlayer);
        }
        return after;
      });

      if (!result) return res.status(404).json({ error: 'Room not found' });
      res.json({ room: result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/packs', (_req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      res.json({ packs: listCustomPacks(), categories: CURATED_CATEGORIES });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/packs', (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, true);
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
      const profile = resolveCallerProfile(req, res, true);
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
      const profile = resolveCallerProfile(req, res, false);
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
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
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
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
      if (!roomCode) return res.status(400).json({ error: 'Room code is required' });
      if (req.body?.profile) {
        profile = updateProfile(profile.userId, req.body.profile);
      }
      const coupleRoom = await withCoupleLock(roomCode, () => joinCoupleRoom(profile!, roomCode));
      callbacks.onCoupleRoomUpdated?.(coupleRoom.roomCode);
      res.json({ coupleRoom });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/rooms/join-any', async (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
      if (!roomCode) return res.status(400).json({ error: 'Room code is required' });
      if (req.body?.profile) {
        profile = updateProfile(profile.userId, req.body.profile);
      }
      if (isCoupleRoomCode(roomCode)) {
        const coupleRoom = await withCoupleLock(roomCode, () => joinCoupleRoom(profile!, roomCode));
        callbacks.onCoupleRoomUpdated?.(coupleRoom.roomCode);
        res.json({ kind: 'couple_game', coupleRoom });
        return;
      }
      const room = await withRoomLock(roomCode, () => joinRoom(profile!, roomCode));
      callbacks.onRoomUpdated?.(room.roomCode, room);
      res.json({ kind: 'word_battle', room });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/couple-rooms/:roomCode', (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      let coupleRoom = getPublicCoupleRoomState(code, profile.userId);
      if (!coupleRoom) return res.status(404).json({ error: 'Room not found' });

      const me = coupleRoom.players.find((p) => p.userId === profile.userId);
      if (me && !me.connected) {
        const changed = setCouplePlayerConnection(code, profile.userId, true);
        if (changed) {
          coupleRoom = getPublicCoupleRoomState(code, profile.userId) ?? coupleRoom;
          callbacks.onCoupleRoomUpdated?.(code);
        }
      }

      res.json({ coupleRoom });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/couple-rooms/:roomCode/action', async (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      const msg = req.body as ClientWsMessage;
      if (!msg || typeof msg.type !== 'string') {
        return res.status(400).json({ error: 'Action type is required' });
      }

      const coupleRoom = await withCoupleLock(code, async () => {
        switch (msg.type) {
          case 'couple_update_config':
            updateCoupleConfig(code, profile.userId, msg.config, msg.totalRounds);
            break;
          case 'couple_start':
            startCoupleMatch(code, profile.userId);
            break;
          case 'couple_action':
            handleCoupleGameAction(code, profile.userId, msg.action);
            break;
          case 'couple_reaction':
            sendCoupleReaction(code, profile.userId, msg.emoji);
            break;
          case 'couple_next_round':
            nextCoupleRound(code, profile.userId);
            break;
          case 'couple_end_match':
            endCoupleMatch(code, profile.userId);
            break;
          case 'couple_rematch':
            rematchCoupleGame(code, profile.userId);
            break;
          case 'couple_switch_game':
            switchCoupleGame(code, profile.userId, msg.gameId, msg.totalRounds, msg.config);
            break;
          default:
            throw new Error('Unsupported couple game action.');
        }
        callbacks.onCoupleRoomUpdated?.(code);
        return getPublicCoupleRoomState(code, profile.userId);
      });

      if (!coupleRoom) return res.status(404).json({ error: 'Room not found' });
      res.json({ coupleRoom });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Ensure unknown /api/* paths always return valid JSON instead of HTML/text 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  return app;
}
