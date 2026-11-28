import type { CrossyCourseSpec } from './arcadeGames';

export type { CrossyCourseSpec };

export interface CrossyPlayerState {
  x: number;
  y: number;
  maxRow: number;
  coins: number;
  status: 'alive' | 'finished' | 'crashed';
  finishedAtMs?: number | null;
}

export interface GolfPlayerState {
  x: number;
  y: number;
  strokes: number;
  sunk: boolean;
  lastShotMs?: number | null;
}

export type CoupleGameId =
  | 'would_you_rather'
  | 'how_well_know_me'
  | 'this_or_that'
  | 'whos_most_likely'
  | 'wavelength'
  | 'truth_or_bluff'
  | 'two_truths_lie'
  | 'finish_sentence'
  | 'emoji_charades'
  | 'sketch_guess'
  | 'tic_tac_toe'
  | 'connect_four'
  | 'memory_match'
  | 'partner_hangman'
  | 'heartbeat_sync'
  | 'sentence_chain'
  | 'crossy_hop'
  | 'mini_golf';

export type CoupleGameCategory =
  | 'Connection'
  | 'Creative'
  | 'Strategy'
  | 'Trivia & Words'
  | 'Reflex'
  | 'Arcade';
export type CoupleDeckTheme = 'mixed' | 'playful' | 'deep' | 'travel';
export type CoupleVariantMode = 'standard' | 'tactical';

export type StoryChainGenre =
  | 'Random'
  | 'Mystery'
  | 'Sci-Fi'
  | 'Fantasy'
  | 'Cozy Romance'
  | 'Adventure'
  | 'Comedy'
  | 'Thriller';

export interface StoryChainEntry {
  id: string;
  turnNumber: number;
  authorType: 'player' | 'partner' | 'ai';
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  sentence: string;
  ruleReminder?: string | null;
  isEnding?: boolean;
  createdAt: string;
}

