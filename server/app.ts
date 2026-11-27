import express, { type Request, type Response } from 'express';
import { ensureCuratedWordBankSeeded } from './db.ts';
import {
  getRemoteStoreKind,
  hasRemoteStore,
  pullCoupleRoom,
  pullCustomPacks,
  pullRemoteProfile,
  pullWordBattleRoom,
  pushCoupleRoom,
  pushCustomPack,
  pushRemoteProfile,
  pushWordBattleRoom,
} from './remoteStore.ts';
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
import {
  cancelFriendRequest,
  getFriendChatMessages,
  getFriendCode,
  getFriendDashboard,
  getPartyLobby,
  getRoomChatMessages,
  getRoomRelationshipSnapshot,
  launchPartyLobbyGame,
  listLiveRooms,
  pingFriendTyping,
  reactToFriendChatMessage,
  registerProfileDirectory,
  removeFriend,
  respondToChatGameInvite,
  respondToCoupleRequest,
  respondToFriendRequest,
  respondToPartyJoinRequest,
  searchPlayerDirectory,
  sendCoupleRequest,
  sendFriendChatMessage,
  sendFriendRequest,
  sendPartyJoinRequest,
  sendRoomChatMessage,
  syncCouplePointsDelta,
  unlinkCouple,
  updateCoupleProfileDetails,
  updatePartyLobbySelection,
  upsertPresence,
} from './socialEngine.ts';
import {
  createSoloStorySession,
  deleteSoloStorySession,
  getSoloStorySession,
  isStoryAiConfigured,
  listSoloStorySessions,
  submitSoloStoryTurn,
} from './storyChainEngine.ts';
import { COUPLE_GAMES_CATALOG } from '../shared/coupleGames.ts';
import type { ClientWsMessage, PlayerProfile, PublicRoomState } from '../shared/types.ts';

export interface AppSyncCallbacks {
  onRoomUpdated?: (roomCode: string, room: PublicRoomState, previousPlayerId?: string | null) => void;
  onCoupleRoomUpdated?: (roomCode: string) => void;
}

const SERVERLESS_MISSING_STORE_MSG =
  "Room code not found on this serverless instance. Vercel's temporary /tmp storage is isolated per container—connect Upstash Redis (Vercel KV) in Vercel Storage or set VITE_API_URL to a persistent server to play across devices.";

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

const hydratedUserIds = new Set<string>();

