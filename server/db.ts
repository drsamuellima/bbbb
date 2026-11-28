import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance: DatabaseSync | null = null;

function isDirectoryWritable(dir: string): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const testFile = path.join(dir, `.write-probe-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.writeFileSync(testFile, 'ok');
    fs.unlinkSync(testFile);
    return true;
  } catch {
    return false;
  }
}

function isServerless(): boolean {
  return Boolean(
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT ||
    process.env.NOW_REGION ||
    process.env.VERCEL_ENV
  );
}

function resolveDatabasePath(): { dbPath: string; isMemory: boolean } {
  const standardDataDir = path.resolve(process.cwd(), 'data');

  // If local development / persistent server and data/ is writable, use standard path
  if (!isServerless() && isDirectoryWritable(standardDataDir)) {
    return {
      dbPath: path.join(standardDataDir, 'word_battle.db'),
      isMemory: false,
    };
  }

  // In Vercel / AWS Lambda serverless or read-only deployments, use os.tmpdir()
  try {
    const tmpDir = path.join(os.tmpdir(), 'shortdistance_data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    const tmpDbPath = path.join(tmpDir, 'word_battle.db');

    // On cold start, copy the bundled template database if present
    if (!fs.existsSync(tmpDbPath)) {
      const candidates = [
        path.resolve(process.cwd(), 'data', 'word_battle.db'),
        path.resolve(__dirname, '..', 'data', 'word_battle.db'),
        path.resolve(__dirname, 'data', 'word_battle.db'),
        path.resolve(process.cwd(), 'word_battle.db'),
      ];
      for (const cand of candidates) {
        if (fs.existsSync(cand)) {
          try {
            const stat = fs.statSync(cand);
            if (stat.size > 0) {
              fs.copyFileSync(cand, tmpDbPath);
              break;
            }
          } catch {
            // continue checking other candidates
          }
        }
      }
    }

    return { dbPath: tmpDbPath, isMemory: false };
  } catch (err) {
    console.warn('Unable to allocate database in os.tmpdir(), falling back to :memory:', err);
    return { dbPath: ':memory:', isMemory: true };
  }
}

function seedWordBankIfEmpty(db: DatabaseSync): void {
  try {
    const row = db.prepare('SELECT count(*) as cnt FROM word_bank').get() as { cnt: number } | undefined;
    if (row && row.cnt > 0) return;

    const possibleJsonPaths = [
      path.resolve(__dirname, 'defaultWordBank.json'),
      path.resolve(__dirname, '..', 'server', 'defaultWordBank.json'),
      path.resolve(process.cwd(), 'server', 'defaultWordBank.json'),
      path.resolve(process.cwd(), 'defaultWordBank.json'),
    ];
    let wordList: any[] = [];
    for (const p of possibleJsonPaths) {
      if (fs.existsSync(p)) {
        try {
          const raw = fs.readFileSync(p, 'utf-8');
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            wordList = parsed;
            break;
          }
        } catch {
          // continue search
        }
      }
    }

    if (wordList.length > 0) {
      const insert = db.prepare(`
        INSERT OR IGNORE INTO word_bank (
          id, word, category, difficulty, hints_json, aliases_json, attributes_json, mcqs_json, explanation, pack_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      db.exec('BEGIN TRANSACTION;');
      for (const w of wordList) {
        insert.run(
          w.id,
          w.word,
          w.category,
          w.difficulty,
          w.hints_json,
          w.aliases_json,
          w.attributes_json,
          w.mcqs_json,
          w.explanation,
          w.pack_id ?? null,
          w.created_at || new Date().toISOString()
        );
      }
      db.exec('COMMIT;');
    }
  } catch (err) {
    console.warn('Word bank seeding notice:', err);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const { dbPath, isMemory } = resolveDatabasePath();
  let db: DatabaseSync;

  if (isMemory) {
    db = new DatabaseSync(':memory:');
  } else {
    try {
      db = new DatabaseSync(dbPath);
    } catch (diskErr) {
      console.warn(`Failed to open SQLite database at ${dbPath}, falling back to :memory:`, diskErr);
      db = new DatabaseSync(':memory:');
    }
  }

  try {
    db.exec('PRAGMA foreign_keys = ON;');
  } catch {
    // optional foreign keys pragma
  }

  // Gracefully attempt WAL mode, falling back to standard journal if WAL isn't supported on tmpfs
  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch {
    try {
      db.exec('PRAGMA journal_mode = DELETE;');
    } catch {
      // ignore
    }
  }

  // Ensure tables exist on fresh environments while preserving existing rows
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

  seedWordBankIfEmpty(db);

  dbInstance = db;
  return db;
}

export function kvGet<T>(key: string, fallback: T): T {
  try {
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
  } catch (err) {
    console.warn(`kvGet fallback for key ${key}:`, err);
    return fallback;
  }
}

export function kvSet(key: string, value: unknown): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO kv_store (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run(key, JSON.stringify(value), new Date().toISOString());
  } catch (err) {
    console.warn(`kvSet error for key ${key}:`, err);
  }
}