export interface SoloStorySession {
  id: string;
  userId: string;
  title: string;
  genre: StoryChainGenre;
  status: 'active' | 'completed';
  turnCount: number;
  maxTurns: number;
  entries: StoryChainEntry[];
  lastReminder: string | null;
  compiledStory: string | null;
  endingOffer: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CoupleRoomConfig {
  deckTheme: CoupleDeckTheme;
  turnTimerSec: number; // 0 = untimed, 25, or 45
  variant: CoupleVariantMode; // e.g., 'tactical' enables Infinite Shift in Tic-Tac-Toe, Streak Bonus in Memory, etc.
}

export interface CoupleGameDefinition {
  id: CoupleGameId;
  number: number;
  title: string;
  category: CoupleGameCategory;
  tagline: string;
  howToPlay: string;
  defaultRounds: number;
  roundOptions: number[];
  mechanicLabel: string;
  tacticalLabel?: string;
  supportsThemes?: boolean;
  supportsTimer?: boolean;
}

export const COUPLE_GAMES_CATALOG: CoupleGameDefinition[] = [
  {
    id: 'would_you_rather',
    number: 1,
    title: 'Would You Rather?',
    category: 'Connection',
    tagline: 'Secretly pick between bold couple scenarios, wager confidence x2, and build Sync Streaks.',
    howToPlay: 'Both partners pick A or B in secret and optionally Double-Down (x2 pts). Matching builds your Sync Streak multiplier.',
    defaultRounds: 6,
    roundOptions: [5, 6, 10],
    mechanicLabel: 'Secret Choice + Double-Down',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'how_well_know_me',
    number: 2,
    title: 'How Well Do You Know Me?',
    category: 'Trivia & Words',
    tagline: 'Take turns in the spotlight with 50/50 lifelines and x2 confidence bets on your partner.',
    howToPlay: 'Spotlight partner locks their true answer; Guesser can use a 50/50 lifeline or Confidence Bet to score up to +6 pts.',
    defaultRounds: 6,
    roundOptions: [4, 6, 8],
    mechanicLabel: 'Spotlight + 50/50 Lifeline',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'this_or_that',
    number: 3,
    title: 'This or That Rapid Sync',
    category: 'Connection',
    tagline: 'Fast-fire binary choices with streak multipliers and confidence double-downs.',
    howToPlay: 'Pick left or right at the same time. Consecutive matches multiply your Couple Streak Bonus.',
    defaultRounds: 8,
    roundOptions: [6, 8, 12],
    mechanicLabel: 'Rapid Binary + Streak',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'whos_most_likely',
    number: 4,
    title: "Who's Most Likely To?",
    category: 'Connection',
    tagline: 'Vote secretly on which partner fits the scenario, add a playful note, and bet on agreement.',
    howToPlay: 'Both players secretly vote Player 1 or Player 2 and optionally wager x2 if confident you will agree.',
    defaultRounds: 6,
    roundOptions: [5, 6, 10],
    mechanicLabel: 'Secret Vote + Wager',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'wavelength',
    number: 5,
    title: 'Couple Wavelength',
    category: 'Trivia & Words',
    tagline: 'Guide your partner across a live spectrum dial toward a hidden 0–100 sweet spot.',
    howToPlay: 'Clue Giver writes one clue for the hidden target. Guesser slides the spectrum dial—Bullseye (±5) scores +4 pts each!',
    defaultRounds: 6,
    roundOptions: [4, 6, 8],
    mechanicLabel: 'Spectrum Mind Meld',
    supportsTimer: true,
  },
  {
    id: 'truth_or_bluff',
    number: 6,
    title: 'Truth or Bluff',
    category: 'Trivia & Words',
    tagline: 'Craft a confession, ask 1 live interrogation follow-up, and call Truth or Bluff.',
    howToPlay: 'Writer submits a statement tagged Truth or Bluff. Guesser can ask 1 Interrogation Hint before locking their verdict.',
    defaultRounds: 4,
    roundOptions: [4, 6, 8],
    mechanicLabel: 'Interrogation & Bluff',
    supportsTimer: true,
  },
  {
    id: 'two_truths_lie',
    number: 7,
    title: 'Two Truths & A Lie',
    category: 'Trivia & Words',
    tagline: 'Write three personal claims, challenge your partner with a follow-up clue, and hide the lie.',
    howToPlay: 'Enter three claims and mark the lie secretly. Partner can request 1 follow-up clue before tagging the fake one.',
    defaultRounds: 4,
    roundOptions: [4, 6],
    mechanicLabel: '3-Card Social Deduction',
    supportsTimer: true,
  },
  {
    id: 'finish_sentence',
    number: 8,
    title: 'Finish My Sentence',
    category: 'Connection',
    tagline: 'Complete the same thought independently, inspect reveals side-by-side, and score mutual sync.',
    howToPlay: 'Both write an ending in secret. Confirm together if your minds synced (+2 pts each + streak).',
    defaultRounds: 5,
    roundOptions: [5, 8],
    mechanicLabel: 'Co-op Thought Sync',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'emoji_charades',
    number: 9,
    title: 'Emoji Charades',
    category: 'Creative',
    tagline: 'Compose emoji stories with category clues and letter-reveal lifelines.',
    howToPlay: 'Clue Giver sends up to 12 emojis. Guesser gets 4 tries plus a Reveal Letter Hint lifeline.',
    defaultRounds: 6,
    roundOptions: [4, 6, 8],
    mechanicLabel: 'Emoji Story + Hint Lifeline',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'sketch_guess',
    number: 10,
    title: 'Sketch & Guess Live',
    category: 'Creative',
    tagline: 'Draw live with multi-color brushes, stroke undo, and letter-hint lifelines.',
    howToPlay: 'Drawer sketches without words. Guesser can spend a Letter Hint or nail it early for a +1 Speed Bonus.',
    defaultRounds: 4,
    roundOptions: [4, 6, 8],
    mechanicLabel: 'Live Canvas + Letter Hint',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'tic_tac_toe',
    number: 11,
    title: 'Crown Tic-Tac-Toe',
    category: 'Strategy',
    tagline: 'Tactile X & O duel with Classic 3×3 or zero-draw Infinite Shift (max 3 marks each).',
    howToPlay: 'Tap tiles on the board. In Infinite Shift mode, your 4th mark lifts your oldest piece!',
    defaultRounds: 5,
    roundOptions: [3, 5, 7],
    mechanicLabel: 'Tactical 3×3 Duel',
    tacticalLabel: 'Infinite Shift (3-piece limit, zero draws)',
    supportsTimer: true,
  },
  {
    id: 'connect_four',
    number: 12,
    title: 'Four-in-a-Row',
    category: 'Strategy',
    tagline: 'Drop bright tokens down a live 7×6 gravity board and outsmart your partner.',
    howToPlay: 'Tap any column on the board to drop your disc. First to align 4 wins +4 pts.',
    defaultRounds: 3,
    roundOptions: [3, 5],
    mechanicLabel: '7×6 Gravity Grid',
    tacticalLabel: 'Threat Indicators Active',
    supportsTimer: true,
  },
  {
    id: 'memory_match',
    number: 13,
    title: 'Couple Memory Match',
    category: 'Strategy',
    tagline: 'Flip illustrated cards together with consecutive-pair combo multipliers.',
    howToPlay: 'Tap cards on the 4×4 grid. Finding consecutive pairs builds a Combo Multiplier (+1, +2, +3 pts)!',
    defaultRounds: 3,
    roundOptions: [1, 3, 5],
    mechanicLabel: '4×4 Flip Grid + Combos',
    tacticalLabel: 'Consecutive Pair Multiplier (2x/3x)',
    supportsTimer: true,
  },
  {
    id: 'partner_hangman',
    number: 14,
    title: 'Partner Hangman',
    category: 'Creative',
    tagline: 'Craft custom inside-joke words with a Heart-Shield meter and Vowel Reveal lifelines.',
    howToPlay: 'Setter enters a secret word & clue. Guesser has 6 misses and a one-time Vowel Lifeline to solve.',
    defaultRounds: 4,
    roundOptions: [4, 6],
    mechanicLabel: 'Custom Word + Vowel Lifeline',
    supportsTimer: true,
  },
  {
    id: 'heartbeat_sync',
    number: 15,
    title: 'Heartbeat Timing Sync',
    category: 'Reflex',
    tagline: 'Lock the blind Chrono Pulse at dynamic target windows and sync within 0.25s.',
    howToPlay: 'Target shifts every round (4.00s–7.50s) and hides at 1.60s. Closest wins +3 pts; partner sync adds +2 pts.',
    defaultRounds: 5,
    roundOptions: [3, 5, 7],
    mechanicLabel: 'Chrono Pulse Reflex',
    tacticalLabel: 'Dynamic Shift Targets (4.00s–7.50s)',
  },
  {
    id: 'sentence_chain',
    number: 16,
    title: 'Sentence Chain Story',
    category: 'Creative',
    tagline: 'Co-write an evolving story strictly one sentence at a time with plot pacing, AI co-author twists, and instant compile.',
    howToPlay: 'Pick a genre or open with Sentence #1. Take turns adding strictly ONE sentence per turn through turns 12–16 until [THE END]. Type COMPILE or READ FULL STORY anytime.',
    defaultRounds: 14,
    roundOptions: [12, 14, 16],
    mechanicLabel: '1-Sentence Chain + Compile',
    tacticalLabel: 'AI Co-Author Twists Enabled',
    supportsThemes: true,
    supportsTimer: true,
  },
  {
    id: 'crossy_hop',
    number: 17,
    title: 'Crossy Hop Dash',
    category: 'Arcade',
    tagline: 'Live 2-player lane-hopping race across busy roads, river logs, rails, and coin lanes.',
    howToPlay: 'Start together, swipe or tap the D-Pad to hop past cars and ride floating logs. First to the finish line wins +4 pts (+1 coin bonus)!',
    defaultRounds: 3,
    roundOptions: [1, 3, 5],
    mechanicLabel: 'Live 2P Arcade Hop Race',
    tacticalLabel: 'Express Rail + Bonus Coins',
  },
  {
    id: 'mini_golf',
    number: 18,
    title: 'Pocket Mini Golf',
    category: 'Arcade',
    tagline: 'Slingshot 2-player mini golf across 5 handcrafted obstacle holes with bumpers, sand & water.',
    howToPlay: 'Drag back from your ball to aim and putt. Bank off cedar walls, dodge water, and sink in fewer strokes (+2 Ace Bonus on Hole-in-One)!',
    defaultRounds: 5,
    roundOptions: [3, 5],
    mechanicLabel: 'Slingshot 2P Mini Golf',
    tacticalLabel: 'Pinball Bumpers + Boost Pads',
  },
];

export interface CouplePlayer {
  id: string;
  roomId: string;
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  score: number;
  roundsWon: number;
  matchesAligned: number;
  connected: boolean;
  ready: boolean;
  seat: 1 | 2;
}

export interface SketchStroke {
  color: string;
  size: number;
  points: Array<{ x: number; y: number }>;
}

export interface CoupleReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  createdAtMs: number;
}

