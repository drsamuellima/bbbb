import crypto from 'node:crypto';
import { COUPLE_GAMES_CATALOG, type CoupleGameId, type CoupleRoomConfig, type PublicCoupleRoomState } from '../shared/coupleGames.ts';
import type {
  ActivityStatus,
  DirectChatMessage,
  FriendDashboardState,
  FriendInfo,
  FriendRequestItem,
  LiveRoomListing,
  PartyJoinRequest,
  PartyLobbyState,
  UserPresenceRecord,
} from '../shared/social.ts';
import type { PlayerProfile, PublicRoomState, RoomSettings } from '../shared/types.ts';
import {
  createCoupleRoom,
  getPublicCoupleRoomState,
  joinCoupleRoom,
  startCoupleMatch,
} from './coupleEngine.ts';
import { db } from './db.ts';
import {
  createRoom,
  getOrCreateProfile,
  getPublicRoomState,
  joinRoom,
  startMatch,
} from './gameEngine.ts';
import {
  kvGet,
  kvSet,
  pullCoupleRoom,
  pullCustomPacks,
  pullWordBattleRoom,
  pushCoupleRoom,
  pushWordBattleRoom,
} from './remoteStore.ts';

interface DirectoryEntry {
  userId: string;
  friendCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  updatedAt: string;
}

interface StoredFriendRequests {
  incoming: FriendRequestItem[];
}

interface StoredJoinRequests {
  incoming: PartyJoinRequest[];
  outgoing: PartyJoinRequest[];
}

const DIRECTORY_KEY = 'wb:player_directory';
const LIVE_ROOMS_KEY = 'wb:live_rooms';
const PRESENCE_TTL_SEC = 120;
const ONLINE_WINDOW_MS = 25000;
const LIVE_ROOM_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const JOIN_REQ_PENDING_TTL_MS = 10 * 60 * 1000;
const JOIN_REQ_RESOLVED_TTL_MS = 2 * 60 * 1000;

const socialLocks = new Map<string, Promise<unknown>>();
const registeredSignatureCache = new Map<string, string>();

async function withSocialLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
  const prev = socialLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  socialLocks.set(lockKey, next);
  try {
    await prev;
    return await task();
  } finally {
    release();
    if (socialLocks.get(lockKey) === next) {
      socialLocks.delete(lockKey);
    }
  }
}

export function getFriendCode(userId: string): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const digest = crypto.createHash('sha256').update(`wb-friend:${userId}`).digest();
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[digest[i] % alphabet.length];
  }
  return `WB-${code}`;
}

function normalizeFriendCodeInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('WB') && cleaned.length === 8) {
    return `WB-${cleaned.slice(2)}`;
  }
  if (cleaned.length === 6) {
    return `WB-${cleaned}`;
  }
  return raw.trim().toUpperCase();
}

function generatePartyLobbyCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export async function registerProfileDirectory(profile: PlayerProfile, force = false): Promise<void> {
  const sig = `${profile.displayName}|${profile.avatar}|${profile.locationLabel}`;
  if (!force && registeredSignatureCache.get(profile.userId) === sig) {
    return;
  }

  await withSocialLock('directory', async () => {
    const entries = (await kvGet<DirectoryEntry[]>(DIRECTORY_KEY)) ?? [];
    const friendCode = getFriendCode(profile.userId);
    const nextEntry: DirectoryEntry = {
      userId: profile.userId,
      friendCode,
      displayName: profile.displayName,
      avatar: profile.avatar,
      locationLabel: profile.locationLabel,
      updatedAt: new Date().toISOString(),
    };
    const filtered = entries.filter((e) => e.userId !== profile.userId);
    filtered.unshift(nextEntry);
    await kvSet(DIRECTORY_KEY, filtered.slice(0, 400));
    registeredSignatureCache.set(profile.userId, sig);
  });
}

