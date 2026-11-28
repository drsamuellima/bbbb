import crypto from 'node:crypto';
import { db } from './db.ts';
import { generateRoomCode, normalizeAnswer } from './gameEngine.ts';
import {
  STORY_GENRES,
  compileStoryEntries,
  generateAiStorySentence,
  isCompileStoryCommand,
  isStoryAiConfigured,
  parseStrictOneSentence,
  userSignalsEnding,
} from './storyChainEngine.ts';
import {
  COUPLE_GAMES_CATALOG,
  type CoupleActionPayload,
  type CoupleDeckTheme,
  type CoupleGameId,
  type CoupleHistoryItem,
  type CoupleMatchSummary,
  type CouplePhase,
  type CouplePlayer,
  type CoupleReactionEvent,
  type CoupleRoomConfig,
  type CoupleRoundHistoryEntry,
  type CoupleRoundPublicData,
  type CrossyPlayerState,
  type GolfPlayerState,
  type PublicCoupleRoomState,
  type SketchStroke,
  type StoryChainEntry,
  type StoryChainGenre,
} from '../shared/coupleGames.ts';
import {
  CROSSY_COLS,
  GOLF_HEIGHT,
  GOLF_MAX_STROKES,
  GOLF_WIDTH,
  MINI_GOLF_COURSES,
  generateCrossyCourse,
  type CrossyCourseSpec,
} from '../shared/arcadeGames.ts';
import type { PlayerProfile } from '../shared/types.ts';
import {
  EMOJI_CHARADES_PROMPTS,
  FINISH_SENTENCE_PROMPTS,
  KNOW_ME_PROMPTS,
  MEMORY_SYMBOLS,
  SKETCH_PROMPTS,
  THIS_OR_THAT_PROMPTS,
  WAVELENGTH_PROMPTS,
  WHOS_MOST_LIKELY_PROMPTS,
  WOULD_YOU_RATHER_PROMPTS,
} from './couplePromptBank.ts';

interface CoupleRoomRow {
  id: string;
  room_code: string;
  game_id: CoupleGameId;
  host_user_id: string;
  status: CouplePhase;
  total_rounds: number;
  current_round: number;
  sync_matches_count: number;
  state_json: string;
  last_action_summary: string | null;
  created_at: string;
  completed_at: string | null;
}

interface CouplePlayerRow {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  avatar: string;
  location_label: string;
  score: number;
  rounds_won: number;
  matches_aligned: number;
  connected: number;
  seat: 1 | 2;
  joined_at: string;
}

interface InternalRoundState {
  roundNumber: number;
  gameId: CoupleGameId;
  stage: string;
  actorPlayerId?: string | null;
  categoryTag?: string | null;
  hintUsed?: boolean;
  revealedHintPattern?: string | null;
  wagers?: Record<string, boolean>;
  notes?: Record<string, string>;
  eliminatedIndices?: number[];
  // Simultaneous / Choice games
  prompt?: string;
  optionA?: string;
  optionB?: string;
  options?: string[];
  choices?: Record<string, string | number>;
  // Wavelength
  leftLabel?: string;
  rightLabel?: string;
  secretTarget?: number;
  clueText?: string | null;
  guessPosition?: number | null;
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
  sentences?: Record<string, string>;
  matchVotes?: Record<string, boolean>;
  // Emoji & Sketch & Hangman
  secretPhrase?: string | null;
  clueEmojis?: string[];
  strokes?: SketchStroke[];
  guesses?: Array<{ playerId: string; playerName: string; text: string; correct: boolean }>;
  customClue?: string | null;
  guessedLetters?: string[];
  wrongLetters?: string[];
  maxWrong?: number;
  vowelLifelineUsed?: boolean;
  // Tic Tac Toe / Connect Four
  board?: Array<Array<number | null>> | Array<number | null>;
  winningCells?: Array<[number, number]> | number[];
  moveQueues?: { 1: number[]; 2: number[] } | null;
  lastMove?: { row?: number; col?: number; index?: number; seat?: number } | null;
  // Memory Match
  deck?: string[];
  matchedIndices?: Record<number, string>;
  flippedIndices?: number[];
  awaitingClear?: boolean;
  roundPairCounts?: Record<string, number>;
  pairStreak?: number;
  // Heartbeat Sync
  targetSeconds?: number;
  syncStartedAtMs?: number | null;
  timings?: Record<string, number>;
  // Sentence Chain Story
  storyEntries?: StoryChainEntry[];
  storyGenre?: StoryChainGenre;
  storyTargetTurns?: number;
  storyEnded?: boolean;
  storyCompiled?: string | null;
  storyRuleReminder?: string | null;
  // Arcade games (Crossy Hop & Mini Golf)
  crossyCourse?: CrossyCourseSpec;
  crossyStates?: Record<string, CrossyPlayerState>;
  golfHoleIndex?: number;
  golfStates?: Record<string, GolfPlayerState>;
  // Shared timestamps & outcomes
  roundStartedAtMs?: number | null;
  outcomeTitle?: string;
  outcomeDetail?: string;
  pointsAwarded?: Record<string, number>;
  syncBonusAwarded?: boolean;
}

interface InternalRoomMeta {
  config: CoupleRoomConfig;
  usedIndices: number[];
  readyMap: Record<string, boolean>;
  syncStreak: number;
  maxSyncStreak: number;
  lastReaction: CoupleReactionEvent | null;
  history: CoupleRoundHistoryEntry[];
  round: InternalRoundState | null;
}

const DEFAULT_CONFIG: CoupleRoomConfig = {
  deckTheme: 'mixed',
  turnTimerSec: 0,
  variant: 'tactical',
};

const coupleLocks = new Map<string, Promise<unknown>>();

export async function withCoupleLock<T>(roomCode: string, task: () => Promise<T> | T): Promise<T> {
  const code = roomCode.toUpperCase();
  const prev = coupleLocks.get(code) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  coupleLocks.set(code, next);
  try {
    await prev;
    return await task();
  } finally {
    release();
    if (coupleLocks.get(code) === next) {
      coupleLocks.delete(code);
    }
  }
}

export function isCoupleRoomCode(roomCode: string): boolean {
  const row = db
    .prepare('SELECT id FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.trim().toUpperCase()) as { id: string } | undefined;
  return Boolean(row);
}

function getGameDefinition(gameId: CoupleGameId) {
  return COUPLE_GAMES_CATALOG.find((g) => g.id === gameId) ?? COUPLE_GAMES_CATALOG[0];
}

function normalizeMeta(raw: string): InternalRoomMeta {
  const parsed = JSON.parse(raw) as Partial<InternalRoomMeta>;
  return {
    config: {
      deckTheme: parsed.config?.deckTheme ?? 'mixed',
      turnTimerSec: parsed.config?.turnTimerSec ?? 0,
      variant: parsed.config?.variant ?? 'tactical',
    },
    usedIndices: Array.isArray(parsed.usedIndices) ? parsed.usedIndices : [],
    readyMap: parsed.readyMap ?? {},
    syncStreak: typeof parsed.syncStreak === 'number' ? parsed.syncStreak : 0,
    maxSyncStreak: typeof parsed.maxSyncStreak === 'number' ? parsed.maxSyncStreak : 0,
    lastReaction: parsed.lastReaction ?? null,
    history: Array.isArray(parsed.history) ? parsed.history : [],
    round: parsed.round ?? null,
  };
}

function generateUniqueCoupleCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const inWordBattle = db.prepare('SELECT id FROM game_rooms WHERE room_code = ?').get(code);
    const inCouple = db.prepare('SELECT id FROM couple_rooms WHERE room_code = ?').get(code);
    if (!inWordBattle && !inCouple) return code;
  }
  return generateRoomCode();
}

function pickThemedIndex<T extends { theme?: Exclude<CoupleDeckTheme, 'mixed'> }>(
  pool: T[],
  used: number[],
  theme: CoupleDeckTheme
): number {
  const themedIndices: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    if (theme === 'mixed' || pool[i].theme === theme) {
      themedIndices.push(i);
    }
  }
  const sourcePool = themedIndices.length > 0 ? themedIndices : pool.map((_, i) => i);
  const unused = sourcePool.filter((i) => !used.includes(i));
  const candidates = unused.length > 0 ? unused : sourcePool;
  const chosen = candidates[crypto.randomInt(0, candidates.length)];
  used.push(chosen);
  return chosen;
}

function pickUnusedIndex(poolSize: number, used: number[]): number {
  const available: number[] = [];
  for (let i = 0; i < poolSize; i++) {
    if (!used.includes(i)) available.push(i);
  }
  const source = available.length > 0 ? available : Array.from({ length: poolSize }, (_, i) => i);
  const chosen = source[crypto.randomInt(0, source.length)];
  used.push(chosen);
  return chosen;
}

function buildMaskedPattern(phrase: string, revealIndices: Set<number>): string {
  return Array.from(phrase)
    .map((ch, idx) => {
      if (ch === ' ') return ' ';
      if (ch === '-') return '-';
      return revealIndices.has(idx) ? ch.toUpperCase() : '_';
    })
    .join('');
}

function defaultGenreForTheme(theme: CoupleDeckTheme): StoryChainGenre {
  switch (theme) {
    case 'playful':
      return 'Comedy';
    case 'deep':
      return 'Mystery';
    case 'travel':
      return 'Adventure';
    default:
      return 'Random';
  }
}