async function hydrateProfileOnce<T extends PlayerProfile>(profile: T): Promise<T>;
async function hydrateProfileOnce(profile: PlayerProfile | null): Promise<PlayerProfile | null>;
async function hydrateProfileOnce<T extends PlayerProfile>(profile: T | null): Promise<T | null> {
  if (!profile) return null;
  if (hydratedUserIds.has(profile.userId)) return profile;
  hydratedUserIds.add(profile.userId);
  const remote = await pullRemoteProfile(profile.userId);
  if (!remote) return profile;
  const saved = updateProfile(profile.userId, {
    displayName: remote.displayName,
    avatar: remote.avatar,
    locationLabel: remote.locationLabel,
  });
  return {
    ...profile,
    ...saved,
  };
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

async function resolveHydratedProfile(
  req: Request,
  res?: Response,
  autoProvision = false
): Promise<PlayerProfile | null> {
  const prof = resolveCallerProfile(req, res, autoProvision);
  return hydrateProfileOnce(prof);
}

export function createExpressApp(callbacks: AppSyncCallbacks = {}) {
  const totalCuratedWords = ensureCuratedWordBankSeeded();
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
  );

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigin = process.env.CORS_ORIGIN;
    if (origin && (!allowedOrigin || allowedOrigin === '*' || allowedOrigin === origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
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
      sharedStoreConfigured: hasRemoteStore(),
      sharedStoreKind: getRemoteStoreKind(),
    });
  });

  app.post('/api/session', async (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      const token = extractCallerToken(req);
      let profile = getOrCreateProfile(token);
      setGuestSessionCookie(req, res, profile.sessionToken);
      profile = (await hydrateProfileOnce(profile)) ?? profile;
      try {
        await registerProfileDirectory(profile);
      } catch (err) {
        console.warn('[WORD BATTLE] registerProfileDirectory failed:', (err as Error).message);
      }
      res.json({
        userId: profile.userId,
        friendCode: getFriendCode(profile.userId),
        displayName: profile.displayName,
        avatar: profile.avatar,
        locationLabel: profile.locationLabel,
        sessionToken: profile.sessionToken,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/profile', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const updated = updateProfile(profile.userId, {
        displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
        avatar: typeof req.body?.avatar === 'string' ? req.body.avatar : undefined,
        locationLabel: typeof req.body?.locationLabel === 'string' ? req.body.locationLabel : undefined,
      });
      hydratedUserIds.add(updated.userId);
      await Promise.all([
        pushRemoteProfile(updated),
        registerProfileDirectory(updated, true).catch(() => undefined),
      ]);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/rooms', async (req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      let profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      if (req.body?.profile) {
        profile = updateProfile(profile.userId, req.body.profile);
      }

      if (typeof req.body?.settings?.category === 'string' && req.body.settings.category.startsWith('pack:')) {
        await pullCustomPacks();
      }

      const room = createRoom(profile, req.body?.settings ?? {});
      await pushWordBattleRoom(room.roomCode);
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

      const room = await withRoomLock(roomCode, async () => {
        await pullWordBattleRoom(roomCode);
        try {
          const joined = joinRoom(profile!, roomCode);
          await pushWordBattleRoom(joined.roomCode);
          return joined;
        } catch (err) {
          if (
            isServerless &&
            !hasRemoteStore() &&
            (err as Error).message.includes('Room code not found')
          ) {
            throw new Error(SERVERLESS_MISSING_STORE_MSG);
          }
          throw err;
        }
      });
      callbacks.onRoomUpdated?.(room.roomCode, room);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/rooms/:roomCode', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      await pullWordBattleRoom(code);

      const expired = sweepExpiredTurns();
      let expiredCurrent = false;
      for (const expRoom of expired) {
        callbacks.onRoomUpdated?.(expRoom.roomCode, expRoom, null);
        if (expRoom.roomCode === code) expiredCurrent = true;
      }

      let room = getPublicRoomState(code);
      if (!room) {
        return res.status(404).json({
          error: isServerless && !hasRemoteStore() ? SERVERLESS_MISSING_STORE_MSG : 'Room not found',
        });
      }

      let needsPush = expiredCurrent;
      const me = room.players.find((p) => p.userId === profile.userId);
      if (me && !me.connected) {
        const updated = setPlayerConnection(code, profile.userId, true);
        if (updated) {
          room = updated;
          needsPush = true;
          callbacks.onRoomUpdated?.(code, updated);
        }
      }

      if (needsPush) {
        await pushWordBattleRoom(code);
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
        await pullWordBattleRoom(code);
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
          if (before) {
            const gameTitle = after.settings.categoryLabel
              ? `WORD BATTLE · ${after.settings.categoryLabel}`
              : 'WORD BATTLE';
            await syncCouplePointsDelta(before.players, after.players, gameTitle, code);
          }
          await pushWordBattleRoom(code);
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

  app.get('/api/packs', async (_req, res) => {
    try {
      ensureCuratedWordBankSeeded();
      await pullCustomPacks();
      res.json({ packs: listCustomPacks(), categories: CURATED_CATEGORIES });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/packs', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const pack = createCustomPack(
        profile,
        String(req.body?.name ?? ''),
        String(req.body?.description ?? ''),
        Array.isArray(req.body?.words) ? req.body.words : []
      );
      await pushCustomPack(pack.id);
      res.status(201).json({ pack });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/stats', async (req, res) => {
    try {
      let profile = resolveCallerProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const remoteProf = await pullRemoteProfile(profile.userId);
      if (remoteProf) {
        profile = {
          ...profile,
          displayName: remoteProf.displayName,
          avatar: remoteProf.avatar,
          locationLabel: remoteProf.locationLabel,
        };
      }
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

  app.post('/api/couple-rooms', async (req, res) => {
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
      await pushCoupleRoom(coupleRoom.roomCode);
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
      const coupleRoom = await withCoupleLock(roomCode, async () => {
        await pullCoupleRoom(roomCode);
        const joined = joinCoupleRoom(profile!, roomCode);
        await pushCoupleRoom(joined.roomCode);
        return joined;
      });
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

      if (!isCoupleRoomCode(roomCode)) {
        await pullCoupleRoom(roomCode);
      }

      if (isCoupleRoomCode(roomCode)) {
        const coupleRoom = await withCoupleLock(roomCode, async () => {
          await pullCoupleRoom(roomCode);
          const joined = joinCoupleRoom(profile!, roomCode);
          await pushCoupleRoom(joined.roomCode);
          return joined;
        });
        callbacks.onCoupleRoomUpdated?.(coupleRoom.roomCode);
        res.json({ kind: 'couple_game', coupleRoom });
        return;
      }

      const room = await withRoomLock(roomCode, async () => {
        await pullWordBattleRoom(roomCode);
        try {
          const joined = joinRoom(profile!, roomCode);
          await pushWordBattleRoom(joined.roomCode);
          return joined;
        } catch (err) {
          if (
            isServerless &&
            !hasRemoteStore() &&
            (err as Error).message.includes('Room code not found')
          ) {
            throw new Error(SERVERLESS_MISSING_STORE_MSG);
          }
          throw err;
        }
      });
      callbacks.onRoomUpdated?.(room.roomCode, room);
      res.json({ kind: 'word_battle', room });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/couple-rooms/:roomCode', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });

      const code = req.params.roomCode.trim().toUpperCase();
      await pullCoupleRoom(code);

      let coupleRoom = getPublicCoupleRoomState(code, profile.userId);
      if (!coupleRoom) {
        return res.status(404).json({
          error: isServerless && !hasRemoteStore() ? SERVERLESS_MISSING_STORE_MSG : 'Room not found',
        });
      }

      const me = coupleRoom.players.find((p) => p.userId === profile.userId);
      if (me && !me.connected) {
        const changed = setCouplePlayerConnection(code, profile.userId, true);
        if (changed) {
          coupleRoom = getPublicCoupleRoomState(code, profile.userId) ?? coupleRoom;
          await pushCoupleRoom(code);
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
        await pullCoupleRoom(code);
        const beforeState = getPublicCoupleRoomState(code, profile.userId);
        switch (msg.type) {
          case 'couple_update_config':
            updateCoupleConfig(code, profile.userId, msg.config, msg.totalRounds);
            break;
          case 'couple_start':
            startCoupleMatch(code, profile.userId);
            break;
          case 'couple_action':
            await handleCoupleGameAction(code, profile.userId, msg.action);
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
        const afterState = getPublicCoupleRoomState(code, profile.userId);
        if (beforeState && afterState) {
          await syncCouplePointsDelta(
            beforeState.players,
            afterState.players,
            afterState.gameTitle,
            code
          );
        }
        await pushCoupleRoom(code);
        callbacks.onCoupleRoomUpdated?.(code);
        return afterState;
      });

      if (!coupleRoom) return res.status(404).json({ error: 'Room not found' });
      res.json({ coupleRoom });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Live Rooms, Presence, Friends & Shared Party Lobby Routes ---

  app.get('/api/live-rooms', async (_req, res) => {
    try {
      const rooms = await listLiveRooms();
      res.json({ rooms });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/presence', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const record = await upsertPresence(profile, {
        status: req.body?.status,
        currentGameTitle: req.body?.currentGameTitle ?? null,
        currentRoomCode: req.body?.currentRoomCode ?? null,
        currentRoomType: req.body?.currentRoomType ?? null,
      });
      res.json({ presence: record });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/friends/state', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const dashboard = await getFriendDashboard(profile);
      res.json(dashboard);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/friends/search', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const results = await searchPlayerDirectory(profile, String(req.query?.q ?? ''));
      res.json({ results });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/request', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const query = String(req.body?.query ?? '');
      const result = await sendFriendRequest(profile, query);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/friends/request/:requestId', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      await cancelFriendRequest(profile, String(req.params.requestId ?? ''));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/respond', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const requestId = String(req.body?.requestId ?? '');
      const accept = Boolean(req.body?.accept);
      const result = await respondToFriendRequest(profile, requestId, accept);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/friends/:friendUserId', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      await removeFriend(profile, String(req.params.friendUserId ?? ''));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/friends/:friendUserId/chat', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const thread = await getFriendChatMessages(profile, String(req.params.friendUserId ?? ''));
      res.json(thread);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/:friendUserId/chat', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const messages = await sendFriendChatMessage(profile, String(req.params.friendUserId ?? ''), {
        text: typeof req.body?.text === 'string' ? req.body.text : '',
        kind: req.body?.kind,
        gameInvite: req.body?.gameInvite,
      });
      res.json({ messages });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/:friendUserId/chat/react', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const messages = await reactToFriendChatMessage(
        profile,
        String(req.params.friendUserId ?? ''),
        String(req.body?.messageId ?? ''),
        String(req.body?.emoji ?? '')
      );
      res.json({ messages });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/:friendUserId/typing', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      await pingFriendTyping(profile, String(req.params.friendUserId ?? ''));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/:friendUserId/chat/invite-respond', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const result = await respondToChatGameInvite(
        profile,
        String(req.params.friendUserId ?? ''),
        String(req.body?.inviteId ?? ''),
        Boolean(req.body?.accept)
      );
      if (result.accepted && result.roomCode) {
        if (result.kind === 'couple_game') {
          callbacks.onCoupleRoomUpdated?.(result.roomCode);
        } else if (result.room) {
          callbacks.onRoomUpdated?.(result.roomCode, result.room);
        }
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Couples Profile & "When We Met" Routes ---

  app.post('/api/couple/request', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const result = await sendCoupleRequest(
        profile,
        String(req.body?.friendUserId ?? ''),
        String(req.body?.metDate ?? ''),
        typeof req.body?.coupleName === 'string' ? req.body.coupleName : undefined
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/couple/respond', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const result = await respondToCoupleRequest(
        profile,
        String(req.body?.requestId ?? ''),
        Boolean(req.body?.accept)
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/couple', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const coupleProfile = await updateCoupleProfileDetails(profile, {
        metDate: typeof req.body?.metDate === 'string' ? req.body.metDate : undefined,
        coupleName: typeof req.body?.coupleName === 'string' ? req.body.coupleName : undefined,
      });
      res.json({ coupleProfile });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/couple', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      await unlinkCouple(profile);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- In-Game Room Chat & Relationship Routes ---

  app.get('/api/rooms/:roomCode/chat', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const messages = await getRoomChatMessages(String(req.params.roomCode ?? ''));
      res.json({ messages });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/rooms/:roomCode/chat', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const messages = await sendRoomChatMessage(
        profile,
        String(req.params.roomCode ?? ''),
        String(req.body?.text ?? ''),
        req.body?.kind === 'emote' ? 'emote' : 'text'
      );
      res.json({ messages });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/rooms/:roomCode/relationship', async (req, res) => {
    try {
      const profile = resolveCallerProfile(req, res, false);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const code = String(req.params.roomCode ?? '').trim().toUpperCase();
      let partner: { userId: string; displayName: string; avatar: string; locationLabel: string } | null = null;

      if (isCoupleRoomCode(code)) {
        await pullCoupleRoom(code);
        const cr = getPublicCoupleRoomState(code, profile.userId);
        const found = cr?.players.find((p) => p.userId !== profile.userId);
        if (found) {
          partner = {
            userId: found.userId,
            displayName: found.displayName,
            avatar: found.avatar,
            locationLabel: found.locationLabel,
          };
        }
      } else {
        await pullWordBattleRoom(code);
        const wb = getPublicRoomState(code);
        const found = wb?.players.find((p) => p.userId !== profile.userId);
        if (found) {
          partner = {
            userId: found.userId,
            displayName: found.displayName,
            avatar: found.avatar,
            locationLabel: found.locationLabel,
          };
        }
      }

      const snapshot = await getRoomRelationshipSnapshot(profile, code, partner);
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/join-request', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const friendUserId = String(req.body?.friendUserId ?? '');
      const request = await sendPartyJoinRequest(profile, friendUserId);
      res.json({ request });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/friends/join-respond', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const requestId = String(req.body?.requestId ?? '');
      const accept = Boolean(req.body?.accept);
      const result = await respondToPartyJoinRequest(profile, requestId, accept);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/party-lobbies/:lobbyCode', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const lobby = await getPartyLobby(req.params.lobbyCode, profile.userId);
      res.json({ lobby });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.post('/api/party-lobbies/:lobbyCode/select', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const lobby = await updatePartyLobbySelection(req.params.lobbyCode, profile, req.body ?? {});
      res.json({ lobby });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/party-lobbies/:lobbyCode/launch', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const launched = await launchPartyLobbyGame(req.params.lobbyCode, profile);
      if (launched.kind === 'word_battle') {
        callbacks.onRoomUpdated?.(launched.room.roomCode, launched.room);
      } else {
        callbacks.onCoupleRoomUpdated?.(launched.coupleRoom.roomCode);
      }
      res.json(launched);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Solo AI Sentence Chain Story Routes ---

  app.get('/api/story-chain', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const sessions = listSoloStorySessions(profile.userId);
      res.json({
        aiConfigured: isStoryAiConfigured(),
        sessions,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/story-chain', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const session = await createSoloStorySession(profile, {
        genre: req.body?.genre,
        maxTurns: typeof req.body?.maxTurns === 'number' ? req.body.maxTurns : undefined,
        openingInput: typeof req.body?.openingInput === 'string' ? req.body.openingInput : undefined,
      });
      res.json({ session });
    } catch (err) {
      const msg = (err as Error).message;
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.get('/api/story-chain/:sessionId', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const session = getSoloStorySession(profile.userId, String(req.params.sessionId ?? ''));
      if (!session) return res.status(404).json({ error: 'Story session not found' });
      res.json({ session });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/story-chain/:sessionId/turn', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      const input = String(req.body?.input ?? '');
      const result = await submitSoloStoryTurn(profile, String(req.params.sessionId ?? ''), input, {
        requestEnd: Boolean(req.body?.requestEnd),
      });
      res.json(result);
    } catch (err) {
      const msg = (err as Error).message;
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.delete('/api/story-chain/:sessionId', async (req, res) => {
    try {
      const profile = await resolveHydratedProfile(req, res, true);
      if (!profile) return res.status(401).json({ error: 'Session required' });
      deleteSoloStorySession(profile.userId, String(req.params.sessionId ?? ''));
      res.json({ ok: true });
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