export async function listLiveRooms(): Promise<LiveRoomListing[]> {
  const rooms = (await kvGet<LiveRoomListing[]>(LIVE_ROOMS_KEY)) ?? [];
  const nowMs = Date.now();
  const active = rooms.filter((r) => {
    const updatedMs = Date.parse(r.updatedAt);
    return Number.isFinite(updatedMs) && nowMs - updatedMs <= LIVE_ROOM_MAX_AGE_MS;
  });

  // Waiting rooms with an open seat come first, then recently updated active rooms
  return active.sort((a, b) => {
    const aWaiting = a.status === 'waiting' && a.playerCount < 2 ? 1 : 0;
    const bWaiting = b.status === 'waiting' && b.playerCount < 2 ? 1 : 0;
    if (aWaiting !== bWaiting) return bWaiting - aWaiting;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

export async function upsertPresence(
  profile: PlayerProfile,
  payload: {
    status?: ActivityStatus;
    currentGameTitle?: string | null;
    currentRoomCode?: string | null;
    currentRoomType?: 'word_battle' | 'couple_game' | 'party_lobby' | null;
  }
): Promise<UserPresenceRecord> {
  await registerProfileDirectory(profile);

  const status: ActivityStatus =
    payload.status === 'playing' || payload.status === 'in_lobby' || payload.status === 'online'
      ? payload.status
      : 'online';

  const record: UserPresenceRecord = {
    userId: profile.userId,
    friendCode: getFriendCode(profile.userId),
    displayName: profile.displayName,
    avatar: profile.avatar,
    locationLabel: profile.locationLabel,
    status,
    currentGameTitle: payload.currentGameTitle ? String(payload.currentGameTitle).slice(0, 80) : null,
    currentRoomCode: payload.currentRoomCode ? String(payload.currentRoomCode).toUpperCase().slice(0, 12) : null,
    currentRoomType: payload.currentRoomType ?? null,
    lastSeenAt: new Date().toISOString(),
  };

  await kvSet(`wb:presence:${profile.userId}`, record, PRESENCE_TTL_SEC);
  return record;
}

function pruneJoinRequests(list: PartyJoinRequest[]): PartyJoinRequest[] {
  const nowMs = Date.now();
  return list.filter((req) => {
    const updatedMs = Date.parse(req.updatedAt);
    if (!Number.isFinite(updatedMs)) return false;
    if (req.status === 'pending') {
      return nowMs - updatedMs <= JOIN_REQ_PENDING_TTL_MS;
    }
    return nowMs - updatedMs <= JOIN_REQ_RESOLVED_TTL_MS;
  });
}

export async function getFriendDashboard(profile: PlayerProfile): Promise<FriendDashboardState> {
  await registerProfileDirectory(profile);

  const friendIds = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  const friendReqs = (await kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`)) ?? {
    incoming: [],
  };
  const joinReqsRaw = (await kvGet<StoredJoinRequests>(`wb:join_reqs:${profile.userId}`)) ?? {
    incoming: [],
    outgoing: [],
  };

  const incomingJoinRequests = pruneJoinRequests(joinReqsRaw.incoming);
  const outgoingJoinRequests = pruneJoinRequests(joinReqsRaw.outgoing);

  if (
    incomingJoinRequests.length !== joinReqsRaw.incoming.length ||
    outgoingJoinRequests.length !== joinReqsRaw.outgoing.length
  ) {
    await kvSet(`wb:join_reqs:${profile.userId}`, {
      incoming: incomingJoinRequests,
      outgoing: outgoingJoinRequests,
    });
  }

  const directory = friendIds.length > 0 ? ((await kvGet<DirectoryEntry[]>(DIRECTORY_KEY)) ?? []) : [];
  const dirMap = new Map(directory.map((d) => [d.userId, d]));

  const presences = await Promise.all(
    friendIds.map((fid) => kvGet<UserPresenceRecord>(`wb:presence:${fid}`))
  );

  const nowMs = Date.now();
  const friends: FriendInfo[] = friendIds.map((fid, idx) => {
    const pres = presences[idx];
    const dir = dirMap.get(fid);
    const lastSeenAt = pres?.lastSeenAt ?? dir?.updatedAt ?? new Date(0).toISOString();
    const seenMs = Date.parse(lastSeenAt);
    const isOnline = Boolean(pres && Number.isFinite(seenMs) && nowMs - seenMs <= ONLINE_WINDOW_MS);

    return {
      userId: fid,
      friendCode: pres?.friendCode ?? dir?.friendCode ?? getFriendCode(fid),
      displayName: pres?.displayName ?? dir?.displayName ?? 'Player',
      avatar: pres?.avatar ?? dir?.avatar ?? 'cartographer',
      locationLabel: pres?.locationLabel ?? dir?.locationLabel ?? 'Global 🌍',
      online: isOnline,
      activityStatus: isOnline ? pres!.status : 'offline',
      currentGameTitle: isOnline ? pres!.currentGameTitle : null,
      currentRoomCode: isOnline ? pres!.currentRoomCode : null,
      lastSeenAt,
    };
  });

  // Sort online/playing friends first
  friends.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });

  return {
    myFriendCode: getFriendCode(profile.userId),
    friends,
    incomingFriendRequests: friendReqs.incoming,
    incomingJoinRequests,
    outgoingJoinRequests,
  };
}

export async function sendFriendRequest(
  profile: PlayerProfile,
  queryRaw: string
): Promise<{ status: 'requested' | 'auto_accepted'; targetName: string }> {
  const query = queryRaw.trim();
  if (!query) {
    throw new Error('Enter a friend code (e.g. WB-X7K9P2) or player name.');
  }

  await registerProfileDirectory(profile);
  const directory = (await kvGet<DirectoryEntry[]>(DIRECTORY_KEY)) ?? [];
  const normalizedCode = normalizeFriendCodeInput(query);
  const lowerQuery = query.toLowerCase();

  let target = directory.find(
    (entry) => entry.friendCode.toUpperCase() === normalizedCode
  );
  if (!target) {
    target = directory.find((entry) => entry.displayName.trim().toLowerCase() === lowerQuery);
  }
  if (!target && lowerQuery.length >= 2) {
    target = directory.find(
      (entry) =>
        entry.userId !== profile.userId &&
        entry.displayName.trim().toLowerCase().includes(lowerQuery)
    );
  }

  if (!target) {
    throw new Error('Player not found. Ask them to open the app once and share their Friend Code.');
  }
  if (target.userId === profile.userId) {
    throw new Error('You cannot add yourself as a friend.');
  }

  return withSocialLock(`friends:${[profile.userId, target.userId].sort().join(':')}`, async () => {
    const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
    if (myFriends.includes(target!.userId)) {
      throw new Error(`You are already friends with ${target!.displayName}.`);
    }

    // Check if the other player already sent us a request -> auto-accept!
    const myReqs = (await kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`)) ?? {
      incoming: [],
    };
    const reciprocal = myReqs.incoming.find((r) => r.fromUserId === target!.userId);
    if (reciprocal) {
      myReqs.incoming = myReqs.incoming.filter((r) => r.fromUserId !== target!.userId);
      await kvSet(`wb:friend_reqs:${profile.userId}`, myReqs);

      const targetFriends = (await kvGet<string[]>(`wb:friends:${target!.userId}`)) ?? [];
      if (!myFriends.includes(target!.userId)) myFriends.push(target!.userId);
      if (!targetFriends.includes(profile.userId)) targetFriends.push(profile.userId);
      await Promise.all([
        kvSet(`wb:friends:${profile.userId}`, myFriends),
        kvSet(`wb:friends:${target!.userId}`, targetFriends),
      ]);
      return { status: 'auto_accepted' as const, targetName: target!.displayName };
    }

    const targetReqs = (await kvGet<StoredFriendRequests>(`wb:friend_reqs:${target!.userId}`)) ?? {
      incoming: [],
    };
    const alreadyPending = targetReqs.incoming.some((r) => r.fromUserId === profile.userId);
    if (alreadyPending) {
      throw new Error(`Friend request already sent to ${target!.displayName}.`);
    }

    const reqItem: FriendRequestItem = {
      id: crypto.randomUUID(),
      fromUserId: profile.userId,
      fromFriendCode: getFriendCode(profile.userId),
      fromDisplayName: profile.displayName,
      fromAvatar: profile.avatar,
      fromLocationLabel: profile.locationLabel,
      toUserId: target!.userId,
      createdAt: new Date().toISOString(),
    };
    targetReqs.incoming.unshift(reqItem);
    await kvSet(`wb:friend_reqs:${target!.userId}`, targetReqs);

    return { status: 'requested' as const, targetName: target!.displayName };
  });
}

