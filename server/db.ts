import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CURATED_WORD_BANK } from './wordBank.ts';

const isServerless = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : isServerless
    ? path.join(os.tmpdir(), 'word_battle_data')
    : path.resolve(process.cwd(), 'data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'word_battle.db');
export const db = new DatabaseSync(dbPath);

try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  // Ignore WAL errors on filesystems that do not support WAL
}
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    session_token TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'cartographer',
    location_label TEXT NOT NULL DEFAULT 'Global 🌍',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_packs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    creator_user_id TEXT NOT NULL,
    creator_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS word_bank (
    id TEXT PRIMARY KEY,
    word TEXT NOT NULL,
    category TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    hints_json TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    attributes_json TEXT NOT NULL,
    mcqs_json TEXT NOT NULL,
    explanation TEXT NOT NULL,
    pack_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS game_rooms (
    id TEXT PRIMARY KEY,
    room_code TEXT UNIQUE NOT NULL,
    host_user_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting',
    settings_json TEXT NOT NULL,
    current_round INTEGER NOT NULL DEFAULT 0,
    current_player_id TEXT,
    turn_started_at TEXT,
    last_action_summary TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS game_players (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'cartographer',
    location_label TEXT NOT NULL DEFAULT 'Global 🌍',
    score INTEGER NOT NULL DEFAULT 0,
    rounds_won INTEGER NOT NULL DEFAULT 0,
    correct_guesses INTEGER NOT NULL DEFAULT 0,
    total_guesses INTEGER NOT NULL DEFAULT 0,
    hints_used_on_wins INTEGER NOT NULL DEFAULT 0,
    connected INTEGER NOT NULL DEFAULT 0,
    seat INTEGER NOT NULL,
    joined_at TEXT NOT NULL,
    UNIQUE(room_id, user_id),
    UNIQUE(room_id, seat)
  );

  CREATE TABLE IF NOT EXISTS game_rounds (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
    round_number INTEGER NOT NULL,
    category TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    secret_word_id TEXT NOT NULL REFERENCES word_bank(id),
    hints_revealed INTEGER NOT NULL DEFAULT 1,
    max_hints INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'active',
    winner_id TEXT,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    active_mcq_json TEXT,
    asked_mcq_questions_json TEXT NOT NULL DEFAULT '[]',
    consecutive_passes_after_max INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    UNIQUE(room_id, round_number)
  );

  CREATE TABLE IF NOT EXISTS game_actions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
    round_id TEXT NOT NULL REFERENCES game_rounds(id) ON DELETE CASCADE,
    player_id TEXT,
    player_name TEXT,
    action_type TEXT NOT NULL,
    action_data_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS couple_rooms (
    id TEXT PRIMARY KEY,
    room_code TEXT UNIQUE NOT NULL,
    game_id TEXT NOT NULL,
    host_user_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting',
    total_rounds INTEGER NOT NULL DEFAULT 5,
    current_round INTEGER NOT NULL DEFAULT 0,
    sync_matches_count INTEGER NOT NULL DEFAULT 0,
    state_json TEXT NOT NULL,
    last_action_summary TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS couple_players (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES couple_rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'cartographer',
    location_label TEXT NOT NULL DEFAULT 'Global 🌍',
    score INTEGER NOT NULL DEFAULT 0,
    rounds_won INTEGER NOT NULL DEFAULT 0,
    matches_aligned INTEGER NOT NULL DEFAULT 0,
    connected INTEGER NOT NULL DEFAULT 0,
    seat INTEGER NOT NULL,
    joined_at TEXT NOT NULL,
    UNIQUE(room_id, user_id),
    UNIQUE(room_id, seat)
  );

  CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS story_chain_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    genre TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    turn_count INTEGER NOT NULL DEFAULT 0,
    max_turns INTEGER NOT NULL DEFAULT 14,
    entries_json TEXT NOT NULL,
    last_reminder TEXT,
    compiled_story TEXT,
    ending_offer TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_game_rooms_code ON game_rooms(room_code);
  CREATE INDEX IF NOT EXISTS idx_game_players_room ON game_players(room_id);
  CREATE INDEX IF NOT EXISTS idx_game_players_user ON game_players(user_id);
  CREATE INDEX IF NOT EXISTS idx_game_rounds_room ON game_rounds(room_id);
  CREATE INDEX IF NOT EXISTS idx_game_actions_round ON game_actions(round_id);
  CREATE INDEX IF NOT EXISTS idx_word_bank_cat ON word_bank(category, difficulty);
  CREATE INDEX IF NOT EXISTS idx_couple_rooms_code ON couple_rooms(room_code);
  CREATE INDEX IF NOT EXISTS idx_couple_players_room ON couple_players(room_id);
  CREATE INDEX IF NOT EXISTS idx_story_chain_user ON story_chain_sessions(user_id, created_at);
`);

let cachedCuratedWordCount: number | null = null;

export function seedCuratedWordBank(): number {
  const upsert = db.prepare(`
    INSERT INTO word_bank (
      id, word, category, difficulty, hints_json, aliases_json, attributes_json, mcqs_json, explanation, pack_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    ON CONFLICT(id) DO UPDATE SET
      word = excluded.word,
      category = excluded.category,
      difficulty = excluded.difficulty,
      hints_json = excluded.hints_json,
      aliases_json = excluded.aliases_json,
      attributes_json = excluded.attributes_json,
      mcqs_json = excluded.mcqs_json,
      explanation = excluded.explanation
  `);

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const entry of CURATED_WORD_BANK) {
      upsert.run(
        entry.id,
        entry.word,
        entry.category,
        entry.difficulty,
        JSON.stringify(entry.hints),
        JSON.stringify(entry.aliases),
        JSON.stringify(entry.attributes),
        JSON.stringify(entry.mcqs),
        entry.explanation,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const row = db.prepare('SELECT COUNT(*) as total FROM word_bank WHERE pack_id IS NULL').get() as { total: number };
  cachedCuratedWordCount = row.total;
  return row.total;
}

export function ensureCuratedWordBankSeeded(): number {
  if (cachedCuratedWordCount !== null) {
    return cachedCuratedWordCount;
  }
  const existing = db.prepare('SELECT COUNT(*) as total FROM word_bank WHERE pack_id IS NULL').get() as { total: number };
  if (existing.total >= CURATED_WORD_BANK.length) {
    cachedCuratedWordCount = existing.total;
    return existing.total;
  }
  return seedCuratedWordBank();
}
