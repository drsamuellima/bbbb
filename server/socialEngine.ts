import crypto from 'node:crypto';
import {
  COUPLE_GAMES_CATALOG,
  type CoupleGameId,
  type CoupleRoomConfig,
  type PublicCoupleRoomState,
} from '../shared/coupleGames.ts';
import type {
  AcceptedChatInviteEvent,
  ActivityStatus,
  ChatGameInvitePayload,
  CoupleRelationshipProfile,
  CoupleRequestItem,
  DirectChatMessage,
  DirectChatThreadResponse,
  FriendDashboardState,
  FriendInfo,
  FriendRequestItem,
  LiveRoomListing,
  OutgoingFriendRequestItem,
  PartyJoinRequest,
  PartyLobbyState,
  PlayerSearchResult,
  RoomChatMessage,
  RoomRelationshipSnapshot,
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
  kvDelete,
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

interface StoredOutgoingFriendRequests {
  outgoing: OutgoingFriendRequestItem[];
}

interface StoredCoupleRequests {
  incoming: CoupleRequestItem[];
  outgoing: CoupleRequestItem[];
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
const ACCEPTED_CHAT_INVITE_TTL_MS = 90 * 1000;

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

export async function searchPlayerDirectory(
  profile: PlayerProfile,
  queryRaw: string
): Promise<PlayerSearchResult[]> {
  await registerProfileDirectory(profile);
  const query = queryRaw.trim();
  if (!query) return [];

  const normalizedCode = normalizeFriendCodeInput(query);
  const lowerQuery = query.toLowerCase();

  const [directory, myFriends, myIncoming, myOutgoing] = await Promise.all([
    kvGet<DirectoryEntry[]>(DIRECTORY_KEY),
    kvGet<string[]>(`wb:friends:${profile.userId}`),
    kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`),
    kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${profile.userId}`),
  ]);

  const friendSet = new Set(myFriends ?? []);
  const incomingSet = new Set((myIncoming?.incoming ?? []).map((r) => r.fromUserId));
  const outgoingSet = new Set((myOutgoing?.outgoing ?? []).map((r) => r.toUserId));

  const matches = (directory ?? []).filter((entry) => {
    if (entry.userId === profile.userId) return false;
    return (
      entry.friendCode.toUpperCase() === normalizedCode ||
      entry.friendCode.toUpperCase().includes(query.toUpperCase()) ||
      entry.displayName.toLowerCase().includes(lowerQuery)
    );
  });

  // Sort exact code/name matches first
  matches.sort((a, b) => {
    const aExact =
      a.friendCode.toUpperCase() === normalizedCode || a.displayName.toLowerCase() === lowerQuery ? 1 : 0;
    const bExact =
      b.friendCode.toUpperCase() === normalizedCode || b.displayName.toLowerCase() === lowerQuery ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  return matches.slice(0, 12).map((entry) => ({
    userId: entry.userId,
    friendCode: entry.friendCode,
    displayName: entry.displayName,
    avatar: entry.avatar,
    locationLabel: entry.locationLabel,
    isFriend: friendSet.has(entry.userId),
    hasIncomingRequest: incomingSet.has(entry.userId),
    hasOutgoingRequest: outgoingSet.has(entry.userId),
  }));
}

export async function listLiveRooms(): Promise<LiveRoomListing[]> {
  const rooms = (await kvGet<LiveRoomListing[]>(LIVE_ROOMS_KEY)) ?? [];
  const nowMs = Date.now();
  const active = rooms.filter((r) => {
    const updatedMs = Date.parse(r.updatedAt);
    return Number.isFinite(updatedMs) && nowMs - updatedMs <= LIVE_ROOM_MAX_AGE_MS;
  });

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

export async function getCoupleProfileForUser(userId: string): Promise<CoupleRelationshipProfile | null> {
  const coupleId = await kvGet<string>(`wb:couple_of:${userId}`);
  if (!coupleId) return null;
  return (await kvGet<CoupleRelationshipProfile>(`wb:couple:${coupleId}`)) ?? null;
}

export async function getFriendDashboard(profile: PlayerProfile): Promise<FriendDashboardState> {
  await registerProfileDirectory(profile);

  const [
    friendIdsRaw,
    friendReqsRaw,
    outgoingFriendReqsRaw,
    joinReqsRaw,
    coupleProfile,
    coupleReqsRaw,
    acceptedChatInvitesRaw,
  ] = await Promise.all([
    kvGet<string[]>(`wb:friends:${profile.userId}`),
    kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`),
    kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${profile.userId}`),
    kvGet<StoredJoinRequests>(`wb:join_reqs:${profile.userId}`),
    getCoupleProfileForUser(profile.userId),
    kvGet<StoredCoupleRequests>(`wb:couple_reqs:${profile.userId}`),
    kvGet<AcceptedChatInviteEvent[]>(`wb:accepted_chat_invites:${profile.userId}`),
  ]);

  const friendIds = friendIdsRaw ?? [];
  const friendReqs = friendReqsRaw ?? { incoming: [] };
  const outgoingFriendReqs = outgoingFriendReqsRaw ?? { outgoing: [] };
  const joinReqs = joinReqsRaw ?? { incoming: [], outgoing: [] };
  const coupleReqs = coupleReqsRaw ?? { incoming: [], outgoing: [] };

  const incomingJoinRequests = pruneJoinRequests(joinReqs.incoming);
  const outgoingJoinRequests = pruneJoinRequests(joinReqs.outgoing);

  if (
    incomingJoinRequests.length !== joinReqs.incoming.length ||
    outgoingJoinRequests.length !== joinReqs.outgoing.length
  ) {
    await kvSet(`wb:join_reqs:${profile.userId}`, {
      incoming: incomingJoinRequests,
      outgoing: outgoingJoinRequests,
    });
  }

  const nowMs = Date.now();
  const acceptedChatInvites = (acceptedChatInvitesRaw ?? []).filter((evt) => {
    const ms = Date.parse(evt.acceptedAt);
    return Number.isFinite(ms) && nowMs - ms <= ACCEPTED_CHAT_INVITE_TTL_MS;
  });

  const directory = friendIds.length > 0 ? ((await kvGet<DirectoryEntry[]>(DIRECTORY_KEY)) ?? []) : [];
  const dirMap = new Map(directory.map((d) => [d.userId, d]));

  const presences = await Promise.all(
    friendIds.map((fid) => kvGet<UserPresenceRecord>(`wb:presence:${fid}`))
  );

  const couplePartnerId = coupleProfile
    ? coupleProfile.partnerA.userId === profile.userId
      ? coupleProfile.partnerB.userId
      : coupleProfile.partnerA.userId
    : null;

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
      isCouplePartner: couplePartnerId === fid,
    };
  });

  friends.sort((a, b) => {
    if (Boolean(a.isCouplePartner) !== Boolean(b.isCouplePartner)) {
      return a.isCouplePartner ? -1 : 1;
    }
    if (a.online !== b.online) return a.online ? -1 : 1;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });

  return {
    myFriendCode: getFriendCode(profile.userId),
    friends,
    incomingFriendRequests: friendReqs.incoming,
    outgoingFriendRequests: outgoingFriendReqs.outgoing,
    incomingJoinRequests,
    outgoingJoinRequests,
    coupleProfile,
    incomingCoupleRequests: coupleReqs.incoming,
    outgoingCoupleRequests: coupleReqs.outgoing,
    acceptedChatInvites,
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

  let target = directory.find((entry) => entry.friendCode.toUpperCase() === normalizedCode);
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
    throw new Error('Player not found. Ask them to open the app once and share their Friend Link or Code.');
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
      const targetOut = (await kvGet<StoredOutgoingFriendRequests>(
        `wb:friend_reqs_out:${target!.userId}`
      )) ?? { outgoing: [] };
      targetOut.outgoing = targetOut.outgoing.filter((r) => r.toUserId !== profile.userId);

      const targetFriends = (await kvGet<string[]>(`wb:friends:${target!.userId}`)) ?? [];
      if (!myFriends.includes(target!.userId)) myFriends.push(target!.userId);
      if (!targetFriends.includes(profile.userId)) targetFriends.push(profile.userId);
      await Promise.all([
        kvSet(`wb:friend_reqs:${profile.userId}`, myReqs),
        kvSet(`wb:friend_reqs_out:${target!.userId}`, targetOut),
        kvSet(`wb:friends:${profile.userId}`, myFriends),
        kvSet(`wb:friends:${target!.userId}`, targetFriends),
      ]);
      return { status: 'auto_accepted' as const, targetName: target!.displayName };
    }

    const [targetReqsRaw, myOutgoingRaw] = await Promise.all([
      kvGet<StoredFriendRequests>(`wb:friend_reqs:${target!.userId}`),
      kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${profile.userId}`),
    ]);
    const targetReqs = targetReqsRaw ?? { incoming: [] };
    const myOutgoing = myOutgoingRaw ?? { outgoing: [] };

    const alreadyPending = targetReqs.incoming.some((r) => r.fromUserId === profile.userId);
    if (alreadyPending) {
      throw new Error(`Friend request already sent to ${target!.displayName}.`);
    }

    const requestId = crypto.randomUUID();
    const now = new Date().toISOString();

    const reqItem: FriendRequestItem = {
      id: requestId,
      fromUserId: profile.userId,
      fromFriendCode: getFriendCode(profile.userId),
      fromDisplayName: profile.displayName,
      fromAvatar: profile.avatar,
      fromLocationLabel: profile.locationLabel,
      toUserId: target!.userId,
      createdAt: now,
    };

    const outItem: OutgoingFriendRequestItem = {
      id: requestId,
      toUserId: target!.userId,
      toFriendCode: target!.friendCode,
      toDisplayName: target!.displayName,
      toAvatar: target!.avatar,
      toLocationLabel: target!.locationLabel,
      createdAt: now,
    };

    targetReqs.incoming.unshift(reqItem);
    myOutgoing.outgoing.unshift(outItem);

    await Promise.all([
      kvSet(`wb:friend_reqs:${target!.userId}`, targetReqs),
      kvSet(`wb:friend_reqs_out:${profile.userId}`, myOutgoing),
    ]);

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
    const [freshMyReqsRaw, senderOutgoingRaw] = await Promise.all([
      kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`),
      kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${found.fromUserId}`),
    ]);
    const freshMyReqs = freshMyReqsRaw ?? { incoming: [] };
    const senderOutgoing = senderOutgoingRaw ?? { outgoing: [] };

    freshMyReqs.incoming = freshMyReqs.incoming.filter((r) => r.id !== requestId);
    senderOutgoing.outgoing = senderOutgoing.outgoing.filter((r) => r.id !== requestId);

    const tasks: Promise<unknown>[] = [
      kvSet(`wb:friend_reqs:${profile.userId}`, freshMyReqs),
      kvSet(`wb:friend_reqs_out:${found.fromUserId}`, senderOutgoing),
    ];

    if (accept) {
      const [myFriends, otherFriends] = await Promise.all([
        kvGet<string[]>(`wb:friends:${profile.userId}`),
        kvGet<string[]>(`wb:friends:${found.fromUserId}`),
      ]);
      const nextMine = myFriends ?? [];
      const nextOther = otherFriends ?? [];
      if (!nextMine.includes(found.fromUserId)) nextMine.push(found.fromUserId);
      if (!nextOther.includes(profile.userId)) nextOther.push(profile.userId);
      tasks.push(
        kvSet(`wb:friends:${profile.userId}`, nextMine),
        kvSet(`wb:friends:${found.fromUserId}`, nextOther)
      );
    }

    await Promise.all(tasks);
    return { accepted: accept, friendName: found.fromDisplayName };
  });
}

export async function cancelFriendRequest(profile: PlayerProfile, requestId: string): Promise<void> {
  const myOutgoing = (await kvGet<StoredOutgoingFriendRequests>(
    `wb:friend_reqs_out:${profile.userId}`
  )) ?? { outgoing: [] };
  const found = myOutgoing.outgoing.find((r) => r.id === requestId);
  if (!found) {
    throw new Error('Outgoing friend request not found.');
  }

  await withSocialLock(`friends:${[profile.userId, found.toUserId].sort().join(':')}`, async () => {
    const [freshOutgoingRaw, targetIncomingRaw] = await Promise.all([
      kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${profile.userId}`),
      kvGet<StoredFriendRequests>(`wb:friend_reqs:${found.toUserId}`),
    ]);
    const freshOutgoing = freshOutgoingRaw ?? { outgoing: [] };
    const targetIncoming = targetIncomingRaw ?? { incoming: [] };

    freshOutgoing.outgoing = freshOutgoing.outgoing.filter((r) => r.id !== requestId);
    targetIncoming.incoming = targetIncoming.incoming.filter((r) => r.id !== requestId);

    await Promise.all([
      kvSet(`wb:friend_reqs_out:${profile.userId}`, freshOutgoing),
      kvSet(`wb:friend_reqs:${found.toUserId}`, targetIncoming),
    ]);
  });
}

