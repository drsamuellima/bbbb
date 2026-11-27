import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { db, ensureCuratedWordBankSeeded } from './db.ts';
import { COUPLE_GAMES_CATALOG, type CoupleGameId } from '../shared/coupleGames.ts';
import type { LiveRoomListing } from '../shared/social.ts';

export type RemoteStoreKind = 'upstash_kv' | 'postgres' | 'supabase' | 'sqlite_kv';

interface KvAdapter {
  kind: RemoteStoreKind;
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  deleteKey(key: string): Promise<void>;
}

const SUPABASE_BUCKET = 'word-battle-state';
const LIVE_ROOMS_KEY = 'wb:live_rooms';
const LIVE_ROOM_MAX_AGE_MS = 3 * 60 * 60 * 1000;

let cachedAdapter: KvAdapter | undefined;

export function resetRemoteStoreAdapterForTest(): void {
  cachedAdapter = undefined;
}

function isMissingTableError(msg: string | undefined, code?: string): boolean {
  const lower = (msg ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    lower.includes('pgrst205') ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist') ||
    lower.includes('relation "wb_kv_store"') ||
    lower.includes('schema cache')
  );
}

function encodeStorageKey(key: string): string {
  return `kv/${Buffer.from(key, 'utf8').toString('base64url')}.json`;
}

