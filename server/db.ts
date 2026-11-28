import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'word_battle.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Ensure tables exist on fresh environments while preserving existing word_battle.db rows
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      session_token TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      avatar TEXT NOT NULL DEFAULT 'cartographer',
      location_label TEXT NOT NULL DEFAULT 'Global 🌍',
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
      started_at TEXT,
      completed_at TEXT,
      UNIQUE(room_id, round_number)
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
  `);

  dbInstance = db;
  return db;
}

export function kvGet<T>(key: string, fallback: T): T {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function kvSet(key: string, value: unknown): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO kv_store (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}
