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

export interface FriendDashboardState {
  myFriendCode: string;
  friends: FriendInfo[];
  incomingFriendRequests: FriendRequestItem[];
  incomingJoinRequests: PartyJoinRequest[];
  outgoingJoinRequests: PartyJoinRequest[];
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

export interface DirectChatMessage {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  createdAt: string;
}
