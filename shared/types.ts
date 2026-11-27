import type { CoupleActionPayload, CoupleGameId, CoupleRoomConfig, PublicCoupleRoomState } from './coupleGames.ts';

export type Difficulty = 'easy' | 'mixed' | 'hard' | 'expert';
export type GameMode = 'competitive' | 'cooperative' | 'sudden_death';
export type CategoryName =
  | 'Geography'
  | 'Food'
  | 'Countries'
  | 'Cities'
  | 'History'
  | 'Science'
  | 'Medicine'
  | 'Animals'
  | 'Objects'
  | 'Movies'
  | 'General Knowledge'
  | 'Random';

export type RoomStatus = 'waiting' | 'active' | 'round_complete' | 'completed';
export type RoundStatus = 'active' | 'won' | 'unanswered';
export type ActionType =
  | 'reveal_hint'
  | 'mcq_request'
  | 'mcq_answer'
  | 'yes_no_question'
  | 'guess'
  | 'pass'
  | 'timeout_pass'
  | 'round_start'
  | 'round_end';

export interface RoomSettings {
  difficulty: Difficulty;
  maxHints: number;
  gameMode: GameMode;
  category: string; // CategoryName or custom pack ID ("pack:<id>")
  categoryLabel: string;
  totalRounds: number | null; // 5, 10, or null for unlimited
  turnTimerSeconds: number | null; // 30 or null
  difficultyProgression: boolean;
}

export interface PlayerProfile {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
}

export interface RoomPlayer {
  id: string;
  roomId: string;
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  score: number;
  roundsWon: number;
  correctGuesses: number;
  totalGuesses: number;
  hintsUsedOnWins: number;
  connected: boolean;
  seat: 1 | 2;
  joinedAt: string;
}

export interface McqChallenge {
  id: string;
  question: string;
  options: [string, string, string, string];
  selectedIndex?: number;
  isCorrect?: boolean;
  correctIndex?: number; // Revealed only after player submits answer
  answeredByPlayerId?: string;
}

export interface PublicAction {
  id: string;
  roomId: string;
  roundId: string;
  playerId: string | null;
  playerName: string | null;
  actionType: ActionType;
  actionData: {
    hintNumber?: number;
    hintText?: string;
    question?: string;
    answer?: 'YES' | 'NO' | 'NOT SURE';
    note?: string;
    mcq?: McqChallenge;
    guessText?: string;
    isCorrect?: boolean;
    pointsAwarded?: number;
    reason?: string;
  };
  createdAt: string;
}

export interface PublicRoundState {
  id: string;
  roomId: string;
  roundNumber: number;
  category: string;
  difficulty: Difficulty;
  wordLength: number;
  wordPattern: string[]; // e.g. ['?', '?', '?', '?', ' ', '?', '?'] - never exposes letters while active
  hintsRevealed: number;
  maxHints: number;
  revealedHints: string[];
  status: RoundStatus;
  winnerId: string | null;
  winnerName: string | null;
  pointsAwarded: number;
  startedAt: string;
  completedAt: string | null;
  activeMcq: McqChallenge | null;
  consecutivePassesAfterMaxHints: number;
  // Populated ONLY when status !== 'active'
  revealedWord?: string;
  revealedExplanation?: string;
  allHints?: string[];
}

export interface CategoryBreakdown {
  category: string;
  played: number;
  won: number;
  points: number;
}

export interface MatchSummary {
  winnerPlayerId: string | null; // null on tie
  isTie: boolean;
  totalRoundsPlayed: number;
  players: Array<{
    playerId: string;
    userId: string;
    displayName: string;
    avatar: string;
    locationLabel: string;
    score: number;
    roundsWon: number;
    correctGuesses: number;
    totalGuesses: number;
    accuracyPct: number;
    avgHintsUsed: number;
    bestCategory: string | null;
  }>;
  categoryBreakdown: CategoryBreakdown[];
}

export interface PublicRoomState {
  id: string;
  roomCode: string;
  hostUserId: string;
  status: RoomStatus;
  settings: RoomSettings;
  currentRoundNumber: number;
  currentPlayerId: string | null;
  turnStartedAt: string | null;
  lastActionSummary: string | null;
  players: RoomPlayer[];
  currentRound: PublicRoundState | null;
  actions: PublicAction[];
  matchSummary: MatchSummary | null;
  createdAt: string;
}

export interface CustomWordItem {
  word: string;
  difficulty: Difficulty;
  hints: string[];
  aliases: string[];
  explanation: string;
  attributes: Record<string, string | boolean | number>;
}

export interface CustomWordPack {
  id: string;
  name: string;
  description: string;
  creatorUserId: string;
  creatorName: string;
  wordCount: number;
  words?: CustomWordItem[];
  createdAt: string;
}

export interface PlayerCareerStats {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  matchesPlayed: number;
  matchesWon: number;
  roundsWon: number;
  totalPoints: number;
  correctGuesses: number;
  totalGuesses: number;
  accuracyPct: number;
  avgHintsUsed: number;
  bestCategory: string | null;
}

export interface MatchHistoryItem {
  id: string;
  roomCode: string;
  mode: GameMode;
  categoryLabel: string;
  roundsPlayed: number;
  winnerName: string | null;
  isTie: boolean;
  players: Array<{
    displayName: string;
    locationLabel: string;
    score: number;
    roundsWon: number;
  }>;
  completedAt: string;
}

export type ClientWsMessage =
  | { type: 'join_room_channel'; roomCode: string; token: string }
  | { type: 'reveal_hint' }
  | { type: 'request_mcq' }
  | { type: 'answer_mcq'; mcqId: string; selectedIndex: number }
  | { type: 'ask_yes_no'; question: string }
  | { type: 'submit_guess'; guess: string }
  | { type: 'pass_turn' }
  | { type: 'start_match' }
  | { type: 'next_round' }
  | { type: 'end_match' }
  | { type: 'rematch' }
  | { type: 'sudden_death_tiebreaker' }
  | { type: 'couple_join_channel'; roomCode: string; token: string }
  | { type: 'couple_update_config'; config: Partial<CoupleRoomConfig>; totalRounds?: number }
  | { type: 'couple_start' }
  | { type: 'couple_action'; action: CoupleActionPayload }
  | { type: 'couple_reaction'; emoji: string }
  | { type: 'couple_next_round' }
  | { type: 'couple_end_match' }
  | { type: 'couple_rematch' }
  | { type: 'couple_switch_game'; gameId: CoupleGameId; totalRounds?: number; config?: Partial<CoupleRoomConfig> }
  | { type: 'ping' };

export type ServerWsMessage =
  | { type: 'room_state'; room: PublicRoomState }
  | { type: 'couple_room_state'; room: PublicCoupleRoomState }
  | { type: 'notification'; level: 'info' | 'success' | 'warning' | 'error'; message: string }
  | { type: 'turn_alert'; playerId: string; displayName: string }
  | { type: 'error'; message: string }
  | { type: 'pong' };

