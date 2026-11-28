import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';
import { getDb, kvGet, kvSet } from './db.ts';
import { getAvatarColor, getGameById } from '../shared/gameCatalog.ts';
import type {
  ChatMessageItem,
  CoupleRoomPublicState,
  FriendRequestItem,
  FriendSummary,
  ProfileStats,
  UserProfile,
  WordBattlePublicRoom,
} from '../shared/shortDistanceTypes.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface ExtendedProfileMeta {
  friendCode?: string;
  walkieCode?: string;
  bio?: string;
  mood?: string;
  accentColor?: string;
  radioAutoPlay?: boolean;
  radioJoinSound?: string;
  voiceTrained?: boolean;
  voiceStylePrompt?: string;
  voiceToTextEnabled?: boolean;
  voiceClipSampleUrl?: string;
}

interface PresenceKv {
  userId: string;
  friendCode?: string;
  displayName?: string;
  avatar?: string;
  locationLabel?: string;
  status?: string;
  lastSeenAt?: string;
}

interface LiveRadioStatusProvider {
  isOnline: (userId: string) => boolean;
  getRadioStatus: (userId: string) => 'available' | 'dnd' | 'offline';
  isTalking: (userId: string) => boolean;
  notifyRoomUpdated: (roomCode: string) => void;
  notifyChatUpdated: (userIds: string[]) => void;
  notifyFriendsUpdated: (userIds: string[]) => void;
}

const SESSION_COOKIE_NAME = 'sd_session';

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function makeCode(prefix = ''): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return prefix ? `${prefix}-${s}` : s;
}

function sanitize(input: unknown, maxLen: number, fallback = ''): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.trim().replace(/[\r\n\t]+/g, ' ').slice(0, maxLen);
  return cleaned || fallback;
}

function normalizeAnswer(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function getTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function hydrateProfile(row: {
  id: string;
  session_token: string;
  display_name: string;
  avatar: string;
  location_label: string;
  created_at: string;
}): UserProfile {
  const meta = kvGet<ExtendedProfileMeta>(`wb:profile_ext:${row.id}`, {});
  const presence = kvGet<PresenceKv | null>(`wb:presence:${row.id}`, null);

  let friendCode = meta.friendCode || presence?.friendCode;
  if (!friendCode) {
    friendCode = makeCode('WB');
    kvSet(`wb:profile_ext:${row.id}`, { ...meta, friendCode });
  }
  let walkieCode = meta.walkieCode;
  if (!walkieCode) {
    walkieCode = friendCode.replace(/^WB-/, '');
    kvSet(`wb:profile_ext:${row.id}`, { ...meta, friendCode, walkieCode });
  }

  // Ensure directory code lookups stay indexed
  kvSet(`wb:code_lookup:${friendCode}`, row.id);
  kvSet(`wb:walkie_lookup:${walkieCode}`, row.id);

  return {
    userId: row.id,
    sessionToken: row.session_token,
    friendCode,
    walkieCode,
    displayName: row.display_name,
    avatar: row.avatar,
    locationLabel: row.location_label,
    bio: meta.bio ?? 'Always down for a quick game or walkie chirp.',
    mood: meta.mood ?? 'Ready to play',
    accentColor: meta.accentColor ?? getAvatarColor(row.avatar),
    radioAutoPlay: meta.radioAutoPlay ?? true,
    radioJoinSound: meta.radioJoinSound ?? 'cb-chirp',
    voiceTrained: meta.voiceTrained ?? false,
    voiceStylePrompt: meta.voiceStylePrompt,
    voiceToTextEnabled: meta.voiceToTextEnabled ?? true,
    voiceClipSampleUrl: meta.voiceClipSampleUrl,
    createdAt: row.created_at,
  };
}

export function getProfileByToken(token: string | null): UserProfile | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare('SELECT id, session_token, display_name, avatar, location_label, created_at FROM profiles WHERE session_token = ?')
    .get(token) as
    | {
        id: string;
        session_token: string;
        display_name: string;
        avatar: string;
        location_label: string;
        created_at: string;
      }
    | undefined;
  return row ? hydrateProfile(row) : null;
}

export function getProfileById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db
    .prepare('SELECT id, session_token, display_name, avatar, location_label, created_at FROM profiles WHERE id = ?')
    .get(userId) as
    | {
        id: string;
        session_token: string;
        display_name: string;
        avatar: string;
        location_label: string;
        created_at: string;
      }
    | undefined;
  return row ? hydrateProfile(row) : null;
}

function getFriendIds(userId: string): string[] {
  return kvGet<string[]>(`wb:friends:${userId}`, []);
}

export function getFriendIdsForUser(userId: string): string[] {
  return getFriendIds(userId);
}

function chatThreadKey(uidA: string, uidB: string): string {
  return uidA < uidB ? `wb:chat:${uidA}:${uidB}` : `wb:chat:${uidB}:${uidA}`;
}

function interactionStoreKey(uidA: string, uidB: string): string {
  return uidA < uidB ? `wb:interactions:${uidA}:${uidB}` : `wb:interactions:${uidB}:${uidA}`;
}

interface PairInteractionMeta {
  voiceCount: number;
  chatCount: number;
  gameCount: number;
  lastInteractionAt: number;
}