export async function removeFriend(profile: PlayerProfile, friendUserId: string): Promise<void> {
  await withSocialLock(`friends:${[profile.userId, friendUserId].sort().join(':')}`, async () => {
    const [myFriends, otherFriends, myCoupleId] = await Promise.all([
      kvGet<string[]>(`wb:friends:${profile.userId}`),
      kvGet<string[]>(`wb:friends:${friendUserId}`),
      kvGet<string>(`wb:couple_of:${profile.userId}`),
    ]);

    const tasks: Promise<unknown>[] = [
      kvSet(
        `wb:friends:${profile.userId}`,
        (myFriends ?? []).filter((id) => id !== friendUserId)
      ),
      kvSet(
        `wb:friends:${friendUserId}`,
        (otherFriends ?? []).filter((id) => id !== profile.userId)
      ),
    ];

    if (myCoupleId) {
      const couple = await kvGet<CoupleRelationshipProfile>(`wb:couple:${myCoupleId}`);
      if (
        couple &&
        ((couple.partnerA.userId === profile.userId && couple.partnerB.userId === friendUserId) ||
          (couple.partnerB.userId === profile.userId && couple.partnerA.userId === friendUserId))
      ) {
        tasks.push(
          kvDelete(`wb:couple_of:${profile.userId}`),
          kvDelete(`wb:couple_of:${friendUserId}`),
          kvDelete(`wb:couple:${myCoupleId}`)
        );
      }
    }

    await Promise.all(tasks);
  });
}