function buildRoundForGame(
  gameId: CoupleGameId,
  roundNumber: number,
  players: CouplePlayerRow[],
  usedIndices: number[],
  config: CoupleRoomConfig,
  totalRoundsOverride?: number
): InternalRoundState {
  const actor = players[(roundNumber - 1) % players.length];
  const base: InternalRoundState = {
    roundNumber,
    gameId,
    stage: 'active',
    actorPlayerId: actor?.id ?? null,
    pointsAwarded: {},
    wagers: {},
    notes: {},
    roundStartedAtMs: Date.now(),
  };

  switch (gameId) {
    case 'would_you_rather': {
      const idx = pickThemedIndex(WOULD_YOU_RATHER_PROMPTS, usedIndices, config.deckTheme);
      const item = WOULD_YOU_RATHER_PROMPTS[idx];
      return {
        ...base,
        stage: 'picking',
        actorPlayerId: null,
        categoryTag: item.theme,
        prompt: item.prompt,
        optionA: item.optionA,
        optionB: item.optionB,
        choices: {},
      };
    }
    case 'this_or_that': {
      const idx = pickThemedIndex(THIS_OR_THAT_PROMPTS, usedIndices, config.deckTheme);
      const item = THIS_OR_THAT_PROMPTS[idx];
      return {
        ...base,
        stage: 'picking',
        actorPlayerId: null,
        categoryTag: item.theme,
        prompt: item.prompt,
        optionA: item.optionA,
        optionB: item.optionB,
        choices: {},
      };
    }
    case 'whos_most_likely': {
      const idx = pickThemedIndex(WHOS_MOST_LIKELY_PROMPTS, usedIndices, config.deckTheme);
      const item = WHOS_MOST_LIKELY_PROMPTS[idx];
      return {
        ...base,
        stage: 'picking',
        actorPlayerId: null,
        categoryTag: item.theme,
        prompt: item.prompt,
        choices: {},
      };
    }
    case 'how_well_know_me': {
      const idx = pickThemedIndex(KNOW_ME_PROMPTS, usedIndices, config.deckTheme);
      const item = KNOW_ME_PROMPTS[idx];
      return {
        ...base,
        stage: 'subject_picking',
        categoryTag: item.theme,
        prompt: item.prompt,
        options: [...item.options],
        choices: {},
        eliminatedIndices: [],
      };
    }
    case 'wavelength': {
      const idx = pickUnusedIndex(WAVELENGTH_PROMPTS.length, usedIndices);
      const item = WAVELENGTH_PROMPTS[idx];
      return {
        ...base,
        stage: 'giving_clue',
        leftLabel: item.leftLabel,
        rightLabel: item.rightLabel,
        secretTarget: crypto.randomInt(6, 95),
        clueText: null,
        guessPosition: null,
      };
    }
    case 'truth_or_bluff':
      return {
        ...base,
        stage: 'writing',
        statement: null,
        secretIsTruth: null,
        guessedIsTruth: null,
        interrogationQuestion: null,
        interrogationAnswer: null,
      };
    case 'two_truths_lie':
      return {
        ...base,
        stage: 'writing',
        claims: [],
        secretLieIndex: null,
        guessedLieIndex: null,
        interrogationQuestion: null,
        interrogationAnswer: null,
      };
    case 'finish_sentence': {
      const idx = pickThemedIndex(FINISH_SENTENCE_PROMPTS, usedIndices, config.deckTheme);
      const item = FINISH_SENTENCE_PROMPTS[idx];
      return {
        ...base,
        stage: 'writing',
        actorPlayerId: null,
        categoryTag: item.theme,
        prompt: item.prompt,
        sentences: {},
        matchVotes: {},
      };
    }
    case 'emoji_charades': {
      const idx = pickThemedIndex(EMOJI_CHARADES_PROMPTS, usedIndices, config.deckTheme);
      const item = EMOJI_CHARADES_PROMPTS[idx];
      return {
        ...base,
        stage: 'sending_emojis',
        categoryTag: item.category,
        secretPhrase: item.phrase,
        clueEmojis: [],
        guesses: [],
        hintUsed: false,
        revealedHintPattern: buildMaskedPattern(item.phrase, new Set()),
      };
    }
    case 'sketch_guess': {
      const idx = pickThemedIndex(SKETCH_PROMPTS, usedIndices, config.deckTheme);
      const item = SKETCH_PROMPTS[idx];
      return {
        ...base,
        stage: 'drawing',
        categoryTag: item.category,
        secretPhrase: item.phrase,
        strokes: [],
        guesses: [],
        hintUsed: false,
        revealedHintPattern: buildMaskedPattern(item.phrase, new Set()),
      };
    }
    case 'tic_tac_toe':
      return {
        ...base,
        stage: 'playing',
        board: Array<number | null>(9).fill(null),
        winningCells: [],
        moveQueues: config.variant === 'tactical' ? { 1: [], 2: [] } : null,
        lastMove: null,
      };
    case 'connect_four':
      return {
        ...base,
        stage: 'playing',
        board: Array.from({ length: 6 }, () => Array<number | null>(7).fill(null)),
        winningCells: [],
        lastMove: null,
      };
    case 'memory_match': {
      const pairs = [...MEMORY_SYMBOLS.slice(0, 8), ...MEMORY_SYMBOLS.slice(0, 8)];
      for (let i = pairs.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
      }
      return {
        ...base,
        stage: 'playing',
        deck: pairs,
        matchedIndices: {},
        flippedIndices: [],
        awaitingClear: false,
        roundPairCounts: {},
        pairStreak: 0,
      };
    }
    case 'partner_hangman':
      return {
        ...base,
        stage: 'setting',
        secretPhrase: null,
        customClue: null,
        guessedLetters: [],
        wrongLetters: [],
        maxWrong: 6,
        vowelLifelineUsed: false,
      };
    case 'heartbeat_sync': {
      const target =
        config.variant === 'tactical'
          ? Number((4 + crypto.randomInt(0, 36) * 0.1).toFixed(2))
          : 5.0;
      return {
        ...base,
        stage: 'ready',
        actorPlayerId: null,
        targetSeconds: target,
        syncStartedAtMs: null,
        timings: {},
      };
    }
    case 'sentence_chain': {
      const targetTurns =
        typeof totalRoundsOverride === 'number' && totalRoundsOverride >= 12 && totalRoundsOverride <= 16
          ? totalRoundsOverride
          : 14;
      return {
        ...base,
        stage: 'chaining',
        storyEntries: [],
        storyGenre: defaultGenreForTheme(config.deckTheme),
        storyTargetTurns: targetTurns,
        storyEnded: false,
        storyCompiled: null,
        storyRuleReminder: null,
      };
    }
    case 'crossy_hop': {
      const seed = crypto.randomInt(100000, 999999);
      const crossyCourse = generateCrossyCourse(seed, 24);
      const crossyStates: Record<string, CrossyPlayerState> = {};
      players.forEach((p, idx) => {
        crossyStates[p.id] = {
          x: idx === 0 ? 3 : 5,
          y: 0,
          maxRow: 0,
          coins: 0,
          status: 'alive',
          finishedAtMs: null,
        };
      });
      return {
        ...base,
        stage: 'ready',
        actorPlayerId: null,
        crossyCourse,
        crossyStates,
        syncStartedAtMs: null,
      };
    }
    case 'mini_golf': {
      const golfHoleIndex = (roundNumber - 1) % MINI_GOLF_COURSES.length;
      const hole = MINI_GOLF_COURSES[golfHoleIndex];
      const golfStates: Record<string, GolfPlayerState> = {};
      players.forEach((p, idx) => {
        golfStates[p.id] = {
          x: hole.tee.x + (idx === 0 ? -12 : 12),
          y: hole.tee.y,
          strokes: 0,
          sunk: false,
          lastShotMs: null,
        };
      });
      return {
        ...base,
        stage: 'playing',
        actorPlayerId: null,
        golfHoleIndex,
        golfStates,
      };
    }
  }
}

function redactRoundForViewer(
  roomStatus: CouplePhase,
  round: InternalRoundState | null,
  players: CouplePlayerRow[],
  viewerUserId?: string | null
): CoupleRoundPublicData | null {
  if (!round) return null;
  const viewer = viewerUserId ? players.find((p) => p.user_id === viewerUserId) : undefined;
  const viewerId = viewer?.id ?? null;
  const partner = viewer ? players.find((p) => p.id !== viewer.id) : undefined;
  const isRoundOver = roomStatus === 'round_complete' || roomStatus === 'completed';
  const isActor = Boolean(viewerId && round.actorPlayerId === viewerId);

  const pub: CoupleRoundPublicData = {
    roundNumber: round.roundNumber,
    gameId: round.gameId,
    stage: round.stage,
    actorPlayerId: round.actorPlayerId ?? null,
    categoryTag: round.categoryTag ?? null,
    hintUsed: Boolean(round.hintUsed),
    revealedHintPattern: round.revealedHintPattern ?? null,
    myWager: viewerId ? Boolean(round.wagers?.[viewerId]) : false,
    wagers: isRoundOver ? round.wagers : undefined,
    myNote: viewerId ? (round.notes?.[viewerId] ?? null) : null,
    revealedNotes: isRoundOver ? round.notes : undefined,
    eliminatedIndices: round.eliminatedIndices ?? [],
    prompt: round.prompt,
    optionA: round.optionA,
    optionB: round.optionB,
    options: round.options,
    leftLabel: round.leftLabel,
    rightLabel: round.rightLabel,
    clueText: round.clueText ?? null,
    guessPosition: round.guessPosition ?? null,
    statement: round.statement ?? null,
    claims: round.claims,
    guessedIsTruth: round.guessedIsTruth ?? null,
    guessedLieIndex: round.guessedLieIndex ?? null,
    interrogationQuestion: round.interrogationQuestion ?? null,
    interrogationAnswer: round.interrogationAnswer ?? null,
    clueEmojis: round.clueEmojis,
    strokes: round.strokes,
    guesses: round.guesses,
    customClue: round.customClue ?? null,
    guessedLetters: round.guessedLetters,
    wrongLetters: round.wrongLetters,
    maxWrong: round.maxWrong,
    vowelLifelineUsed: Boolean(round.vowelLifelineUsed),
    board: round.board,
    winningCells: round.winningCells,
    moveQueues: round.moveQueues ?? null,
    lastMove: round.lastMove ?? null,
    flippedIndices: round.flippedIndices,
    awaitingClear: round.awaitingClear,
    pairStreak: round.pairStreak ?? 0,
    targetSeconds: round.targetSeconds,
    syncStartedAtMs: round.syncStartedAtMs ?? null,
    storyEntries: round.storyEntries,
    storyGenre: round.storyGenre,
    storyTurnNumber: round.storyEntries ? round.storyEntries.length + (round.storyEnded ? 0 : 1) : undefined,
    storyTargetTurns: round.storyTargetTurns,
    storyEnded: round.storyEnded,
    storyCompiled: round.storyCompiled ?? null,
    storyRuleReminder: round.storyRuleReminder ?? null,
    storyAiAvailable: round.gameId === 'sentence_chain' ? isStoryAiConfigured() : undefined,
    crossyCourse: round.crossyCourse,
    crossyStates: round.crossyStates,
    golfHoleIndex: round.golfHoleIndex,
    golfStates: round.golfStates,
    roundStartedAtMs: round.roundStartedAtMs ?? null,
    outcomeTitle: round.outcomeTitle,
    outcomeDetail: round.outcomeDetail,
    pointsAwarded: round.pointsAwarded,
    syncBonusAwarded: round.syncBonusAwarded,
  };

  if (round.choices) {
    pub.myLockedChoice = viewerId ? (round.choices[viewerId] ?? null) : null;
    pub.partnerLocked = partner ? round.choices[partner.id] !== undefined : false;
    if (isRoundOver) {
      pub.revealedChoices = round.choices;
    }
  }

  if (round.secretTarget !== undefined) {
    pub.secretTarget = isRoundOver || isActor ? round.secretTarget : null;
  }

  if (round.secretIsTruth !== undefined) {
    pub.secretIsTruth = isRoundOver || isActor ? round.secretIsTruth : null;
  }
  if (round.secretLieIndex !== undefined) {
    pub.secretLieIndex = isRoundOver || isActor ? round.secretLieIndex : null;
  }

  if (round.sentences) {
    pub.mySentence = viewerId ? (round.sentences[viewerId] ?? null) : null;
    pub.partnerLocked = partner ? round.sentences[partner.id] !== undefined : false;
    if (round.stage === 'voting' || isRoundOver) {
      pub.revealedSentences = round.sentences;
    }
  }
  if (round.matchVotes) {
    pub.myMatchVote = viewerId ? (round.matchVotes[viewerId] ?? null) : null;
    pub.partnerVotedMatch = partner ? round.matchVotes[partner.id] !== undefined : false;
  }

  if (round.secretPhrase !== undefined) {
    pub.secretPhrase = isRoundOver || isActor ? round.secretPhrase : null;
    if (round.gameId === 'partner_hangman' && round.secretPhrase) {
      const guessed = new Set((round.guessedLetters ?? []).map((c) => c.toUpperCase()));
      pub.maskedWord = Array.from(round.secretPhrase).map((ch) => {
        if (ch === ' ') return ' ';
        if (ch === '-') return '-';
        if (isRoundOver || guessed.has(ch.toUpperCase())) return ch.toUpperCase();
        return '_';
      });
    }
  }

  if (round.deck) {
    const flippedSet = new Set(round.flippedIndices ?? []);
    const matched = round.matchedIndices ?? {};
    pub.cards = round.deck.map((sym, idx) => {
      const matchedBy = matched[idx] ?? null;
      const isFlipped = flippedSet.has(idx);
      const visible = isRoundOver || Boolean(matchedBy) || isFlipped;
      return {
        id: idx,
        revealed: visible,
        matchedBy,
        symbol: visible ? sym : null,
      };
    });
  }

  if (round.timings) {
    pub.myElapsedSeconds = viewerId ? (round.timings[viewerId] ?? null) : null;
    pub.partnerLocked = partner ? round.timings[partner.id] !== undefined : false;
    if (isRoundOver) {
      pub.revealedTimings = round.timings;
    }
  }

  return pub;
}

function buildMatchSummary(
  room: CoupleRoomRow,
  meta: InternalRoomMeta,
  players: CouplePlayerRow[]
): CoupleMatchSummary | null {
  if (room.status !== 'completed') return null;
  const played = Math.max(1, meta.history.length);
  const alignedRounds = meta.history.filter((h) => h.aligned).length;
  const totalPointsEarned = players.reduce((acc, p) => acc + p.score, 0);
  const compatibilityPct = Math.min(
    100,
    Math.round((alignedRounds / played) * 75 + Math.min(25, meta.maxSyncStreak * 8))
  );
  return {
    compatibilityPct,
    maxSyncStreak: meta.maxSyncStreak,
    totalPointsEarned,
    alignedRounds,
    rounds: meta.history,
    ...(room.game_id === 'sentence_chain' && meta.round
      ? {
          compiledStory:
            meta.round.storyCompiled ??
            (meta.round.storyEntries ? compileStoryEntries(meta.round.storyEntries) : null),
          storyGenre: meta.round.storyGenre ?? null,
          storyEntries: meta.round.storyEntries ?? [],
        }
      : {}),
  };
}