export function recordFriendInteraction(
  uidA: string,
  uidB: string,
  kind: 'voice' | 'chat' | 'game',
  weight = 1
): void {
  if (!uidA || !uidB || uidA === uidB) return;
  const key = interactionStoreKey(uidA, uidB);
  const current = kvGet<PairInteractionMeta>(key, {
    voiceCount: 0,
    chatCount: 0,
    gameCount: 0,
    lastInteractionAt: 0,
  });
  const inc = Math.max(1, Math.min(10, Math.round(weight)));
  if (kind === 'voice') current.voiceCount += inc;
  else if (kind === 'chat') current.chatCount += inc;
  else current.gameCount += inc;
  current.lastInteractionAt = Date.now();
  kvSet(key, current);
}

export function getFriendshipMetrics(
  uidA: string,
  uidB: string
): { interactionCount: number; friendshipStrength: number } {
  if (!uidA || !uidB || uidA === uidB) {
    return { interactionCount: 0, friendshipStrength: 12 };
  }
  const stored = kvGet<PairInteractionMeta | null>(interactionStoreKey(uidA, uidB), null);
  const chatHistory = kvGet<ChatMessageItem[]>(chatThreadKey(uidA, uidB), []);
  const db = getDb();

  const wbShared = db
    .prepare(
      `SELECT COUNT(DISTINCT gp1.room_id) as c
       FROM game_players gp1
       JOIN game_players gp2 ON gp1.room_id = gp2.room_id
       WHERE gp1.user_id = ? AND gp2.user_id = ?`
    )
    .get(uidA, uidB) as { c: number } | undefined;

  const cpShared = db
    .prepare(
      `SELECT COUNT(DISTINCT cp1.room_id) as c
       FROM couple_players cp1
       JOIN couple_players cp2 ON cp1.room_id = cp2.room_id
       WHERE cp1.user_id = ? AND cp2.user_id = ?`
    )
    .get(uidA, uidB) as { c: number } | undefined;

  const chatTotal = Math.max(stored?.chatCount ?? 0, chatHistory.length);
  const gameTotal = Math.max(stored?.gameCount ?? 0, Number(wbShared?.c ?? 0) + Number(cpShared?.c ?? 0));
  const voiceTotal = stored?.voiceCount ?? 0;

  const weightedCount = voiceTotal * 2 + chatTotal + gameTotal * 3;
  const friendshipStrength = Math.max(
    12,
    Math.min(100, Math.round(12 + Math.log2(1 + weightedCount) * 16.5))
  );
  return {
    interactionCount: voiceTotal + chatTotal + gameTotal,
    friendshipStrength,
  };
}

function verifyMutationCsrf(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'ShortDistance';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  let sameHost = false;
  if (origin && host) {
    try {
      sameHost = new URL(origin).host === host;
    } catch {
      sameHost = false;
    }
  }
  if (!hasCustomHeader && !sameHost) {
    res.status(403).json({ error: 'Missing required request verification header.' });
    return;
  }
  next();
}

