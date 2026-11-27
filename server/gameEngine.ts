import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { db } from './db.ts';
import { CURATED_CATEGORIES } from './wordBank.ts';
import type {
  ActionType,
  CategoryBreakdown,
  CustomWordItem,
  CustomWordPack,
  Difficulty,
  GameMode,
  MatchHistoryItem,
  MatchSummary,
  McqChallenge,
  PlayerCareerStats,
  PlayerProfile,
  PublicAction,
  PublicRoomState,
  PublicRoundState,
  RoomPlayer,
  RoomSettings,
} from '../shared/types.ts';
import type { WordEntry, WordMcqTemplate } from './wordBankTypes.ts';

interface WordRow {
  id: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  hints_json: string;
  aliases_json: string;
  attributes_json: string;
  mcqs_json: string;
  explanation: string;
  pack_id: string | null;
}

interface RoomRow {
  id: string;
  room_code: string;
  host_user_id: string;
  status: 'waiting' | 'active' | 'round_complete' | 'completed';
  settings_json: string;
  current_round: number;
  current_player_id: string | null;
  turn_started_at: string | null;
  last_action_summary: string | null;
  created_at: string;
  completed_at: string | null;
}

interface PlayerRow {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  avatar: string;
  location_label: string;
  score: number;
  rounds_won: number;
  correct_guesses: number;
  total_guesses: number;
  hints_used_on_wins: number;
  connected: number;
  seat: 1 | 2;
  joined_at: string;
}

interface RoundRow {
  id: string;
  room_id: string;
  round_number: number;
  category: string;
  difficulty: Difficulty;
  secret_word_id: string;
  hints_revealed: number;
  max_hints: number;
  status: 'active' | 'won' | 'unanswered';
  winner_id: string | null;
  points_awarded: number;
  active_mcq_json: string | null;
  asked_mcq_questions_json: string;
  consecutive_passes_after_max: number;
  started_at: string;
  completed_at: string | null;
}

interface ActionRow {
  id: string;
  room_id: string;
  round_id: string;
  player_id: string | null;
  player_name: string | null;
  action_type: ActionType;
  action_data_json: string;
  created_at: string;
}

// Gemini client initialized strictly on the server
const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// Per-room mutex queue to prevent simultaneous submission race conditions
const roomLocks = new Map<string, Promise<unknown>>();