// --- Couples Relationship System ("Are we a couple?" + "When We Met" + Shared Points Pool) ---

function normalizeMetDate(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error('Please choose a valid "When We Met" date (YYYY-MM-DD).');
  }
  const parsed = Date.parse(`${trimmed}T00:00:00Z`);
  if (!Number.isFinite(parsed)) {
    throw new Error('Invalid date provided.');
  }
  // Allow slight timezone cushion (+24h) so users in any timezone can pick today
  if (parsed > Date.now() + 86400000) {
    throw new Error('"When We Met" date cannot be in the future.');
  }
  return trimmed;
}

export async function sendCoupleRequest(
  profile: PlayerProfile,
  friendUserId: string,
  metDateRaw: string,
  coupleNameRaw?: string
): Promise<{ status: 'requested' | 'linked'; coupleProfile?: CoupleRelationshipProfile }> {
  const metDate = normalizeMetDate(metDateRaw);
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first before linking as a couple.');
  }

  const [myCoupleId, targetCoupleId, targetPresence, directory] = await Promise.all([
    kvGet<string>(`wb:couple_of:${profile.userId}`),
    kvGet<string>(`wb:couple_of:${friendUserId}`),
    kvGet<UserPresenceRecord>(`wb:presence:${friendUserId}`),
    kvGet<DirectoryEntry[]>(DIRECTORY_KEY),
  ]);

  if (myCoupleId) {
    throw new Error('You already have an active Couple Profile. Unlink it first to switch.');
  }
  if (targetCoupleId) {
    throw new Error('Your friend already has an active Couple Profile.');
  }

  const dirEntry = (directory ?? []).find((d) => d.userId === friendUserId);
  const targetName = targetPresence?.displayName ?? dirEntry?.displayName ?? 'Partner';
  const targetAvatar = targetPresence?.avatar ?? dirEntry?.avatar ?? 'cartographer';
  const targetLocation = targetPresence?.locationLabel ?? dirEntry?.locationLabel ?? 'Global 🌍';
  const defaultCoupleName = `${profile.displayName} & ${targetName}`;
  const coupleName = (coupleNameRaw ?? '').trim().slice(0, 48) || defaultCoupleName;

  return withSocialLock(`couple_req:${[profile.userId, friendUserId].sort().join(':')}`, async () => {
    const [myReqsRaw, targetReqsRaw] = await Promise.all([
      kvGet<StoredCoupleRequests>(`wb:couple_reqs:${profile.userId}`),
      kvGet<StoredCoupleRequests>(`wb:couple_reqs:${friendUserId}`),
    ]);
    const myReqs = myReqsRaw ?? { incoming: [], outgoing: [] };
    const targetReqs = targetReqsRaw ?? { incoming: [], outgoing: [] };

    // If partner already sent us a couple request, auto-link immediately!
    const reciprocal = myReqs.incoming.find((r) => r.fromUserId === friendUserId);
    if (reciprocal) {
      myReqs.incoming = myReqs.incoming.filter((r) => r.fromUserId !== friendUserId);
      targetReqs.outgoing = targetReqs.outgoing.filter((r) => r.toUserId !== profile.userId);

      const now = new Date().toISOString();
      const coupleId = crypto.randomUUID();
      const coupleProfile: CoupleRelationshipProfile = {
        coupleId,
        partnerA: {
          userId: reciprocal.fromUserId,
          displayName: targetName,
          avatar: targetAvatar,
          locationLabel: targetLocation,
        },
        partnerB: {
          userId: profile.userId,
          displayName: profile.displayName,
          avatar: profile.avatar,
          locationLabel: profile.locationLabel,
        },
        metDate: reciprocal.metDate || metDate,
        coupleName: reciprocal.coupleName || coupleName,
        combinedPoints: 0,
        matchesPlayedTogether: 0,
        coupleStreak: 0,
        recentContributions: [],
        createdAt: now,
        updatedAt: now,
      };

      await Promise.all([
        kvSet(`wb:couple_reqs:${profile.userId}`, myReqs),
        kvSet(`wb:couple_reqs:${friendUserId}`, targetReqs),
        kvSet(`wb:couple:${coupleId}`, coupleProfile),
        kvSet(`wb:couple_of:${profile.userId}`, coupleId),
        kvSet(`wb:couple_of:${friendUserId}`, coupleId),
      ]);

      return { status: 'linked' as const, coupleProfile };
    }

    if (myReqs.outgoing.some((r) => r.toUserId === friendUserId)) {
      throw new Error(`Couple invite already sent to ${targetName}.`);
    }

    const reqItem: CoupleRequestItem = {
      id: crypto.randomUUID(),
      fromUserId: profile.userId,
      fromFriendCode: getFriendCode(profile.userId),
      fromDisplayName: profile.displayName,
      fromAvatar: profile.avatar,
      fromLocationLabel: profile.locationLabel,
      toUserId: friendUserId,
      toDisplayName: targetName,
      metDate,
      coupleName,
      createdAt: new Date().toISOString(),
    };

    myReqs.outgoing.unshift(reqItem);
    targetReqs.incoming.unshift(reqItem);

    await Promise.all([
      kvSet(`wb:couple_reqs:${profile.userId}`, myReqs),
      kvSet(`wb:couple_reqs:${friendUserId}`, targetReqs),
    ]);

    return { status: 'requested' as const };
  });
}