export function mountShortDistanceRoutes(app: Express, live: LiveRadioStatusProvider): void {
  app.use('/api', verifyMutationCsrf);

  // Create or resume player session
  app.post('/api/session', (req, res) => {
    const token = getTokenFromRequest(req);
    const existing = getProfileByToken(token);
    if (existing) {
      setSessionCookie(res, existing.sessionToken);
      res.json({ profile: existing });
      return;
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const newToken = crypto.randomBytes(32).toString('hex');
    const shortTag = id.slice(0, 4).toUpperCase();
    const displayName = sanitize(req.body?.displayName, 28, `Player ${shortTag}`);
    const avatar = sanitize(req.body?.avatar, 24, 'cartographer');
    const locationLabel = sanitize(req.body?.locationLabel, 32, 'Global 🌍');
    const createdAt = new Date().toISOString();

    db.prepare(
      'INSERT INTO profiles (id, session_token, display_name, avatar, location_label, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, newToken, displayName, avatar, locationLabel, createdAt);

    const profile = getProfileById(id)!;
    setSessionCookie(res, newToken);
    res.json({ profile });
  });

  // Auth middleware for authenticated routes
  function requireAuth(req: Request, res: Response): UserProfile | null {
    const profile = getProfileByToken(getTokenFromRequest(req));
    if (!profile) {
      res.status(401).json({ error: 'Session required.' });
      return null;
    }
    return profile;
  }

  // Update comprehensive profile config
  app.patch('/api/profile', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const db = getDb();
    const displayName = sanitize(req.body?.displayName, 28, profile.displayName);
    const avatar = sanitize(req.body?.avatar, 24, profile.avatar);
    const locationLabel = sanitize(req.body?.locationLabel, 32, profile.locationLabel);
    const bio = sanitize(req.body?.bio, 120, profile.bio);
    const mood = sanitize(req.body?.mood, 36, profile.mood);
    const accentColor = sanitize(req.body?.accentColor, 20, profile.accentColor);
    const radioAutoPlay =
      typeof req.body?.radioAutoPlay === 'boolean' ? req.body.radioAutoPlay : profile.radioAutoPlay;
    const radioJoinSound = sanitize(req.body?.radioJoinSound, 32, profile.radioJoinSound);
    const voiceToTextEnabled =
      typeof req.body?.voiceToTextEnabled === 'boolean'
        ? req.body.voiceToTextEnabled
        : profile.voiceToTextEnabled;

    db.prepare('UPDATE profiles SET display_name = ?, avatar = ?, location_label = ? WHERE id = ?').run(
      displayName,
      avatar,
      locationLabel,
      profile.userId
    );

    const ext = kvGet<ExtendedProfileMeta>(`wb:profile_ext:${profile.userId}`, {});
    kvSet(`wb:profile_ext:${profile.userId}`, {
      ...ext,
      friendCode: profile.friendCode,
      walkieCode: profile.walkieCode,
      bio,
      mood,
      accentColor,
      radioAutoPlay,
      radioJoinSound,
      voiceToTextEnabled,
    });

    const updated = getProfileById(profile.userId)!;
    live.notifyFriendsUpdated(getFriendIds(profile.userId));
    res.json({ profile: updated });
  });

  // Train user voice from 15-second audio recording
  app.post('/api/profile/voice-train', async (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const audioDataUrl = sanitize(req.body?.audioDataUrl, 3 * 1024 * 1024, '');
    if (!audioDataUrl || !audioDataUrl.startsWith('data:audio/')) {
      res.status(400).json({ error: 'Valid audio recording required for voice training.' });
      return;
    }

    let voiceStylePrompt = 'Warm, expressive voice with clear articulation and friendly cadence';
    try {
      const parts = audioDataUrl.split(',');
      const header = parts[0];
      const base64Data = parts[1];
      const mimeMatch = header.match(/data:(.*?);/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';

      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: 'Analyze this voice sample and return a concise speech style description (under 25 words) capturing the speaker pitch, timbre, tone, and warmth suitable for text-to-speech voice styling.',
          },
        ],
      });
      if (resp.text && resp.text.trim().length > 3) {
        voiceStylePrompt = sanitize(resp.text, 140, voiceStylePrompt);
      }
    } catch {
      // Fallback description if model call encounters quota/network issues
    }

    const ext = kvGet<ExtendedProfileMeta>(`wb:profile_ext:${profile.userId}`, {});
    kvSet(`wb:profile_ext:${profile.userId}`, {
      ...ext,
      voiceTrained: true,
      voiceStylePrompt,
      voiceClipSampleUrl: audioDataUrl,
    });

    const updated = getProfileById(profile.userId)!;
    res.json({ profile: updated, voiceStylePrompt });
  });

  // Reset or delete trained voice clip
  app.post('/api/profile/voice-reset', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const ext = kvGet<ExtendedProfileMeta>(`wb:profile_ext:${profile.userId}`, {});
    kvSet(`wb:profile_ext:${profile.userId}`, {
      ...ext,
      voiceTrained: false,
      voiceStylePrompt: undefined,
      voiceClipSampleUrl: undefined,
    });

    const updated = getProfileById(profile.userId)!;
    res.json({ profile: updated });
  });

  // Profile stats from SQLite history
  app.get('/api/profile/stats', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const db = getDb();
    const wbRow = db
      .prepare(
        `SELECT COUNT(*) as played,
                COALESCE(SUM(CASE WHEN rounds_won > 0 THEN 1 ELSE 0 END), 0) as won,
                COALESCE(SUM(score), 0) as pts
         FROM game_players WHERE user_id = ?`
      )
      .get(profile.userId) as { played: number; won: number; pts: number };

    const cpRow = db
      .prepare(
        `SELECT COUNT(*) as played,
                COALESCE(SUM(CASE WHEN rounds_won > 0 THEN 1 ELSE 0 END), 0) as won,
                COALESCE(SUM(score), 0) as pts
         FROM couple_players WHERE user_id = ?`
      )
      .get(profile.userId) as { played: number; won: number; pts: number };

    const stats: ProfileStats = {
      wordBattlesPlayed: Number(wbRow?.played ?? 0),
      wordBattlesWon: Number(wbRow?.won ?? 0),
      coupleGamesPlayed: Number(cpRow?.played ?? 0),
      coupleGamesWon: Number(cpRow?.won ?? 0),
      totalPoints: Number(wbRow?.pts ?? 0) + Number(cpRow?.pts ?? 0),
      friendsCount: getFriendIds(profile.userId).length,
    };

    res.json({ stats });
  });

  // Friends list & incoming requests
  app.get('/api/friends', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const friendIds = getFriendIds(profile.userId);
    const friends: FriendSummary[] = [];
    for (const fid of friendIds) {
      const fp = getProfileById(fid);
      if (!fp) continue;
      const metrics = getFriendshipMetrics(profile.userId, fp.userId);
      friends.push({
        userId: fp.userId,
        friendCode: fp.friendCode,
        walkieCode: fp.walkieCode,
        displayName: fp.displayName,
        avatar: fp.avatar,
        locationLabel: fp.locationLabel,
        bio: fp.bio,
        mood: fp.mood,
        accentColor: fp.accentColor,
        online: live.isOnline(fp.userId),
        radioStatus: live.getRadioStatus(fp.userId),
        isTalking: live.isTalking(fp.userId),
        lastSeenAt: new Date().toISOString(),
        friendshipStrength: metrics.friendshipStrength,
        interactionCount: metrics.interactionCount,
      });
    }

    friends.sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
    const reqBox = kvGet<{ incoming: FriendRequestItem[] }>(`wb:friend_reqs:${profile.userId}`, {
      incoming: [],
    });

    res.json({ friends, incomingRequests: reqBox.incoming });
  });

  // Connect / send friend request by WB-XXXXXX or walkie code
  app.post('/api/friends/connect', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const rawCode = sanitize(req.body?.code, 16, '').toUpperCase();
    if (!rawCode) {
      res.status(400).json({ error: 'Enter a valid friend or walkie code.' });
      return;
    }

    const normalizedWb = rawCode.startsWith('WB-') ? rawCode : `WB-${rawCode}`;
    const stripped = rawCode.replace(/^WB-/, '');
    let targetUid =
      kvGet<string | null>(`wb:code_lookup:${normalizedWb}`, null) ||
      kvGet<string | null>(`wb:walkie_lookup:${stripped}`, null);

    // Fallback scan across profiles presence/ext if needed
    if (!targetUid) {
      const db = getDb();
      const rows = db
        .prepare("SELECT key, value_json FROM kv_store WHERE key LIKE 'wb:presence:%' OR key LIKE 'wb:profile_ext:%'")
        .all() as Array<{ key: string; value_json: string }>;
      for (const r of rows) {
        try {
          const parsed = JSON.parse(r.value_json) as { friendCode?: string; walkieCode?: string };
          if (parsed.friendCode === normalizedWb || parsed.walkieCode === stripped) {
            targetUid = r.key.split(':')[2];
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    if (!targetUid) {
      res.status(404).json({ error: `No player found with code ${rawCode}.` });
      return;
    }
    if (targetUid === profile.userId) {
      res.status(400).json({ error: 'You cannot add yourself.' });
      return;
    }

    const myFriends = new Set(getFriendIds(profile.userId));
    const theirFriends = new Set(getFriendIds(targetUid));
    myFriends.add(targetUid);
    theirFriends.add(profile.userId);
    kvSet(`wb:friends:${profile.userId}`, Array.from(myFriends));
    kvSet(`wb:friends:${targetUid}`, Array.from(theirFriends));

    live.notifyFriendsUpdated([profile.userId, targetUid]);
    const added = getProfileById(targetUid);
    res.json({ ok: true, friendName: added?.displayName ?? rawCode });
  });

  app.post('/api/friends/respond', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;

    const requestId = sanitize(req.body?.requestId, 64, '');
    const accept = Boolean(req.body?.accept);
    const reqBox = kvGet<{ incoming: FriendRequestItem[] }>(`wb:friend_reqs:${profile.userId}`, {
      incoming: [],
    });
    const reqItem = reqBox.incoming.find((r) => r.id === requestId);
    const remaining = reqBox.incoming.filter((r) => r.id !== requestId);
    kvSet(`wb:friend_reqs:${profile.userId}`, { incoming: remaining });

    if (accept && reqItem) {
      const myFriends = new Set(getFriendIds(profile.userId));
      const theirFriends = new Set(getFriendIds(reqItem.fromUserId));
      myFriends.add(reqItem.fromUserId);
      theirFriends.add(profile.userId);
      kvSet(`wb:friends:${profile.userId}`, Array.from(myFriends));
      kvSet(`wb:friends:${reqItem.fromUserId}`, Array.from(theirFriends));
      live.notifyFriendsUpdated([profile.userId, reqItem.fromUserId]);
    }
    res.json({ ok: true });
  });

  app.delete('/api/friends/:friendUid', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const friendUid = sanitize(req.params.friendUid, 64, '');
    const myFriends = getFriendIds(profile.userId).filter((id) => id !== friendUid);
    const theirFriends = getFriendIds(friendUid).filter((id) => id !== profile.userId);
    kvSet(`wb:friends:${profile.userId}`, myFriends);
    kvSet(`wb:friends:${friendUid}`, theirFriends);
    live.notifyFriendsUpdated([profile.userId, friendUid]);
    res.json({ ok: true });
  });

  // Direct Chat & Pictured Game Invites
  app.get('/api/chat/:friendUid', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const friendUid = sanitize(req.params.friendUid, 64, '');
    if (!getFriendIds(profile.userId).includes(friendUid)) {
      res.status(403).json({ error: 'You are not connected with this friend.' });
      return;
    }
    const messages = kvGet<ChatMessageItem[]>(chatThreadKey(profile.userId, friendUid), []);
    res.json({ messages });
  });

  app.post('/api/chat/:friendUid', async (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const friendUid = sanitize(req.params.friendUid, 64, '');
    if (!getFriendIds(profile.userId).includes(friendUid)) {
      res.status(403).json({ error: 'You are not connected with this friend.' });
      return;
    }

    const kind = req.body?.kind === 'game_invite' || req.body?.kind === 'nudge' ? req.body.kind : 'text';
    const key = chatThreadKey(profile.userId, friendUid);
    const messages = kvGet<ChatMessageItem[]>(key, []);

    let msg: ChatMessageItem;

    if (kind === 'game_invite') {
      const gameId = sanitize(req.body?.gameId, 40, 'would_you_rather');
      const totalRounds = Math.max(1, Math.min(12, Number(req.body?.totalRounds) || 5));
      const gameInfo = getGameById(gameId);
      const roomCode = createRoomForInvite(profile, gameId, totalRounds);

      msg = {
        id: crypto.randomUUID(),
        senderUserId: profile.userId,
        senderName: profile.displayName,
        senderAvatar: profile.avatar,
        text: sanitize(req.body?.text, 160, `Let's play ${gameInfo.title}!`),
        kind: 'game_invite',
        gameInvite: {
          inviteId: crypto.randomUUID(),
          roomCode,
          kind: gameId === 'word_battle' ? 'word_battle' : 'couple_game',
          gameId: gameInfo.id,
          gameTitle: gameInfo.title,
          coverImage: gameInfo.coverImage,
          totalRounds,
          status: 'pending',
        },
        createdAt: new Date().toISOString(),
      };
    } else if (kind === 'nudge') {
      msg = {
        id: crypto.randomUUID(),
        senderUserId: profile.userId,
        senderName: profile.displayName,
        senderAvatar: profile.avatar,
        text: sanitize(req.body?.text, 120, 'Sent you a radio nudge!'),
        kind: 'nudge',
        createdAt: new Date().toISOString(),
      };
    } else {
      const text = sanitize(req.body?.text, 400, '');
      if (!text) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      let audioVoiceDataUrl: string | undefined = undefined;
      const ext = kvGet<ExtendedProfileMeta>(`wb:profile_ext:${profile.userId}`, {});
      if (ext.voiceToTextEnabled !== false && ext.voiceTrained && ext.voiceStylePrompt) {
        try {
          const ttsRes = await ai.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text,
                    speechMetadata: {
                      style: ext.voiceStylePrompt,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            },
          });
          const base64Audio =
            ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Audio) {
            audioVoiceDataUrl = `data:audio/wav;base64,${base64Audio}`;
          }
        } catch {
          // Graceful fallback without voice audio if TTS fails
        }
      }

      msg = {
        id: crypto.randomUUID(),
        senderUserId: profile.userId,
        senderName: profile.displayName,
        senderAvatar: profile.avatar,
        text,
        kind: 'text',
        audioVoiceDataUrl,
        createdAt: new Date().toISOString(),
      };
    }

    const updated = [...messages.slice(-79), msg];
    kvSet(key, updated);
    recordFriendInteraction(profile.userId, friendUid, 'chat', kind === 'game_invite' ? 2 : 1);
    live.notifyChatUpdated([profile.userId, friendUid]);
    live.notifyFriendsUpdated([profile.userId, friendUid]);
    res.json({ message: msg, messages: updated });
  });

  // WORD BATTLE room creation, join, and play
  app.post('/api/rooms/word-battle', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const category = sanitize(req.body?.category, 40, 'All');
    const totalRounds = Math.max(1, Math.min(10, Number(req.body?.totalRounds) || 5));
    const roomCode = createWordBattleRoom(profile, category, totalRounds);
    res.json({ room: getWordBattlePublicRoom(roomCode) });
  });

  app.post('/api/rooms/word-battle/join', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const roomCode = sanitize(req.body?.roomCode, 12, '').toUpperCase();
    const room = joinWordBattleRoom(profile, roomCode);
    if (!room) {
      res.status(404).json({ error: 'Word Battle room not found.' });
      return;
    }
    live.notifyRoomUpdated(roomCode);
    res.json({ room });
  });

  app.get('/api/rooms/word-battle/:roomCode', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const room = getWordBattlePublicRoom(sanitize(req.params.roomCode, 12, '').toUpperCase());
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room });
  });

  app.post('/api/rooms/word-battle/:roomCode/action', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const roomCode = sanitize(req.params.roomCode, 12, '').toUpperCase();
    const action = sanitize(req.body?.action, 32, '');
    const result = handleWordBattleAction(profile, roomCode, action, req.body);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    live.notifyRoomUpdated(roomCode);
    res.json(result);
  });

  // Couple & Friend Multiplayer Rooms (18+ games including 3D Mini-Golf, Crossy Hop, Wavelength, etc.)
  app.post('/api/rooms/couple', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const gameId = sanitize(req.body?.gameId, 40, 'mini_golf');
    const totalRounds = Math.max(1, Math.min(12, Number(req.body?.totalRounds) || 5));
    const roomCode = createCoupleGameRoom(profile, gameId, totalRounds);
    res.json({ room: getCouplePublicRoom(roomCode) });
  });

  app.post('/api/rooms/couple/join', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const roomCode = sanitize(req.body?.roomCode, 12, '').toUpperCase();
    const room = joinCoupleGameRoom(profile, roomCode);
    if (!room) {
      res.status(404).json({ error: 'Game room not found.' });
      return;
    }
    live.notifyRoomUpdated(roomCode);
    res.json({ room });
  });

  app.get('/api/rooms/couple/:roomCode', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const room = getCouplePublicRoom(sanitize(req.params.roomCode, 12, '').toUpperCase());
    if (!room) {
      res.status(404).json({ error: 'Game room not found.' });
      return;
    }
    res.json({ room });
  });

  app.post('/api/rooms/couple/:roomCode/action', (req, res) => {
    const profile = requireAuth(req, res);
    if (!profile) return;
    const roomCode = sanitize(req.params.roomCode, 12, '').toUpperCase();
    const room = handleCoupleAction(profile, roomCode, req.body);
    if (!room) {
      res.status(404).json({ error: 'Game room not found.' });
      return;
    }
    live.notifyRoomUpdated(roomCode);
    res.json({ room });
  });
}

