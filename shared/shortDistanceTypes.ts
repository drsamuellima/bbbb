export type GameCategory = '3d-arcade' | 'word-trivia' | 'connection' | 'board-party';

export interface GameCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  category: GameCategory;
  is3D?: boolean;
  defaultRounds: number;
  coverImage: string;
  accentColor: string;
  playersLabel: string;
}

export interface UserProfile {
  userId: string;
  sessionToken: string;
  friendCode: string;
  walkieCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  bio: string;
  mood: string;
  accentColor: string;
  radioAutoPlay: boolean;
  radioJoinSound: string;
  voiceTrained?: boolean;
  voiceStylePrompt?: string;
  voiceToTextEnabled?: boolean;
  voiceClipSampleUrl?: string;
  createdAt: string;
}

export interface ProfileStats {
  wordBattlesPlayed: number;
  wordBattlesWon: number;
  coupleGamesPlayed: number;
  coupleGamesWon: number;
  totalPoints: number;
  friendsCount: number;
}

export interface FriendSummary {
  userId: string;
  friendCode: string;
  walkieCode: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  bio: string;
  mood: string;
  accentColor: string;
  online: boolean;
  radioStatus: 'available' | 'dnd' | 'offline';
  isTalking: boolean;
  lastSeenAt: string;
  friendshipStrength?: number;
  interactionCount?: number;
}

export interface FriendRequestItem {
  id: string;
  fromUserId: string;
  fromFriendCode: string;
  fromDisplayName: string;
  fromAvatar: string;
  fromLocationLabel: string;
  createdAt: string;
}

export interface ChatGameInvite {
  inviteId: string;
  roomCode: string;
  kind: 'word_battle' | 'couple_game';
  gameId: string;
  gameTitle: string;
  coverImage: string;
  totalRounds: number;
  status: 'pending' | 'accepted';
}

export interface ChatMessageItem {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind: 'text' | 'nudge' | 'game_invite';
  gameInvite?: ChatGameInvite;
  audioVoiceDataUrl?: string;
  createdAt: string;
}

export interface WordBattlePublicRoom {
  roomCode: string;
  status: 'waiting' | 'active' | 'round_complete' | 'completed';
  category: string;
  totalRounds: number;
  currentRound: number;
  hintsRevealed: number;
  hints: string[];
  activeMcq: { id: string; question: string; options: string[] } | null;
  revealedWord: string | null;
  revealedExplanation: string | null;
  lastActionSummary: string | null;
  players: Array<{
    userId: string;
    displayName: string;
    avatar: string;
    score: number;
    roundsWon: number;
    seat: number;
  }>;
  currentPlayerUserId: string | null;
}

export interface CoupleRoomPublicState {
  roomCode: string;
  gameId: string;
  gameTitle: string;
  status: 'waiting' | 'active' | 'round_complete' | 'completed';
  totalRounds: number;
  currentRound: number;
  state: Record<string, unknown>;
  lastActionSummary: string | null;
  players: Array<{
    userId: string;
    displayName: string;
    avatar: string;
    score: number;
    roundsWon: number;
    seat: number;
  }>;
}