export interface CoupleRoundHistoryEntry {
  roundNumber: number;
  title: string;
  detail: string;
  aligned: boolean;
  points: Record<string, number>;
}

export interface CoupleMatchSummary {
  compatibilityPct: number;
  maxSyncStreak: number;
  totalPointsEarned: number;
  alignedRounds: number;
  rounds: CoupleRoundHistoryEntry[];
  compiledStory?: string | null;
  storyGenre?: StoryChainGenre | null;
  storyEntries?: StoryChainEntry[];
}

export type CouplePhase = 'waiting' | 'active' | 'round_complete' | 'completed';

export interface CoupleRoundPublicData {
  roundNumber: number;
  gameId: CoupleGameId;
  stage: string;
  actorPlayerId?: string | null;
  categoryTag?: string | null;
  hintUsed?: boolean;
  revealedHintPattern?: string | null;
  wagers?: Record<string, boolean>;
  myWager?: boolean;
  myNote?: string | null;
  revealedNotes?: Record<string, string>;
  eliminatedIndices?: number[];
  // Prompt / Choice games
  prompt?: string;
  optionA?: string;
  optionB?: string;
  options?: string[];
  myLockedChoice?: string | number | null;
  partnerLocked?: boolean;
  revealedChoices?: Record<string, string | number>;
  // Wavelength
  leftLabel?: string;
  rightLabel?: string;
  secretTarget?: number | null;
  clueText?: string | null;
  guessPosition?: number | null;
  sideBet?: 'left' | 'right' | null;
  // Truth or Bluff / Two Truths Lie
  statement?: string | null;
  claims?: string[];
  secretIsTruth?: boolean | null;
  secretLieIndex?: number | null;
  guessedIsTruth?: boolean | null;
  guessedLieIndex?: number | null;
  interrogationQuestion?: string | null;
  interrogationAnswer?: string | null;
  // Finish sentence
  mySentence?: string | null;
  revealedSentences?: Record<string, string>;
  myMatchVote?: boolean | null;
  partnerVotedMatch?: boolean;
  // Emoji charades & Sketch & Hangman
  secretPhrase?: string | null;
  clueEmojis?: string[];
  strokes?: SketchStroke[];
  guesses?: Array<{ playerId: string; playerName: string; text: string; correct: boolean }>;
  customClue?: string | null;
  maskedWord?: string[];
  guessedLetters?: string[];
  wrongLetters?: string[];
  maxWrong?: number;
  vowelLifelineUsed?: boolean;
  // Tic Tac Toe / Connect Four
  board?: Array<Array<number | null>> | Array<number | null>;
  winningCells?: Array<[number, number]> | number[];
  moveQueues?: { 1: number[]; 2: number[] } | null; // For Infinite Shift mode
  lastMove?: { row?: number; col?: number; index?: number; seat?: number } | null;
  // Memory Match
  cards?: Array<{ id: number; revealed: boolean; matchedBy: string | null; symbol: string | null }>;
  flippedIndices?: number[];
  awaitingClear?: boolean;
  pairStreak?: number;
  // Heartbeat Sync
  targetSeconds?: number;
  syncStartedAtMs?: number | null;
  myElapsedSeconds?: number | null;
  revealedTimings?: Record<string, number>;
  // Sentence Chain Story
  storyEntries?: StoryChainEntry[];
  storyGenre?: StoryChainGenre;
  storyTurnNumber?: number;
  storyTargetTurns?: number;
  storyEnded?: boolean;
  storyCompiled?: string | null;
  storyRuleReminder?: string | null;
  storyAiAvailable?: boolean;
  // Arcade games (Crossy Hop & Mini Golf)
  crossyCourse?: CrossyCourseSpec;
  crossyStates?: Record<string, CrossyPlayerState>;
  golfHoleIndex?: number;
  golfStates?: Record<string, GolfPlayerState>;
  // Shared timing & outcomes
  roundStartedAtMs?: number | null;
  outcomeTitle?: string;
  outcomeDetail?: string;
  pointsAwarded?: Record<string, number>;
  syncBonusAwarded?: boolean;
}