function createRoomForInvite(profile: UserProfile, gameId: string, totalRounds: number): string {
  if (gameId === 'word_battle') {
    return createWordBattleRoom(profile, 'All', totalRounds);
  }
  return createCoupleGameRoom(profile, gameId, totalRounds);
}

function pickRandomWord(category: string) {
  const db = getDb();
  const row =
    category && category !== 'All'
      ? (db.prepare('SELECT * FROM word_bank WHERE category = ? ORDER BY RANDOM() LIMIT 1').get(category) as
          | Record<string, string>
          | undefined)
      : (db.prepare('SELECT * FROM word_bank ORDER BY RANDOM() LIMIT 1').get() as
          | Record<string, string>
          | undefined);
  return row ?? null;
}

function createWordBattleRoom(profile: UserProfile, category: string, totalRounds: number): string {
  const db = getDb();
  const roomId = crypto.randomUUID();
  const roomCode = makeCode();
  const now = new Date().toISOString();
  const settings = { categoryLabel: category, totalRounds, maxHints: 5 };

  db.prepare(
    `INSERT INTO game_rooms (id, room_code, host_user_id, status, settings_json, current_round, current_player_id, last_action_summary, created_at)
     VALUES (?, ?, ?, 'active', ?, 1, ?, ?, ?)`
  ).run(roomId, roomCode, profile.userId, JSON.stringify(settings), null, `${profile.displayName} started Word Battle`, now);

  const playerId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO game_players (id, room_id, user_id, display_name, avatar, location_label, seat, connected, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`
  ).run(playerId, roomId, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, now);

  db.prepare('UPDATE game_rooms SET current_player_id = ? WHERE id = ?').run(playerId, roomId);

  const wordRow = pickRandomWord(category);
  if (wordRow) {
    db.prepare(
      `INSERT INTO game_rounds (id, room_id, round_number, category, difficulty, secret_word_id, hints_revealed, max_hints, status, started_at)
       VALUES (?, ?, 1, ?, ?, ?, 1, 5, 'active', ?)`
    ).run(crypto.randomUUID(), roomId, wordRow.category, wordRow.difficulty, wordRow.id, now);
  }

  return roomCode;
}

function joinWordBattleRoom(profile: UserProfile, roomCode: string): WordBattlePublicRoom | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode) as
    | { id: string }
    | undefined;
  if (!room) return null;

  const existing = db
    .prepare('SELECT id FROM game_players WHERE room_id = ? AND user_id = ?')
    .get(room.id, profile.userId) as { id: string } | undefined;

  if (!existing) {
    const countRow = db.prepare('SELECT COUNT(*) as c FROM game_players WHERE room_id = ?').get(room.id) as {
      c: number;
    };
    if (countRow.c < 2) {
      db.prepare(
        `INSERT INTO game_players (id, room_id, user_id, display_name, avatar, location_label, seat, connected, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        crypto.randomUUID(),
        room.id,
        profile.userId,
        profile.displayName,
        profile.avatar,
        profile.locationLabel,
        countRow.c + 1,
        new Date().toISOString()
      );
      const coPlayers = db
        .prepare('SELECT user_id FROM game_players WHERE room_id = ? AND user_id != ?')
        .all(room.id, profile.userId) as Array<{ user_id: string }>;
      for (const co of coPlayers) {
        recordFriendInteraction(profile.userId, co.user_id, 'game', 1);
      }
    }
  }
  return getWordBattlePublicRoom(roomCode);
}