export async function withRoomLock<T>(roomCode: string, task: () => Promise<T> | T): Promise<T> {
  const code = roomCode.toUpperCase();
  const prev = roomLocks.get(code) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  roomLocks.set(code, next);
  try {
    await prev;
    return await task();
  } finally {
    release();
    if (roomLocks.get(code) === next) {
      roomLocks.delete(code);
    }
  }
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const existing = db.prepare('SELECT id FROM game_rooms WHERE room_code = ?').get(code);
    if (!existing) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function deterministicIdFromToken(token: string): string {
  const hex = crypto.createHash('sha256').update(token).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function getOrCreateProfile(sessionToken?: string | null): PlayerProfile & { sessionToken: string } {
  const cleanToken = sessionToken?.trim() ?? '';
  if (cleanToken) {
    const row = db
      .prepare('SELECT id, session_token, display_name, avatar, location_label FROM profiles WHERE session_token = ?')
      .get(cleanToken) as
      | { id: string; session_token: string; display_name: string; avatar: string; location_label: string }
      | undefined;
    if (row) {
      return {
        userId: row.id,
        sessionToken: row.session_token,
        displayName: row.display_name,
        avatar: row.avatar,
        locationLabel: row.location_label,
      };
    }
  }

  const reuseValidToken = /^[a-zA-Z0-9_-]{24,128}$/.test(cleanToken);
  const newToken = reuseValidToken ? cleanToken : crypto.randomBytes(32).toString('hex');
  const id = deterministicIdFromToken(newToken);
  const now = new Date().toISOString();
  const defaultName = `Player ${id.slice(0, 4).toUpperCase()}`;

  db.prepare(
    `INSERT INTO profiles (id, session_token, display_name, avatar, location_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET session_token = excluded.session_token`
  ).run(id, newToken, defaultName, 'cartographer', 'Global 🌍', now);

  const hydrated = db
    .prepare('SELECT id, session_token, display_name, avatar, location_label FROM profiles WHERE id = ?')
    .get(id) as
    | { id: string; session_token: string; display_name: string; avatar: string; location_label: string }
    | undefined;

  if (hydrated) {
    return {
      userId: hydrated.id,
      sessionToken: hydrated.session_token,
      displayName: hydrated.display_name,
      avatar: hydrated.avatar,
      locationLabel: hydrated.location_label,
    };
  }

  return {
    userId: id,
    sessionToken: newToken,
    displayName: defaultName,
    avatar: 'cartographer',
    locationLabel: 'Global 🌍',
  };
}

export function getProfileByToken(sessionToken: string): PlayerProfile | null {
  const row = db
    .prepare('SELECT id, display_name, avatar, location_label FROM profiles WHERE session_token = ?')
    .get(sessionToken) as { id: string; display_name: string; avatar: string; location_label: string } | undefined;
  if (!row) return null;
  return {
    userId: row.id,
    displayName: row.display_name,
    avatar: row.avatar,
    locationLabel: row.location_label,
  };
}

export function updateProfile(
  userId: string,
  updates: { displayName?: string; avatar?: string; locationLabel?: string }
): PlayerProfile {
  const existing = db
    .prepare('SELECT id, display_name, avatar, location_label FROM profiles WHERE id = ?')
    .get(userId) as { id: string; display_name: string; avatar: string; location_label: string } | undefined;
  if (!existing) {
    throw new Error('Profile not found');
  }

  const displayName = (updates.displayName ?? existing.display_name).trim().slice(0, 28) || existing.display_name;
  const avatar = (updates.avatar ?? existing.avatar).trim().slice(0, 40) || 'cartographer';
  const locationLabel = (updates.locationLabel ?? existing.location_label).trim().slice(0, 40) || 'Global 🌍';

  db.prepare('UPDATE profiles SET display_name = ?, avatar = ?, location_label = ? WHERE id = ?').run(
    displayName,
    avatar,
    locationLabel,
    userId
  );

  return { userId, displayName, avatar, locationLabel };
}

function parseWordRow(row: WordRow): WordEntry {
  return {
    id: row.id,
    word: row.word,
    category: row.category,
    difficulty: row.difficulty,
    hints: JSON.parse(row.hints_json),
    aliases: JSON.parse(row.aliases_json),
    attributes: JSON.parse(row.attributes_json),
    mcqs: JSON.parse(row.mcqs_json),
    explanation: row.explanation,
  };
}

function buildProgressiveHints(word: WordEntry, maxHints: number): string[] {
  const baseHints = [...word.hints];
  const extras: string[] = [];

  const cleanLetters = word.word.replace(/[^a-zA-Z0-9]/g, '');
  const wordCount = word.word.trim().split(/\s+/).length;

  extras.push(
    wordCount > 1
      ? `My name consists of ${wordCount} separate words totaling ${cleanLetters.length} characters.`
      : `My name is a single word with ${cleanLetters.length} letters.`
  );

  if (typeof word.attributes.continent === 'string') {
    extras.push(`I am directly connected with ${word.attributes.continent}.`);
  } else if (typeof word.attributes.field === 'string') {
    extras.push(`I belong primarily to the field of ${word.attributes.field}.`);
  } else if (typeof word.attributes.origin === 'string') {
    extras.push(`My heritage traces back to ${word.attributes.origin}.`);
  } else if (typeof word.attributes.era === 'string') {
    extras.push(`My historical era is ${word.attributes.era}.`);
  } else {
    extras.push(`My category is ${word.category} (${word.difficulty} tier).`);
  }

  const firstChar = word.word.trim().charAt(0).toUpperCase();
  extras.push(`As a final clue, my name begins with the letter "${firstChar}".`);

  const all = [...baseHints, ...extras];
  return all.slice(0, Math.max(2, Math.min(8, maxHints)));
}

function buildWordPattern(word: string): string[] {
  return Array.from(word).map((ch) => {
    if (ch === ' ') return ' ';
    if (ch === '-') return '-';
    if (ch === ':') return ':';
    return '?';
  });
}

export function normalizeAnswer(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\bcolour\b/g, 'color')
    .replace(/\bcentre\b/g, 'center')
    .replace(/\btheatre\b/g, 'theater')
    .replace(/\bflavour\b/g, 'flavor')
    .replace(/\bgrey\b/g, 'gray')
    .replace(/\bmt\b/g, 'mount')
    .replace(/\bst\b/g, 'saint')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function isGuessCorrect(guess: string, entry: WordEntry): boolean {
  const normGuess = normalizeAnswer(guess);
  if (!normGuess) return false;

  const candidates = [entry.word, ...entry.aliases].map(normalizeAnswer).filter(Boolean);
  for (const target of candidates) {
    if (normGuess === target) return true;
    // Allow 1-char typo tolerance only on longer words (>= 6 chars)
    if (target.length >= 6 && Math.abs(normGuess.length - target.length) <= 1) {
      if (levenshtein(normGuess, target) <= 1) return true;
    }
  }
  return false;
}

export function pointsForHints(hintsRevealed: number): number {
  if (hintsRevealed <= 1) return 6;
  if (hintsRevealed === 2) return 5;
  if (hintsRevealed === 3) return 4;
  if (hintsRevealed === 4) return 3;
  if (hintsRevealed === 5) return 2;
  return 1;
}

function chooseRoundDifficulty(settings: RoomSettings, roundNumber: number): Difficulty {
  if (!settings.difficultyProgression) return settings.difficulty;
  if (roundNumber <= 2) return 'easy';
  if (roundNumber <= 4) return 'mixed';
  if (roundNumber <= 7) return 'hard';
  return 'expert';
}

function selectWordForRound(roomId: string, settings: RoomSettings, roundNumber: number): WordEntry {
  const usedRows = db
    .prepare('SELECT secret_word_id FROM game_rounds WHERE room_id = ?')
    .all(roomId) as Array<{ secret_word_id: string }>;
  const usedIds = new Set(usedRows.map((r) => r.secret_word_id));

  const targetDiff = chooseRoundDifficulty(settings, roundNumber);
  const isCustomPack = settings.category.startsWith('pack:');
  const packId = isCustomPack ? settings.category.slice(5) : null;

  let allCandidates: WordRow[] = [];
  if (packId) {
    allCandidates = db.prepare('SELECT * FROM word_bank WHERE pack_id = ?').all(packId) as unknown as WordRow[];
  } else if (settings.category === 'Random') {
    allCandidates = db.prepare('SELECT * FROM word_bank WHERE pack_id IS NULL').all() as unknown as WordRow[];
  } else {
    allCandidates = db
      .prepare('SELECT * FROM word_bank WHERE category = ? AND pack_id IS NULL')
      .all(settings.category) as unknown as WordRow[];
  }

  let unused = allCandidates.filter((w) => !usedIds.has(w.id));
  if (unused.length === 0) {
    // Fallback to any curated unused word if category exhausted
    const globalAll = db.prepare('SELECT * FROM word_bank WHERE pack_id IS NULL').all() as unknown as WordRow[];
    unused = globalAll.filter((w) => !usedIds.has(w.id));
    if (unused.length === 0) unused = allCandidates.length > 0 ? allCandidates : globalAll;
  }

  let tierMatches =
    targetDiff === 'mixed'
      ? unused
      : unused.filter((w) => w.difficulty === targetDiff);

  if (tierMatches.length === 0) {
    tierMatches = unused;
  }

  const pick = tierMatches[crypto.randomInt(0, tierMatches.length)];
  return parseWordRow(pick);
}

function buildDynamicAttributeMcq(entry: WordEntry, askedQuestions: string[]): WordMcqTemplate | null {
  const candidates: WordMcqTemplate[] = [];
  const attrs = entry.attributes;
  const wordLower = entry.word.toLowerCase();

  // 1. Pre-curated verified MCQs first
  for (const m of entry.mcqs) {
    if (!askedQuestions.includes(m.question) && !m.options.some((o) => o.toLowerCase() === wordLower)) {
      candidates.push(m);
    }
  }

  // 2. Attribute-derived verified MCQs (never revealing answer)
  if (typeof attrs.continent === 'string') {
    const continents = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
    const correct = attrs.continent;
    const distractors = continents.filter((c) => c !== correct).slice(0, 3);
    const opts = [correct, ...distractors] as [string, string, string, string];
    // Deterministic shuffle
    const q = 'Which continent is the secret answer primarily associated with?';
    if (!askedQuestions.includes(q)) {
      candidates.push({ question: q, options: opts, correctIndex: 0 });
    }
  }

  if (typeof attrs.living === 'boolean') {
    const q = 'Is the secret answer a living biological organism?';
    if (!askedQuestions.includes(q)) {
      candidates.push({
        question: q,
        options: ['Yes, a living organism', 'No, non-living', 'Only fossilized', 'Artificial virus'],
        correctIndex: attrs.living ? 0 : 1,
      });
    }
  }

  if (typeof attrs.origin === 'string') {
    const origins = ['Italy', 'Japan', 'France', 'Mexico', 'Middle East', 'Spain', 'India', 'China'];
    const correct = attrs.origin;
    const distractors = origins.filter((o) => o !== correct).slice(0, 3);
    const q = 'Which culinary or cultural tradition is this entry most associated with?';
    if (!askedQuestions.includes(q)) {
      candidates.push({
        question: q,
        options: [correct, ...distractors] as [string, string, string, string],
        correctIndex: 0,
      });
    }
  }

  // Letter count MCQ (always verified)
  const cleanLen = entry.word.replace(/[^a-zA-Z0-9]/g, '').length;
  const lenBucket =
    cleanLen <= 5 ? '5 letters or fewer' : cleanLen <= 8 ? '6 to 8 letters' : cleanLen <= 12 ? '9 to 12 letters' : 'More than 12 letters';
  const lenOpts: [string, string, string, string] = [
    '5 letters or fewer',
    '6 to 8 letters',
    '9 to 12 letters',
    'More than 12 letters',
  ];
  const lenQ = 'How long is the secret answer (excluding spaces)?';
  if (!askedQuestions.includes(lenQ)) {
    candidates.push({
      question: lenQ,
      options: lenOpts,
      correctIndex: lenOpts.indexOf(lenBucket),
    });
  }

  // Word count MCQ
  const words = entry.word.trim().split(/\s+/).length;
  const wordCountQ = 'How many words make up the secret answer?';
  if (!askedQuestions.includes(wordCountQ)) {
    const opts: [string, string, string, string] = ['1 word', '2 words', '3 words', '4 or more words'];
    const idx = words === 1 ? 0 : words === 2 ? 1 : words === 3 ? 2 : 3;
    candidates.push({ question: wordCountQ, options: opts, correctIndex: idx });
  }

  if (candidates.length === 0) return null;

  // Shuffle options cleanly on the chosen MCQ while tracking correctIndex
  const chosen = candidates[0];
  const indexed = chosen.options.map((text, idx) => ({ text, isRight: idx === chosen.correctIndex }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  return {
    question: chosen.question,
    options: indexed.map((item) => item.text) as [string, string, string, string],
    correctIndex: indexed.findIndex((item) => item.isRight),
  };
}

async function evaluateYesNoQuestion(
  questionRaw: string,
  entry: WordEntry
): Promise<{ answer: 'YES' | 'NO' | 'NOT SURE'; note: string }> {
  const q = questionRaw.toLowerCase().trim();
  const attrs = entry.attributes;
  const cleanLen = entry.word.replace(/[^a-zA-Z0-9]/g, '').length;
  const wordCount = entry.word.trim().split(/\s+/).length;

  // 1. Structural checks directly on the verified word
  if (/more than (\d+) letter/.test(q) || /over (\d+) letter/.test(q) || /longer than (\d+)/.test(q)) {
    const m = q.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      return {
        answer: cleanLen > n ? 'YES' : 'NO',
        note: `Checked against verified character length (${cleanLen} characters).`,
      };
    }
  }
  if (/fewer than (\d+) letter/.test(q) || /less than (\d+) letter/.test(q) || /under (\d+) letter/.test(q)) {
    const m = q.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      return {
        answer: cleanLen < n ? 'YES' : 'NO',
        note: `Checked against verified character length (${cleanLen} characters).`,
      };
    }
  }
  if (/start(s)? with( the letter)? ['"]?([a-z])['"]?/.test(q) || /begin(s)? with( the letter)? ['"]?([a-z])['"]?/.test(q)) {
    const m = q.match(/(?:start|begin)s? with(?: the letter)? ['"]?([a-z])['"]?/);
    if (m) {
      const targetChar = m[1].toLowerCase();
      const actualChar = entry.word.trim().charAt(0).toLowerCase();
      return {
        answer: actualChar === targetChar ? 'YES' : 'NO',
        note: 'Verified against the opening letter of the secret word.',
      };
    }
  }
  if (/two words|multiple words|more than one word|single word|one word/.test(q)) {
    if (/single word|one word/.test(q)) {
      return { answer: wordCount === 1 ? 'YES' : 'NO', note: 'Verified against word structure.' };
    }
    return { answer: wordCount > 1 ? 'YES' : 'NO', note: 'Verified against word structure.' };
  }

  // 2. Explicit structured attributes checks
  const continents = ['europe', 'asia', 'africa', 'north america', 'south america', 'oceania', 'australia'];
  for (const c of continents) {
    if (q.includes(c)) {
      const attrCont = typeof attrs.continent === 'string' ? attrs.continent.toLowerCase() : '';
      const attrReg = typeof attrs.region === 'string' ? attrs.region.toLowerCase() : '';
      if (attrCont || attrReg) {
        const match = attrCont.includes(c) || attrReg.includes(c) || (c === 'australia' && attrCont === 'oceania');
        return { answer: match ? 'YES' : 'NO', note: 'Verified from geographic attributes.' };
      }
    }
  }

  if (/\beuro\b/.test(q) && typeof attrs.usesEuro === 'boolean') {
    return { answer: attrs.usesEuro ? 'YES' : 'NO', note: 'Verified from currency attributes.' };
  }
  if (/\bisland\b/.test(q) && typeof attrs.isIsland === 'boolean') {
    return { answer: attrs.isIsland ? 'YES' : 'NO', note: 'Verified from geographic attributes.' };
  }
  if (/\bcapital\b/.test(q) && typeof attrs.isCapital === 'boolean') {
    return { answer: attrs.isCapital ? 'YES' : 'NO', note: 'Verified from city/country attributes.' };
  }
  if (/(population|million|1m|1,000,000)/.test(q) && typeof attrs.populationOver1M === 'boolean') {
    return { answer: attrs.populationOver1M ? 'YES' : 'NO', note: 'Verified from demographic attributes.' };
  }
  if (/(coast|coastal|sea|ocean|beach)/.test(q) && typeof attrs.coastal === 'boolean') {
    return { answer: attrs.coastal ? 'YES' : 'NO', note: 'Verified from coastal attributes.' };
  }
  if (/(alive|living|animal|organism|creature)/.test(q) && typeof attrs.living === 'boolean') {
    return { answer: attrs.living ? 'YES' : 'NO', note: 'Verified from biological attributes.' };
  }
  if (/\bmammal\b/.test(q) && typeof attrs.mammal === 'boolean') {
    return { answer: attrs.mammal ? 'YES' : 'NO', note: 'Verified from biological classification.' };
  }
  if (/(eat|edible|food|dish|drink)/.test(q) && typeof attrs.edible === 'boolean') {
    return { answer: attrs.edible ? 'YES' : 'NO', note: 'Verified from culinary attributes.' };
  }
  if (/\bsweet\b|\bdessert\b/.test(q) && typeof attrs.sweet === 'boolean') {
    return { answer: attrs.sweet ? 'YES' : 'NO', note: 'Verified from flavor profile.' };
  }
  if (/\bvegetarian\b/.test(q) && typeof attrs.vegetarian === 'boolean') {
    return { answer: attrs.vegetarian ? 'YES' : 'NO', note: 'Verified from dietary attributes.' };
  }
  if (/(electric|electricity|battery|electronic)/.test(q) && typeof attrs.electric === 'boolean') {
    return { answer: attrs.electric ? 'YES' : 'NO', note: 'Verified from device attributes.' };
  }
  if (/\bwater\b/.test(q) && typeof attrs.water === 'boolean') {
    return { answer: attrs.water ? 'YES' : 'NO', note: 'Verified from geographic feature attributes.' };
  }

  // Country query check without leaking the country
  if (typeof attrs.country === 'string') {
    const actualCountry = attrs.country.toLowerCase();
    const countryPattern = /\bin ([a-z\s]{3,24})\??$/;
    const m = q.match(countryPattern);
    if (m) {
      const askedPlace = m[1].trim();
      const nonCountries = ['europe', 'asia', 'africa', 'america', 'space', 'water', 'nature', 'history', 'english'];
      if (!nonCountries.includes(askedPlace) && askedPlace !== entry.word.toLowerCase()) {
        return {
          answer: actualCountry.includes(askedPlace) || askedPlace.includes(actualCountry) ? 'YES' : 'NO',
          note: 'Verified from country/origin attributes.',
        };
      }
    }
  }

  // 3. Gemini-assisted factual verifier strictly grounded in word & attributes
  if (aiClient) {
    try {
      const resp = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          secretWord: entry.word,
          category: entry.category,
          attributes: entry.attributes,
          explanation: entry.explanation,
          playerQuestion: questionRaw,
        }),
        config: {
          systemInstruction:
            'You are the factual referee for WORD BATTLE. Given the secretWord, category, structured attributes, and explanation, evaluate the playerQuestion strictly and accurately. Return JSON with fields "answer" ("YES", "NO", or "NOT SURE") and "note" (under 14 words). CRITICAL RULES: 1) NEVER guess or invent facts; if ambiguous or unverified, return "NOT SURE". 2) NEVER reveal, spell, or hint directly at the secretWord inside "note".',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING, enum: ['YES', 'NO', 'NOT SURE'] },
              note: { type: Type.STRING },
            },
            required: ['answer', 'note'],
          },
        },
      });
      const parsed = JSON.parse((resp.text ?? '{}').trim()) as {
        answer?: 'YES' | 'NO' | 'NOT SURE';
        note?: string;
      };
      if (parsed.answer === 'YES' || parsed.answer === 'NO' || parsed.answer === 'NOT SURE') {
        const safeNote = (parsed.note ?? 'Checked against verified entry facts.')
          .replace(new RegExp(entry.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[secret]');
        return { answer: parsed.answer, note: safeNote };
      }
    } catch {
      // Fall through honestly to NOT SURE
    }
  }

  return {
    answer: 'NOT SURE',
    note: 'Not covered by this word\'s verified attributes. Try asking about region, type, or traits.',
  };
}