export async function respondToCoupleRequest(
  profile: PlayerProfile,
  requestId: string,
  accept: boolean
): Promise<{ accepted: boolean; coupleProfile: CoupleRelationshipProfile | null; partnerName: string }> {
  const initialReqs = (await kvGet<StoredCoupleRequests>(`wb:couple_reqs:${profile.userId}`)) ?? {
    incoming: [],
    outgoing: [],
  };
  const found = initialReqs.incoming.find((r) => r.id === requestId);
  if (!found) {
    throw new Error('Couple request no longer exists.');
  }

  return withSocialLock(`couple_req:${[profile.userId, found.fromUserId].sort().join(':')}`, async () => {
    const [myReqsRaw, senderReqsRaw, myCoupleId, senderCoupleId] = await Promise.all([
      kvGet<StoredCoupleRequests>(`wb:couple_reqs:${profile.userId}`),
      kvGet<StoredCoupleRequests>(`wb:couple_reqs:${found.fromUserId}`),
      kvGet<string>(`wb:couple_of:${profile.userId}`),
      kvGet<string>(`wb:couple_of:${found.fromUserId}`),
    ]);

    const myReqs = myReqsRaw ?? { incoming: [], outgoing: [] };
    const senderReqs = senderReqsRaw ?? { incoming: [], outgoing: [] };

    myReqs.incoming = myReqs.incoming.filter((r) => r.id !== requestId);
    senderReqs.outgoing = senderReqs.outgoing.filter((r) => r.id !== requestId);

    if (!accept) {
      await Promise.all([
        kvSet(`wb:couple_reqs:${profile.userId}`, myReqs),
        kvSet(`wb:couple_reqs:${found.fromUserId}`, senderReqs),
      ]);
      return { accepted: false, coupleProfile: null, partnerName: found.fromDisplayName };
    }

    if (myCoupleId || senderCoupleId) {
      await Promise.all([
        kvSet(`wb:couple_reqs:${profile.userId}`, myReqs),
        kvSet(`wb:couple_reqs:${found.fromUserId}`, senderReqs),
      ]);
      throw new Error('One of you is already linked in a Couple Profile.');
    }

    const now = new Date().toISOString();
    const coupleId = crypto.randomUUID();
    const coupleProfile: CoupleRelationshipProfile = {
      coupleId,
      partnerA: {
        userId: found.fromUserId,
        displayName: found.fromDisplayName,
        avatar: found.fromAvatar,
        locationLabel: found.fromLocationLabel,
      },
      partnerB: {
        userId: profile.userId,
        displayName: profile.displayName,
        avatar: profile.avatar,
        locationLabel: profile.locationLabel,
      },
      metDate: found.metDate,
      coupleName: found.coupleName || `${found.fromDisplayName} & ${profile.displayName}`,
      combinedPoints: 0,
      matchesPlayedTogether: 0,
      coupleStreak: 0,
      recentContributions: [],
      createdAt: now,
      updatedAt: now,
    };

    await Promise.all([
      kvSet(`wb:couple_reqs:${profile.userId}`, myReqs),
      kvSet(`wb:couple_reqs:${found.fromUserId}`, senderReqs),
      kvSet(`wb:couple:${coupleId}`, coupleProfile),
      kvSet(`wb:couple_of:${profile.userId}`, coupleId),
      kvSet(`wb:couple_of:${found.fromUserId}`, coupleId),
    ]);

    return { accepted: true, coupleProfile, partnerName: found.fromDisplayName };
  });
}