function getWordBattlePublicRoom(roomCode: string): WordBattlePublicRoom | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode) as
    | Record<string, unknown>
    | undefined;
  if (!room) return null;

  const settings = JSON.parse(String(room.settings_json || '{}')) as {
    categoryLabel?: string;
    totalRounds?: number;
  };
  const players = db
    .prepare(
      'SELECT id, user_id, display_name, avatar, score, rounds_won, seat FROM game_players WHERE room_id = ? ORDER BY seat'
    )
    .all(String(room.id)) as Array<{
    id: string;
    user_id: string;
    display_name: string;
    avatar: string;
    score: number;
    rounds_won: number;
    seat: number;
  }>;

  const round = db
    .prepare('SELECT * FROM game_rounds WHERE room_id = ? AND round_number = ?')
    .get(String(room.id), Number(room.current_round)) as Record<string, unknown> | undefined;

  let hints: string[] = [];
  let activeMcq: { id: string; question: string; options: string[] } | null = null;
  let revealedWord: string | null = null;
  let revealedExplanation: string | null = null;

  if (round) {
    const wordRow = db.prepare('SELECT * FROM word_bank WHERE id = ?').get(String(round.secret_word_id)) as
      | Record<string, string>
      | undefined;
    if (wordRow) {
      const allHints = JSON.parse(wordRow.hints_json || '[]') as string[];
      hints = allHints.slice(0, Number(round.hints_revealed || 1));
      if (round.active_mcq_json) {
        const mcq = JSON.parse(String(round.active_mcq_json)) as {
          id: string;
          question: string;
          options: string[];
        };
        activeMcq = { id: mcq.id, question: mcq.question, options: mcq.options };
      }
      if (round.status !== 'active') {
        revealedWord = wordRow.word;
        revealedExplanation = wordRow.explanation;
      }
    }
  }

  const curPlayer = players.find((p) => p.id === room.current_player_id);

  return {
    roomCode: String(room.room_code),
    status: room.status as WordBattlePublicRoom['status'],
    category: String(round?.category ?? settings.categoryLabel ?? 'All'),
    totalRounds: Number(settings.totalRounds ?? 5),
    currentRound: Number(room.current_round),
    hintsRevealed: Number(round?.hints_revealed ?? 1),
    hints,
    activeMcq,
    revealedWord,
    revealedExplanation,
    lastActionSummary: (room.last_action_summary as string | null) ?? null,
    players: players.map((p) => ({
      userId: p.user_id,
      displayName: p.display_name,
      avatar: p.avatar,
      score: p.score,
      roundsWon: p.rounds_won,
      seat: p.seat,
    })),
    currentPlayerUserId: curPlayer?.user_id ?? players[0]?.user_id ?? null,
  };
}