export async function respondToFriendRequest(
  profile: PlayerProfile,
  requestId: string,
  accept: boolean
): Promise<{ accepted: boolean; friendName: string }> {
  const myReqs = (await kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`)) ?? {
    incoming: [],
  };
  const found = myReqs.incoming.find((r) => r.id === requestId);
  if (!found) {
    throw new Error('Friend request no longer exists.');
  }

  return withSocialLock(`friends:${[profile.userId, found.fromUserId].sort().join(':')}`, async () => {
    const freshMyReqs = (await kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`)) ?? {
      incoming: [],
    };
    freshMyReqs.incoming = freshMyReqs.incoming.filter((r) => r.id !== requestId);
    await kvSet(`wb:friend_reqs:${profile.userId}`, freshMyReqs);

    if (accept) {
      const [myFriends, otherFriends] = await Promise.all([
        kvGet<string[]>(`wb:friends:${profile.userId}`),
        kvGet<string[]>(`wb:friends:${found.fromUserId}`),
      ]);
      const nextMine = myFriends ?? [];
      const nextOther = otherFriends ?? [];
      if (!nextMine.includes(found.fromUserId)) nextMine.push(found.fromUserId);
      if (!nextOther.includes(profile.userId)) nextOther.push(profile.userId);
      await Promise.all([
        kvSet(`wb:friends:${profile.userId}`, nextMine),
        kvSet(`wb:friends:${found.fromUserId}`, nextOther),
      ]);
    }

    return { accepted: accept, friendName: found.fromDisplayName };
  });
}