function createSqliteKvAdapter(): KvAdapter {
  return {
    kind: 'sqlite_kv',
    async getJson<T>(key: string): Promise<T | null> {
      const row = db
        .prepare('SELECT value_json FROM kv_store WHERE key = ?')
        .get(key) as { value_json: string } | undefined;
      if (!row) return null;
      try {
        return JSON.parse(row.value_json) as T;
      } catch {
        return null;
      }
    },
    async setJson(key: string, value: unknown): Promise<void> {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO kv_store (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`
      ).run(key, JSON.stringify(value), now);
    },
    async deleteKey(key: string): Promise<void> {
      db.prepare('DELETE FROM kv_store WHERE key = ?').run(key);
    },
  };
}

function sanitizePostgresConnectionString(connectionString: string, isLocal: boolean): string {
  if (isLocal) return connectionString;
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('sslrootcert');
    parsed.searchParams.delete('sslcert');
    parsed.searchParams.delete('sslkey');
    return parsed.toString();
  } catch {
    return connectionString
      .replace(/([?&])(sslmode|sslrootcert|sslcert|sslkey)=[^&]*/gi, '$1')
      .replace(/\?&/, '?')
      .replace(/[?&]+$/, '');
  }
}

function createPostgresAdapter(connectionString: string): KvAdapter {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('sslmode=disable');

  const cleanConnectionString = sanitizePostgresConnectionString(connectionString, isLocal);

  const pool = new Pool({
    connectionString: cleanConnectionString,
    max: 5,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 8000,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });

  let ensurePromise: Promise<void> | null = null;
  async function ensureTable(): Promise<void> {
    if (!ensurePromise) {
      ensurePromise = pool
        .query(
          `CREATE TABLE IF NOT EXISTS public.wb_kv_store (
            key text PRIMARY KEY,
            value jsonb NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now()
          );`
        )
        .then(() => undefined)
        .catch((err) => {
          ensurePromise = null;
          throw err;
        });
    }
    return ensurePromise;
  }

  return {
    kind: 'postgres',
    async getJson<T>(key: string): Promise<T | null> {
      await ensureTable();
      const res = await pool.query<{ value: T }>(
        'SELECT value FROM public.wb_kv_store WHERE key = $1',
        [key]
      );
      return res.rows[0]?.value ?? null;
    },
    async setJson(key: string, value: unknown): Promise<void> {
      await ensureTable();
      await pool.query(
        `INSERT INTO public.wb_kv_store (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET
           value = EXCLUDED.value,
           updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
    },
    async deleteKey(key: string): Promise<void> {
      await ensureTable();
      await pool.query('DELETE FROM public.wb_kv_store WHERE key = $1', [key]);
    },
  };
}

function createSupabaseAdapter(supabaseUrl: string, supabaseServiceKey: string): KvAdapter {
  const noCacheFetch: typeof fetch = (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let target: RequestInfo | URL = input;
    if ((method === 'GET' || method === 'HEAD') && rawUrl.includes('/storage/v1/')) {
      const sep = rawUrl.includes('?') ? '&' : '?';
      const busted = `${rawUrl}${sep}_cb=${Date.now()}`;
      target = input instanceof Request ? new Request(busted, input) : busted;
    }
    return fetch(target, {
      ...init,
      cache: 'no-store',
    });
  };

  const client: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: noCacheFetch },
  });

  let useStorageFallback = false;
  let bucketPromise: Promise<void> | null = null;

  async function ensureBucket(): Promise<void> {
    if (!bucketPromise) {
      bucketPromise = (async () => {
        const { error } = await client.storage.createBucket(SUPABASE_BUCKET, {
          public: false,
        });
        if (error) {
          const msg = error.message.toLowerCase();
          if (!msg.includes('already exists') && !msg.includes('duplicate')) {
            throw new Error(`Supabase bucket setup failed: ${error.message}`);
          }
        }
      })().catch((err) => {
        bucketPromise = null;
        throw err;
      });
    }
    return bucketPromise;
  }

  async function storageGetJson<T>(key: string): Promise<T | null> {
    await ensureBucket();
    const { data, error } = await client.storage.from(SUPABASE_BUCKET).download(encodeStorageKey(key));
    if (error || !data) return null;
    try {
      const text = await data.text();
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  async function storageSetJson(key: string, value: unknown): Promise<void> {
    await ensureBucket();
    const payload = JSON.stringify(value);
    const { error } = await client.storage.from(SUPABASE_BUCKET).upload(encodeStorageKey(key), payload, {
      upsert: true,
      contentType: 'application/json',
      cacheControl: '0',
    });
    if (error) {
      throw new Error(`Supabase Storage KV write failed: ${error.message}`);
    }
  }

  async function storageDeleteKey(key: string): Promise<void> {
    await ensureBucket();
    await client.storage.from(SUPABASE_BUCKET).remove([encodeStorageKey(key)]);
  }

  return {
    kind: 'supabase',
    async getJson<T>(key: string): Promise<T | null> {
      if (useStorageFallback) {
        return storageGetJson<T>(key);
      }
      const { data, error } = await client
        .from('wb_kv_store')
        .select('value')
        .eq('key', key)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error.message, error.code)) {
          useStorageFallback = true;
          return storageGetJson<T>(key);
        }
        return null;
      }
      if (!data) return null;
      return data.value as T;
    },
    async setJson(key: string, value: unknown): Promise<void> {
      if (useStorageFallback) {
        await storageSetJson(key, value);
        return;
      }
      const { error } = await client.from('wb_kv_store').upsert(
        {
          key,
          value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      if (error) {
        if (isMissingTableError(error.message, error.code)) {
          useStorageFallback = true;
          await storageSetJson(key, value);
          return;
        }
        throw new Error(`Supabase KV write failed: ${error.message}`);
      }
    },
    async deleteKey(key: string): Promise<void> {
      if (useStorageFallback) {
        await storageDeleteKey(key);
        return;
      }
      const { error } = await client.from('wb_kv_store').delete().eq('key', key);
      if (error && isMissingTableError(error.message, error.code)) {
        useStorageFallback = true;
        await storageDeleteKey(key);
      }
    },
  };
}

