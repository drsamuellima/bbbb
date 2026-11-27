import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from './db.ts';
import type {
  SoloStorySession,
  StoryChainEntry,
  StoryChainGenre,
} from '../shared/coupleGames.ts';
import type { PlayerProfile } from '../shared/types.ts';

export const STORY_GENRES: StoryChainGenre[] = [
  'Random',
  'Mystery',
  'Sci-Fi',
  'Fantasy',
  'Cozy Romance',
  'Adventure',
  'Comedy',
  'Thriller',
];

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

export function isStoryAiConfigured(): boolean {
  return Boolean(aiClient);
}

export function isCompileStoryCommand(raw: string): boolean {
  const normalized = raw
    .trim()
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
  return normalized === 'READ FULL STORY' || normalized === 'COMPILE';
}

export function isStartPromptCommand(raw: string): { isStart: boolean; detectedGenre?: StoryChainGenre } {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (/^(start|begin|open)(\s+(a|the))?(\s+new)?\s+story[.!?]*$/i.test(lower)) {
    return { isStart: true };
  }
  for (const genre of STORY_GENRES) {
    if (genre === 'Random') continue;
    const gLower = genre.toLowerCase();
    if (
      lower === gLower ||
      lower === `start ${gLower}` ||
      lower === `start a ${gLower} story` ||
      lower === `genre: ${gLower}`
    ) {
      return { isStart: true, detectedGenre: genre };
    }
  }
  return { isStart: false };
}

export function userSignalsEnding(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    /\[\s*the\s+end\s*\]/i.test(raw) ||
    /\b(end\s+the\s+story|wrap\s+up\s+the\s+story|finish\s+the\s+story|last\s+sentence)\b/i.test(lower)
  );
}

export function compileStoryEntries(entries: StoryChainEntry[]): string {
  return entries
    .map((entry) => entry.sentence.replace(/\[THE END\]/gi, '').trim())
    .filter(Boolean)
    .join(' ');
}

const TITLE_ABBREVIATIONS = [
  'Mr.',
  'Mrs.',
  'Ms.',
  'Dr.',
  'Prof.',
  'Sr.',
  'Jr.',
  'St.',
  'vs.',
  'e.g.',
  'i.e.',
];

const FLEX_ABBREVIATIONS = ['etc.', 'U.S.', 'U.K.', 'a.m.', 'p.m.'];

export interface ParsedSentenceResult {
  validSentence: string;
  hadMultipleSentences: boolean;
  sentenceCount: number;
  ruleReminder: string | null;
}