export async function updateCoupleProfileDetails(
  profile: PlayerProfile,
  patch: { metDate?: string; coupleName?: string }
): Promise<CoupleRelationshipProfile> {
  const coupleId = await kvGet<string>(`wb:couple_of:${profile.userId}`);
  if (!coupleId) {
    throw new Error('You do not have an active Couple Profile yet.');
  }

  return withSocialLock(`couple:${coupleId}`, async () => {
    const couple = await kvGet<CoupleRelationshipProfile>(`wb:couple:${coupleId}`);
    if (!couple) {
      throw new Error('Couple Profile not found.');
    }

    if (typeof patch.metDate === 'string' && patch.metDate.trim()) {
      couple.metDate = normalizeMetDate(patch.metDate);
    }
    if (typeof patch.coupleName === 'string' && patch.coupleName.trim()) {
      couple.coupleName = patch.coupleName.trim().slice(0, 48);
    }

    // Refresh calling partner metadata cleanly
    if (couple.partnerA.userId === profile.userId) {
      couple.partnerA.displayName = profile.displayName;
      couple.partnerA.avatar = profile.avatar;
      couple.partnerA.locationLabel = profile.locationLabel;
    } else if (couple.partnerB.userId === profile.userId) {
      couple.partnerB.displayName = profile.displayName;
      couple.partnerB.avatar = profile.avatar;
      couple.partnerB.locationLabel = profile.locationLabel;
    }

    couple.updatedAt = new Date().toISOString();
    await kvSet(`wb:couple:${coupleId}`, couple);
    return couple;
  });
}

export async function unlinkCouple(profile: PlayerProfile): Promise<void> {
  const coupleId = await kvGet<string>(`wb:couple_of:${profile.userId}`);
  if (!coupleId) return;

  await withSocialLock(`couple:${coupleId}`, async () => {
    const couple = await kvGet<CoupleRelationshipProfile>(`wb:couple:${coupleId}`);
    if (!couple) {
      await kvDelete(`wb:couple_of:${profile.userId}`);
      return;
    }
    await Promise.all([
      kvDelete(`wb:couple_of:${couple.partnerA.userId}`),
      kvDelete(`wb:couple_of:${couple.partnerB.userId}`),
      kvDelete(`wb:couple:${coupleId}`),
      kvDelete(`wb:couple_rooms:${coupleId}`),
    ]);
  });
}

/**
 * Automatically credits BOTH partners' earned points into their shared Couple Profile
 * whenever they score points together in ANY game (Word Battle or all 15 Couple Games).
 */