export async function removeFriend(profile: PlayerProfile, friendUserId: string): Promise<void> {
  await withSocialLock(`friends:${[profile.userId, friendUserId].sort().join(':')}`, async () => {
    const [myFriends, otherFriends] = await Promise.all([
      kvGet<string[]>(`wb:friends:${profile.userId}`),
      kvGet<string[]>(`wb:friends:${friendUserId}`),
    ]);
    await Promise.all([
      kvSet(
        `wb:friends:${profile.userId}`,
        (myFriends ?? []).filter((id) => id !== friendUserId)
      ),
      kvSet(
        `wb:friends:${friendUserId}`,
        (otherFriends ?? []).filter((id) => id !== profile.userId)
      ),
    ]);
  });
}

export async function sendPartyJoinRequest(
  profile: PlayerProfile,
  friendUserId: string
): Promise<PartyJoinRequest> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first before requesting to join.');
  }

  const [targetPresence, directory] = await Promise.all([
    kvGet<UserPresenceRecord>(`wb:presence:${friendUserId}`),
    kvGet<DirectoryEntry[]>(DIRECTORY_KEY),
  ]);
  const dirEntry = (directory ?? []).find((d) => d.userId === friendUserId);
  const targetName = targetPresence?.displayName ?? dirEntry?.displayName ?? 'Friend';

  return withSocialLock(`join_reqs:${[profile.userId, friendUserId].sort().join(':')}`, async () => {
    const [myJoinReqsRaw, targetJoinReqsRaw] = await Promise.all([
      kvGet<StoredJoinRequests>(`wb:join_reqs:${profile.userId}`),
      kvGet<StoredJoinRequests>(`wb:join_reqs:${friendUserId}`),
    ]);

    const myJoinReqs: StoredJoinRequests = {
      incoming: pruneJoinRequests(myJoinReqsRaw?.incoming ?? []),
      outgoing: pruneJoinRequests(myJoinReqsRaw?.outgoing ?? []),
    };
    const targetJoinReqs: StoredJoinRequests = {
      incoming: pruneJoinRequests(targetJoinReqsRaw?.incoming ?? []),
      outgoing: pruneJoinRequests(targetJoinReqsRaw?.outgoing ?? []),
    };

    const existingPending = myJoinReqs.outgoing.find(
      (r) => r.toUserId === friendUserId && r.status === 'pending'
    );
    const now = new Date().toISOString();

    if (existingPending) {
      existingPending.updatedAt = now;
      const mirror = targetJoinReqs.incoming.find((r) => r.id === existingPending.id);
      if (mirror) {
        mirror.updatedAt = now;
      } else {
        targetJoinReqs.incoming.unshift(existingPending);
      }
      await Promise.all([
        kvSet(`wb:join_reqs:${profile.userId}`, myJoinReqs),
        kvSet(`wb:join_reqs:${friendUserId}`, targetJoinReqs),
      ]);
      return existingPending;
    }

    const request: PartyJoinRequest = {
      id: crypto.randomUUID(),
      fromUserId: profile.userId,
      fromDisplayName: profile.displayName,
      fromAvatar: profile.avatar,
      fromLocationLabel: profile.locationLabel,
      toUserId: friendUserId,
      toDisplayName: targetName,
      status: 'pending',
      lobbyCode: null,
      createdAt: now,
      updatedAt: now,
    };

    myJoinReqs.outgoing.unshift(request);
    targetJoinReqs.incoming.unshift(request);

    await Promise.all([
      kvSet(`wb:join_reqs:${profile.userId}`, myJoinReqs),
      kvSet(`wb:join_reqs:${friendUserId}`, targetJoinReqs),
    ]);

    return request;
  });
}