function handleWordBattleAction(
  profile: UserProfile,
  roomCode: string,
  action: string,
  body: Record<string, unknown>
): { room: WordBattlePublicRoom; correct?: boolean; message?: string } | { error: string } {
  const db = getDb();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode) as
    | Record<string, unknown>
    | undefined;
  if (!room) return { error: 'Room not found.' };

  const players = db.prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat').all(String(room.id)) as Array<
    Record<string, unknown>
  >;
  const me = players.find((p) => p.user_id === profile.userId);
  if (!me) return { error: 'Join this room first.' };

  const round = db
    .prepare('SELECT * FROM game_rounds WHERE room_id = ? AND round_number = ?')
    .get(String(room.id), Number(room.current_round)) as Record<string, unknown> | undefined;
  if (!round) return { error: 'Round not found.' };

  const wordRow = db.prepare('SELECT * FROM word_bank WHERE id = ?').get(String(round.secret_word_id)) as
    | Record<string, string>
    | undefined;
  if (!wordRow) return { error: 'Word entry missing.' };

  const settings = JSON.parse(String(room.settings_json || '{}')) as {
    categoryLabel?: string;
    totalRounds?: number;
  };
  const totalRounds = Number(settings.totalRounds ?? 5);

  if (action === 'reveal_hint') {
    const nextHint = Math.min(5, Number(round.hints_revealed) + 1);
    db.prepare('UPDATE game_rounds SET hints_revealed = ? WHERE id = ?').run(nextHint, String(round.id));
    db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
      `${profile.displayName} revealed Hint #${nextHint}`,
      String(room.id)
    );
    return { room: getWordBattlePublicRoom(roomCode)! };
  }

  if (action === 'request_mcq') {
    const mcqs = JSON.parse(wordRow.mcqs_json || '[]') as Array<{
      question: string;
      options: string[];
      correctIndex: number;
    }>;
    if (mcqs.length > 0) {
      const picked = mcqs[0];
      db.prepare('UPDATE game_rounds SET active_mcq_json = ? WHERE id = ?').run(
        JSON.stringify({ id: crypto.randomUUID(), ...picked }),
        String(round.id)
      );
    }
    return { room: getWordBattlePublicRoom(roomCode)! };
  }

  if (action === 'answer_mcq') {
    const selectedIndex = Number(body.selectedIndex);
    const active = round.active_mcq_json ? JSON.parse(String(round.active_mcq_json)) : null;
    const isRight = active && selectedIndex === Number(active.correctIndex);
    db.prepare('UPDATE game_rounds SET active_mcq_json = NULL WHERE id = ?').run(String(round.id));
    if (isRight) {
      db.prepare('UPDATE game_players SET score = score + 1 WHERE id = ?').run(String(me.id));
    }
    db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
      isRight ? `${profile.displayName} nailed the trivia bonus (+1 pt)!` : `${profile.displayName} missed the trivia bonus.`,
      String(room.id)
    );
    return { room: getWordBattlePublicRoom(roomCode)!, correct: Boolean(isRight) };
  }

  if (action === 'submit_guess') {
    const guess = sanitize(body.guess, 80, '');
    const normGuess = normalizeAnswer(guess);
    const aliases = JSON.parse(wordRow.aliases_json || '[]') as string[];
    const candidates = [wordRow.word, ...aliases].map(normalizeAnswer);
    const isCorrect = Boolean(normGuess) && candidates.includes(normGuess);

    db.prepare('UPDATE game_players SET total_guesses = total_guesses + 1 WHERE id = ?').run(String(me.id));

    if (isCorrect) {
      const pts = Math.max(1, 7 - Number(round.hints_revealed || 1));
      db.prepare(
        'UPDATE game_players SET score = score + ?, rounds_won = rounds_won + 1, correct_guesses = correct_guesses + 1 WHERE id = ?'
      ).run(pts, String(me.id));
      db.prepare("UPDATE game_rounds SET status = 'won', winner_id = ?, points_awarded = ?, completed_at = ? WHERE id = ?").run(
        String(me.id),
        pts,
        new Date().toISOString(),
        String(round.id)
      );
      const nextStatus = Number(room.current_round) >= totalRounds ? 'completed' : 'round_complete';
      db.prepare('UPDATE game_rooms SET status = ?, last_action_summary = ? WHERE id = ?').run(
        nextStatus,
        `${profile.displayName} guessed "${wordRow.word}" for +${pts} pts!`,
        String(room.id)
      );
      return { room: getWordBattlePublicRoom(roomCode)!, correct: true };
    }

    // Rotate turn if 2 players
    const other = players.find((p) => p.id !== me.id);
    if (other) {
      db.prepare('UPDATE game_rooms SET current_player_id = ? WHERE id = ?').run(String(other.id), String(room.id));
    }
    db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
      `${profile.displayName} guessed "${guess}" — not quite!`,
      String(room.id)
    );
    return { room: getWordBattlePublicRoom(roomCode)!, correct: false };
  }

  if (action === 'next_round') {
    const nextRoundNum = Number(room.current_round) + 1;
    if (nextRoundNum > totalRounds) {
      db.prepare("UPDATE game_rooms SET status = 'completed' WHERE id = ?").run(String(room.id));
      return { room: getWordBattlePublicRoom(roomCode)! };
    }
    const nextWord = pickRandomWord(settings.categoryLabel || 'All');
    if (nextWord) {
      db.prepare(
        `INSERT INTO game_rounds (id, room_id, round_number, category, difficulty, secret_word_id, hints_revealed, max_hints, status, started_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 5, 'active', ?)`
      ).run(
        crypto.randomUUID(),
        String(room.id),
        nextRoundNum,
        nextWord.category,
        nextWord.difficulty,
        nextWord.id,
        new Date().toISOString()
      );
      db.prepare("UPDATE game_rooms SET status = 'active', current_round = ?, last_action_summary = ? WHERE id = ?").run(
        nextRoundNum,
        `Round ${nextRoundNum} started!`,
        String(room.id)
      );
    }
    return { room: getWordBattlePublicRoom(roomCode)! };
  }

  return { error: 'Unsupported Word Battle action.' };
}