export async function syncCouplePointsDelta(
  beforePlayers: Array<{ userId: string; displayName: string; avatar: string; locationLabel: string; score: number }>,
  afterPlayers: Array<{ userId: string; displayName: string; avatar: string; locationLabel: string; score: number }>,
  gameTitle: string,
  roomCode: string
): Promise<CoupleRelationshipProfile | null> {
  if (afterPlayers.length < 2) return null;

  const p1After = afterPlayers[0];
  const p2After = afterPlayers[1];
  if (!p1After?.userId || !p2After?.userId || p1After.userId === p2After.userId) return null;

  const beforeMap = new Map(beforePlayers.map((p) => [p.userId, p.score]));
  const p1Delta = Math.max(0, p1After.score - (beforeMap.get(p1After.userId) ?? p1After.score));
  const p2Delta = Math.max(0, p2After.score - (beforeMap.get(p2After.userId) ?? p2After.score));
  const totalAdded = p1Delta + p2Delta;
  if (totalAdded <= 0) return null;

  const [coupleIdA, coupleIdB] = await Promise.all([
    kvGet<string>(`wb:couple_of:${p1After.userId}`),
    kvGet<string>(`wb:couple_of:${p2After.userId}`),
  ]);

  if (!coupleIdA || coupleIdA !== coupleIdB) return null;

  return withSocialLock(`couple:${coupleIdA}`, async () => {
    const couple = await kvGet<CoupleRelationshipProfile>(`wb:couple:${coupleIdA}`);
    if (!couple) return null;

    const scoredRooms = (await kvGet<string[]>(`wb:couple_rooms:${coupleIdA}`)) ?? [];
    const upperCode = roomCode.toUpperCase();
    const isNewMatchRoom = !scoredRooms.includes(upperCode);
    if (isNewMatchRoom) {
      scoredRooms.unshift(upperCode);
      couple.matchesPlayedTogether += 1;
      couple.coupleStreak += 1;
    }

    couple.combinedPoints += totalAdded;
    couple.updatedAt = new Date().toISOString();

    for (const p of afterPlayers) {
      if (couple.partnerA.userId === p.userId) {
        couple.partnerA.displayName = p.displayName;
        couple.partnerA.avatar = p.avatar;
        couple.partnerA.locationLabel = p.locationLabel;
      } else if (couple.partnerB.userId === p.userId) {
        couple.partnerB.displayName = p.displayName;
        couple.partnerB.avatar = p.avatar;
        couple.partnerB.locationLabel = p.locationLabel;
      }
    }

    couple.recentContributions = [
      {
        id: crypto.randomUUID(),
        gameTitle,
        roomCode: upperCode,
        p1Name: p1After.displayName,
        p1Points: p1Delta,
        p2Name: p2After.displayName,
        p2Points: p2Delta,
        totalAdded,
        createdAt: couple.updatedAt,
      },
      ...(couple.recentContributions ?? []),
    ].slice(0, 20);

    await Promise.all([
      kvSet(`wb:couple:${coupleIdA}`, couple),
      kvSet(`wb:couple_rooms:${coupleIdA}`, scoredRooms.slice(0, 120)),
    ]);

    return couple;
  });
}

// --- Friend Join Requests & Shared Party Lobby ---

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

// --- Direct Chat (+ Game Invites, Reactions, Typing Indicator & Seen Status) ---

function getChatKey(userA: string, userB: string): string {
  const [a, b] = [userA, userB].sort();
  return `wb:chat:${a}:${b}`;
}

async function resolveDirectoryMember(userId: string): Promise<{
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
}> {
  const [pres, dir] = await Promise.all([
    kvGet<UserPresenceRecord>(`wb:presence:${userId}`),
    kvGet<DirectoryEntry[]>(DIRECTORY_KEY),
  ]);
  const entry = (dir ?? []).find((d) => d.userId === userId);
  return {
    userId,
    displayName: pres?.displayName ?? entry?.displayName ?? 'Player',
    avatar: pres?.avatar ?? entry?.avatar ?? 'cartographer',
    locationLabel: pres?.locationLabel ?? entry?.locationLabel ?? 'Global 🌍',
  };
}

export async function getFriendChatMessages(
  profile: PlayerProfile,
  friendUserId: string
): Promise<DirectChatThreadResponse> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first to chat.');
  }

  const key = getChatKey(profile.userId, friendUserId);
  const nowIso = new Date().toISOString();

  const [messagesRaw, partnerTypingMs, partnerLastSeenAt] = await Promise.all([
    kvGet<DirectChatMessage[]>(key),
    kvGet<number>(`wb:typing:${key}:${friendUserId}`),
    kvGet<string>(`wb:chat_read:${key}:${friendUserId}`),
    kvSet(`wb:chat_read:${key}:${profile.userId}`, nowIso, 86400),
  ]);

  const partnerTyping = Boolean(
    typeof partnerTypingMs === 'number' && Date.now() - partnerTypingMs <= 4500
  );

  return {
    messages: messagesRaw ?? [],
    partnerTyping,
    partnerLastSeenAt: partnerLastSeenAt ?? null,
  };
}

export async function pingFriendTyping(profile: PlayerProfile, friendUserId: string): Promise<void> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) return;
  const key = getChatKey(profile.userId, friendUserId);
  await kvSet(`wb:typing:${key}:${profile.userId}`, Date.now(), 10);
}

export async function sendFriendChatMessage(
  profile: PlayerProfile,
  friendUserId: string,
  payload: {
    text?: string;
    kind?: 'text' | 'game_invite' | 'nudge' | 'milestone';
    gameInvite?: {
      kind: 'word_battle' | 'couple_game';
      coupleGameId?: CoupleGameId;
      totalRounds?: number;
      categoryLabel?: string;
      difficulty?: string;
    };
  }
): Promise<DirectChatMessage[]> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first to chat.');
  }

  const kind = payload.kind ?? 'text';
  const maxLen = kind === 'milestone' ? 1800 : 400;
  let text = String(payload.text ?? '').trim().slice(0, maxLen);
  let gameInvite: ChatGameInvitePayload | undefined;

  if (kind === 'game_invite') {
    const inv = payload.gameInvite;
    if (!inv || (inv.kind !== 'word_battle' && inv.kind !== 'couple_game')) {
      throw new Error('Choose a game to invite your friend to.');
    }
    if (inv.kind === 'couple_game') {
      const def = COUPLE_GAMES_CATALOG.find((g) => g.id === inv.coupleGameId);
      if (!def) throw new Error('Selected couple game was not found.');
      const totalRounds =
        typeof inv.totalRounds === 'number' && inv.totalRounds >= 1 && inv.totalRounds <= 20
          ? inv.totalRounds
          : def.defaultRounds;
      gameInvite = {
        inviteId: crypto.randomUUID(),
        kind: 'couple_game',
        coupleGameId: def.id,
        gameTitle: def.title,
        totalRounds,
        status: 'pending',
        roomCode: null,
      };
      if (!text) text = `Invited you to play ${def.title} (${totalRounds} rounds)`;
    } else {
      const totalRounds =
        typeof inv.totalRounds === 'number' && [3, 5, 10].includes(inv.totalRounds)
          ? inv.totalRounds
          : 5;
      const categoryLabel = (inv.categoryLabel || 'Random').slice(0, 40);
      const difficulty = (inv.difficulty || 'mixed').slice(0, 20);
      gameInvite = {
        inviteId: crypto.randomUUID(),
        kind: 'word_battle',
        gameTitle: 'WORD BATTLE',
        totalRounds,
        categoryLabel,
        difficulty,
        status: 'pending',
        roomCode: null,
      };
      if (!text) text = `Invited you to WORD BATTLE (${categoryLabel}, ${totalRounds} rounds)`;
    }
  } else if (!text) {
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
      kind,
      gameInvite,
      reactions: {},
      createdAt: new Date().toISOString(),
    };
    const updated = [...existing, nextMsg].slice(-100);
    await Promise.all([
      kvSet(key, updated),
      kvDelete(`wb:typing:${key}:${profile.userId}`),
    ]);
    return updated;
  });
}