function createKvAdapter(): KvAdapter {
  const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const kvToken = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

  if (kvUrl && kvToken) {
    const endpoint = kvUrl.replace(/\/+$/, '');
    return {
      kind: 'upstash_kv',
      async getJson<T>(key: string): Promise<T | null> {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${kvToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['GET', key]),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { result?: string | null };
        if (!data.result) return null;
        return JSON.parse(data.result) as T;
      },
      async setJson(key: string, value: unknown, ttlSeconds = 604800): Promise<void> {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${kvToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['SET', key, JSON.stringify(value), 'EX', String(ttlSeconds)]),
        });
        if (!res.ok) {
          throw new Error(`Remote KV write failed (${res.status})`);
        }
      },
      async deleteKey(key: string): Promise<void> {
        await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${kvToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['DEL', key]),
        });
      },
    };
  }

  const pgUrl = (
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    ''
  ).trim();
  if (pgUrl) {
    return createPostgresAdapter(pgUrl);
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (supabaseUrl && supabaseServiceKey) {
    return createSupabaseAdapter(supabaseUrl, supabaseServiceKey);
  }

  return createSqliteKvAdapter();
}

const sqliteFallback = createSqliteKvAdapter();
let warnedRemoteFallback = false;

function isRemoteTransportOrCertError(err: unknown): boolean {
  const msg = ((err as Error)?.message ?? String(err ?? '')).toLowerCase();
  const code = ((err as { code?: string })?.code ?? '').toUpperCase();
  return (
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'ERR_TLS_CERT_ALTNAME_INVALID' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    msg.includes('self-signed certificate') ||
    msg.includes('certificate') ||
    msg.includes('fetch failed')
  );
}

function getAdapter(): KvAdapter {
  if (!cachedAdapter) {
    cachedAdapter = createKvAdapter();
  }
  return cachedAdapter;
}

export function hasRemoteStore(): boolean {
  return getAdapter().kind !== 'sqlite_kv';
}

export function getRemoteStoreKind(): 'upstash_kv' | 'postgres' | 'supabase' | null {
  const kind = getAdapter().kind;
  return kind === 'sqlite_kv' ? null : kind;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const adapter = getAdapter();
  try {
    return await adapter.getJson<T>(key);
  } catch (err) {
    if (adapter.kind !== 'sqlite_kv' && isRemoteTransportOrCertError(err)) {
      if (!warnedRemoteFallback) {
        warnedRemoteFallback = true;
        console.warn('[WORD BATTLE] Remote store read failed, falling back to local store:', (err as Error).message);
      }
      return sqliteFallback.getJson<T>(key);
    }
    throw err;
  }
}

export async function kvSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const adapter = getAdapter();
  try {
    await adapter.setJson(key, value, ttlSeconds);
  } catch (err) {
    if (adapter.kind !== 'sqlite_kv' && isRemoteTransportOrCertError(err)) {
      if (!warnedRemoteFallback) {
        warnedRemoteFallback = true;
        console.warn('[WORD BATTLE] Remote store write failed, falling back to local store:', (err as Error).message);
      }
      await sqliteFallback.setJson(key, value, ttlSeconds);
      return;
    }
    throw err;
  }
}

export async function kvDelete(key: string): Promise<void> {
  const adapter = getAdapter();
  try {
    await adapter.deleteKey(key);
  } catch (err) {
    if (adapter.kind !== 'sqlite_kv' && isRemoteTransportOrCertError(err)) {
      await sqliteFallback.deleteKey(key);
      return;
    }
    throw err;
  }
}

export interface RemoteProfileRecord {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
  updatedAt: string;
}

export async function pushRemoteProfile(profile: {
  userId: string;
  displayName: string;
  avatar: string;
  locationLabel: string;
}): Promise<void> {
  try {
    const record: RemoteProfileRecord = {
      userId: profile.userId,
      displayName: profile.displayName,
      avatar: profile.avatar,
      locationLabel: profile.locationLabel,
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`wb:profile:${profile.userId}`, record);
  } catch {
    // Non-fatal profile remote cache write
  }
}