export async function respondToPartyJoinRequest(
  profile: PlayerProfile,
  requestId: string,
  accept: boolean
): Promise<{ request: PartyJoinRequest; lobby: PartyLobbyState | null }> {
  const initialReqs = (await kvGet<StoredJoinRequests>(`wb:join_reqs:${profile.userId}`)) ?? {
    incoming: [],
    outgoing: [],
  };
  const found = initialReqs.incoming.find((r) => r.id === requestId);
  if (!found) {
    throw new Error('Join request expired or was already handled.');
  }

  return withSocialLock(`join_reqs:${[profile.userId, found.fromUserId].sort().join(':')}`, async () => {
    const [myReqsRaw, senderReqsRaw] = await Promise.all([
      kvGet<StoredJoinRequests>(`wb:join_reqs:${profile.userId}`),
      kvGet<StoredJoinRequests>(`wb:join_reqs:${found.fromUserId}`),
    ]);

    const myReqs: StoredJoinRequests = {
      incoming: pruneJoinRequests(myReqsRaw?.incoming ?? []),
      outgoing: pruneJoinRequests(myReqsRaw?.outgoing ?? []),
    };
    const senderReqs: StoredJoinRequests = {
      incoming: pruneJoinRequests(senderReqsRaw?.incoming ?? []),
      outgoing: pruneJoinRequests(senderReqsRaw?.outgoing ?? []),
    };

    const targetIncoming = myReqs.incoming.find((r) => r.id === requestId);
    if (!targetIncoming) {
      throw new Error('Join request expired or was already handled.');
    }

    const now = new Date().toISOString();
    let lobby: PartyLobbyState | null = null;

    if (accept) {
      const lobbyCode = generatePartyLobbyCode();
      lobby = {
        lobbyCode,
        hostUserId: profile.userId,
        players: [
          {
            userId: profile.userId,
            displayName: profile.displayName,
            avatar: profile.avatar,
            locationLabel: profile.locationLabel,
            ready: true,
            seat: 1,
          },
          {
            userId: targetIncoming.fromUserId,
            displayName: targetIncoming.fromDisplayName,
            avatar: targetIncoming.fromAvatar,
            locationLabel: targetIncoming.fromLocationLabel,
            ready: true,
            seat: 2,
          },
        ],
        selectedKind: 'word_battle',
        selectedCoupleGameId: 'would_you_rather',
        wordBattleSettings: {
          difficulty: 'mixed',
          maxHints: 5,
          gameMode: 'competitive',
          category: 'Random',
          categoryLabel: 'Random',
          totalRounds: 5,
          turnTimerSeconds: null,
          difficultyProgression: false,
        },
        coupleTotalRounds: 6,
        coupleConfig: {
          deckTheme: 'mixed',
          turnTimerSec: 0,
          variant: 'tactical',
        },
        launchedRoomKind: null,
        launchedRoomCode: null,
        updatedByName: profile.displayName,
        createdAt: now,
        updatedAt: now,
      };
      await kvSet(`wb:party:${lobbyCode}`, lobby, 10800);
    }

    const nextStatus: PartyJoinRequest['status'] = accept ? 'accepted' : 'declined';
    targetIncoming.status = nextStatus;
    targetIncoming.lobbyCode = lobby?.lobbyCode ?? null;
    targetIncoming.updatedAt = now;

    const senderMirror = senderReqs.outgoing.find((r) => r.id === requestId);
    if (senderMirror) {
      senderMirror.status = nextStatus;
      senderMirror.lobbyCode = lobby?.lobbyCode ?? null;
      senderMirror.updatedAt = now;
    } else {
      senderReqs.outgoing.unshift({ ...targetIncoming });
    }

    await Promise.all([
      kvSet(`wb:join_reqs:${profile.userId}`, myReqs),
      kvSet(`wb:join_reqs:${found.fromUserId}`, senderReqs),
    ]);

    return { request: targetIncoming, lobby };
  });
}