export async function reactToFriendChatMessage(
  profile: PlayerProfile,
  friendUserId: string,
  messageId: string,
  emojiRaw: string
): Promise<DirectChatMessage[]> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Add this player as a friend first.');
  }
  const emoji = emojiRaw.trim().slice(0, 8);
  if (!emoji) throw new Error('Reaction emoji is required.');

  const key = getChatKey(profile.userId, friendUserId);
  return withSocialLock(`chat:${key}`, async () => {
    const existing = (await kvGet<DirectChatMessage[]>(key)) ?? [];
    const updated = existing.map((m) => {
      if (m.id !== messageId) return m;
      const reactions = { ...(m.reactions ?? {}) };
      const users = new Set(reactions[emoji] ?? []);
      if (users.has(profile.userId)) {
        users.delete(profile.userId);
      } else {
        users.add(profile.userId);
      }
      if (users.size === 0) {
        delete reactions[emoji];
      } else {
        reactions[emoji] = Array.from(users);
      }
      return { ...m, reactions };
    });
    await kvSet(key, updated);
    return updated;
  });
}

export async function respondToChatGameInvite(
  profile: PlayerProfile,
  friendUserId: string,
  inviteId: string,
  accept: boolean
): Promise<{
  messages: DirectChatMessage[];
  accepted: boolean;
  kind?: 'word_battle' | 'couple_game';
  roomCode?: string;
  room?: PublicRoomState;
  coupleRoom?: PublicCoupleRoomState;
}> {
  const myFriends = (await kvGet<string[]>(`wb:friends:${profile.userId}`)) ?? [];
  if (!myFriends.includes(friendUserId)) {
    throw new Error('Friend relationship not found.');
  }

  const key = getChatKey(profile.userId, friendUserId);
  return withSocialLock(`chat:${key}`, async () => {
    const existing = (await kvGet<DirectChatMessage[]>(key)) ?? [];
    const targetMsg = existing.find((m) => m.gameInvite?.inviteId === inviteId);
    if (!targetMsg || !targetMsg.gameInvite) {
      throw new Error('Game invite not found in chat.');
    }
    if (targetMsg.senderUserId === profile.userId && accept) {
      throw new Error('Waiting for your friend to accept the invite.');
    }

    if (targetMsg.gameInvite.status === 'accepted' && targetMsg.gameInvite.roomCode) {
      return {
        messages: existing,
        accepted: true,
        kind: targetMsg.gameInvite.kind,
        roomCode: targetMsg.gameInvite.roomCode,
      };
    }

    if (!accept) {
      const declinedMsgs = existing.map((m) =>
        m.id === targetMsg.id && m.gameInvite
          ? { ...m, gameInvite: { ...m.gameInvite, status: 'declined' as const } }
          : m
      );
      await kvSet(key, declinedMsgs);
      return { messages: declinedMsgs, accepted: false };
    }

    // Accepted! Launch live match immediately with both players seated & started!
    const senderInfo = await resolveDirectoryMember(targetMsg.senderUserId);
    const p1 = ensurePartyPlayerInSqlite(senderInfo);
    const p2 = ensurePartyPlayerInSqlite(profile);
    const inv = targetMsg.gameInvite;

    let launchedRoomCode = '';
    let launchedRoom: PublicRoomState | undefined;
    let launchedCoupleRoom: PublicCoupleRoomState | undefined;

    if (inv.kind === 'word_battle') {
      const created = createRoom(p1, {
        category: inv.categoryLabel || 'Random',
        categoryLabel: inv.categoryLabel || 'Random',
        difficulty: (inv.difficulty as RoomSettings['difficulty']) || 'mixed',
        totalRounds: inv.totalRounds || 5,
      });
      joinRoom(p2, created.roomCode);
      launchedRoom = startMatch(created.roomCode, p1.userId);
      launchedRoomCode = launchedRoom.roomCode;
      await pushWordBattleRoom(launchedRoomCode);
    } else {
      const gameId = inv.coupleGameId ?? 'would_you_rather';
      const createdCouple = createCoupleRoom(p1, gameId, inv.totalRounds || 6, {
        deckTheme: 'mixed',
        variant: 'tactical',
      });
      joinCoupleRoom(p2, createdCouple.roomCode);
      startCoupleMatch(createdCouple.roomCode, p1.userId);
      launchedCoupleRoom = getPublicCoupleRoomState(createdCouple.roomCode, profile.userId)!;
      launchedRoomCode = launchedCoupleRoom.roomCode;
      await pushCoupleRoom(launchedRoomCode);
    }

    const updatedMsgs = existing.map((m) =>
      m.id === targetMsg.id && m.gameInvite
        ? {
            ...m,
            gameInvite: {
              ...m.gameInvite,
              status: 'accepted' as const,
              roomCode: launchedRoomCode,
            },
          }
        : m
    );

    const senderEvents =
      (await kvGet<AcceptedChatInviteEvent[]>(`wb:accepted_chat_invites:${targetMsg.senderUserId}`)) ?? [];
    const nowMs = Date.now();
    const freshSenderEvents = senderEvents.filter((evt) => {
      const ms = Date.parse(evt.acceptedAt);
      return Number.isFinite(ms) && nowMs - ms <= ACCEPTED_CHAT_INVITE_TTL_MS;
    });
    freshSenderEvents.unshift({
      inviteId,
      roomCode: launchedRoomCode,
      kind: inv.kind,
      gameTitle: inv.gameTitle,
      partnerName: profile.displayName,
      acceptedAt: new Date().toISOString(),
    });

    await Promise.all([
      kvSet(key, updatedMsgs),
      kvSet(`wb:accepted_chat_invites:${targetMsg.senderUserId}`, freshSenderEvents.slice(0, 10)),
    ]);

    return {
      messages: updatedMsgs,
      accepted: true,
      kind: inv.kind,
      roomCode: launchedRoomCode,
      room: launchedRoom,
      coupleRoom: launchedCoupleRoom,
    };
  });
}