export async function pullRemoteProfile(userId: string): Promise<RemoteProfileRecord | null> {
  try {
    const remote = await kvGet<RemoteProfileRecord>(`wb:profile:${userId}`);
    if (!remote || !remote.displayName) return null;
    db.prepare('UPDATE profiles SET display_name = ?, avatar = ?, location_label = ? WHERE id = ?').run(
      remote.displayName,
      remote.avatar || 'cartographer',
      remote.locationLabel || 'Global 🌍',
      userId
    );
    return remote;
  } catch {
    return null;
  }
}

async function updateLiveRoomsIndex(entry: LiveRoomListing | null, removeCode?: string): Promise<void> {
  try {
    const existing = (await kvGet<LiveRoomListing[]>(LIVE_ROOMS_KEY)) ?? [];
    const nowMs = Date.now();
    const targetCode = (entry?.roomCode ?? removeCode ?? '').toUpperCase();

    const filtered = existing.filter((item) => {
      if (targetCode && item.roomCode.toUpperCase() === targetCode) return false;
      const updatedMs = Date.parse(item.updatedAt);
      if (!Number.isFinite(updatedMs) || nowMs - updatedMs > LIVE_ROOM_MAX_AGE_MS) return false;
      return true;
    });

    if (entry) {
      filtered.unshift(entry);
    }

    await kvSet(LIVE_ROOMS_KEY, filtered.slice(0, 40), 10800);
  } catch {
    // Non-fatal index sync failure
  }
}

interface WordBattleSnapshot {
  v: 1;
  room: Record<string, unknown>;
  players: Array<Record<string, unknown>>;
  rounds: Array<Record<string, unknown>>;
  actions: Array<Record<string, unknown>>;
  profiles: Array<Record<string, unknown>>;
  customPacks: Array<Record<string, unknown>>;
  customWords: Array<Record<string, unknown>>;
}

interface CoupleRoomSnapshot {
  v: 1;
  room: Record<string, unknown>;
  players: Array<Record<string, unknown>>;
  profiles: Array<Record<string, unknown>>;
}

function upsertProfileSafely(p: Record<string, unknown>): void {
  const byId = db.prepare('SELECT id FROM profiles WHERE id = ?').get(String(p.id)) as
    | { id: string }
    | undefined;
  if (byId) {
    db.prepare('UPDATE profiles SET display_name = ?, avatar = ?, location_label = ? WHERE id = ?').run(
      String(p.display_name),
      String(p.avatar),
      String(p.location_label),
      String(p.id)
    );
    return;
  }
  const byToken = db
    .prepare('SELECT id FROM profiles WHERE session_token = ?')
    .get(String(p.session_token)) as { id: string } | undefined;
  if (!byToken) {
    db.prepare(
      'INSERT INTO profiles (id, session_token, display_name, avatar, location_label, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      String(p.id),
      String(p.session_token),
      String(p.display_name),
      String(p.avatar),
      String(p.location_label),
      String(p.created_at)
    );
  }
}