function logAction(
  roomId: string,
  roundId: string,
  player: PlayerRow | null,
  actionType: ActionType,
  actionData: PublicAction['actionData']
): void {
  db.prepare(
    'INSERT INTO game_actions (id, room_id, round_id, player_id, player_name, action_type, action_data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    roomId,
    roundId,
    player?.id ?? null,
    player?.display_name ?? null,
    actionType,
    JSON.stringify(actionData),
    new Date().toISOString()
  );
}

function buildMatchSummary(roomId: string, players: PlayerRow[]): MatchSummary {
  const rounds = db
    .prepare(
      `SELECT gr.category, gr.status, gr.winner_id, gr.points_awarded
       FROM game_rounds gr WHERE gr.room_id = ?`
    )
    .all(roomId) as Array<{
    category: string;
    status: string;
    winner_id: string | null;
    points_awarded: number;
  }>;

  const catMap = new Map<string, { played: number; won: number; points: number }>();
  for (const r of rounds) {
    const cur = catMap.get(r.category) ?? { played: 0, won: 0, points: 0 };
    cur.played += 1;
    if (r.status === 'won') {
      cur.won += 1;
      cur.points += r.points_awarded;
    }
    catMap.set(r.category, cur);
  }

  const categoryBreakdown: CategoryBreakdown[] = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    ...v,
  }));

  const sortedByScore = [...players].sort((a, b) => b.score - a.score || b.rounds_won - a.rounds_won);
  const isTie = sortedByScore.length >= 2 && sortedByScore[0].score === sortedByScore[1].score;

  const playerSummaries = players.map((p) => {
    const playerCatWins = new Map<string, number>();
    for (const r of rounds) {
      if (r.winner_id === p.id) {
        playerCatWins.set(r.category, (playerCatWins.get(r.category) ?? 0) + 1);
      }
    }
    let bestCategory: string | null = null;
    let bestWins = 0;
    for (const [cat, wins] of playerCatWins.entries()) {
      if (wins > bestWins) {
        bestWins = wins;
        bestCategory = cat;
      }
    }

    const accuracyPct = p.total_guesses > 0 ? Math.round((p.correct_guesses / p.total_guesses) * 100) : 0;
    const avgHintsUsed =
      p.correct_guesses > 0 ? Number((p.hints_used_on_wins / p.correct_guesses).toFixed(1)) : 0;

    return {
      playerId: p.id,
      userId: p.user_id,
      displayName: p.display_name,
      avatar: p.avatar,
      locationLabel: p.location_label,
      score: p.score,
      roundsWon: p.rounds_won,
      correctGuesses: p.correct_guesses,
      totalGuesses: p.total_guesses,
      accuracyPct,
      avgHintsUsed,
      bestCategory,
    };
  });

  return {
    winnerPlayerId: isTie ? null : sortedByScore[0]?.id ?? null,
    isTie,
    totalRoundsPlayed: rounds.length,
    players: playerSummaries,
    categoryBreakdown,
  };
}