// --- In-Game Room Chat & Live Partner Relationship Status ---

export async function getRoomChatMessages(roomCodeRaw: string): Promise<RoomChatMessage[]> {
  const code = roomCodeRaw.trim().toUpperCase();
  if (!code) return [];
  return (await kvGet<RoomChatMessage[]>(`wb:room_chat:${code}`)) ?? [];
}

export async function sendRoomChatMessage(
  profile: PlayerProfile,
  roomCodeRaw: string,
  rawText: string,
  kind: 'text' | 'emote' = 'text'
): Promise<RoomChatMessage[]> {
  const code = roomCodeRaw.trim().toUpperCase();
  const text = rawText.trim().slice(0, 260);
  if (!code || !text) {
    throw new Error('Message cannot be empty.');
  }

  return withSocialLock(`room_chat:${code}`, async () => {
    const existing = (await kvGet<RoomChatMessage[]>(`wb:room_chat:${code}`)) ?? [];
    const msg: RoomChatMessage = {
      id: crypto.randomUUID(),
      senderUserId: profile.userId,
      senderName: profile.displayName,
      senderAvatar: profile.avatar,
      text,
      kind,
      createdAt: new Date().toISOString(),
    };
    const updated = [...existing, msg].slice(-80);
    await kvSet(`wb:room_chat:${code}`, updated, 10800);
    return updated;
  });
}

export async function getRoomRelationshipSnapshot(
  profile: PlayerProfile,
  roomCodeRaw: string,
  partner: { userId: string; displayName: string; avatar: string; locationLabel: string } | null
): Promise<RoomRelationshipSnapshot> {
  const roomCode = roomCodeRaw.trim().toUpperCase();
  if (!partner) {
    return {
      roomCode,
      partner: null,
      isFriend: false,
      hasOutgoingFriendReq: false,
      hasIncomingFriendReq: false,
      isCouple: false,
      hasPendingCoupleReq: false,
      coupleProfile: null,
    };
  }

  const [myFriends, myOutFriendReqs, myInFriendReqs, coupleProfile, myCoupleReqs] = await Promise.all([
    kvGet<string[]>(`wb:friends:${profile.userId}`),
    kvGet<StoredOutgoingFriendRequests>(`wb:friend_reqs_out:${profile.userId}`),
    kvGet<StoredFriendRequests>(`wb:friend_reqs:${profile.userId}`),
    getCoupleProfileForUser(profile.userId),
    kvGet<StoredCoupleRequests>(`wb:couple_reqs:${profile.userId}`),
  ]);

  const isFriend = (myFriends ?? []).includes(partner.userId);
  const hasOutgoingFriendReq = (myOutFriendReqs?.outgoing ?? []).some((r) => r.toUserId === partner.userId);
  const hasIncomingFriendReq = (myInFriendReqs?.incoming ?? []).some((r) => r.fromUserId === partner.userId);

  const isCoupleWithPartner = Boolean(
    coupleProfile &&
      (coupleProfile.partnerA.userId === partner.userId || coupleProfile.partnerB.userId === partner.userId)
  );
  const hasPendingCoupleReq = Boolean(
    (myCoupleReqs?.outgoing ?? []).some((r) => r.toUserId === partner.userId) ||
      (myCoupleReqs?.incoming ?? []).some((r) => r.fromUserId === partner.userId)
  );

  return {
    roomCode,
    partner: {
      ...partner,
      friendCode: getFriendCode(partner.userId),
    },
    isFriend,
    hasOutgoingFriendReq,
    hasIncomingFriendReq,
    isCouple: isCoupleWithPartner,
    hasPendingCoupleReq,
    coupleProfile: isCoupleWithPartner ? coupleProfile : null,
  };
}