export async function pushWordBattleRoom(roomCode: string): Promise<void> {
  const code = roomCode.trim().toUpperCase();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!room) return;

  const roomId = String(room.id);
  const players = db.prepare('SELECT * FROM game_players WHERE room_id = ? ORDER BY seat ASC').all(roomId) as Array<
    Record<string, unknown>
  >;

  const statusRaw = String(room.status);
  const hostPlayer =
    players.find((p) => String(p.user_id) === String(room.host_user_id)) ?? players[0];

  let categoryLabel = 'Random';
  let modeLabel = 'competitive';
  try {
    const settings = JSON.parse(String(room.settings_json)) as {
      categoryLabel?: string;
      category?: string;
      gameMode?: string;
      difficulty?: string;
    };
    categoryLabel = settings.categoryLabel || settings.category || 'Random';
    modeLabel = `${settings.gameMode ?? 'competitive'} · ${settings.difficulty ?? 'mixed'}`;
  } catch {
    // Ignore malformed settings
  }

  const listing: LiveRoomListing | null =
    statusRaw === 'completed'
      ? null
      : {
          roomCode: code,
          kind: 'word_battle',
          title: `WORD BATTLE · ${categoryLabel}`,
          subtitle: modeLabel,
          hostUserId: String(room.host_user_id),
          hostName: String(hostPlayer?.display_name ?? 'Player 1'),
          hostAvatar: String(hostPlayer?.avatar ?? 'cartographer'),
          hostLocation: String(hostPlayer?.location_label ?? 'Global 🌍'),
          playerCount: players.length,
          status: statusRaw === 'waiting' ? 'waiting' : 'active',
          createdAt: String(room.created_at),
          updatedAt: new Date().toISOString(),
        };

  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') {
    await updateLiveRoomsIndex(listing, code);
    return;
  }

  const rounds = db.prepare('SELECT * FROM game_rounds WHERE room_id = ?').all(roomId) as Array<
    Record<string, unknown>
  >;
  const actions = db.prepare('SELECT * FROM game_actions WHERE room_id = ?').all(roomId) as Array<
    Record<string, unknown>
  >;

  const userIds = Array.from(new Set(players.map((p) => String(p.user_id))));
  const profiles: Array<Record<string, unknown>> = [];
  for (const uid of userIds) {
    const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(uid) as
      | Record<string, unknown>
      | undefined;
    if (row) profiles.push(row);
  }

  const customWords: Array<Record<string, unknown>> = [];
  const customPacks: Array<Record<string, unknown>> = [];
  const packIds = new Set<string>();

  try {
    const settings = JSON.parse(String(room.settings_json)) as { category?: string };
    if (settings.category?.startsWith('pack:')) {
      packIds.add(settings.category.slice(5));
    }
  } catch {
    // Ignore malformed settings
  }

  for (const r of rounds) {
    const wordRow = db
      .prepare('SELECT * FROM word_bank WHERE id = ? AND pack_id IS NOT NULL')
      .get(String(r.secret_word_id)) as Record<string, unknown> | undefined;
    if (wordRow) {
      customWords.push(wordRow);
      if (wordRow.pack_id) packIds.add(String(wordRow.pack_id));
    }
  }

  for (const pid of packIds) {
    const packRow = db.prepare('SELECT * FROM custom_packs WHERE id = ?').get(pid) as
      | Record<string, unknown>
      | undefined;
    if (packRow) customPacks.push(packRow);
    const words = db.prepare('SELECT * FROM word_bank WHERE pack_id = ?').all(pid) as Array<
      Record<string, unknown>
    >;
    for (const w of words) {
      if (!customWords.some((cw) => cw.id === w.id)) {
        customWords.push(w);
      }
    }
  }

  const snapshot: WordBattleSnapshot = {
    v: 1,
    room,
    players,
    rounds,
    actions,
    profiles,
    customPacks,
    customWords,
  };

  await adapter.setJson(`wb:room:${code}`, snapshot);
  await updateLiveRoomsIndex(listing, code);
}