export function getPublicRoomState(roomCode: string): PublicRoomState | null {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room) return null;

  const settings: RoomSettings = JSON.parse(room.settings_json);
  const playerRows = db
    .prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as PlayerRow[];

  const players: RoomPlayer[] = playerRows.map((p) => ({
    id: p.id,
    roomId: p.room_id,
    userId: p.user_id,
    displayName: p.display_name,
    avatar: p.avatar,
    locationLabel: p.location_label,
    score: p.score,
    roundsWon: p.rounds_won,
    correctGuesses: p.correct_guesses,
    totalGuesses: p.total_guesses,
    hintsUsedOnWins: p.hints_used_on_wins,
    connected: Boolean(p.connected),
    seat: p.seat,
    joinedAt: p.joined_at,
  }));

  let currentRound: PublicRoundState | null = null;
  let actions: PublicAction[] = [];

  if (room.current_round > 0) {
    const roundRow = db
      .prepare('SELECT * FROM game_rounds WHERE room_id = ? AND round_number = ?')
      .get(room.id, room.current_round) as RoundRow | undefined;

    if (roundRow) {
      const wordRow = db
        .prepare('SELECT * FROM word_bank WHERE id = ?')
        .get(roundRow.secret_word_id) as unknown as WordRow;
      const wordEntry = parseWordRow(wordRow);
      const fullHints = buildProgressiveHints(wordEntry, roundRow.max_hints);
      const revealedHints = fullHints.slice(0, roundRow.hints_revealed);

      let activeMcq: McqChallenge | null = null;
      if (roundRow.active_mcq_json) {
        const rawMcq = JSON.parse(roundRow.active_mcq_json) as McqChallenge;
        // Never expose correctIndex before the player submits an answer!
        if (rawMcq.selectedIndex === undefined && roundRow.status === 'active') {
          activeMcq = {
            id: rawMcq.id,
            question: rawMcq.question,
            options: rawMcq.options,
          };
        } else {
          activeMcq = rawMcq;
        }
      }

      const winnerPlayer = roundRow.winner_id ? players.find((p) => p.id === roundRow.winner_id) : null;

      currentRound = {
        id: roundRow.id,
        roomId: roundRow.room_id,
        roundNumber: roundRow.round_number,
        category: roundRow.category,
        difficulty: roundRow.difficulty,
        wordLength: wordEntry.word.replace(/\s+/g, '').length,
        wordPattern: buildWordPattern(wordEntry.word),
        hintsRevealed: roundRow.hints_revealed,
        maxHints: roundRow.max_hints,
        revealedHints,
        status: roundRow.status,
        winnerId: roundRow.winner_id,
        winnerName: winnerPlayer?.displayName ?? null,
        pointsAwarded: roundRow.points_awarded,
        startedAt: roundRow.started_at,
        completedAt: roundRow.completed_at,
        activeMcq,
        consecutivePassesAfterMaxHints: roundRow.consecutive_passes_after_max,
      };

      // Strictly only expose secret word & explanation after round completion
      if (roundRow.status !== 'active') {
        currentRound.revealedWord = wordEntry.word;
        currentRound.revealedExplanation = wordEntry.explanation;
        currentRound.allHints = fullHints;
      }

      const actionRows = db
        .prepare('SELECT * FROM game_actions WHERE round_id = ? ORDER BY created_at ASC')
        .all(roundRow.id) as unknown as ActionRow[];
      actions = actionRows.map((a) => ({
        id: a.id,
        roomId: a.room_id,
        roundId: a.round_id,
        playerId: a.player_id,
        playerName: a.player_name,
        actionType: a.action_type,
        actionData: JSON.parse(a.action_data_json),
        createdAt: a.created_at,
      }));
    }
  }

  const matchSummary = room.status === 'completed' ? buildMatchSummary(room.id, playerRows) : null;

  return {
    id: room.id,
    roomCode: room.room_code,
    hostUserId: room.host_user_id,
    status: room.status,
    settings,
    currentRoundNumber: room.current_round,
    currentPlayerId: room.current_player_id,
    turnStartedAt: room.turn_started_at,
    lastActionSummary: room.last_action_summary,
    players,
    currentRound,
    actions,
    matchSummary,
    createdAt: room.created_at,
  };
}