export async function getPartyLobby(lobbyCodeRaw: string, userId: string): Promise<PartyLobbyState> {
  const lobbyCode = lobbyCodeRaw.trim().toUpperCase();
  const lobby = await kvGet<PartyLobbyState>(`wb:party:${lobbyCode}`);
  if (!lobby) {
    throw new Error('Shared lobby not found or expired.');
  }
  if (!lobby.players.some((p) => p.userId === userId)) {
    throw new Error('You are not seated in this shared lobby.');
  }
  return lobby;
}

export async function updatePartyLobbySelection(
  lobbyCodeRaw: string,
  profile: PlayerProfile,
  patch: {
    selectedKind?: 'word_battle' | 'couple_game';
    selectedCoupleGameId?: CoupleGameId;
    wordBattleSettings?: Partial<RoomSettings>;
    coupleTotalRounds?: number;
    coupleConfig?: Partial<CoupleRoomConfig>;
  }
): Promise<PartyLobbyState> {
  const lobbyCode = lobbyCodeRaw.trim().toUpperCase();
  return withSocialLock(`party:${lobbyCode}`, async () => {
    const lobby = await getPartyLobby(lobbyCode, profile.userId);
    if (lobby.launchedRoomCode) {
      return lobby;
    }

    if (patch.selectedKind === 'word_battle' || patch.selectedKind === 'couple_game') {
      lobby.selectedKind = patch.selectedKind;
    }

    if (patch.selectedCoupleGameId) {
      const def = COUPLE_GAMES_CATALOG.find((g) => g.id === patch.selectedCoupleGameId);
      if (def) {
        lobby.selectedCoupleGameId = def.id;
        if (!patch.coupleTotalRounds) {
          lobby.coupleTotalRounds = def.defaultRounds;
        }
      }
    }

    if (patch.wordBattleSettings && typeof patch.wordBattleSettings === 'object') {
      lobby.wordBattleSettings = {
        ...lobby.wordBattleSettings,
        ...patch.wordBattleSettings,
      };
    }

    if (typeof patch.coupleTotalRounds === 'number') {
      lobby.coupleTotalRounds = patch.coupleTotalRounds;
    }

    if (patch.coupleConfig && typeof patch.coupleConfig === 'object') {
      lobby.coupleConfig = {
        ...lobby.coupleConfig,
        ...patch.coupleConfig,
      };
    }

    lobby.updatedByName = profile.displayName;
    lobby.updatedAt = new Date().toISOString();

    await kvSet(`wb:party:${lobbyCode}`, lobby, 10800);
    return lobby;
  });
}

function ensurePartyPlayerInSqlite(player: {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
}): PlayerProfile {
  const existing = db
    .prepare('SELECT id, display_name, avatar, location_label FROM profiles WHERE id = ?')
    .get(player.userId) as
    | { id: string; display_name: string; avatar: string; location_label: string }
    | undefined;

  if (existing) {
    return {
      userId: existing.id,
      displayName: player.displayName,
      avatar: player.avatar,
      locationLabel: player.locationLabel,
    };
  }

  const syntheticToken = `party_${crypto.createHash('sha256').update(player.userId).digest('hex').slice(0, 40)}`;
  const now = new Date().toISOString();
  try {
    db.prepare(
      'INSERT INTO profiles (id, session_token, display_name, avatar, location_label, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      player.userId,
      syntheticToken,
      player.displayName,
      player.avatar,
      player.locationLabel,
      now
    );
  } catch {
    // Fallback if token exists cleanly
    getOrCreateProfile(null);
  }

  return {
    userId: player.userId,
    displayName: player.displayName,
    avatar: player.avatar,
    locationLabel: player.locationLabel,
  };
}

export async function launchPartyLobbyGame(
  lobbyCodeRaw: string,
  profile: PlayerProfile
): Promise<
  | { lobby: PartyLobbyState; kind: 'word_battle'; room: PublicRoomState }
  | { lobby: PartyLobbyState; kind: 'couple_game'; coupleRoom: PublicCoupleRoomState }