export async function pullWordBattleRoom(roomCode: string): Promise<boolean> {
  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') return false;

  ensureCuratedWordBankSeeded();
  const code = roomCode.trim().toUpperCase();
  const snapshot = await adapter.getJson<WordBattleSnapshot>(`wb:room:${code}`);
  if (!snapshot || !snapshot.room) return false;

  db.exec('BEGIN');
  try {
    for (const p of snapshot.profiles ?? []) {
      upsertProfileSafely(p);
    }

    const upsertPack = db.prepare(`
      INSERT INTO custom_packs (id, name, description, creator_user_id, creator_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description
    `);
    for (const pk of snapshot.customPacks ?? []) {
      upsertPack.run(
        String(pk.id),
        String(pk.name),
        String(pk.description ?? ''),
        String(pk.creator_user_id),
        String(pk.creator_name),
        String(pk.created_at)
      );
    }

    const upsertWord = db.prepare(`
      INSERT INTO word_bank (id, word, category, difficulty, hints_json, aliases_json, attributes_json, mcqs_json, explanation, pack_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        word = excluded.word,
        hints_json = excluded.hints_json,
        aliases_json = excluded.aliases_json,
        attributes_json = excluded.attributes_json,
        mcqs_json = excluded.mcqs_json,
        explanation = excluded.explanation
    `);
    for (const w of snapshot.customWords ?? []) {
      upsertWord.run(
        String(w.id),
        String(w.word),
        String(w.category),
        String(w.difficulty),
        String(w.hints_json),
        String(w.aliases_json),
        String(w.attributes_json),
        String(w.mcqs_json),
        String(w.explanation),
        w.pack_id ? String(w.pack_id) : null,
        String(w.created_at)
      );
    }

    const r = snapshot.room;
    db.prepare(`
      INSERT INTO game_rooms (
        id, room_code, host_user_id, status, settings_json, current_round, current_player_id,
        turn_started_at, last_action_summary, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        settings_json = excluded.settings_json,
        current_round = excluded.current_round,
        current_player_id = excluded.current_player_id,
        turn_started_at = excluded.turn_started_at,
        last_action_summary = excluded.last_action_summary,
        completed_at = excluded.completed_at
    `).run(
      String(r.id),
      String(r.room_code),
      String(r.host_user_id),
      String(r.status),
      String(r.settings_json),
      Number(r.current_round ?? 0),
      r.current_player_id ? String(r.current_player_id) : null,
      r.turn_started_at ? String(r.turn_started_at) : null,
      r.last_action_summary ? String(r.last_action_summary) : null,
      String(r.created_at),
      r.completed_at ? String(r.completed_at) : null
    );

    const upsertPlayer = db.prepare(`
      INSERT INTO game_players (
        id, room_id, user_id, display_name, avatar, location_label, score, rounds_won,
        correct_guesses, total_guesses, hints_used_on_wins, connected, seat, joined_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        avatar = excluded.avatar,
        location_label = excluded.location_label,
        score = excluded.score,
        rounds_won = excluded.rounds_won,
        correct_guesses = excluded.correct_guesses,
        total_guesses = excluded.total_guesses,
        hints_used_on_wins = excluded.hints_used_on_wins,
        connected = excluded.connected,
        seat = excluded.seat
    `);
    for (const pl of snapshot.players ?? []) {
      upsertPlayer.run(
        String(pl.id),
        String(pl.room_id),
        String(pl.user_id),
        String(pl.display_name),
        String(pl.avatar),
        String(pl.location_label),
        Number(pl.score ?? 0),
        Number(pl.rounds_won ?? 0),
        Number(pl.correct_guesses ?? 0),
        Number(pl.total_guesses ?? 0),
        Number(pl.hints_used_on_wins ?? 0),
        Number(pl.connected ?? 0),
        Number(pl.seat),
        String(pl.joined_at)
      );
    }

    const upsertRound = db.prepare(`
      INSERT INTO game_rounds (
        id, room_id, round_number, category, difficulty, secret_word_id, hints_revealed,
        max_hints, status, winner_id, points_awarded, active_mcq_json, asked_mcq_questions_json,
        consecutive_passes_after_max, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        hints_revealed = excluded.hints_revealed,
        status = excluded.status,
        winner_id = excluded.winner_id,
        points_awarded = excluded.points_awarded,
        active_mcq_json = excluded.active_mcq_json,
        asked_mcq_questions_json = excluded.asked_mcq_questions_json,
        consecutive_passes_after_max = excluded.consecutive_passes_after_max,
        completed_at = excluded.completed_at
    `);
    for (const rd of snapshot.rounds ?? []) {
      upsertRound.run(
        String(rd.id),
        String(rd.room_id),
        Number(rd.round_number),
        String(rd.category),
        String(rd.difficulty),
        String(rd.secret_word_id),
        Number(rd.hints_revealed),
        Number(rd.max_hints),
        String(rd.status),
        rd.winner_id ? String(rd.winner_id) : null,
        Number(rd.points_awarded ?? 0),
        rd.active_mcq_json ? String(rd.active_mcq_json) : null,
        String(rd.asked_mcq_questions_json ?? '[]'),
        Number(rd.consecutive_passes_after_max ?? 0),
        String(rd.started_at),
        rd.completed_at ? String(rd.completed_at) : null
      );
    }

    const insertAction = db.prepare(`
      INSERT OR IGNORE INTO game_actions (
        id, room_id, round_id, player_id, player_name, action_type, action_data_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const act of snapshot.actions ?? []) {
      insertAction.run(
        String(act.id),
        String(act.room_id),
        String(act.round_id),
        act.player_id ? String(act.player_id) : null,
        act.player_name ? String(act.player_name) : null,
        String(act.action_type),
        String(act.action_data_json),
        String(act.created_at)
      );
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function pushCoupleRoom(roomCode: string): Promise<void> {
  const code = roomCode.trim().toUpperCase();
  const room = db.prepare('SELECT * FROM couple_rooms WHERE room_code = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!room) return;

  const roomId = String(room.id);
  const players = db.prepare('SELECT * FROM couple_players WHERE room_id = ? ORDER BY seat ASC').all(roomId) as Array<
    Record<string, unknown>
  >;

  const statusRaw = String(room.status);
  const gameId = String(room.game_id) as CoupleGameId;
  const gameDef = COUPLE_GAMES_CATALOG.find((g) => g.id === gameId);
  const hostPlayer =
    players.find((p) => String(p.user_id) === String(room.host_user_id)) ?? players[0];

  const listing: LiveRoomListing | null =
    statusRaw === 'completed'
      ? null
      : {
          roomCode: code,
          kind: 'couple_game',
          title: gameDef?.title ?? 'Couple Game',
          subtitle: `${gameDef?.category ?? 'Couple'} · ${Number(room.total_rounds ?? 5)} rounds`,
          hostUserId: String(room.host_user_id),
          hostName: String(hostPlayer?.display_name ?? 'Player 1'),
          hostAvatar: String(hostPlayer?.avatar ?? 'cartographer'),
          hostLocation: String(hostPlayer?.location_label ?? 'Global 🌍'),
          playerCount: players.length,
          status: statusRaw === 'waiting' ? 'waiting' : 'active',
          createdAt: String(room.created_at),
          updatedAt: new Date().toISOString(),
        };

  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') {
    await updateLiveRoomsIndex(listing, code);
    return;
  }

  const userIds = Array.from(new Set(players.map((p) => String(p.user_id))));
  const profiles: Array<Record<string, unknown>> = [];
  for (const uid of userIds) {
    const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(uid) as
      | Record<string, unknown>
      | undefined;
    if (row) profiles.push(row);
  }

  const snapshot: CoupleRoomSnapshot = {
    v: 1,
    room,
    players,
    profiles,
  };

  await adapter.setJson(`wb:couple:${code}`, snapshot);
  await updateLiveRoomsIndex(listing, code);
}

export async function pullCoupleRoom(roomCode: string): Promise<boolean> {
  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') return false;

  const code = roomCode.trim().toUpperCase();
  const snapshot = await adapter.getJson<CoupleRoomSnapshot>(`wb:couple:${code}`);
  if (!snapshot || !snapshot.room) return false;

  db.exec('BEGIN');
  try {
    for (const p of snapshot.profiles ?? []) {
      upsertProfileSafely(p);
    }

    const r = snapshot.room;
    db.prepare(`
      INSERT INTO couple_rooms (
        id, room_code, game_id, host_user_id, status, total_rounds, current_round,
        sync_matches_count, state_json, last_action_summary, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        game_id = excluded.game_id,
        status = excluded.status,
        total_rounds = excluded.total_rounds,
        current_round = excluded.current_round,
        sync_matches_count = excluded.sync_matches_count,
        state_json = excluded.state_json,
        last_action_summary = excluded.last_action_summary,
        completed_at = excluded.completed_at
    `).run(
      String(r.id),
      String(r.room_code),
      String(r.game_id),
      String(r.host_user_id),
      String(r.status),
      Number(r.total_rounds),
      Number(r.current_round),
      Number(r.sync_matches_count ?? 0),
      String(r.state_json),
      r.last_action_summary ? String(r.last_action_summary) : null,
      String(r.created_at),
      r.completed_at ? String(r.completed_at) : null
    );

    const upsertPlayer = db.prepare(`
      INSERT INTO couple_players (
        id, room_id, user_id, display_name, avatar, location_label, score, rounds_won,
        matches_aligned, connected, seat, joined_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        avatar = excluded.avatar,
        location_label = excluded.location_label,
        score = excluded.score,
        rounds_won = excluded.rounds_won,
        matches_aligned = excluded.matches_aligned,
        connected = excluded.connected,
        seat = excluded.seat
    `);
    for (const pl of snapshot.players ?? []) {
      upsertPlayer.run(
        String(pl.id),
        String(pl.room_id),
        String(pl.user_id),
        String(pl.display_name),
        String(pl.avatar),
        String(pl.location_label),
        Number(pl.score ?? 0),
        Number(pl.rounds_won ?? 0),
        Number(pl.matches_aligned ?? 0),
        Number(pl.connected ?? 0),
        Number(pl.seat),
        String(pl.joined_at)
      );
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function pushCustomPack(packId: string): Promise<void> {
  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') return;

  const pack = db.prepare('SELECT * FROM custom_packs WHERE id = ?').get(packId) as
    | Record<string, unknown>
    | undefined;
  if (!pack) return;

  const words = db.prepare('SELECT * FROM word_bank WHERE pack_id = ?').all(packId) as Array<
    Record<string, unknown>
  >;

  await adapter.setJson(`wb:pack:${packId}`, { pack, words });
  const ids = (await adapter.getJson<string[]>('wb:packs:index')) ?? [];
  if (!ids.includes(packId)) {
    ids.unshift(packId);
    await adapter.setJson('wb:packs:index', ids.slice(0, 50));
  }
}

export async function pullCustomPacks(): Promise<void> {
  const adapter = getAdapter();
  if (adapter.kind === 'sqlite_kv') return;

  const ids = (await adapter.getJson<string[]>('wb:packs:index')) ?? [];
  if (ids.length === 0) return;

  for (const id of ids) {
    const existing = db.prepare('SELECT id FROM custom_packs WHERE id = ?').get(id);
    if (existing) continue;
    const bundle = await adapter.getJson<{
      pack: Record<string, unknown>;
      words: Array<Record<string, unknown>>;
    }>(`wb:pack:${id}`);
    if (!bundle?.pack) continue;

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT OR IGNORE INTO custom_packs (id, name, description, creator_user_id, creator_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        String(bundle.pack.id),
        String(bundle.pack.name),
        String(bundle.pack.description ?? ''),
        String(bundle.pack.creator_user_id),
        String(bundle.pack.creator_name),
        String(bundle.pack.created_at)
      );

      const insertWord = db.prepare(`
        INSERT OR IGNORE INTO word_bank (id, word, category, difficulty, hints_json, aliases_json, attributes_json, mcqs_json, explanation, pack_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const w of bundle.words ?? []) {
        insertWord.run(
          String(w.id),
          String(w.word),
          String(w.category),
          String(w.difficulty),
          String(w.hints_json),
          String(w.aliases_json),
          String(w.attributes_json),
          String(w.mcqs_json),
          String(w.explanation),
          w.pack_id ? String(w.pack_id) : null,
          String(w.created_at)
        );
      }
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
    }
  }
}