export function createRoom(
  profile: PlayerProfile,
  settingsInput: Partial<RoomSettings>
): PublicRoomState {
  const validCategories = new Set(['Random', ...CURATED_CATEGORIES]);
  let category = settingsInput.category ?? 'Random';
  let categoryLabel = category;

  if (category.startsWith('pack:')) {
    const packId = category.slice(5);
    const pack = db.prepare('SELECT id, name FROM custom_packs WHERE id = ?').get(packId) as
      | { id: string; name: string }
      | undefined;
    if (!pack) {
      category = 'Random';
      categoryLabel = 'Random';
    } else {
      categoryLabel = pack.name;
    }
  } else if (!validCategories.has(category)) {
    category = 'Random';
    categoryLabel = 'Random';
  }

  const maxHints = Math.max(2, Math.min(8, Number(settingsInput.maxHints ?? 5)));
  const difficulty: Difficulty = ['easy', 'mixed', 'hard', 'expert'].includes(settingsInput.difficulty ?? '')
    ? (settingsInput.difficulty as Difficulty)
    : 'mixed';
  const gameMode: GameMode = ['competitive', 'cooperative', 'sudden_death'].includes(settingsInput.gameMode ?? '')
    ? (settingsInput.gameMode as GameMode)
    : 'competitive';
  const totalRounds =
    settingsInput.totalRounds === null
      ? null
      : settingsInput.totalRounds === 10
        ? 10
        : 5;
  const turnTimerSeconds = settingsInput.turnTimerSeconds === 30 ? 30 : null;
  const difficultyProgression = Boolean(settingsInput.difficultyProgression);

  const settings: RoomSettings = {
    difficulty,
    maxHints,
    gameMode,
    category,
    categoryLabel,
    totalRounds,
    turnTimerSeconds,
    difficultyProgression,
  };

  const roomId = crypto.randomUUID();
  const roomCode = generateRoomCode();
  const now = new Date().toISOString();
  const playerId = crypto.randomUUID();

  db.prepare(
    `INSERT INTO game_rooms (id, room_code, host_user_id, status, settings_json, current_round, current_player_id, turn_started_at, last_action_summary, created_at)
     VALUES (?, ?, ?, 'waiting', ?, 0, NULL, NULL, ?, ?)`
  ).run(roomId, roomCode, profile.userId, JSON.stringify(settings), `${profile.displayName} created the room`, now);

  db.prepare(
    `INSERT INTO game_players (id, room_id, user_id, display_name, avatar, location_label, score, rounds_won, correct_guesses, total_guesses, hints_used_on_wins, connected, seat, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 1, 1, ?)`
  ).run(playerId, roomId, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, now);

  return getPublicRoomState(roomCode)!;
}

export function joinRoom(profile: PlayerProfile, roomCodeRaw: string): PublicRoomState {
  const roomCode = roomCodeRaw.trim().toUpperCase();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode) as RoomRow | undefined;
  if (!room) {
    throw new Error('Room code not found. Double-check the code or ask the host for a new link.');
  }

  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as PlayerRow[];

  const existing = players.find((p) => p.user_id === profile.userId);
  if (existing) {
    // Reconnect and sync latest profile label/avatar
    db.prepare(
      'UPDATE game_players SET display_name = ?, avatar = ?, location_label = ?, connected = 1 WHERE id = ?'
    ).run(profile.displayName, profile.avatar, profile.locationLabel, existing.id);
    return getPublicRoomState(roomCode)!;
  }

  if (players.length >= 2) {
    throw new Error('This room already has two players.');
  }
  if (room.status === 'completed') {
    throw new Error('This match has already ended.');
  }

  const seat: 1 | 2 = players.some((p) => p.seat === 1) ? 2 : 1;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO game_players (id, room_id, user_id, display_name, avatar, location_label, score, rounds_won, correct_guesses, total_guesses, hints_used_on_wins, connected, seat, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 1, ?, ?)`
  ).run(crypto.randomUUID(), room.id, profile.userId, profile.displayName, profile.avatar, profile.locationLabel, seat, now);

  db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${profile.displayName} joined from ${profile.locationLabel}`,
    room.id
  );

  return getPublicRoomState(roomCode)!;
}

export function setPlayerConnection(roomCode: string, userId: string, connected: boolean): PublicRoomState | null {
  const room = db.prepare('SELECT id FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | { id: string }
    | undefined;
  if (!room) return null;
  db.prepare('UPDATE game_players SET connected = ? WHERE room_id = ? AND user_id = ?').run(
    connected ? 1 : 0,
    room.id,
    userId
  );
  return getPublicRoomState(roomCode);
}

function startNewRound(room: RoomRow, roundNumber: number): PublicRoomState {
  const settings: RoomSettings = JSON.parse(room.settings_json);
  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as PlayerRow[];
  if (players.length < 2) {
    throw new Error('Two players must be in the room before starting.');
  }

  const word = selectWordForRound(room.id, settings, roundNumber);
  const roundId = crypto.randomUUID();
  const now = new Date().toISOString();
  // Alternate starting player every round
  const starter = players[(roundNumber - 1) % players.length];
  const hints = buildProgressiveHints(word, settings.maxHints);

  db.prepare(
    `INSERT INTO game_rounds (id, room_id, round_number, category, difficulty, secret_word_id, hints_revealed, max_hints, status, winner_id, points_awarded, active_mcq_json, asked_mcq_questions_json, consecutive_passes_after_max, started_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'active', NULL, 0, NULL, '[]', 0, ?)`
  ).run(roundId, room.id, roundNumber, word.category, word.difficulty, word.id, hints.length, now);

  db.prepare(
    `UPDATE game_rooms
     SET status = 'active', current_round = ?, current_player_id = ?, turn_started_at = ?, last_action_summary = ?
     WHERE id = ?`
  ).run(roundNumber, starter.id, now, `Round ${roundNumber} started · ${starter.display_name}'s turn`, room.id);

  logAction(room.id, roundId, null, 'round_start', {
    hintNumber: 1,
    hintText: hints[0],
  });

  return getPublicRoomState(room.room_code)!;
}

export function startMatch(roomCode: string, userId: string): PublicRoomState {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room) throw new Error('Room not found.');
  if (room.host_user_id !== userId) throw new Error('Only the room host can start the match.');
  if (room.status !== 'waiting') throw new Error('Match has already started.');
  const players = db
    .prepare('SELECT id FROM game_players WHERE room_id = ?')
    .all(room.id) as Array<{ id: string }>;
  if (players.length < 2) throw new Error('Wait for Player 2 to join first.');
  return startNewRound(room, 1);
}