export function getPublicCoupleRoomState(
  roomCode: string,
  viewerUserId?: string | null
): PublicCoupleRoomState | null {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.trim().toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) return null;

  const playerRows = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];

  const meta = normalizeMeta(room.state_json);
  const def = getGameDefinition(room.game_id);

  const players: CouplePlayer[] = playerRows.map((p) => ({
    id: p.id,
    roomId: p.room_id,
    userId: p.user_id,
    displayName: p.display_name,
    avatar: p.avatar,
    locationLabel: p.location_label,
    score: p.score,
    roundsWon: p.rounds_won,
    matchesAligned: p.matches_aligned,
    connected: Boolean(p.connected),
    ready: Boolean(meta.readyMap[p.id]),
    seat: p.seat,
  }));

  return {
    id: room.id,
    roomCode: room.room_code,
    gameId: room.game_id,
    gameTitle: def.title,
    hostUserId: room.host_user_id,
    status: room.status,
    config: meta.config,
    totalRounds: room.total_rounds,
    currentRoundNumber: room.current_round,
    syncMatchesCount: room.sync_matches_count,
    syncStreak: meta.syncStreak,
    maxSyncStreak: meta.maxSyncStreak,
    lastActionSummary: room.last_action_summary,
    lastReaction: meta.lastReaction,
    players,
    roundData: redactRoundForViewer(room.status, meta.round, playerRows, viewerUserId),
    matchSummary: buildMatchSummary(room, meta, playerRows),
    createdAt: room.created_at,
    completedAt: room.completed_at,
  };
}

export function createCoupleRoom(
  profile: PlayerProfile,
  gameIdInput: string,
  totalRoundsInput?: number,
  configInput?: Partial<CoupleRoomConfig>
): PublicCoupleRoomState {
  const def = COUPLE_GAMES_CATALOG.find((g) => g.id === gameIdInput);
  if (!def) {
    throw new Error('Unknown couple game selected.');
  }

  const totalRounds =
    typeof totalRoundsInput === 'number' && def.roundOptions.includes(totalRoundsInput)
      ? totalRoundsInput
      : def.defaultRounds;

  const roomId = crypto.randomUUID();
  const roomCode = generateUniqueCoupleCode();
  const now = new Date().toISOString();
  const playerId = crypto.randomUUID();

  const initialMeta: InternalRoomMeta = {
    config: {
      deckTheme: configInput?.deckTheme ?? DEFAULT_CONFIG.deckTheme,
      turnTimerSec: typeof configInput?.turnTimerSec === 'number' ? configInput.turnTimerSec : 0,
      variant: configInput?.variant ?? DEFAULT_CONFIG.variant,
    },
    usedIndices: [],
    readyMap: {},
    syncStreak: 0,
    maxSyncStreak: 0,
    lastReaction: null,
    history: [],
    round: null,
  };

  db.prepare(
    `INSERT INTO couple_rooms (id, room_code, game_id, host_user_id, status, total_rounds, current_round, sync_matches_count, state_json, last_action_summary, created_at)
     VALUES (?, ?, ?, ?, 'waiting', ?, 0, 0, ?, ?, ?)`
  ).run(
    roomId,
    roomCode,
    def.id,
    profile.userId,
    totalRounds,
    JSON.stringify(initialMeta),
    `${profile.displayName} opened a ${def.title} room`,
    now
  );

  db.prepare(
    `INSERT INTO couple_players (id, room_id, user_id, display_name, avatar, location_label, score, rounds_won, matches_aligned, connected, seat, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1, 1, ?)`
  ).run(playerId, roomId, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, now);

  return getPublicCoupleRoomState(roomCode, profile.userId)!;
}

export function joinCoupleRoom(profile: PlayerProfile, roomCodeRaw: string): PublicCoupleRoomState {
  const roomCode = roomCodeRaw.trim().toUpperCase();
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode) as unknown as CoupleRoomRow | undefined;
  if (!room) {
    throw new Error('Room not found.');
  }

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];

  const existing = players.find((p) => p.user_id === profile.userId);
  if (existing) {
    db.prepare(
      'UPDATE couple_players SET display_name = ?, avatar = ?, location_label = ?, connected = 1 WHERE id = ?'
    ).run(profile.displayName, profile.avatar, profile.locationLabel, existing.id);
    return getPublicCoupleRoomState(roomCode, profile.userId)!;
  }

  if (players.length >= 2) {
    throw new Error('This couple room already has two players.');
  }
  if (room.status === 'completed') {
    throw new Error('This game session has already finished.');
  }

  const seat: 1 | 2 = players.some((p) => p.seat === 1) ? 2 : 1;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO couple_players (id, room_id, user_id, display_name, avatar, location_label, score, rounds_won, matches_aligned, connected, seat, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?)`
  ).run(crypto.randomUUID(), room.id, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, seat, now);

  db.prepare('UPDATE couple_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${profile.displayName} joined from ${profile.locationLabel}`,
    room.id
  );

  return getPublicCoupleRoomState(roomCode, profile.userId)!;
}

export function setCouplePlayerConnection(
  roomCode: string,
  userId: string,
  connected: boolean
): boolean {
  const room = db
    .prepare('SELECT id FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as { id: string } | undefined;
  if (!room) return false;

  db.prepare('UPDATE couple_players SET connected = ? WHERE room_id = ? AND user_id = ?').run(
    connected ? 1 : 0,
    room.id,
    userId
  );
  return true;
}

function saveRoundState(
  room: CoupleRoomRow,
  meta: InternalRoomMeta,
  status: CouplePhase,
  summary: string,
  syncIncrement = 0
): void {
  const now = new Date().toISOString();
  const isDone = status === 'completed';
  const effectiveRoundNumber =
    room.game_id === 'sentence_chain'
      ? Math.max(1, meta.round?.storyEntries?.length ?? room.current_round)
      : (meta.round?.roundNumber ?? room.current_round);
  db.prepare(
    `UPDATE couple_rooms
     SET status = ?, current_round = ?, sync_matches_count = sync_matches_count + ?, state_json = ?, last_action_summary = ?, completed_at = ?
     WHERE id = ?`
  ).run(
    status,
    effectiveRoundNumber,
    syncIncrement,
    JSON.stringify(meta),
    summary,
    isDone ? now : null,
    room.id
  );
}

function awardPlayer(playerId: string, points: number, wonRound = false, aligned = false): void {
  db.prepare(
    `UPDATE couple_players
     SET score = score + ?, rounds_won = rounds_won + ?, matches_aligned = matches_aligned + ?
     WHERE id = ?`
  ).run(points, wonRound ? 1 : 0, aligned ? 1 : 0, playerId);
}

function finalizeRoundOutcome(
  room: CoupleRoomRow,
  meta: InternalRoomMeta,
  summary: string,
  aligned: boolean
): void {
  if (aligned) {
    meta.syncStreak += 1;
    if (meta.syncStreak > meta.maxSyncStreak) {
      meta.maxSyncStreak = meta.syncStreak;
    }
  } else {
    meta.syncStreak = 0;
  }

  if (meta.round) {
    meta.history.push({
      roundNumber: meta.round.roundNumber,
      title: meta.round.outcomeTitle ?? summary,
      detail: meta.round.outcomeDetail ?? '',
      aligned,
      points: meta.round.pointsAwarded ?? {},
    });
  }

  const isFinal = (meta.round?.roundNumber ?? room.current_round) >= room.total_rounds;
  saveRoundState(room, meta, isFinal ? 'completed' : 'round_complete', summary, aligned ? 1 : 0);
}

export function updateCoupleConfig(
  roomCode: string,
  userId: string,
  configPatch: Partial<CoupleRoomConfig>,
  totalRoundsInput?: number
): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');
  if (room.host_user_id !== userId) throw new Error('Only the room host can update settings.');
  if (room.status !== 'waiting') throw new Error('Settings can only change in the lobby.');

  const meta = normalizeMeta(room.state_json);
  const def = getGameDefinition(room.game_id);
  if (configPatch.deckTheme) meta.config.deckTheme = configPatch.deckTheme;
  if (typeof configPatch.turnTimerSec === 'number') meta.config.turnTimerSec = configPatch.turnTimerSec;
  if (configPatch.variant) meta.config.variant = configPatch.variant;

  const totalRounds =
    typeof totalRoundsInput === 'number' && def.roundOptions.includes(totalRoundsInput)
      ? totalRoundsInput
      : room.total_rounds;

  db.prepare('UPDATE couple_rooms SET total_rounds = ?, state_json = ?, last_action_summary = ? WHERE id = ?').run(
    totalRounds,
    JSON.stringify(meta),
    'Room settings updated',
    room.id
  );
}

export function startCoupleMatch(roomCode: string, userId: string): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');
  if (room.host_user_id !== userId) throw new Error('Only the room host can start.');
  if (room.status !== 'waiting') throw new Error('Match already started.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  if (players.length < 2) throw new Error('Wait for your partner to join first.');

  const meta = normalizeMeta(room.state_json);
  meta.round = buildRoundForGame(room.game_id, 1, players, meta.usedIndices, meta.config, room.total_rounds);
  saveRoundState(
    room,
    meta,
    'active',
    room.game_id === 'sentence_chain' ? 'Story opened · Write Sentence #1!' : 'Round 1 started!'
  );
}

export function nextCoupleRound(roomCode: string, userId: string): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');
  if (room.status !== 'round_complete') throw new Error('Finish the current round first.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  const meta = normalizeMeta(room.state_json);
  const nextNum = room.current_round + 1;
  if (nextNum > room.total_rounds) {
    saveRoundState(room, meta, 'completed', 'Match complete!');
    return;
  }

  meta.round = buildRoundForGame(room.game_id, nextNum, players, meta.usedIndices, meta.config);
  saveRoundState(room, meta, 'active', `Round ${nextNum} started!`);
}

export function endCoupleMatch(roomCode: string, userId: string): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  const meta = normalizeMeta(room.state_json);
  saveRoundState(room, meta, 'completed', 'Session ended');
}

export function rematchCoupleGame(roomCode: string, userId: string): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  const prevMeta = normalizeMeta(room.state_json);

  db.prepare(
    'UPDATE couple_players SET score = 0, rounds_won = 0, matches_aligned = 0 WHERE room_id = ?'
  ).run(room.id);

  const meta: InternalRoomMeta = {
    config: prevMeta.config,
    usedIndices: [],
    readyMap: {},
    syncStreak: 0,
    maxSyncStreak: 0,
    lastReaction: null,
    history: [],
    round: buildRoundForGame(room.game_id, 1, players, [], prevMeta.config, room.total_rounds),
  };

  db.prepare(
    `UPDATE couple_rooms
     SET status = 'active', current_round = 1, sync_matches_count = 0, state_json = ?, last_action_summary = ?, completed_at = NULL
     WHERE id = ?`
  ).run(JSON.stringify(meta), 'Rematch started · Round 1!', room.id);
}

export function switchCoupleGame(
  roomCode: string,
  userId: string,
  nextGameId: CoupleGameId,
  totalRoundsInput?: number,
  configPatch?: Partial<CoupleRoomConfig>
): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  const def = COUPLE_GAMES_CATALOG.find((g) => g.id === nextGameId);
  if (!def) throw new Error('Unknown couple game.');

  const prevMeta = normalizeMeta(room.state_json);
  const nextConfig: CoupleRoomConfig = {
    deckTheme: configPatch?.deckTheme ?? prevMeta.config.deckTheme,
    turnTimerSec: typeof configPatch?.turnTimerSec === 'number' ? configPatch.turnTimerSec : prevMeta.config.turnTimerSec,
    variant: configPatch?.variant ?? prevMeta.config.variant,
  };
  const nextRounds =
    typeof totalRoundsInput === 'number' && def.roundOptions.includes(totalRoundsInput)
      ? totalRoundsInput
      : def.defaultRounds;

  db.prepare(
    'UPDATE couple_players SET score = 0, rounds_won = 0, matches_aligned = 0 WHERE room_id = ?'
  ).run(room.id);

  const meta: InternalRoomMeta = {
    config: nextConfig,
    usedIndices: [],
    readyMap: {},
    syncStreak: 0,
    maxSyncStreak: 0,
    lastReaction: null,
    history: [],
    round: buildRoundForGame(def.id, 1, players, [], nextConfig, nextRounds),
  };

  db.prepare(
    `UPDATE couple_rooms
     SET game_id = ?, total_rounds = ?, status = 'active', current_round = 1, sync_matches_count = 0, state_json = ?, last_action_summary = ?, completed_at = NULL
     WHERE id = ?`
  ).run(def.id, nextRounds, JSON.stringify(meta), `Switched to ${def.title} · Round 1!`, room.id);
}