export function parseStrictOneSentence(rawInput: string): ParsedSentenceResult {
  const cleaned = rawInput
    .replace(/\[THE END\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    throw new Error('Write one sentence to continue the story.');
  }

  let protectedText = cleaned;
  const tokens: string[] = [];

  for (const abbr of TITLE_ABBREVIATIONS) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}`, 'gi');
    protectedText = protectedText.replace(regex, (match) => {
      const token = `__ABBR_${tokens.length}__`;
      tokens.push(match);
      return token;
    });
  }

  // For abbreviations like a.m., p.m., etc., U.S.: keep internal dots safe,
  // and only keep trailing dot safe when not followed by a capitalized new sentence.
  for (const abbr of FLEX_ABBREVIATIONS) {
    const baseNoTrail = abbr.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const internalOnly = new RegExp(`\\b${baseNoTrail}(?=\\.(?:\\s+[A-Z]|$))`, 'gi');
    protectedText = protectedText.replace(internalOnly, (match) => {
      const token = `__ABBR_${tokens.length}__`;
      tokens.push(match);
      return token;
    });
    const fullEscaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const fullMidSentence = new RegExp(`\\b${fullEscaped}(?!\\s+[A-Z]|$)`, 'gi');
    protectedText = protectedText.replace(fullMidSentence, (match) => {
      const token = `__ABBR_${tokens.length}__`;
      tokens.push(match);
      return token;
    });
  }

  // Protect decimal numbers like 3.14 and ellipses ...
  protectedText = protectedText.replace(/\d\.\d/g, (match) => {
    const token = `__ABBR_${tokens.length}__`;
    tokens.push(match);
    return token;
  });
  protectedText = protectedText.replace(/\.{3}/g, (match) => {
    const token = `__ABBR_${tokens.length}__`;
    tokens.push(match);
    return token;
  });

  // Split into sentence chunks preserving ending punctuation and closing quotes
  const matches = protectedText.match(/[^.!?]+(?:[.!?]+["'”’)]*)?|[^.!?]+$/g) ?? [protectedText];
  const restored = matches
    .map((chunk) => {
      let out = chunk.trim();
      tokens.forEach((orig, idx) => {
        out = out.replaceAll(`__ABBR_${idx}__`, orig);
      });
      return out.trim();
    })
    .filter((s) => s.length > 0);

  let firstSentence = restored[0] ?? cleaned;
  if (!/[.!?]["'”’)]*$/.test(firstSentence)) {
    firstSentence = `${firstSentence}.`;
  }

  // Enforce reasonable single-sentence character cap
  if (firstSentence.length > 320) {
    firstSentence = `${firstSentence.slice(0, 317).trim()}...`;
  }

  const hadMultiple = restored.length > 1;
  return {
    validSentence: firstSentence,
    hadMultipleSentences: hadMultiple,
    sentenceCount: restored.length,
    ruleReminder: hadMultiple
      ? 'Rule reminder: Please stick to one sentence per turn — responding only to your first sentence.'
      : null,
  };
}

function buildSystemInstruction(genre: StoryChainGenre, nextTurnNumber: number, targetMaxTurns: number, shouldEndNow: boolean): string {
  const effectiveGenre = genre === 'Random' ? 'an evocative mystery, adventure, or literary fiction' : genre;
  return [
    'You are a collaborative storytelling partner playing a "Sentence Chain Story" game with the user.',
    '',
    'GAME RULES:',
    '1. Strict One-Sentence Limit: On your turn, write ONLY ONE single sentence. Never write two sentences, and never add introductory or closing chatter (such as "Great line!" or "Your turn!").',
    `2. Continuity & Pacing: Build directly on the previous sentence. Maintain established characters, tone (${effectiveGenre}), and facts while steadily advancing the plot toward a climax and eventual resolution.`,
    '3. Handling the Start:',
    '   - If opening the story (turn 1), write a compelling opening sentence that establishes a character, setting, and hook.',
    '   - If replying to an opening sentence, immediately write sentence #2.',
    '4. Never repeat prior sentences verbatim and avoid generic filler.',
    `5. Ending the Story: Current story is heading into turn ${nextTurnNumber} of ${targetMaxTurns}.`,
    shouldEndNow
      ? '   IMPORTANT: Conclude the story cleanly right now on this turn with a satisfying final sentence, then put "[THE END]" on a new line, followed by one brief line offering to start a new story or display the full compiled text.'
      : nextTurnNumber >= 12
        ? '   You are in the resolution window (turns 12-16). If the narrative reaches a natural closing beat, write the final sentence, add "[THE END]" on a new line, followed by a brief offer to start a new story or display the full compiled text.'
        : '   Do NOT end the story yet; keep building tension and forward momentum.',
  ].join('\n');
}

export interface AiStoryTurnOutput {
  sentence: string;
  isEnding: boolean;
  endingOffer: string | null;
}

export async function generateAiStorySentence(params: {
  genre: StoryChainGenre;
  entries: StoryChainEntry[];
  targetMaxTurns: number;
  requestEnd?: boolean;
}): Promise<AiStoryTurnOutput> {
  if (!aiClient) {
    throw new Error(
      'GEMINI_API_KEY is not configured on this server. Add GEMINI_API_KEY to play Solo AI Storyteller, or launch a 2-Player Live Sentence Chain room with a friend!'
    );
  }

  const nextTurnNumber = params.entries.length + 1;
  const shouldEndNow = Boolean(params.requestEnd || nextTurnNumber >= params.targetMaxTurns);
  const systemInstruction = buildSystemInstruction(
    params.genre,
    nextTurnNumber,
    params.targetMaxTurns,
    shouldEndNow
  );

  const storySoFar =
    params.entries.length === 0
      ? `Start a new ${params.genre === 'Random' ? 'captivating' : params.genre} story with Sentence 1.`
      : [
          `Genre: ${params.genre}`,
          `Story so far (${params.entries.length} sentence${params.entries.length === 1 ? '' : 's'}):`,
          ...params.entries.map((e) => `${e.turnNumber}. ${e.sentence}`),
          '',
          shouldEndNow
            ? `Write Turn ${nextTurnNumber} as the concluding final sentence, then "[THE END]" on a new line, then a brief offer.`
            : `Write ONLY Turn ${nextTurnNumber} as ONE single sentence continuing immediately from the last sentence.`,
        ].join('\n');

  const response = await aiClient.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: storySoFar,
    config: {
      systemInstruction,
      temperature: 0.85,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI storyteller returned an empty response. Please try again.');
  }

  const endMarkerMatch = rawText.match(/\[THE END\]/i);
  let storyPart = rawText;
  let endingOffer: string | null = null;
  let isEnding = false;

  if (endMarkerMatch && endMarkerMatch.index !== undefined) {
    isEnding = true;
    storyPart = rawText.slice(0, endMarkerMatch.index).trim();
    const afterMarker = rawText.slice(endMarkerMatch.index + endMarkerMatch[0].length).trim();
    endingOffer =
      afterMarker ||
      'Would you like to start a new story or display the full compiled text?';
  } else if (shouldEndNow) {
    isEnding = true;
    endingOffer = 'Would you like to start a new story or display the full compiled text?';
  }

  // Strip accidental numbering like "4. " if returned
  storyPart = storyPart.replace(/^\d+[.)]\s*/, '').trim();
  const parsed = parseStrictOneSentence(storyPart || rawText);

  return {
    sentence: parsed.validSentence,
    isEnding,
    endingOffer,
  };
}

// --- Solo AI Story Chain Persistence ---

interface StoryRow {
  id: string;
  user_id: string;
  title: string;
  genre: StoryChainGenre;
  status: 'active' | 'completed';
  turn_count: number;
  max_turns: number;
  entries_json: string;
  last_reminder: string | null;
  compiled_story: string | null;
  ending_offer: string | null;
  created_at: string;
  completed_at: string | null;
}

function toPublicSoloSession(row: StoryRow): SoloStorySession {
  let entries: StoryChainEntry[] = [];
  try {
    entries = JSON.parse(row.entries_json) as StoryChainEntry[];
  } catch {
    entries = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    genre: row.genre,
    status: row.status,
    turnCount: row.turn_count,
    maxTurns: row.max_turns,
    entries,
    lastReminder: row.last_reminder,
    compiledStory: row.compiled_story,
    endingOffer: row.ending_offer,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function buildStoryTitle(genre: StoryChainGenre, firstSentence: string): string {
  const words = firstSentence
    .replace(/[^a-zA-Z0-9'\s-]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');
  const prefix = genre === 'Random' ? 'Story' : genre;
  return words ? `${prefix}: ${words}...` : `${prefix} Chain`;
}

export function listSoloStorySessions(userId: string): SoloStorySession[] {
  const rows = db
    .prepare(
      `SELECT * FROM story_chain_sessions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(userId) as unknown as StoryRow[];
  return rows.map(toPublicSoloSession);
}