export function startNextRound(roomCode: string, userId: string): PublicRoomState {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room) throw new Error('Room not found.');
  if (room.status !== 'round_complete') throw new Error('Current round is not complete yet.');

  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ?')
    .all(room.id) as unknown as PlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant in this room.');

  const settings: RoomSettings = JSON.parse(room.settings_json);
  if (settings.totalRounds !== null && room.current_round >= settings.totalRounds) {
    const now = new Date().toISOString();
    db.prepare('UPDATE game_rooms SET status = ?, completed_at = ?, last_action_summary = ? WHERE id = ?').run(
      'completed',
      now,
      'Match completed!',
      room.id
    );
    return getPublicRoomState(room.room_code)!;
  }

  return startNewRound(room, room.current_round + 1);
}

export function endMatchEarly(roomCode: string, userId: string): PublicRoomState {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room) throw new Error('Room not found.');
  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ?')
    .all(room.id) as unknown as PlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  const now = new Date().toISOString();
  if (room.current_round > 0) {
    db.prepare(
      `UPDATE game_rounds SET status = CASE WHEN status = 'active' THEN 'unanswered' ELSE status END, completed_at = COALESCE(completed_at, ?)
       WHERE room_id = ? AND round_number = ?`
    ).run(now, room.id, room.current_round);
  }

  db.prepare('UPDATE game_rooms SET status = ?, completed_at = ?, last_action_summary = ? WHERE id = ?').run(
    'completed',
    now,
    'Match concluded',
    room.id
  );
  return getPublicRoomState(room.room_code)!;
}

export function triggerRematch(roomCode: string, userId: string, suddenDeathTiebreaker = false): PublicRoomState {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room) throw new Error('Room not found.');
  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as PlayerRow[];
  if (!players.some((p) => p.user_id === userId)) throw new Error('Not a participant.');

  if (suddenDeathTiebreaker) {
    const settings: RoomSettings = JSON.parse(room.settings_json);
    settings.gameMode = 'sudden_death';
    settings.totalRounds = room.current_round + 1;
    db.prepare('UPDATE game_rooms SET settings_json = ? WHERE id = ?').run(JSON.stringify(settings), room.id);
    return startNewRound(room, room.current_round + 1);
  }

  // Fresh rematch in same room
  db.prepare('DELETE FROM game_actions WHERE room_id = ?').run(room.id);
  db.prepare('DELETE FROM game_rounds WHERE room_id = ?').run(room.id);
  db.prepare(
    'UPDATE game_players SET score = 0, rounds_won = 0, correct_guesses = 0, total_guesses = 0, hints_used_on_wins = 0 WHERE room_id = ?'
  ).run(room.id);
  db.prepare('UPDATE game_rooms SET current_round = 0, completed_at = NULL WHERE id = ?').run(room.id);

  const refreshedRoom = db.prepare('SELECT * FROM game_rooms WHERE id = ?').get(room.id) as unknown as RoomRow;
  return startNewRound(refreshedRoom, 1);
}

function getActiveTurnContext(roomCode: string, userId: string) {
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(roomCode.toUpperCase()) as
    | RoomRow
    | undefined;
  if (!room || room.status !== 'active') throw new Error('No active round right now.');

  const players = db
    .prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC')
    .all(room.id) as unknown as PlayerRow[];
  const caller = players.find((p) => p.user_id === userId);
  if (!caller) throw new Error('You are not a player in this room.');
  if (caller.id !== room.current_player_id) throw new Error('Wait for your turn before making a move.');

  const round = db
    .prepare('SELECT * FROM game_rounds WHERE room_id = ? AND round_number = ?')
    .get(room.id, room.current_round) as RoundRow | undefined;
  if (!round || round.status !== 'active') throw new Error('Round is already finished.');

  const wordRow = db
    .prepare('SELECT * FROM word_bank WHERE id = ?')
    .get(round.secret_word_id) as unknown as WordRow;
  const word = parseWordRow(wordRow);
  const opponent = players.find((p) => p.id !== caller.id) ?? caller;
  const settings: RoomSettings = JSON.parse(room.settings_json);

  return { room, settings, players, caller, opponent, round, word };
}

export function revealNextHint(roomCode: string, userId: string): PublicRoomState {
  const { room, caller, round, word } = getActiveTurnContext(roomCode, userId);
  const hints = buildProgressiveHints(word, round.max_hints);

  if (round.hints_revealed >= hints.length) {
    throw new Error('All available hints for this round have already been revealed.');
  }

  const nextCount = round.hints_revealed + 1;
  const hintText = hints[nextCount - 1];

  db.prepare(
    'UPDATE game_rounds SET hints_revealed = ?, consecutive_passes_after_max = 0 WHERE id = ?'
  ).run(nextCount, round.id);

  db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${caller.display_name} revealed Hint ${nextCount} of ${hints.length}`,
    room.id
  );

  logAction(room.id, round.id, caller, 'reveal_hint', {
    hintNumber: nextCount,
    hintText,
  });

  return getPublicRoomState(room.room_code)!;
}

export function requestMcq(roomCode: string, userId: string): PublicRoomState {
  const { room, caller, round, word } = getActiveTurnContext(roomCode, userId);

  if (round.active_mcq_json) {
    const existing = JSON.parse(round.active_mcq_json) as McqChallenge;
    if (existing.selectedIndex === undefined) {
      throw new Error('Answer the current multiple-choice question first.');
    }
  }

  const asked: string[] = JSON.parse(round.asked_mcq_questions_json || '[]');
  const generated = buildDynamicAttributeMcq(word, asked);
  if (!generated) {
    throw new Error('No more verified multiple-choice questions available for this word.');
  }

  const mcq: McqChallenge = {
    id: crypto.randomUUID(),
    question: generated.question,
    options: generated.options,
    correctIndex: generated.correctIndex,
  };

  asked.push(generated.question);
  db.prepare(
    'UPDATE game_rounds SET active_mcq_json = ?, asked_mcq_questions_json = ?, consecutive_passes_after_max = 0 WHERE id = ?'
  ).run(JSON.stringify(mcq), JSON.stringify(asked), round.id);

  db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${caller.display_name} requested a multiple-choice clue`,
    room.id
  );

  logAction(room.id, round.id, caller, 'mcq_request', {
    mcq: { id: mcq.id, question: mcq.question, options: mcq.options },
  });

  return getPublicRoomState(room.room_code)!;
}