export interface PublicCoupleRoomState {
  id: string;
  roomCode: string;
  gameId: CoupleGameId;
  gameTitle: string;
  hostUserId: string;
  status: CouplePhase;
  config: CoupleRoomConfig;
  totalRounds: number;
  currentRoundNumber: number;
  syncMatchesCount: number;
  syncStreak: number;
  maxSyncStreak: number;
  lastActionSummary: string | null;
  lastReaction: CoupleReactionEvent | null;
  players: CouplePlayer[];
  roundData: CoupleRoundPublicData | null;
  matchSummary: CoupleMatchSummary | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CoupleHistoryItem {
  id: string;
  roomCode: string;
  gameId: CoupleGameId;
  gameTitle: string;
  roundsPlayed: number;
  winnerName: string | null;
  isTie: boolean;
  players: Array<{
    displayName: string;
    locationLabel: string;
    score: number;
  }>;
  completedAt: string;
}

export type CoupleActionPayload =
  | { kind: 'toggle_ready' }
  | { kind: 'toggle_wager' }
  | { kind: 'submit_note'; note: string }
  | { kind: 'use_fifty_fifty' }
  | { kind: 'pick_choice'; value: string | number; wager?: boolean }
  | { kind: 'submit_clue'; clue: string }
  | { kind: 'submit_dial'; position: number }
  | { kind: 'submit_truth_bluff'; statement: string; isTruth: boolean }
  | { kind: 'guess_truth_bluff'; isTruth: boolean }
  | { kind: 'submit_two_truths'; claims: [string, string, string]; lieIndex: number }
  | { kind: 'guess_lie'; lieIndex: number }
  | { kind: 'ask_interrogation'; question: string }
  | { kind: 'answer_interrogation'; answer: string }
  | { kind: 'submit_sentence'; text: string }
  | { kind: 'vote_sentence_match'; matched: boolean }
  | { kind: 'send_emojis'; emojis: string[] }
  | { kind: 'draw_stroke'; stroke: SketchStroke }
  | { kind: 'undo_stroke' }
  | { kind: 'clear_canvas' }
  | { kind: 'reveal_phrase_hint' }
  | { kind: 'submit_phrase_guess'; guess: string }
  | { kind: 'place_mark'; index: number }
  | { kind: 'drop_disc'; col: number }
  | { kind: 'flip_card'; index: number }
  | { kind: 'clear_memory_mismatch' }
  | { kind: 'set_hangman_word'; word: string; clue: string }
  | { kind: 'guess_letter'; letter: string }
  | { kind: 'use_vowel_lifeline' }
  | { kind: 'start_heartbeat_clock' }
  | { kind: 'lock_heartbeat'; elapsedSeconds?: number }
  | { kind: 'set_story_genre'; genre: StoryChainGenre }
  | { kind: 'submit_story_sentence'; text: string; requestEnd?: boolean }
  | { kind: 'trigger_ai_story_turn'; requestEnd?: boolean }
  | { kind: 'compile_story' }
  | { kind: 'start_arcade_round' }
  | { kind: 'crossy_step'; x: number; y: number; coins: number; status: 'alive' | 'finished' | 'crashed' }
  | { kind: 'golf_putt'; x: number; y: number; strokes: number; sunk: boolean };
