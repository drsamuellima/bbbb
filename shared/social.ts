import type { CoupleGameId, CoupleRoomConfig } from './coupleGames.ts';
import type { RoomSettings } from './types.ts';

export interface LiveRoomListing {
  roomCode: string;
  kind: 'word_battle' | 'couple_game';
  title: string;
  subtitle: string;
  hostUserId: string;
  hostName: string;
  hostAvatar: string;
  hostLocation: string;
  playerCount: number;
  status: 'waiting' | 'active';
  createdAt: string;
  updatedAt: string;
}

export type ActivityStatus = 'offline' | 'online' | 'in_lobby' | 'playing';

export interface UserPresenceRecord {
  userId: string;
  friendCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  status: ActivityStatus;
  currentGameTitle: string | null;
  currentRoomCode: string | null;
  currentRoomType: 'word_battle' | 'couple_game' | 'party_lobby' | null;
  lastSeenAt: string;
}

export interface FriendInfo {
  userId: string;
  friendCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  online: boolean;
  activityStatus: ActivityStatus;
  currentGameTitle: string | null;
  currentRoomCode: string | null;
  lastSeenAt: string;
  isCouplePartner?: boolean;
}

export interface FriendRequestItem {
  id: string;
  fromUserId: string;
  fromFriendCode: string;
  fromDisplayName: string;
  fromAvatar: string;
  fromLocationLabel: string;
  toUserId: string;
  createdAt: string;
}

export interface OutgoingFriendRequestItem {
  id: string;
  toUserId: string;
  toFriendCode: string;
  toDisplayName: string;
  toAvatar: string;
  toLocationLabel: string;
  createdAt: string;
}

export interface PlayerSearchResult {
  userId: string;
  friendCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  isFriend: boolean;
  hasIncomingRequest: boolean;
  hasOutgoingRequest: boolean;
}

export interface CouplePartnerSummary {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
}

export interface CoupleScoreEntry {
  id: string;
  gameTitle: string;
  roomCode: string;
  p1Name: string;
  p1Points: number;
  p2Name: string;
  p2Points: number;
  totalAdded: number;
  createdAt: string;
}

export interface CoupleRelationshipProfile {
  coupleId: string;
  partnerA: CouplePartnerSummary;
  partnerB: CouplePartnerSummary;
  metDate: string; // YYYY-MM-DD
  coupleName: string;
  combinedPoints: number;
  matchesPlayedTogether: number;
  coupleStreak: number;
  recentContributions: CoupleScoreEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CoupleRequestItem {
  id: string;
  fromUserId: string;
  fromFriendCode: string;
  fromDisplayName: string;
  fromAvatar: string;
  fromLocationLabel: string;
  toUserId: string;
  toDisplayName: string;
  metDate: string;
  coupleName: string;
  createdAt: string;
}

export interface PartyJoinRequest {
  id: string;
  fromUserId: string;
  fromDisplayName: string;
  fromAvatar: string;
  fromLocationLabel: string;
  toUserId: string;
  toDisplayName: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  lobbyCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptedChatInviteEvent {
  inviteId: string;
  roomCode: string;
  kind: 'word_battle' | 'couple_game';
  gameTitle: string;
  partnerName: string;
  acceptedAt: string;
}

export interface FriendDashboardState {
  myFriendCode: string;
  friends: FriendInfo[];
  incomingFriendRequests: FriendRequestItem[];
  outgoingFriendRequests: OutgoingFriendRequestItem[];
  incomingJoinRequests: PartyJoinRequest[];
  outgoingJoinRequests: PartyJoinRequest[];
  coupleProfile: CoupleRelationshipProfile | null;
  incomingCoupleRequests: CoupleRequestItem[];
  outgoingCoupleRequests: CoupleRequestItem[];
  acceptedChatInvites: AcceptedChatInviteEvent[];
}

export interface PartyLobbyPlayer {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  ready: boolean;
  seat: 1 | 2;
}

export interface PartyLobbyState {
  lobbyCode: string;
  hostUserId: string;
  players: PartyLobbyPlayer[];
  selectedKind: 'word_battle' | 'couple_game';
  selectedCoupleGameId: CoupleGameId;
  wordBattleSettings: Partial<RoomSettings>;
  coupleTotalRounds: number;
  coupleConfig: Partial<CoupleRoomConfig>;
  launchedRoomKind: 'word_battle' | 'couple_game' | null;
  launchedRoomCode: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatGameInvitePayload {
  inviteId: string;
  kind: 'word_battle' | 'couple_game';
  coupleGameId?: CoupleGameId;
  gameTitle: string;
  totalRounds: number;
  categoryLabel?: string;
  difficulty?: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  roomCode?: string | null;
}

export interface DirectChatMessage {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind?: 'text' | 'game_invite' | 'nudge' | 'milestone';
  gameInvite?: ChatGameInvitePayload;
  reactions?: Record<string, string[]>;
  createdAt: string;
}

export interface DirectChatThreadResponse {
  messages: DirectChatMessage[];
  partnerTyping: boolean;
  partnerLastSeenAt: string | null;
}

export interface RoomChatMessage {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind?: 'text' | 'emote';
  createdAt: string;
}

export interface RoomRelationshipSnapshot {
  roomCode: string;
  partner: {
    userId: string;
    displayName: string;
    avatar: string;
    locationLabel: string;
    friendCode: string;
  } | null;
  isFriend: boolean;
  hasOutgoingFriendReq: boolean;
  hasIncomingFriendReq: boolean;
  isCouple: boolean;
  hasPendingCoupleReq: boolean;
  coupleProfile: CoupleRelationshipProfile | null;
}