function createCoupleGameRoom(profile: UserProfile, gameId: string, totalRounds: number): string {
  const db = getDb();
  const roomId = crypto.randomUUID();
  const roomCode = makeCode();
  const now = new Date().toISOString();
  const game = getGameById(gameId);

  const initialState: Record<string, unknown> = {
    scoresByUid: { [profile.userId]: 0 },
    roundResults: [],
    turnSeat: 1,
    board: gameId === 'connect_four' ? Array(42).fill(0) : gameId === 'tic_tac_toe' ? Array(9).fill(0) : null,
    promptIndex: 0,
    answers: {},
  };

  db.prepare(
    `INSERT INTO couple_rooms (id, room_code, game_id, host_user_id, status, total_rounds, current_round, state_json, last_action_summary, created_at)
     VALUES (?, ?, ?, ?, 'active', ?, 1, ?, ?, ?)`
  ).run(
    roomId,
    roomCode,
    game.id,
    profile.userId,
    totalRounds,
    JSON.stringify(initialState),
    `${profile.displayName} opened ${game.title}`,
    now
  );

  db.prepare(
    `INSERT INTO couple_players (id, room_id, user_id, display_name, avatar, location_label, seat, connected, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`
  ).run(crypto.randomUUID(), roomId, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, now);

  return roomCode;
}