export function sendCoupleReaction(roomCode: string, userId: string, emojiRaw: string): void {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) return;
  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ?')
    .all(room.id) as unknown as CouplePlayerRow[];
  const caller = players.find((p) => p.user_id === userId);
  if (!caller) return;

  const emoji = emojiRaw.trim().slice(0, 8);
  if (!emoji) return;

  const meta = normalizeMeta(room.state_json);
  meta.lastReaction = {
    id: crypto.randomUUID(),
    playerId: caller.id,
    playerName: caller.display_name,
    emoji,
    createdAtMs: Date.now(),
  };

  db.prepare('UPDATE couple_rooms SET state_json = ? WHERE id = ?').run(JSON.stringify(meta), room.id);
}

function checkTicTacToeWinner(board: Array<number | null>): { winnerSeat: number | null; line: number[] } {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return { winnerSeat: board[a], line };
    }
  }
  return { winnerSeat: null, line: [] };
}

function checkConnectFourWinner(board: Array<Array<number | null>>): { winnerSeat: number | null; cells: Array<[number, number]> } {
  const rows = 6;
  const cols = 7;
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seat = board[r][c];
      if (seat === null) continue;
      for (const [dr, dc] of dirs) {
        const cells: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr][nc] !== seat) break;
          cells.push([nr, nc]);
        }
        if (cells.length === 4) {
          return { winnerSeat: seat, cells };
        }
      }
    }
  }
  return { winnerSeat: null, cells: [] };
}