export function getSoloStorySession(userId: string, sessionId: string): SoloStorySession | null {
  const row = db
    .prepare('SELECT * FROM story_chain_sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, userId) as unknown as StoryRow | undefined;
  return row ? toPublicSoloSession(row) : null;
}

export function deleteSoloStorySession(userId: string, sessionId: string): void {
  db.prepare('DELETE FROM story_chain_sessions WHERE id = ? AND user_id = ?').run(sessionId, userId);
}

export async function createSoloStorySession(
  profile: PlayerProfile,
  options: {
    genre?: StoryChainGenre;
    maxTurns?: number;
    openingInput?: string;
  }
): Promise<SoloStorySession> {
  let genre: StoryChainGenre = STORY_GENRES.includes(options.genre as StoryChainGenre)
    ? (options.genre as StoryChainGenre)
    : 'Random';
  const maxTurns =
    typeof options.maxTurns === 'number' && options.maxTurns >= 12 && options.maxTurns <= 16
      ? Math.round(options.maxTurns)
      : 14;

  const entries: StoryChainEntry[] = [];
  let lastReminder: string | null = null;
  const now = new Date().toISOString();
  const trimmedInput = (options.openingInput ?? '').trim();

  if (trimmedInput) {
    const startCmd = isStartPromptCommand(trimmedInput);
    if (startCmd.isStart) {
      if (startCmd.detectedGenre) genre = startCmd.detectedGenre;
      const aiTurn = await generateAiStorySentence({
        genre,
        entries: [],
        targetMaxTurns: maxTurns,
      });
      entries.push({
        id: crypto.randomUUID(),
        turnNumber: 1,
        authorType: 'ai',
        authorId: 'ai_storyteller',
        authorName: 'AI Storyteller',
        sentence: aiTurn.sentence,
        createdAt: now,
      });
    } else {
      const parsed = parseStrictOneSentence(trimmedInput);
      lastReminder = parsed.ruleReminder;
      entries.push({
        id: crypto.randomUUID(),
        turnNumber: 1,
        authorType: 'player',
        authorId: profile.userId,
        authorName: profile.displayName,
        authorAvatar: profile.avatar,
        sentence: parsed.validSentence,
        ruleReminder: parsed.ruleReminder,
        createdAt: now,
      });

      const aiTurn = await generateAiStorySentence({
        genre,
        entries,
        targetMaxTurns: maxTurns,
      });
      entries.push({
        id: crypto.randomUUID(),
        turnNumber: 2,
        authorType: 'ai',
        authorId: 'ai_storyteller',
        authorName: 'AI Storyteller',
        sentence: aiTurn.sentence,
        isEnding: aiTurn.isEnding,
        createdAt: new Date().toISOString(),
      });
    }
  } else {
    // Genre/Theme selected -> AI writes compelling opening sentence (Rule 3)
    const aiTurn = await generateAiStorySentence({
      genre,
      entries: [],
      targetMaxTurns: maxTurns,
    });
    entries.push({
      id: crypto.randomUUID(),
      turnNumber: 1,
      authorType: 'ai',
      authorId: 'ai_storyteller',
      authorName: 'AI Storyteller',
      sentence: aiTurn.sentence,
      createdAt: now,
    });
  }

  const sessionId = crypto.randomUUID();
  const title = buildStoryTitle(genre, entries[0]?.sentence ?? 'New Story');

  db.prepare(
    `INSERT INTO story_chain_sessions (
      id, user_id, title, genre, status, turn_count, max_turns, entries_json, last_reminder, compiled_story, ending_offer, created_at, completed_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, NULL, NULL, ?, NULL)`
  ).run(
    sessionId,
    profile.userId,
    title,
    genre,
    entries.length,
    maxTurns,
    JSON.stringify(entries),
    lastReminder,
    now
  );

  return getSoloStorySession(profile.userId, sessionId)!;
}

export async function submitSoloStoryTurn(
  profile: PlayerProfile,
  sessionId: string,
  rawInput: string,
  options?: { requestEnd?: boolean }
): Promise<{ session: SoloStorySession; compiledOnly?: boolean; compiledParagraph?: string }> {
  const existing = getSoloStorySession(profile.userId, sessionId);
  if (!existing) {
    throw new Error('Story session not found.');
  }

  // Rule 6: READ FULL STORY or COMPILE
  if (isCompileStoryCommand(rawInput)) {
    const compiledParagraph = compileStoryEntries(existing.entries);
    db.prepare('UPDATE story_chain_sessions SET compiled_story = ?, last_reminder = NULL WHERE id = ?').run(
      compiledParagraph,
      existing.id
    );
    return {
      session: getSoloStorySession(profile.userId, existing.id)!,
      compiledOnly: true,
      compiledParagraph,
    };
  }

  if (existing.status === 'completed') {
    throw new Error('This story has reached [THE END]. Type COMPILE to read it cleanly or start a new story.');
  }

  const parsed = parseStrictOneSentence(rawInput);
  const nextEntries = [...existing.entries];
  const userTurnNum = nextEntries.length + 1;
  nextEntries.push({
    id: crypto.randomUUID(),
    turnNumber: userTurnNum,
    authorType: 'player',
    authorId: profile.userId,
    authorName: profile.displayName,
    authorAvatar: profile.avatar,
    sentence: parsed.validSentence,
    ruleReminder: parsed.ruleReminder,
    createdAt: new Date().toISOString(),
  });

  const userAskedToEnd = Boolean(options?.requestEnd || userSignalsEnding(rawInput));

  // If user themselves wrote the final turn at or past maxTurns, or explicitly requested immediate final wrap
  const aiTurn = await generateAiStorySentence({
    genre: existing.genre,
    entries: nextEntries,
    targetMaxTurns: existing.maxTurns,
    requestEnd: userAskedToEnd,
  });

  nextEntries.push({
    id: crypto.randomUUID(),
    turnNumber: nextEntries.length + 1,
    authorType: 'ai',
    authorId: 'ai_storyteller',
    authorName: 'AI Storyteller',
    sentence: aiTurn.sentence,
    isEnding: aiTurn.isEnding,
    createdAt: new Date().toISOString(),
  });

  const isDone = aiTurn.isEnding || nextEntries.length >= existing.maxTurns;
  const compiled = isDone ? compileStoryEntries(nextEntries) : null;
  const completedAt = isDone ? new Date().toISOString() : null;

  db.prepare(
    `UPDATE story_chain_sessions
     SET status = ?, turn_count = ?, entries_json = ?, last_reminder = ?, compiled_story = COALESCE(?, compiled_story), ending_offer = ?, completed_at = ?
     WHERE id = ?`
  ).run(
    isDone ? 'completed' : 'active',
    nextEntries.length,
    JSON.stringify(nextEntries),
    parsed.ruleReminder,
    compiled,
    isDone ? aiTurn.endingOffer ?? 'Start a new story or display the full compiled text.' : null,
    completedAt,
    existing.id
  );

  return {
    session: getSoloStorySession(profile.userId, existing.id)!,
  };
}