function joinCoupleGameRoom(profile: UserProfile, roomCode: string): CoupleRoomPublicState | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM couple_rooms WHERE room_code = ?').get(roomCode) as
    | { id: string }
    | undefined;
  if (!room) return null;

  const existing = db
    .prepare('SELECT id FROM couple_players WHERE room_id = ? AND user_id = ?')
    .get(room.id, profile.userId);
  if (!existing) {
    const cnt = db.prepare('SELECT COUNT(*) as c FROM couple_players WHERE room_id = ?').get(room.id) as { c: number };
    if (cnt.c < 2) {
      db.prepare(
        `INSERT INTO couple_players (id, room_id, user_id, display_name, avatar, location_label, seat, connected, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        crypto.randomUUID(),
        room.id,
        profile.userId,
        profile.displayName,
        profile.avatar,
        profile.locationLabel,
        cnt.c + 1,
        new Date().toISOString()
      );
      const coPlayers = db
        .prepare('SELECT user_id FROM couple_players WHERE room_id = ? AND user_id != ?')
        .all(room.id, profile.userId) as Array<{ user_id: string }>;
      for (const co of coPlayers) {
        recordFriendInteraction(profile.userId, co.user_id, 'game', 1);
      }
    }
  }
  return getCouplePublicRoom(roomCode);
}

function getCouplePublicRoom(roomCode: string): CoupleRoomPublicState | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM couple_rooms WHERE room_code = ?').get(roomCode) as
    | Record<string, unknown>
    | undefined;
  if (!room) return null;

  const game = getGameById(String(room.game_id));
  const players = db
    .prepare('SELECT user_id, display_name, avatar, score, rounds_won, seat FROM couple_players WHERE room_id = ? ORDER BY seat')
    .all(String(room.id)) as Array<{
    user_id: string;
    display_name: string;
    avatar: string;
    score: number;
    rounds_won: number;
    seat: number;
  }>;

  return {
    roomCode: String(room.room_code),
    gameId: String(room.game_id),
    gameTitle: game.title,
    status: room.status as CoupleRoomPublicState['status'],
    totalRounds: Number(room.total_rounds),
    currentRound: Number(room.current_round),
    state: JSON.parse(String(room.state_json || '{}')),
    lastActionSummary: (room.last_action_summary as string | null) ?? null,
    players: players.map((p) => ({
      userId: p.user_id,
      displayName: p.display_name,
      avatar: p.avatar,
      score: p.score,
      roundsWon: p.rounds_won,
      seat: p.seat,
    })),
  };
}

function handleCoupleAction(
  profile: UserProfile,
  roomCode: string,
  body: Record<string, unknown>
): CoupleRoomPublicState | null {
  const db = getDb();
  const room = db.prepare('SELECT * FROM couple_rooms WHERE room_code = ?').get(roomCode) as
    | Record<string, unknown>
    | undefined;
  if (!room) return null;

  const players = db.prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat').all(String(room.id)) as Array<
    Record<string, unknown>
  >;
  const me = players.find((p) => p.user_id === profile.userId);
  if (!me) return getCouplePublicRoom(roomCode);

  const state = JSON.parse(String(room.state_json || '{}')) as Record<string, unknown>;
  const actionType = sanitize(body.type, 40, 'score_delta');

  if (actionType === 'score_delta') {
    const delta = Math.max(0, Math.min(100, Number(body.points) || 1));
    const wonRound = Boolean(body.wonRound);
    db.prepare('UPDATE couple_players SET score = score + ?, rounds_won = rounds_won + ? WHERE id = ?').run(
      delta,
      wonRound ? 1 : 0,
      String(me.id)
    );
    const summary = sanitize(body.summary, 120, `${profile.displayName} scored +${delta} pts`);
    const nextRound = Boolean(body.advanceRound) ? Number(room.current_round) + 1 : Number(room.current_round);
    const done = nextRound > Number(room.total_rounds);
    db.prepare('UPDATE couple_rooms SET current_round = ?, status = ?, last_action_summary = ? WHERE id = ?').run(
      Math.min(nextRound, Number(room.total_rounds)),
      done ? 'completed' : 'active',
      summary,
      String(room.id)
    );
  } else if (actionType === 'state_patch' && body.patch && typeof body.patch === 'object') {
    const merged = { ...state, ...(body.patch as Record<string, unknown>) };
    const summary = sanitize(body.summary, 120, `${profile.displayName} made a move`);
    db.prepare('UPDATE couple_rooms SET state_json = ?, last_action_summary = ? WHERE id = ?').run(
      JSON.stringify(merged),
      summary,
      String(room.id)
    );
  }

  return getCouplePublicRoom(roomCode);
}