export async function handleCoupleGameAction(
  roomCode: string,
  userId: string,
  action: CoupleActionPayload
): Promise<void> {
  const room = db
    .prepare('SELECT * FROM couple_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as unknown as CoupleRoomRow | undefined;
  if (!room) throw new Error('Room not found.');

  const players = db
    .prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as CouplePlayerRow[];
  const caller = players.find((p) => p.user_id === userId);
  if (!caller) throw new Error('You are not in this room.');

  const meta = normalizeMeta(room.state_json);

  // Ready toggle in waiting room
  if (action.kind === 'toggle_ready') {
    if (room.status !== 'waiting') throw new Error('Already started.');
    meta.readyMap[caller.id] = !meta.readyMap[caller.id];
    saveRoundState(
      room,
      meta,
      'waiting',
      `${caller.display_name} is ${meta.readyMap[caller.id] ? 'ready' : 'not ready'}`
    );
    return;
  }

  // Optional shared note during active or round_complete
  if (action.kind === 'submit_note') {
    if (!meta.round) throw new Error('No round data.');
    const note = action.note.trim().slice(0, 120);
    if (!note) return;
    meta.round.notes = meta.round.notes ?? {};
    meta.round.notes[caller.id] = note;
    saveRoundState(room, meta, room.status, `${caller.display_name} added a note`);
    return;
  }

  if (room.status !== 'active') throw new Error('No active round right now.');
  const opponent = players.find((p) => p.id !== caller.id);
  if (!opponent) throw new Error('Waiting for partner.');
  const round = meta.round;
  if (!round) throw new Error('Round state missing.');

  // Toggle Confidence Double-Down Wager
  if (action.kind === 'toggle_wager') {
    round.wagers = round.wagers ?? {};
    if (round.choices?.[caller.id] !== undefined) {
      throw new Error('Cannot change wager after locking your pick.');
    }
    round.wagers[caller.id] = !round.wagers[caller.id];
    saveRoundState(
      room,
      meta,
      'active',
      `${caller.display_name} ${round.wagers[caller.id] ? 'activated x2 Confidence Wager!' : 'canceled wager'}`
    );
    return;
  }

  switch (room.game_id) {
    case 'would_you_rather':
    case 'this_or_that': {
      if (action.kind !== 'pick_choice') throw new Error('Invalid move.');
      const val = String(action.value);
      if (val !== 'A' && val !== 'B') throw new Error('Select Option A or Option B.');
      round.choices = round.choices ?? {};
      round.wagers = round.wagers ?? {};
      if (round.choices[caller.id] !== undefined) throw new Error('Already locked in.');
      round.choices[caller.id] = val;
      if (action.wager !== undefined) round.wagers[caller.id] = Boolean(action.wager);

      if (round.choices[opponent.id] !== undefined) {
        const matched = round.choices[caller.id] === round.choices[opponent.id];
        const streakBonus = matched && meta.syncStreak >= 1 ? 1 : 0;
        if (matched) {
          const myPts = 2 * (round.wagers[caller.id] ? 2 : 1) + streakBonus;
          const oppPts = 2 * (round.wagers[opponent.id] ? 2 : 1) + streakBonus;
          awardPlayer(caller.id, myPts, false, true);
          awardPlayer(opponent.id, oppPts, false, true);
          round.pointsAwarded = { [caller.id]: myPts, [opponent.id]: oppPts };
          round.outcomeTitle =
            streakBonus > 0
              ? `Streak Match x${meta.syncStreak + 1}! Both picked Option ${val}`
              : `Perfect Match! Both picked Option ${val}`;
          round.outcomeDetail = `${caller.display_name} +${myPts} pts · ${opponent.display_name} +${oppPts} pts`;
          finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
        } else {
          round.pointsAwarded = { [caller.id]: 0, [opponent.id]: 0 };
          round.outcomeTitle = 'Opposite Instincts!';
          round.outcomeDetail = `${caller.display_name} chose ${val}, while ${opponent.display_name} chose ${round.choices[opponent.id]}.`;
          finalizeRoundOutcome(room, meta, 'Choices revealed — opposite picks!', false);
        }
      } else {
        saveRoundState(room, meta, 'active', `${caller.display_name} locked in their pick`);
      }
      return;
    }

    case 'whos_most_likely': {
      if (action.kind !== 'pick_choice') throw new Error('Invalid move.');
      const chosenId = String(action.value);
      if (!players.some((p) => p.id === chosenId)) throw new Error('Select a valid partner.');
      round.choices = round.choices ?? {};
      round.wagers = round.wagers ?? {};
      if (round.choices[caller.id] !== undefined) throw new Error('Already voted.');
      round.choices[caller.id] = chosenId;
      if (action.wager !== undefined) round.wagers[caller.id] = Boolean(action.wager);

      if (round.choices[opponent.id] !== undefined) {
        const matched = round.choices[caller.id] === round.choices[opponent.id];
        const targetName = players.find((p) => p.id === chosenId)?.display_name ?? 'Partner';
        const streakBonus = matched && meta.syncStreak >= 1 ? 1 : 0;
        if (matched) {
          const myPts = 2 * (round.wagers[caller.id] ? 2 : 1) + streakBonus;
          const oppPts = 2 * (round.wagers[opponent.id] ? 2 : 1) + streakBonus;
          awardPlayer(caller.id, myPts, false, true);
          awardPlayer(opponent.id, oppPts, false, true);
          round.pointsAwarded = { [caller.id]: myPts, [opponent.id]: oppPts };
          round.outcomeTitle = `Unanimous Vote for ${targetName}!`;
          round.outcomeDetail = `${caller.display_name} +${myPts} pts · ${opponent.display_name} +${oppPts} pts`;
          finalizeRoundOutcome(room, meta, `Unanimous vote for ${targetName}!`, true);
        } else {
          round.pointsAwarded = { [caller.id]: 0, [opponent.id]: 0 };
          round.outcomeTitle = 'Split Vote!';
          round.outcomeDetail = 'You each picked a different person—time to debate!';
          finalizeRoundOutcome(room, meta, 'Split vote revealed!', false);
        }
      } else {
        saveRoundState(room, meta, 'active', `${caller.display_name} cast their secret vote`);
      }
      return;
    }

    case 'how_well_know_me': {
      const subjectId = round.actorPlayerId!;
      if (action.kind === 'use_fifty_fifty') {
        if (round.stage !== 'guesser_picking' || caller.id === subjectId) {
          throw new Error('Only the Guesser can use 50/50 while guessing.');
        }
        if ((round.eliminatedIndices?.length ?? 0) > 0) {
          throw new Error('50/50 already used this round.');
        }
        const subjectPick = Number(round.choices?.[subjectId]);
        const wrongIndices = [0, 1, 2, 3].filter((i) => i !== subjectPick);
        const firstIdx = crypto.randomInt(0, wrongIndices.length);
        const first = wrongIndices.splice(firstIdx, 1)[0];
        const second = wrongIndices[crypto.randomInt(0, wrongIndices.length)];
        round.eliminatedIndices = [first, second];
        round.hintUsed = true;
        saveRoundState(room, meta, 'active', `${caller.display_name} used 50/50 Lifeline!`);
        return;
      }

      if (action.kind !== 'pick_choice') throw new Error('Invalid move.');
      const idx = Number(action.value);
      if (idx < 0 || idx > 3) throw new Error('Pick one of the four options.');
      if (round.eliminatedIndices?.includes(idx)) throw new Error('That option was eliminated by 50/50.');
      round.choices = round.choices ?? {};
      round.wagers = round.wagers ?? {};

      if (round.stage === 'subject_picking') {
        if (caller.id !== subjectId) throw new Error('Wait for the Spotlight partner to lock their answer.');
        round.choices[caller.id] = idx;
        round.stage = 'guesser_picking';
        saveRoundState(room, meta, 'active', `${caller.display_name} locked their truth · Partner guessing`);
        return;
      }

      if (round.stage === 'guesser_picking') {
        if (caller.id === subjectId) throw new Error('Wait for your partner to guess.');
        round.choices[caller.id] = idx;
        if (action.wager !== undefined) round.wagers[caller.id] = Boolean(action.wager);
        const subjectChoice = Number(round.choices[subjectId]);
        const matched = idx === subjectChoice;
        const subjectPlayer = players.find((p) => p.id === subjectId)!;
        if (matched) {
          const base = round.hintUsed ? 2 : 3;
          const pts = base * (round.wagers[caller.id] ? 2 : 1);
          awardPlayer(caller.id, pts, true, true);
          awardPlayer(subjectPlayer.id, 1, false, true);
          round.pointsAwarded = { [caller.id]: pts, [subjectPlayer.id]: 1 };
          round.outcomeTitle = `Nailed It! +${pts} pts to ${caller.display_name}`;
          round.outcomeDetail = `Matched ${subjectPlayer.display_name}'s exact pick.`;
          finalizeRoundOutcome(room, meta, `${caller.display_name} read ${subjectPlayer.display_name}'s mind!`, true);
        } else {
          round.pointsAwarded = { [caller.id]: 0, [subjectPlayer.id]: 0 };
          round.outcomeTitle = 'Close Miss!';
          round.outcomeDetail = `${subjectPlayer.display_name}'s true pick was "${round.options?.[subjectChoice]}".`;
          finalizeRoundOutcome(room, meta, 'Answer revealed!', false);
        }
        return;
      }
      throw new Error('Round already finished.');
    }

    case 'wavelength': {
      const clueGiverId = round.actorPlayerId!;
      if (round.stage === 'giving_clue') {
        if (action.kind !== 'submit_clue') throw new Error('Submit a clue first.');
        if (caller.id !== clueGiverId) throw new Error('Only the Clue Giver submits the clue.');
        const clue = action.clue.trim().slice(0, 60);
        if (clue.length < 1) throw new Error('Enter a short clue.');
        round.clueText = clue;
        round.stage = 'guessing';
        saveRoundState(room, meta, 'active', `${caller.display_name} sent clue: "${clue}"`);
        return;
      }
      if (round.stage === 'guessing') {
        if (action.kind !== 'submit_dial') throw new Error('Aim the dial.');
        if (caller.id === clueGiverId) throw new Error('Wait for your partner to place the dial.');
        const pos = Math.max(0, Math.min(100, Math.round(action.position)));
        round.guessPosition = pos;
        const diff = Math.abs(pos - (round.secretTarget ?? 50));
        const pts = diff <= 5 ? 4 : diff <= 15 ? 2 : diff <= 25 ? 1 : 0;
        if (pts > 0) {
          awardPlayer(caller.id, pts, pts >= 2, pts >= 2);
          awardPlayer(clueGiverId, pts, false, pts >= 2);
          round.pointsAwarded = { [caller.id]: pts, [clueGiverId]: pts };
        } else {
          round.pointsAwarded = { [caller.id]: 0, [clueGiverId]: 0 };
        }
        round.outcomeTitle =
          diff <= 5 ? `Bullseye! (${diff} away · +4 pts each)` : pts > 0 ? `On the Wavelength! (+${pts} pts each)` : `Missed by ${diff} points`;
        round.outcomeDetail = `Target was ${round.secretTarget} and dial landed on ${pos}.`;
        finalizeRoundOutcome(room, meta, round.outcomeTitle, pts >= 2);
        return;
      }
      throw new Error('Invalid Wavelength stage.');
    }

    case 'truth_or_bluff': {
      const writerId = round.actorPlayerId!;
      if (action.kind === 'ask_interrogation') {
        if (round.stage !== 'guessing' || caller.id === writerId) throw new Error('Cannot ask right now.');
        if (round.interrogationQuestion) throw new Error('Already asked an interrogation question.');
        const q = action.question.trim().slice(0, 120);
        if (q.length < 2) throw new Error('Write a short follow-up question.');
        round.interrogationQuestion = q;
        saveRoundState(room, meta, 'active', `${caller.display_name} asked: "${q}"`);
        return;
      }
      if (action.kind === 'answer_interrogation') {
        if (round.stage !== 'guessing' || caller.id !== writerId) throw new Error('Only the writer answers.');
        const ans = action.answer.trim().slice(0, 140);
        if (ans.length < 1) throw new Error('Write a short reply.');
        round.interrogationAnswer = ans;
        saveRoundState(room, meta, 'active', `${caller.display_name} answered the interrogation`);
        return;
      }
      if (round.stage === 'writing') {
        if (action.kind !== 'submit_truth_bluff') throw new Error('Submit a statement.');
        if (caller.id !== writerId) throw new Error('Wait for your partner to write their statement.');
        const stmt = action.statement.trim().slice(0, 180);
        if (stmt.length < 4) throw new Error('Write at least a few words.');
        round.statement = stmt;
        round.secretIsTruth = Boolean(action.isTruth);
        round.stage = 'guessing';
        saveRoundState(room, meta, 'active', `${caller.display_name} shared a statement — Truth or Bluff?`);
        return;
      }
      if (round.stage === 'guessing') {
        if (action.kind !== 'guess_truth_bluff') throw new Error('Pick Truth or Bluff.');
        if (caller.id === writerId) throw new Error('Wait for your partner to guess.');
        round.guessedIsTruth = Boolean(action.isTruth);
        const caught = round.guessedIsTruth === round.secretIsTruth;
        const writer = players.find((p) => p.id === writerId)!;
        if (caught) {
          awardPlayer(caller.id, 3, true, true);
          round.pointsAwarded = { [caller.id]: 3, [writer.id]: 0 };
          round.outcomeTitle = `${caller.display_name} Saw Right Through It! (+3 pts)`;
          round.outcomeDetail = `It really was a ${round.secretIsTruth ? 'TRUTH' : 'BLUFF'}.`;
        } else {
          awardPlayer(writer.id, 2, true, false);
          round.pointsAwarded = { [caller.id]: 0, [writer.id]: 2 };
          round.outcomeTitle = `${writer.display_name} Pulled Off the Bluff! (+2 pts)`;
          round.outcomeDetail = `Surprise — it was actually a ${round.secretIsTruth ? 'TRUTH' : 'BLUFF'}.`;
        }
        finalizeRoundOutcome(room, meta, round.outcomeTitle, caught);
        return;
      }
      throw new Error('Round already finished.');
    }

    case 'two_truths_lie': {
      const writerId = round.actorPlayerId!;
      if (action.kind === 'ask_interrogation') {
        if (round.stage !== 'guessing' || caller.id === writerId) throw new Error('Cannot ask right now.');
        if (round.interrogationQuestion) throw new Error('Already asked a follow-up.');
        const q = action.question.trim().slice(0, 120);
        if (q.length < 2) throw new Error('Write a short question.');
        round.interrogationQuestion = q;
        saveRoundState(room, meta, 'active', `${caller.display_name} asked: "${q}"`);
        return;
      }
      if (action.kind === 'answer_interrogation') {
        if (round.stage !== 'guessing' || caller.id !== writerId) throw new Error('Only the writer answers.');
        const ans = action.answer.trim().slice(0, 140);
        if (ans.length < 1) throw new Error('Write a reply.');
        round.interrogationAnswer = ans;
        saveRoundState(room, meta, 'active', `${caller.display_name} replied to the follow-up`);
        return;
      }
      if (round.stage === 'writing') {
        if (action.kind !== 'submit_two_truths') throw new Error('Submit three claims.');
        if (caller.id !== writerId) throw new Error('Wait for your partner to write three claims.');
        const claims = action.claims.map((c) => c.trim().slice(0, 140));
        if (claims.some((c) => c.length < 3)) throw new Error('Fill in all three claims.');
        if (action.lieIndex < 0 || action.lieIndex > 2) throw new Error('Mark which claim is the lie.');
        round.claims = claims;
        round.secretLieIndex = action.lieIndex;
        round.stage = 'guessing';
        saveRoundState(room, meta, 'active', `${caller.display_name} posted 2 Truths & 1 Lie`);
        return;
      }
      if (round.stage === 'guessing') {
        if (action.kind !== 'guess_lie') throw new Error('Pick which statement is the lie.');
        if (caller.id === writerId) throw new Error('Wait for your partner to spot the lie.');
        if (action.lieIndex < 0 || action.lieIndex > 2) throw new Error('Invalid selection.');
        round.guessedLieIndex = action.lieIndex;
        const caught = action.lieIndex === round.secretLieIndex;
        const writer = players.find((p) => p.id === writerId)!;
        if (caught) {
          awardPlayer(caller.id, 3, true, true);
          round.pointsAwarded = { [caller.id]: 3, [writer.id]: 0 };
          round.outcomeTitle = `${caller.display_name} Spotted the Lie! (+3 pts)`;
        } else {
          awardPlayer(writer.id, 2, true, false);
          round.pointsAwarded = { [caller.id]: 0, [writer.id]: 2 };
          round.outcomeTitle = `${writer.display_name} Disguised the Lie! (+2 pts)`;
        }
        round.outcomeDetail = `The lie was #${(round.secretLieIndex ?? 0) + 1}: "${round.claims?.[round.secretLieIndex ?? 0]}"`;
        finalizeRoundOutcome(room, meta, round.outcomeTitle, caught);
        return;
      }
      throw new Error('Round already finished.');
    }

    case 'finish_sentence': {
      if (round.stage === 'writing') {
        if (action.kind !== 'submit_sentence') throw new Error('Write your ending.');
        const text = action.text.trim().slice(0, 140);
        if (text.length < 2) throw new Error('Enter at least a short ending.');
        round.sentences = round.sentences ?? {};
        if (round.sentences[caller.id] !== undefined) throw new Error('Already submitted.');
        round.sentences[caller.id] = text;

        if (round.sentences[opponent.id] !== undefined) {
          round.stage = 'voting';
          saveRoundState(room, meta, 'active', 'Both answers revealed — did your minds sync?');
        } else {
          saveRoundState(room, meta, 'active', `${caller.display_name} finished their sentence`);
        }
        return;
      }
      if (round.stage === 'voting') {
        if (action.kind !== 'vote_sentence_match') throw new Error('Vote whether you matched.');
        round.matchVotes = round.matchVotes ?? {};
        if (round.matchVotes[caller.id] !== undefined) throw new Error('Already voted.');
        round.matchVotes[caller.id] = Boolean(action.matched);

        if (round.matchVotes[opponent.id] !== undefined) {
          const bothYes = Boolean(round.matchVotes[caller.id] && round.matchVotes[opponent.id]);
          const oneYes = Boolean(round.matchVotes[caller.id] || round.matchVotes[opponent.id]);
          const streakBonus = bothYes && meta.syncStreak >= 1 ? 1 : 0;
          const pts = (bothYes ? 2 : oneYes ? 1 : 0) + streakBonus;
          if (pts > 0) {
            awardPlayer(caller.id, pts, false, bothYes);
            awardPlayer(opponent.id, pts, false, bothYes);
          }
          round.pointsAwarded = { [caller.id]: pts, [opponent.id]: pts };
          round.outcomeTitle = bothYes
            ? `Minds Synced! (+${pts} pts each)`
            : oneYes
              ? 'Partial Sync! (+1 pt each)'
              : 'Totally Different Angles!';
          round.outcomeDetail = 'Compare your endings side by side.';
          finalizeRoundOutcome(room, meta, round.outcomeTitle, bothYes);
        } else {
          saveRoundState(room, meta, 'active', `${caller.display_name} cast their sync vote`);
        }
        return;
      }
      throw new Error('Round finished.');
    }

    case 'emoji_charades': {
      const clueGiverId = round.actorPlayerId!;
      if (action.kind === 'send_emojis') {
        if (caller.id !== clueGiverId) throw new Error('Only the Clue Giver sends emojis.');
        const emojis = action.emojis.map((e) => e.trim()).filter(Boolean).slice(0, 12);
        if (emojis.length === 0) throw new Error('Pick at least one emoji clue.');
        round.clueEmojis = emojis;
        round.stage = 'guessing';
        saveRoundState(room, meta, 'active', `${caller.display_name} sent an emoji puzzle!`);
        return;
      }
      if (action.kind === 'reveal_phrase_hint') {
        if (caller.id === clueGiverId) throw new Error('Only the Guesser can request a letter hint.');
        if (round.hintUsed) throw new Error('Letter hint already revealed.');
        const phrase = round.secretPhrase ?? '';
        const letterIndices = Array.from(phrase)
          .map((ch, idx) => (/[a-zA-Z]/.test(ch) ? idx : -1))
          .filter((idx) => idx !== -1);
        const pickIdx = letterIndices[0] ?? 0;
        const secondIdx = letterIndices.length > 4 ? letterIndices[Math.floor(letterIndices.length / 2)] : -1;
        const revealSet = new Set<number>([pickIdx]);
        if (secondIdx >= 0) revealSet.add(secondIdx);
        round.hintUsed = true;
        round.revealedHintPattern = buildMaskedPattern(phrase, revealSet);
        saveRoundState(room, meta, 'active', `${caller.display_name} revealed a letter hint!`);
        return;
      }
      if (action.kind === 'submit_phrase_guess') {
        if (caller.id === clueGiverId) throw new Error('Wait for your partner to decode the emojis.');
        if ((round.clueEmojis?.length ?? 0) === 0) throw new Error('Wait for the emoji clue first.');
        const guess = action.guess.trim().slice(0, 80);
        if (!guess) throw new Error('Enter a guess.');
        const correct = normalizeAnswer(guess) === normalizeAnswer(round.secretPhrase ?? '');
        round.guesses = round.guesses ?? [];
        round.guesses.push({ playerId: caller.id, playerName: caller.display_name, text: guess, correct });

        if (correct) {
          const pts = round.hintUsed ? 2 : 3;
          awardPlayer(caller.id, pts, true, true);
          awardPlayer(clueGiverId, 2, false, true);
          round.pointsAwarded = { [caller.id]: pts, [clueGiverId]: 2 };
          round.outcomeTitle = `Decoded "${round.secretPhrase}"!`;
          round.outcomeDetail = `${caller.display_name} +${pts} pts · Clue Giver +2 pts`;
          finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
        } else if (round.guesses.length >= 4) {
          round.pointsAwarded = { [caller.id]: 0, [clueGiverId]: 0 };
          round.outcomeTitle = 'Out of Attempts!';
          round.outcomeDetail = `The secret phrase was "${round.secretPhrase}".`;
          finalizeRoundOutcome(room, meta, round.outcomeDetail, false);
        } else {
          saveRoundState(room, meta, 'active', `${caller.display_name} guessed "${guess}" (Incorrect)`);
        }
        return;
      }
      throw new Error('Invalid Emoji Charades action.');
    }

    case 'sketch_guess': {
      const drawerId = round.actorPlayerId!;
      if (action.kind === 'draw_stroke') {
        if (caller.id !== drawerId) throw new Error('Only the Drawer can sketch right now.');
        round.strokes = round.strokes ?? [];
        if (round.strokes.length >= 160) round.strokes.shift();
        round.strokes.push({
          color: String(action.stroke.color).slice(0, 20),
          size: Math.max(2, Math.min(20, Number(action.stroke.size) || 4)),
          points: (action.stroke.points ?? []).slice(0, 120).map((pt) => ({
            x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
            y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
          })),
        });
        saveRoundState(room, meta, 'active', `${caller.display_name} is sketching...`);
        return;
      }
      if (action.kind === 'undo_stroke') {
        if (caller.id !== drawerId) throw new Error('Only the Drawer can undo.');
        round.strokes = round.strokes ?? [];
        round.strokes.pop();
        saveRoundState(room, meta, 'active', `${caller.display_name} undid last stroke`);
        return;
      }
      if (action.kind === 'clear_canvas') {
        if (caller.id !== drawerId) throw new Error('Only the Drawer can clear the canvas.');
        round.strokes = [];
        saveRoundState(room, meta, 'active', `${caller.display_name} cleared the canvas`);
        return;
      }
      if (action.kind === 'reveal_phrase_hint') {
        if (caller.id === drawerId) throw new Error('Only the Guesser can request a letter hint.');
        if (round.hintUsed) throw new Error('Letter hint already used.');
        const phrase = round.secretPhrase ?? '';
        const letterIndices = Array.from(phrase)
          .map((ch, idx) => (/[a-zA-Z]/.test(ch) ? idx : -1))
          .filter((idx) => idx !== -1);
        const revealSet = new Set<number>();
        if (letterIndices.length > 0) revealSet.add(letterIndices[0]);
        if (letterIndices.length > 4) revealSet.add(letterIndices[Math.floor(letterIndices.length / 2)]);
        round.hintUsed = true;
        round.revealedHintPattern = buildMaskedPattern(phrase, revealSet);
        saveRoundState(room, meta, 'active', `${caller.display_name} unlocked a letter hint`);
        return;
      }
      if (action.kind === 'submit_phrase_guess') {
        if (caller.id === drawerId) throw new Error('Drawer cannot submit guesses.');
        const guess = action.guess.trim().slice(0, 80);
        if (!guess) throw new Error('Type a guess first.');
        const correct = normalizeAnswer(guess) === normalizeAnswer(round.secretPhrase ?? '');
        round.guesses = round.guesses ?? [];
        round.guesses.push({ playerId: caller.id, playerName: caller.display_name, text: guess, correct });

        if (correct) {
          const speedBonus = !round.hintUsed && round.guesses.length <= 2 ? 1 : 0;
          const pts = (round.hintUsed ? 2 : 3) + speedBonus;
          awardPlayer(caller.id, pts, true, true);
          awardPlayer(drawerId, 2, false, true);
          round.pointsAwarded = { [caller.id]: pts, [drawerId]: 2 };
          round.outcomeTitle = `Guessed "${round.secretPhrase}"!${speedBonus > 0 ? ' (Speed Bonus!)' : ''}`;
          round.outcomeDetail = `${caller.display_name} +${pts} pts · Artist +2 pts`;
          finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
        } else if (round.guesses.length >= 6) {
          round.pointsAwarded = { [caller.id]: 0, [drawerId]: 0 };
          round.outcomeTitle = 'Round Ended';
          round.outcomeDetail = `The sketch prompt was "${round.secretPhrase}".`;
          finalizeRoundOutcome(room, meta, round.outcomeDetail, false);
        } else {
          saveRoundState(room, meta, 'active', `${caller.display_name} guessed "${guess}"`);
        }
        return;
      }
      throw new Error('Invalid Sketch action.');
    }

    case 'tic_tac_toe': {
      if (action.kind !== 'place_mark') throw new Error('Tap an open square.');
      if (caller.id !== round.actorPlayerId) throw new Error('Wait for your partner to move.');
      const board = round.board as Array<number | null>;
      const idx = action.index;
      if (idx < 0 || idx > 8 || board[idx] !== null) throw new Error('Square is already taken.');

      // Infinite Shift variant: max 3 marks per player — oldest mark is removed automatically when placing 4th!
      if (round.moveQueues) {
        const seatKey = caller.seat;
        const queue = round.moveQueues[seatKey];
        if (queue.length >= 3) {
          const oldest = queue.shift()!;
          board[oldest] = null;
        }
        queue.push(idx);
      }

      board[idx] = caller.seat;
      round.lastMove = { index: idx, seat: caller.seat };

      const { winnerSeat, line } = checkTicTacToeWinner(board);
      if (winnerSeat !== null) {
        round.winningCells = line;
        awardPlayer(caller.id, 3, true, false);
        round.pointsAwarded = { [caller.id]: 3, [opponent.id]: 0 };
        round.outcomeTitle = `${caller.display_name} Wins the Board! (+3 pts)`;
        round.outcomeDetail = `Three in a row with ${caller.seat === 1 ? 'X' : 'O'}.`;
        finalizeRoundOutcome(room, meta, round.outcomeTitle, false);
        return;
      }
      if (!round.moveQueues && board.every((cell) => cell !== null)) {
        awardPlayer(caller.id, 1, false, true);
        awardPlayer(opponent.id, 1, false, true);
        round.pointsAwarded = { [caller.id]: 1, [opponent.id]: 1 };
        round.outcomeTitle = 'Draw Board (+1 pt each)';
        round.outcomeDetail = 'Every square filled with no three-in-a-row.';
        finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
        return;
      }
      round.actorPlayerId = opponent.id;
      saveRoundState(
        room,
        meta,
        'active',
        `${caller.display_name} placed ${caller.seat === 1 ? 'X' : 'O'} · ${opponent.display_name}'s turn`
      );
      return;
    }

    case 'connect_four': {
      if (action.kind !== 'drop_disc') throw new Error('Pick a column.');
      if (caller.id !== round.actorPlayerId) throw new Error('Wait for your partner to drop a disc.');
      const col = action.col;
      const board = round.board as Array<Array<number | null>>;
      if (col < 0 || col > 6) throw new Error('Invalid column.');

      let placedRow = -1;
      for (let r = 5; r >= 0; r--) {
        if (board[r][col] === null) {
          placedRow = r;
          break;
        }
      }
      if (placedRow === -1) throw new Error('That column is full.');
      board[placedRow][col] = caller.seat;
      round.lastMove = { row: placedRow, col, seat: caller.seat };

      const { winnerSeat, cells } = checkConnectFourWinner(board);
      if (winnerSeat !== null) {
        round.winningCells = cells;
        awardPlayer(caller.id, 4, true, false);
        round.pointsAwarded = { [caller.id]: 4, [opponent.id]: 0 };
        round.outcomeTitle = `${caller.display_name} Connects Four! (+4 pts)`;
        round.outcomeDetail = 'Four discs aligned cleanly on the 3D frame.';
        finalizeRoundOutcome(room, meta, round.outcomeTitle, false);
        return;
      }

      if (board[0].every((cell) => cell !== null)) {
        awardPlayer(caller.id, 1, false, true);
        awardPlayer(opponent.id, 1, false, true);
        round.pointsAwarded = { [caller.id]: 1, [opponent.id]: 1 };
        round.outcomeTitle = 'Gridlock Draw (+1 pt each)';
        round.outcomeDetail = 'All 42 slots filled!';
        finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
        return;
      }

      round.actorPlayerId = opponent.id;
      saveRoundState(
        room,
        meta,
        'active',
        `${caller.display_name} dropped in Column ${col + 1} · ${opponent.display_name}'s turn`
      );
      return;
    }

    case 'memory_match': {
      const deck = round.deck ?? [];
      round.matchedIndices = round.matchedIndices ?? {};
      round.flippedIndices = round.flippedIndices ?? [];
      round.roundPairCounts = round.roundPairCounts ?? {};

      if (action.kind === 'clear_memory_mismatch') {
        if (!round.awaitingClear) return;
        round.flippedIndices = [];
        round.awaitingClear = false;
        saveRoundState(room, meta, 'active', `${players.find((p) => p.id === round.actorPlayerId)?.display_name}'s turn`);
        return;
      }

      if (action.kind !== 'flip_card') throw new Error('Tap a face-down card.');
      if (caller.id !== round.actorPlayerId) throw new Error('Wait for your turn.');

      if (round.awaitingClear) {
        round.flippedIndices = [];
        round.awaitingClear = false;
      }

      const idx = action.index;
      if (idx < 0 || idx >= deck.length) throw new Error('Invalid card.');
      if (round.matchedIndices[idx] || round.flippedIndices.includes(idx)) {
        throw new Error('Pick a hidden card.');
      }

      round.flippedIndices.push(idx);
      round.lastMove = { index: idx, seat: caller.seat };
      if (round.flippedIndices.length === 1) {
        saveRoundState(room, meta, 'active', `${caller.display_name} flipped a card`);
        return;
      }

      const [firstIdx, secondIdx] = round.flippedIndices;
      if (deck[firstIdx] === deck[secondIdx]) {
        round.matchedIndices[firstIdx] = caller.id;
        round.matchedIndices[secondIdx] = caller.id;
        round.flippedIndices = [];
        round.roundPairCounts[caller.id] = (round.roundPairCounts[caller.id] ?? 0) + 1;

        const prevStreak = round.pairStreak ?? 0;
        const nextStreak = prevStreak + 1;
        round.pairStreak = nextStreak;
        const pairPts = meta.config.variant === 'tactical' ? Math.min(3, nextStreak) : 1;
        awardPlayer(caller.id, pairPts, false, false);

        const matchedTotal = Object.keys(round.matchedIndices).length;
        if (matchedTotal >= deck.length) {
          const myPairs = round.roundPairCounts[caller.id] ?? 0;
          const oppPairs = round.roundPairCounts[opponent.id] ?? 0;
          if (myPairs > oppPairs) {
            awardPlayer(caller.id, 2, true, false);
            round.pointsAwarded = { [caller.id]: pairPts + 2, [opponent.id]: 0 };
            round.outcomeTitle = `${caller.display_name} Wins the Memory Board!`;
          } else if (oppPairs > myPairs) {
            awardPlayer(opponent.id, 2, true, false);
            round.pointsAwarded = { [caller.id]: pairPts, [opponent.id]: 2 };
            round.outcomeTitle = `${opponent.display_name} Wins the Memory Board!`;
          } else {
            awardPlayer(caller.id, 1, false, true);
            awardPlayer(opponent.id, 1, false, true);
            round.pointsAwarded = { [caller.id]: pairPts + 1, [opponent.id]: 1 };
            round.outcomeTitle = '4–4 Pair Tie! (+1 Sync Bonus)';
          }
          round.outcomeDetail = `${caller.display_name}: ${myPairs} pairs · ${opponent.display_name}: ${oppPairs} pairs`;
          finalizeRoundOutcome(room, meta, round.outcomeTitle, myPairs === oppPairs);
        } else {
          saveRoundState(
            room,
            meta,
            'active',
            `${caller.display_name} matched ${deck[firstIdx]} (+${pairPts} pt${pairPts > 1 ? 's' : ''}${nextStreak > 1 ? ` · ${nextStreak}x Combo!` : ''})`
          );
        }
        return;
      }

      round.pairStreak = 0;
      round.awaitingClear = true;
      round.actorPlayerId = opponent.id;
      saveRoundState(room, meta, 'active', `No match — ${opponent.display_name}'s turn`);
      return;
    }

    case 'partner_hangman': {
      const setterId = round.actorPlayerId!;
      if (round.stage === 'setting') {
        if (action.kind !== 'set_hangman_word') throw new Error('Set a secret word first.');
        if (caller.id !== setterId) throw new Error('Wait for your partner to set the word.');
        const cleanWord = action.word.replace(/[^a-zA-Z\s-]/g, '').replace(/\s+/g, ' ').trim();
        if (cleanWord.length < 2 || cleanWord.length > 26) {
          throw new Error('Secret word must be 2–26 letters.');
        }
        round.secretPhrase = cleanWord.toUpperCase();
        round.customClue = action.clue.trim().slice(0, 100) || 'No clue provided — pure deduction!';
        round.stage = 'guessing';
        saveRoundState(room, meta, 'active', `${caller.display_name} locked a secret word!`);
        return;
      }
      if (round.stage === 'guessing') {
        if (caller.id === setterId) throw new Error('Wait for your partner to guess letters.');
        const secret = round.secretPhrase ?? '';
        round.guessedLetters = round.guessedLetters ?? [];
        round.wrongLetters = round.wrongLetters ?? [];
        const setter = players.find((p) => p.id === setterId)!;

        if (action.kind === 'use_vowel_lifeline') {
          if (round.vowelLifelineUsed) throw new Error('Vowel lifeline already used.');
          const vowels = ['A', 'E', 'I', 'O', 'U'].filter(
            (v) => secret.includes(v) && !round.guessedLetters!.includes(v)
          );
          if (vowels.length === 0) throw new Error('No unrevealed vowels left in the word.');
          const revealedVowel = vowels[0];
          round.guessedLetters.push(revealedVowel);
          round.vowelLifelineUsed = true;
          const solved = Array.from(secret).every(
            (ch) => ch === ' ' || ch === '-' || round.guessedLetters!.includes(ch)
          );
          if (solved) {
            awardPlayer(caller.id, 2, true, true);
            round.pointsAwarded = { [caller.id]: 2, [setter.id]: 0 };
            round.outcomeTitle = `${caller.display_name} Solved "${secret}"! (+2 pts)`;
            round.outcomeDetail = `Solved with Vowel Lifeline.`;
            finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
          } else {
            saveRoundState(room, meta, 'active', `Vowel Lifeline revealed "${revealedVowel}"!`);
          }
          return;
        }

        if (action.kind !== 'guess_letter') throw new Error('Pick a letter.');
        const letter = action.letter.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
        if (!letter) throw new Error('Pick an A–Z letter.');
        if (round.guessedLetters.includes(letter)) throw new Error('Letter already tried.');

        round.guessedLetters.push(letter);

        if (!secret.includes(letter)) {
          round.wrongLetters.push(letter);
          if (round.wrongLetters.length >= (round.maxWrong ?? 6)) {
            awardPlayer(setter.id, 2, true, false);
            round.pointsAwarded = { [caller.id]: 0, [setter.id]: 2 };
            round.outcomeTitle = `${setter.display_name} Stumped You! (+2 pts)`;
            round.outcomeDetail = `The secret word was "${secret}".`;
            finalizeRoundOutcome(room, meta, round.outcomeDetail, false);
            return;
          }
          saveRoundState(room, meta, 'active', `${letter} is not in the word`);
          return;
        }

        const solved = Array.from(secret).every(
          (ch) => ch === ' ' || ch === '-' || round.guessedLetters!.includes(ch)
        );
        if (solved) {
          const pts = round.vowelLifelineUsed ? 2 : 3;
          awardPlayer(caller.id, pts, true, true);
          round.pointsAwarded = { [caller.id]: pts, [setter.id]: 0 };
          round.outcomeTitle = `${caller.display_name} Solved "${secret}"! (+${pts} pts)`;
          round.outcomeDetail = `Solved with ${round.wrongLetters.length} of ${round.maxWrong ?? 6} misses.`;
          finalizeRoundOutcome(room, meta, round.outcomeTitle, true);
          return;
        }
        saveRoundState(room, meta, 'active', `${letter} revealed!`);
        return;
      }
      throw new Error('Round already finished.');
    }

    case 'heartbeat_sync': {
      if (action.kind === 'start_heartbeat_clock') {
        if (round.stage !== 'ready') throw new Error('Timer already started.');
        round.stage = 'running';
        round.syncStartedAtMs = Date.now();
        saveRoundState(room, meta, 'active', `Clock running — lock blindly near ${(round.targetSeconds ?? 5).toFixed(2)}s!`);
        return;
      }
      if (action.kind === 'lock_heartbeat') {
        if (round.stage !== 'running' || !round.syncStartedAtMs) {
          throw new Error('Start the clock first.');
        }
        round.timings = round.timings ?? {};
        if (round.timings[caller.id] !== undefined) throw new Error('Already locked.');
        const clientElapsed =
          typeof action.elapsedSeconds === 'number' &&
          Number.isFinite(action.elapsedSeconds) &&
          action.elapsedSeconds >= 0.1 &&
          action.elapsedSeconds <= 30
            ? Number(action.elapsedSeconds.toFixed(2))
            : null;
        const elapsed = clientElapsed ?? Number(((Date.now() - round.syncStartedAtMs) / 1000).toFixed(2));
        round.timings[caller.id] = elapsed;

        if (round.timings[opponent.id] !== undefined) {
          const target = round.targetSeconds ?? 5.0;
          const myTime = round.timings[caller.id];
          const oppTime = round.timings[opponent.id];
          const myDiff = Math.abs(myTime - target);
          const oppDiff = Math.abs(oppTime - target);
          const syncDiff = Math.abs(myTime - oppTime);
          const syncBonus = syncDiff <= 0.25 ? 2 : 0;
          round.syncBonusAwarded = syncBonus > 0;

          let myPts = syncBonus;
          let oppPts = syncBonus;
          if (myDiff < oppDiff) {
            myPts += 3;
            awardPlayer(caller.id, myPts, true, syncBonus > 0);
            if (oppPts > 0) awardPlayer(opponent.id, oppPts, false, syncBonus > 0);
            round.outcomeTitle = `${caller.display_name} Closest to ${target.toFixed(2)}s!`;
          } else if (oppDiff < myDiff) {
            oppPts += 3;
            if (myPts > 0) awardPlayer(caller.id, myPts, false, syncBonus > 0);
            awardPlayer(opponent.id, oppPts, true, syncBonus > 0);
            round.outcomeTitle = `${opponent.display_name} Closest to ${target.toFixed(2)}s!`;
          } else {
            myPts += 2;
            oppPts += 2;
            awardPlayer(caller.id, myPts, false, true);
            awardPlayer(opponent.id, oppPts, false, true);
            round.outcomeTitle = 'Exact Timing Tie!';
          }
          round.pointsAwarded = { [caller.id]: myPts, [opponent.id]: oppPts };
          round.outcomeDetail =
            `${caller.display_name}: ${myTime.toFixed(2)}s · ${opponent.display_name}: ${oppTime.toFixed(2)}s` +
            (syncBonus > 0 ? ` · Couple Sync Bonus (+2 pts each, Δ${syncDiff.toFixed(2)}s)!` : '');
          finalizeRoundOutcome(room, meta, round.outcomeTitle, syncBonus > 0);
        } else {
        saveRoundState(room, meta, 'active', `${caller.display_name} locked their beat!`);
        }
        return;
      }
      throw new Error('Invalid Heartbeat Sync action.');
    }

    case 'sentence_chain': {
      round.storyEntries = round.storyEntries ?? [];
      const targetTurns = round.storyTargetTurns ?? room.total_rounds ?? 14;

      if (action.kind === 'set_story_genre') {
        if (round.storyEntries.length > 0) {
          throw new Error('Genre is already locked once Sentence #1 is written.');
        }
        if (!STORY_GENRES.includes(action.genre)) {
          throw new Error('Invalid story genre.');
        }
        round.storyGenre = action.genre;
        saveRoundState(room, meta, 'active', `${caller.display_name} chose ${action.genre} genre`);
        return;
      }

      if (action.kind === 'compile_story') {
        if (round.storyEntries.length === 0) {
          throw new Error('Write at least one sentence before compiling.');
        }
        round.storyCompiled = compileStoryEntries(round.storyEntries);
        saveRoundState(room, meta, 'active', `${caller.display_name} compiled the full story`);
        return;
      }

      if (action.kind === 'trigger_ai_story_turn') {
        if (meta.config.variant !== 'tactical') {
          throw new Error('Enable AI Co-Author mode in room settings to generate AI turns.');
        }
        if (round.storyEnded) {
          throw new Error('This story has already reached [THE END].');
        }
        const shouldEndNow = Boolean(
          action.requestEnd || round.storyEntries.length + 1 >= targetTurns
        );
        const aiTurn = await generateAiStorySentence({
          genre: round.storyGenre ?? 'Random',
          entries: round.storyEntries,
          targetMaxTurns: targetTurns,
          requestEnd: shouldEndNow,
        });
        const nextNum = round.storyEntries.length + 1;
        round.storyEntries.push({
          id: crypto.randomUUID(),
          turnNumber: nextNum,
          authorType: 'ai',
          authorId: 'ai_storyteller',
          authorName: 'AI Co-Author',
          sentence: aiTurn.sentence,
          isEnding: aiTurn.isEnding,
          createdAt: new Date().toISOString(),
        });
        round.storyRuleReminder = null;

        awardPlayer(caller.id, 1, false, false);
        awardPlayer(opponent.id, 1, false, false);

        const ended = aiTurn.isEnding || round.storyEntries.length >= targetTurns;
        if (ended) {
          round.storyEntries[round.storyEntries.length - 1].isEnding = true;
          round.storyEnded = true;
          round.storyCompiled = compileStoryEntries(round.storyEntries);
          awardPlayer(caller.id, 2, false, true);
          awardPlayer(opponent.id, 2, false, true);
          round.pointsAwarded = { [caller.id]: 3, [opponent.id]: 3 };
          round.outcomeTitle = '[THE END] Story Complete!';
          round.outcomeDetail = `${round.storyEntries.length}-sentence ${round.storyGenre ?? 'Story'} crafted together with AI Co-Author.`;
          meta.syncStreak += 1;
          if (meta.syncStreak > meta.maxSyncStreak) meta.maxSyncStreak = meta.syncStreak;
          meta.history.push({
            roundNumber: round.storyEntries.length,
            title: round.outcomeTitle,
            detail: round.outcomeDetail,
            aligned: true,
            points: round.pointsAwarded,
          });
          saveRoundState(room, meta, 'completed', '[THE END] Story Complete!', 1);
          return;
        }

        const nextPlayer = round.actorPlayerId === caller.id ? opponent : caller;
        round.actorPlayerId = nextPlayer.id;
        saveRoundState(
          room,
          meta,
          'active',
          `AI Co-Author wrote Turn ${nextNum} · ${nextPlayer.display_name}'s turn`
        );
        return;
      }

      if (action.kind === 'submit_story_sentence') {
        const raw = action.text.trim();
        if (isCompileStoryCommand(raw)) {
          if (round.storyEntries.length === 0) {
            throw new Error('Write at least one sentence before compiling.');
          }
          round.storyCompiled = compileStoryEntries(round.storyEntries);
          saveRoundState(room, meta, 'active', `${caller.display_name} compiled the full story`);
          return;
        }

        if (round.storyEnded) {
          throw new Error('This story has reached [THE END].');
        }
        if (caller.id !== round.actorPlayerId) {
          throw new Error('Wait for your partner to write their sentence.');
        }

        const parsed = parseStrictOneSentence(raw);
        const turnNum = round.storyEntries.length + 1;
        const canEnd =
          turnNum >= targetTurns ||
          ((Boolean(action.requestEnd) || userSignalsEnding(raw)) && turnNum >= 4);

        const entry: StoryChainEntry = {
          id: crypto.randomUUID(),
          turnNumber: turnNum,
          authorType: 'player',
          authorId: caller.id,
          authorName: caller.display_name,
          authorAvatar: caller.avatar,
          sentence: parsed.validSentence,
          ruleReminder: parsed.ruleReminder,
          isEnding: canEnd,
          createdAt: new Date().toISOString(),
        };
        round.storyEntries.push(entry);
        round.storyRuleReminder = parsed.ruleReminder;

        const turnPts = parsed.hadMultipleSentences ? 1 : 2;
        awardPlayer(caller.id, turnPts, false, false);

        if (canEnd) {
          round.storyEnded = true;
          round.storyCompiled = compileStoryEntries(round.storyEntries);
          awardPlayer(caller.id, 2, true, true);
          awardPlayer(opponent.id, 2, false, true);
          round.pointsAwarded = { [caller.id]: turnPts + 2, [opponent.id]: 2 };
          round.outcomeTitle = '[THE END] Story Complete!';
          round.outcomeDetail = `${round.storyEntries.length}-sentence ${round.storyGenre ?? 'Story'} completed together!`;
          meta.syncStreak += 1;
          if (meta.syncStreak > meta.maxSyncStreak) meta.maxSyncStreak = meta.syncStreak;
          meta.history.push({
            roundNumber: round.storyEntries.length,
            title: round.outcomeTitle,
            detail: round.outcomeDetail,
            aligned: true,
            points: round.pointsAwarded,
          });
          saveRoundState(room, meta, 'completed', `[THE END] ${caller.display_name} wrote the final sentence!`, 1);
          return;
        }

        round.actorPlayerId = opponent.id;
        round.roundStartedAtMs = Date.now();
        meta.history.push({
          roundNumber: turnNum,
          title: `Turn ${turnNum} · ${caller.display_name}`,
          detail: parsed.validSentence,
          aligned: !parsed.hadMultipleSentences,
          points: { [caller.id]: turnPts },
        });
        saveRoundState(
          room,
          meta,
          'active',
          `${caller.display_name} added sentence #${turnNum} · ${opponent.display_name}'s turn`
        );
        return;
      }

      throw new Error('Invalid Sentence Chain action.');
    }

    case 'crossy_hop': {
      round.crossyStates = round.crossyStates ?? {};
      const totalRows = round.crossyCourse?.totalRows ?? 24;

      if (action.kind === 'start_arcade_round') {
        if (round.stage === 'ready') {
          round.stage = 'running';
          round.syncStartedAtMs = Date.now();
          saveRoundState(room, meta, 'active', `${caller.display_name} started the Crossy Hop race!`);
        }
        return;
      }

      if (action.kind === 'crossy_step') {
        if (round.stage === 'ready') {
          round.stage = 'running';
          round.syncStartedAtMs = Date.now();
        }
        const prev = round.crossyStates[caller.id] ?? {
          x: caller.seat === 1 ? 3 : 5,
          y: 0,
          maxRow: 0,
          coins: 0,
          status: 'alive' as const,
          finishedAtMs: null,
        };
        if (prev.status !== 'alive') {
          return;
        }

        const clampedX = Math.max(0, Math.min(CROSSY_COLS - 1, Math.round(action.x)));
        const clampedY = Math.max(0, Math.min(totalRows, Math.round(action.y)));
        const nextCoins = Math.max(prev.coins, Math.min(8, Math.floor(action.coins || 0)));
        const nextStatus =
          clampedY >= totalRows ? 'finished' : action.status;

        round.crossyStates[caller.id] = {
          x: clampedX,
          y: clampedY,
          maxRow: Math.max(prev.maxRow, clampedY),
          coins: nextCoins,
          status: nextStatus,
          finishedAtMs: nextStatus !== 'alive' ? Date.now() : null,
        };

        const myS = round.crossyStates[caller.id];
        const oppS = round.crossyStates[opponent.id] ?? {
          x: opponent.seat === 1 ? 3 : 5,
          y: 0,
          maxRow: 0,
          coins: 0,
          status: 'alive' as const,
          finishedAtMs: null,
        };

        if (myS.status !== 'alive' && oppS.status !== 'alive') {
          const myCoinBonus = Math.min(2, myS.coins >= 2 ? 1 : 0);
          const oppCoinBonus = Math.min(2, oppS.coins >= 2 ? 1 : 0);

          let myPts = myCoinBonus;
          let oppPts = oppCoinBonus;
          let aligned = false;

          if (myS.status === 'finished' && oppS.status === 'finished') {
            const diff = Math.abs((myS.finishedAtMs ?? 0) - (oppS.finishedAtMs ?? 0));
            if (diff <= 300) {
              myPts += 3;
              oppPts += 3;
              aligned = true;
              awardPlayer(caller.id, myPts, false, true);
              awardPlayer(opponent.id, oppPts, false, true);
              round.outcomeTitle = 'Photo-Finish Sync!';
              round.outcomeDetail = `Both crossed the finish line together! (${caller.display_name} ${myS.coins}🪙 · ${opponent.display_name} ${oppS.coins}🪙)`;
            } else if ((myS.finishedAtMs ?? 0) < (oppS.finishedAtMs ?? 0)) {
              myPts += 4;
              oppPts += 1;
              awardPlayer(caller.id, myPts, true, false);
              awardPlayer(opponent.id, oppPts, false, false);
              round.outcomeTitle = `${caller.display_name} Crossed First!`;
              round.outcomeDetail = `Both finished! ${caller.display_name} +${myPts} pts · ${opponent.display_name} +${oppPts} pts`;
            } else {
              myPts += 1;
              oppPts += 4;
              awardPlayer(caller.id, myPts, false, false);
              awardPlayer(opponent.id, oppPts, true, false);
              round.outcomeTitle = `${opponent.display_name} Crossed First!`;
              round.outcomeDetail = `Both finished! ${opponent.display_name} +${oppPts} pts · ${caller.display_name} +${myPts} pts`;
            }
          } else if (myS.status === 'finished') {
            myPts += 4;
            awardPlayer(caller.id, myPts, true, false);
            if (oppPts > 0) awardPlayer(opponent.id, oppPts, false, false);
            round.outcomeTitle = `${caller.display_name} Reached the Finish!`;
            round.outcomeDetail = `${opponent.display_name} wiped out at lane ${oppS.maxRow}/${totalRows}.`;
          } else if (oppS.status === 'finished') {
            oppPts += 4;
            if (myPts > 0) awardPlayer(caller.id, myPts, false, false);
            awardPlayer(opponent.id, oppPts, true, false);
            round.outcomeTitle = `${opponent.display_name} Reached the Finish!`;
            round.outcomeDetail = `${caller.display_name} wiped out at lane ${myS.maxRow}/${totalRows}.`;
          } else if (myS.maxRow > oppS.maxRow) {
            myPts += 3;
            awardPlayer(caller.id, myPts, true, false);
            if (oppPts > 0) awardPlayer(opponent.id, oppPts, false, false);
            round.outcomeTitle = `${caller.display_name} Hopped Furthest!`;
            round.outcomeDetail = `Lane ${myS.maxRow} vs Lane ${oppS.maxRow} before traffic caught up.`;
          } else if (oppS.maxRow > myS.maxRow) {
            oppPts += 3;
            if (myPts > 0) awardPlayer(caller.id, myPts, false, false);
            awardPlayer(opponent.id, oppPts, true, false);
            round.outcomeTitle = `${opponent.display_name} Hopped Furthest!`;
            round.outcomeDetail = `Lane ${oppS.maxRow} vs Lane ${myS.maxRow} before traffic caught up.`;
          } else {
            myPts += 2;
            oppPts += 2;
            aligned = true;
            awardPlayer(caller.id, myPts, false, true);
            awardPlayer(opponent.id, oppPts, false, true);
            round.outcomeTitle = `Matched Wipeout at Lane ${myS.maxRow}!`;
            round.outcomeDetail = 'Same lane, same moment — +2 Sync pts each!';
          }

          round.pointsAwarded = { [caller.id]: myPts, [opponent.id]: oppPts };
          finalizeRoundOutcome(room, meta, round.outcomeTitle, aligned);
          return;
        }

        const stepSummary =
          myS.status === 'finished'
            ? `${caller.display_name} crossed the finish line!`
            : myS.status === 'crashed'
              ? `${caller.display_name} wiped out at lane ${myS.maxRow}!`
              : `${caller.display_name} hopped to lane ${myS.y}/${totalRows}`;
        saveRoundState(room, meta, 'active', stepSummary);
        return;
      }

      throw new Error('Invalid Crossy Hop action.');
    }

    case 'mini_golf': {
      if (action.kind !== 'golf_putt') throw new Error('Invalid Mini Golf action.');
      round.golfStates = round.golfStates ?? {};
      const holeIdx = round.golfHoleIndex ?? 0;
      const hole = MINI_GOLF_COURSES[holeIdx] ?? MINI_GOLF_COURSES[0];

      const prev = round.golfStates[caller.id] ?? {
        x: hole.tee.x,
        y: hole.tee.y,
        strokes: 0,
        sunk: false,
        lastShotMs: null,
      };
      if (prev.sunk) {
        return;
      }

      const nextStrokes = Math.min(
        GOLF_MAX_STROKES,
        Math.max(prev.strokes + 1, Math.floor(action.strokes || prev.strokes + 1))
      );
      const isSunk = Boolean(action.sunk) || nextStrokes >= GOLF_MAX_STROKES;
      const clampedX = Math.max(12, Math.min(GOLF_WIDTH - 12, Number(action.x) || hole.cup.x));
      const clampedY = Math.max(12, Math.min(GOLF_HEIGHT - 12, Number(action.y) || hole.cup.y));

      round.golfStates[caller.id] = {
        x: isSunk ? hole.cup.x : Number(clampedX.toFixed(1)),
        y: isSunk ? hole.cup.y : Number(clampedY.toFixed(1)),
        strokes: nextStrokes,
        sunk: isSunk,
        lastShotMs: Date.now(),
      };

      const myS = round.golfStates[caller.id];
      const oppS = round.golfStates[opponent.id];

      if (myS.sunk && oppS?.sunk) {
        const myAce = myS.strokes === 1 ? 2 : 0;
        const oppAce = oppS.strokes === 1 ? 2 : 0;
        let myPts = myAce;
        let oppPts = oppAce;
        let aligned = false;

        if (myS.strokes < oppS.strokes) {
          myPts += 4;
          oppPts += oppS.strokes <= hole.par ? 1 : 0;
          awardPlayer(caller.id, myPts, true, false);
          if (oppPts > 0) awardPlayer(opponent.id, oppPts, false, false);
          round.outcomeTitle = `${caller.display_name} Wins ${hole.name}!`;
        } else if (oppS.strokes < myS.strokes) {
          oppPts += 4;
          myPts += myS.strokes <= hole.par ? 1 : 0;
          if (myPts > 0) awardPlayer(caller.id, myPts, false, false);
          awardPlayer(opponent.id, oppPts, true, false);
          round.outcomeTitle = `${opponent.display_name} Wins ${hole.name}!`;
        } else {
          aligned = true;
          const parBonus = myS.strokes <= hole.par ? 1 : 0;
          myPts += 2 + parBonus;
          oppPts += 2 + parBonus;
          awardPlayer(caller.id, myPts, false, true);
          awardPlayer(opponent.id, oppPts, false, true);
          round.outcomeTitle = myS.strokes <= hole.par ? `Synced Birdie/Par on ${hole.name}!` : `Tied ${hole.name}!`;
        }

        round.pointsAwarded = { [caller.id]: myPts, [opponent.id]: oppPts };
        round.outcomeDetail =
          `${caller.display_name}: ${myS.strokes} strokes · ${opponent.display_name}: ${oppS.strokes} strokes (Par ${hole.par})` +
          (myAce || oppAce ? ' · Hole-in-One Ace Bonus (+2)!' : '');
        finalizeRoundOutcome(room, meta, round.outcomeTitle, aligned);
        return;
      }

      saveRoundState(
        room,
        meta,
        'active',
        isSunk
          ? `${caller.display_name} sank the putt in ${nextStrokes}!`
          : `${caller.display_name} putted (stroke ${nextStrokes})`
      );
      return;
    }
  }
}

export function listCoupleHistory(userId?: string): CoupleHistoryItem[] {
  const rows = (userId
    ? db
        .prepare(
          `SELECT cr.* FROM couple_rooms cr
           JOIN couple_players cp ON cp.room_id = cr.id
           WHERE cp.user_id = ? AND cr.status = 'completed'
           ORDER BY COALESCE(cr.completed_at, cr.created_at) DESC
           LIMIT 15`
        )
        .all(userId)
    : db
        .prepare(
          `SELECT * FROM couple_rooms
           WHERE status = 'completed'
           ORDER BY COALESCE(completed_at, created_at) DESC
           LIMIT 12`
        )
        .all()) as unknown as CoupleRoomRow[];

  return rows.map((r) => {
    const def = getGameDefinition(r.game_id);
    const players = db
      .prepare('SELECT display_name, location_label, score FROM couple_players WHERE room_id = ? ORDER BY seat ASC')
      .all(r.id) as unknown as Array<{ display_name: string; location_label: string; score: number }>;
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const isTie = sorted.length >= 2 && sorted[0].score === sorted[1].score;
    return {
      id: r.id,
      roomCode: r.room_code,
      gameId: r.game_id,
      gameTitle: def.title,
      roundsPlayed: r.current_round,
      winnerName: isTie ? null : sorted[0]?.display_name ?? null,
      isTie,
      players: players.map((p) => ({
        displayName: p.display_name,
        locationLabel: p.location_label,
        score: p.score,
      })),
      completedAt: r.completed_at ?? r.created_at,
    };
  });
}