> {
  const lobbyCode = lobbyCodeRaw.trim().toUpperCase();
  return withSocialLock(`party:${lobbyCode}`, async () => {
    const lobby = await getPartyLobby(lobbyCode, profile.userId);
    if (lobby.players.length < 2) {
      throw new Error('Wait for your friend to connect to the shared lobby.');
    }

    if (lobby.launchedRoomCode && lobby.launchedRoomKind) {
      if (lobby.launchedRoomKind === 'couple_game') {
        await pullCoupleRoom(lobby.launchedRoomCode);
        const coupleRoom = getPublicCoupleRoomState(lobby.launchedRoomCode, profile.userId);
        if (coupleRoom) {
          return { lobby, kind: 'couple_game' as const, coupleRoom };
        }
      } else {
        await pullWordBattleRoom(lobby.launchedRoomCode);
        const room = getPublicRoomState(lobby.launchedRoomCode);
        if (room) {
          return { lobby, kind: 'word_battle' as const, room };
        }
      }
      throw new Error('Game has already launched — syncing into the match...');
    }

    const p1 = ensurePartyPlayerInSqlite(lobby.players[0]);
    const p2 = ensurePartyPlayerInSqlite(lobby.players[1]);

    if (lobby.selectedKind === 'word_battle') {
      if (
        typeof lobby.wordBattleSettings.category === 'string' &&
        lobby.wordBattleSettings.category.startsWith('pack:')
      ) {
        await pullCustomPacks();
      }
      const created = createRoom(p1, lobby.wordBattleSettings);
      joinRoom(p2, created.roomCode);
      const started = startMatch(created.roomCode, p1.userId);
      await pushWordBattleRoom(started.roomCode);

      lobby.launchedRoomKind = 'word_battle';
      lobby.launchedRoomCode = started.roomCode;
      lobby.updatedByName = profile.displayName;
      lobby.updatedAt = new Date().toISOString();
      await kvSet(`wb:party:${lobbyCode}`, lobby, 10800);

      return { lobby, kind: 'word_battle' as const, room: started };
    }

    const createdCouple = createCoupleRoom(
      p1,
      lobby.selectedCoupleGameId,
      lobby.coupleTotalRounds,
      lobby.coupleConfig
    );
    joinCoupleRoom(p2, createdCouple.roomCode);
    startCoupleMatch(createdCouple.roomCode, p1.userId);
    await pushCoupleRoom(createdCouple.roomCode);

    const startedCouple = getPublicCoupleRoomState(createdCouple.roomCode, profile.userId)!;
    lobby.launchedRoomKind = 'couple_game';
    lobby.launchedRoomCode = startedCouple.roomCode;
    lobby.updatedByName = profile.displayName;
    lobby.updatedAt = new Date().toISOString();
    await kvSet(`wb:party:${lobbyCode}`, lobby, 10800);

    return { lobby, kind: 'couple_game' as const, coupleRoom: startedCouple };
  });
}

function getChatKey(userA: string, userB: string): string {
  const [a, b] = [userA, userB].sort();
  return `wb:chat:${a}:${b}`;
}

export async function getFriendChatMessages(
  profile: PlayerProfile,
  friendUserId: string
): Promise<DirectChatMessage[]> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first to chat.');
  }
  return (await kvGet<DirectChatMessage[]>(getChatKey(profile.userId, friendUserId))) ?? [];
}

export async function sendFriendChatMessage(
  profile: PlayerProfile,
  friendUserId: string,
  rawText: string
): Promise<DirectChatMessage[]> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first to chat.');
  }
  const text = rawText.trim().slice(0, 400);
  if (!text) {
    throw new Error('Message cannot be empty.');
  }

  const key = getChatKey(profile.userId, friendUserId);
  return withSocialLock(`chat:${key}`, async () => {
    const existing = (await kvGet<DirectChatMessage[]>(key)) ?? [];
    const nextMsg: DirectChatMessage = {
      id: crypto.randomUUID(),
      senderUserId: profile.userId,
      senderName: profile.displayName,
      senderAvatar: profile.avatar,
      text,
      createdAt: new Date().toISOString(),
    };
    const updated = [...existing, nextMsg].slice(-80);
    await kvSet(key, updated);
    return updated;
  });
}