export function answerMcq(
  roomCode: string,
  userId: string,
  mcqId: string,
  selectedIndex: number
): PublicRoomState {
  const { room, caller, round } = getActiveTurnContext(roomCode, userId);
  if (!round.active_mcq_json) throw new Error('No active multiple-choice question.');

  const mcq = JSON.parse(round.active_mcq_json) as McqChallenge;
  if (mcq.id !== mcqId) throw new Error('Question expired.');
  if (mcq.selectedIndex !== undefined) throw new Error('This question was already answered.');
  if (selectedIndex < 0 || selectedIndex > 3) throw new Error('Invalid option selected.');

  const isCorrect = selectedIndex === mcq.correctIndex;
  const resolved: McqChallenge = {
    ...mcq,
    selectedIndex,
    isCorrect,
    answeredByPlayerId: caller.id,
  };

  db.prepare('UPDATE game_rounds SET active_mcq_json = ? WHERE id = ?').run(JSON.stringify(resolved), round.id);
  db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${caller.display_name} answered multiple choice (${isCorrect ? 'Correct' : 'Incorrect'})`,
    room.id
  );

  logAction(room.id, round.id, caller, 'mcq_answer', {
    mcq: resolved,
    isCorrect,
  });

  return getPublicRoomState(room.room_code)!;
}

export async function askYesNoQuestion(
  roomCode: string,
  userId: string,
  questionRaw: string
): Promise<PublicRoomState> {
  const { room, caller, round, word } = getActiveTurnContext(roomCode, userId);
  const question = questionRaw.trim().slice(0, 140);
  if (question.length < 3) throw new Error('Please enter a valid yes/no question.');

  const result = await evaluateYesNoQuestion(question, word);

  db.prepare('UPDATE game_rounds SET consecutive_passes_after_max = 0 WHERE id = ?').run(round.id);
  db.prepare('UPDATE game_rooms SET last_action_summary = ? WHERE id = ?').run(
    `${caller.display_name} asked "${question}" → ${result.answer}`,
    room.id
  );

  logAction(room.id, round.id, caller, 'yes_no_question', {
    question,
    answer: result.answer,
    note: result.note,
  });

  return getPublicRoomState(room.room_code)!;
}

function finalizeRoundWin(
  room: RoomRow,
  settings: RoomSettings,
  players: PlayerRow[],
  winner: PlayerRow,
  round: RoundRow,
  points: number,
  guessText?: string
): PublicRoomState {
  const now = new Date().toISOString();

  if (settings.gameMode === 'cooperative') {
    for (const p of players) {
      db.prepare(
        'UPDATE game_players SET score = score + ?, rounds_won = rounds_won + 1 WHERE id = ?'
      ).run(points, p.id);
    }
    db.prepare(
      'UPDATE game_players SET correct_guesses = correct_guesses + 1, hints_used_on_wins = hints_used_on_wins + ? WHERE id = ?'
    ).run(round.hints_revealed, winner.id);
  } else {
    db.prepare(
      `UPDATE game_players
       SET score = score + ?, rounds_won = rounds_won + 1, correct_guesses = correct_guesses + 1, hints_used_on_wins = hints_used_on_wins + ?
       WHERE id = ?`
    ).run(points, round.hints_revealed, winner.id);
  }

  db.prepare(
    `UPDATE game_rounds
     SET status = 'won', winner_id = ?, points_awarded = ?, completed_at = ?
     WHERE id = ?`
  ).run(winner.id, points, now, round.id);

  const isFinalRound = settings.totalRounds !== null && round.round_number >= settings.totalRounds;
  db.prepare(
    'UPDATE game_rooms SET status = ?, completed_at = ?, last_action_summary = ? WHERE id = ?'
  ).run(
    isFinalRound ? 'completed' : 'round_complete',
    isFinalRound ? now : null,
    `${winner.display_name} solved Round ${round.round_number} (+${points} pts)!`,
    room.id
  );

  if (guessText !== undefined) {
    logAction(room.id, round.id, winner, 'guess', {
      guessText,
      isCorrect: true,
      pointsAwarded: points,
    });
  }

  return getPublicRoomState(room.room_code)!;
}

export function submitGuess(roomCode: string, userId: string, guessRaw: string): PublicRoomState {
  const { room, settings, players, caller, opponent, round, word } = getActiveTurnContext(roomCode, userId);
  const guess = guessRaw.trim().slice(0, 80);
  if (!guess) throw new Error('Please type a guess before submitting.');

  db.prepare('UPDATE game_players SET total_guesses = total_guesses + 1 WHERE id = ?').run(caller.id);

  const correct = isGuessCorrect(guess, word);
  if (correct) {
    const pts = pointsForHints(round.hints_revealed);
    return finalizeRoundWin(room, settings, players, caller, round, pts, guess);
  }

  // Incorrect guess
  logAction(room.id, round.id, caller, 'guess', {
    guessText: guess,
    isCorrect: false,
    pointsAwarded: 0,
  });

  if (settings.gameMode === 'sudden_death') {
    const now = new Date().toISOString();
    const pts = 2;
    db.prepare('UPDATE game_players SET score = score + ?, rounds_won = rounds_won + 1 WHERE id = ?').run(
      pts,
      opponent.id
    );
    db.prepare(
      'UPDATE game_rounds SET status = ?, winner_id = ?, points_awarded = ?, completed_at = ? WHERE id = ?'
    ).run('won', opponent.id, pts, now, round.id);

    const isFinalRound = settings.totalRounds !== null && round.round_number >= settings.totalRounds;
    db.prepare('UPDATE game_rooms SET status = ?, completed_at = ?, last_action_summary = ? WHERE id = ?').run(
      isFinalRound ? 'completed' : 'round_complete',
      isFinalRound ? now : null,
      `${caller.display_name} missed in Sudden Death — ${opponent.display_name} wins the round!`,
      room.id
    );
    return getPublicRoomState(room.room_code)!;
  }

  // Pass turn to opponent automatically on incorrect guess
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE game_rooms SET current_player_id = ?, turn_started_at = ?, last_action_summary = ? WHERE id = ?'
  ).run(
    opponent.id,
    now,
    `${caller.display_name} guessed "${guess}" (Incorrect) · ${opponent.display_name}'s turn`,
    room.id
  );

  return getPublicRoomState(room.room_code)!;
}

export function passTurn(roomCode: string, userId: string, isTimeout = false): PublicRoomState {
  const { room, settings, caller, opponent, round } = getActiveTurnContext(roomCode, userId);
  const now = new Date().toISOString();

  const allHintsOut = round.hints_revealed >= round.max_hints;
  const nextConsecutivePasses = allHintsOut ? round.consecutive_passes_after_max + 1 : 0;

  logAction(room.id, round.id, caller, isTimeout ? 'timeout_pass' : 'pass', {
    reason: isTimeout ? 'Turn timer expired' : 'Passed turn',
  });

  // If all hints are exhausted and both players pass consecutively, conclude round as unanswered (0 pts)
  if (allHintsOut && nextConsecutivePasses >= 2) {
    db.prepare(
      'UPDATE game_rounds SET status = ?, winner_id = NULL, points_awarded = 0, consecutive_passes_after_max = ?, completed_at = ? WHERE id = ?'
    ).run('unanswered', nextConsecutivePasses, now, round.id);

    const isFinalRound = settings.totalRounds !== null && round.round_number >= settings.totalRounds;
    db.prepare('UPDATE game_rooms SET status = ?, completed_at = ?, last_action_summary = ? WHERE id = ?').run(
      isFinalRound ? 'completed' : 'round_complete',
      isFinalRound ? now : null,
      `Round ${round.round_number} ended unanswered (0 pts)`,
      room.id
    );
    return getPublicRoomState(room.room_code)!;
  }

  db.prepare('UPDATE game_rounds SET consecutive_passes_after_max = ? WHERE id = ?').run(
    nextConsecutivePasses,
    round.id
  );
  db.prepare(
    'UPDATE game_rooms SET current_player_id = ?, turn_started_at = ?, last_action_summary = ? WHERE id = ?'
  ).run(
    opponent.id,
    now,
    `${caller.display_name} ${isTimeout ? 'timed out' : 'passed'} · ${opponent.display_name}'s turn`,
    room.id
  );

  return getPublicRoomState(room.room_code)!;
}

export function sweepExpiredTurns(): PublicRoomState[] {
  const activeRooms = db
    .prepare("SELECT room_code, settings_json, turn_started_at, current_player_id FROM game_rooms WHERE status = 'active'")
    .all() as Array<{
    room_code: string;
    settings_json: string;
    turn_started_at: string | null;
    current_player_id: string | null;
  }>;

  const updated: PublicRoomState[] = [];
  const nowMs = Date.now();

  for (const r of activeRooms) {
    const settings: RoomSettings = JSON.parse(r.settings_json);
    if (!settings.turnTimerSeconds || !r.turn_started_at || !r.current_player_id) continue;
    const elapsedSec = (nowMs - new Date(r.turn_started_at).getTime()) / 1000;
    if (elapsedSec >= settings.turnTimerSeconds + 0.5) {
      const player = db
        .prepare('SELECT user_id FROM game_players WHERE id = ?')
        .get(r.current_player_id) as { user_id: string } | undefined;
      if (player) {
        try {
          updated.push(passTurn(r.room_code, player.user_id, true));
        } catch {
          // Ignore race if state changed concurrently
        }
      }
    }
  }
  return updated;
}

export function listCustomPacks(): CustomWordPack[] {
  const rows = db
    .prepare(
      `SELECT cp.*, COUNT(wb.id) as word_count
       FROM custom_packs cp
       LEFT JOIN word_bank wb ON wb.pack_id = cp.id
       GROUP BY cp.id
       ORDER BY cp.created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    creator_user_id: string;
    creator_name: string;
    word_count: number;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    creatorUserId: r.creator_user_id,
    creatorName: r.creator_name,
    wordCount: r.word_count,
    createdAt: r.created_at,
  }));
}

export function createCustomPack(
  profile: PlayerProfile,
  nameRaw: string,
  descriptionRaw: string,
  words: CustomWordItem[]
): CustomWordPack {
  const name = nameRaw.trim().slice(0, 40);
  const description = descriptionRaw.trim().slice(0, 140);
  if (name.length < 2) throw new Error('Pack name must be at least 2 characters.');
  if (!Array.isArray(words) || words.length < 3) {
    throw new Error('Custom word packs need at least 3 words.');
  }

  const packId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO custom_packs (id, name, description, creator_user_id, creator_name, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(packId, name, description, profile.userId, profile.displayName, now);

    const insertWord = db.prepare(
      `INSERT INTO word_bank (id, word, category, difficulty, hints_json, aliases_json, attributes_json, mcqs_json, explanation, pack_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const item of words.slice(0, 50)) {
      const cleanWord = item.word.trim();
      const hints = item.hints.map((h) => h.trim()).filter(Boolean).slice(0, 5);
      while (hints.length < 5) {
        hints.push(`Clue ${hints.length + 1}: This custom entry belongs to ${name}.`);
      }
      insertWord.run(
        crypto.randomUUID(),
        cleanWord,
        name,
        item.difficulty || 'mixed',
        JSON.stringify(hints),
        JSON.stringify(item.aliases ?? []),
        JSON.stringify(item.attributes ?? {}),
        JSON.stringify([]),
        item.explanation?.trim() || `${cleanWord} is part of the custom "${name}" pack.`,
        packId,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    id: packId,
    name,
    description,
    creatorUserId: profile.userId,
    creatorName: profile.displayName,
    wordCount: Math.min(50, words.length),
    createdAt: now,
  };
}

export function getPlayerCareerStats(profile: PlayerProfile): PlayerCareerStats {
  const rows = db
    .prepare(
      `SELECT gp.score, gp.rounds_won, gp.correct_guesses, gp.total_guesses, gp.hints_used_on_wins,
              gr.id as room_id, gr.status as room_status
       FROM game_players gp
       JOIN game_rooms gr ON gr.id = gp.room_id
       WHERE gp.user_id = ? AND gr.status = 'completed'`
    )
    .all(profile.userId) as Array<{
    score: number;
    rounds_won: number;
    correct_guesses: number;
    total_guesses: number;
    hints_used_on_wins: number;
    room_id: string;
    room_status: string;
  }>;

  let matchesWon = 0;
  let totalPoints = 0;
  let roundsWon = 0;
  let correctGuesses = 0;
  let totalGuesses = 0;
  let hintsOnWins = 0;

  for (const r of rows) {
    totalPoints += r.score;
    roundsWon += r.rounds_won;
    correctGuesses += r.correct_guesses;
    totalGuesses += r.total_guesses;
    hintsOnWins += r.hints_used_on_wins;

    const opponents = db
      .prepare('SELECT score FROM game_players WHERE room_id = ? AND user_id <> ?')
      .all(r.room_id, profile.userId) as Array<{ score: number }>;
    if (opponents.length > 0 && opponents.every((o) => r.score > o.score)) {
      matchesWon += 1;
    }
  }

  // Best category across all won rounds by this user
  const catWins = db
    .prepare(
      `SELECT rnd.category, COUNT(*) as wins
       FROM game_rounds rnd
       JOIN game_players gp ON gp.id = rnd.winner_id
       WHERE gp.user_id = ?
       GROUP BY rnd.category
       ORDER BY wins DESC
       LIMIT 1`
    )
    .get(profile.userId) as { category: string; wins: number } | undefined;

  return {
    userId: profile.userId,
    displayName: profile.displayName,
    avatar: profile.avatar,
    locationLabel: profile.locationLabel,
    matchesPlayed: rows.length,
    matchesWon,
    roundsWon,
    totalPoints,
    correctGuesses,
    totalGuesses,
    accuracyPct: totalGuesses > 0 ? Math.round((correctGuesses / totalGuesses) * 100) : 0,
    avgHintsUsed: correctGuesses > 0 ? Number((hintsOnWins / correctGuesses).toFixed(1)) : 0,
    bestCategory: catWins?.category ?? null,
  };
}

export function getMatchHistory(userId?: string): MatchHistoryItem[] {
  const rooms = (userId
    ? db
        .prepare(
          `SELECT gr.* FROM game_rooms gr
           JOIN game_players gp ON gp.room_id = gr.id
           WHERE gp.user_id = ? AND gr.status = 'completed'
           ORDER BY COALESCE(gr.completed_at, gr.created_at) DESC
           LIMIT 20`
        )
        .all(userId)
    : db
        .prepare(
          `SELECT * FROM game_rooms
           WHERE status = 'completed'
           ORDER BY COALESCE(completed_at, created_at) DESC
           LIMIT 12`
        )
        .all()) as unknown as RoomRow[];

  return rooms.map((r) => {
    const settings: RoomSettings = JSON.parse(r.settings_json);
    const players = db
      .prepare('SELECT display_name, location_label, score, rounds_won FROM game_players WHERE room_id = ? ORDER BY seat ASC')
      .all(r.id) as Array<{ display_name: string; location_label: string; score: number; rounds_won: number }>;
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const isTie = sorted.length >= 2 && sorted[0].score === sorted[1].score;
    return {
      id: r.id,
      roomCode: r.room_code,
      mode: settings.gameMode,
      categoryLabel: settings.categoryLabel,
      roundsPlayed: r.current_round,
      winnerName: isTie ? null : sorted[0]?.display_name ?? null,
      isTie,
      players: players.map((p) => ({
        displayName: p.display_name,
        locationLabel: p.location_label,
        score: p.score,
        roundsWon: p.rounds_won,
      })),
      completedAt: r.completed_at ?? r.created_at,
    };
  });
}
