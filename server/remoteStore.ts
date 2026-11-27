import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db, ensureCuratedWordBankSeeded } from './db.ts';

interface KvAdapter {
  kind: 'upstash_kv' | 'supabase';
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
}

let cachedAdapter: KvAdapter | null | undefined;

function createKvAdapter(): KvAdapter | null {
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
    };
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (supabaseUrl && supabaseServiceKey) {
    const client: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return {
      kind: 'supabase',
      async getJson<T>(key: string): Promise<T | null> {
        const { data, error } = await client
          .from('wb_kv_store')
          .select('value')
          .eq('key', key)
          .maybeSingle();
        if (error || !data) return null;
        return data.value as T;
      },
      async setJson(key: string, value: unknown): Promise<void> {
        const { error } = await client.from('wb_kv_store').upsert(
          {
            key,
            value,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
        if (error) {
          throw new Error(`Supabase KV write failed: ${error.message}`);
        }
      },
    };
  }

  return null;
}

function getAdapter(): KvAdapter | null {
  if (cachedAdapter === undefined) {
    cachedAdapter = createKvAdapter();
  }
  return cachedAdapter;
}

export function hasRemoteStore(): boolean {
  return getAdapter() !== null;
}

export function getRemoteStoreKind(): 'upstash_kv' | 'supabase' | null {
  return getAdapter()?.kind ?? null;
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
  const adapter = getAdapter();
  if (!adapter) return;

  const code = roomCode.trim().toUpperCase();
  const room = db.prepare('SELECT * FROM game_rooms WHERE room_code = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!room) return;

  const roomId = String(room.id);
  const players = db.prepare('SELECT * FROM game_players WHERE room_id = ?').all(roomId) as Array<
    Record<string, unknown>
  >;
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
}

export async function pullWordBattleRoom(roomCode: string): Promise<boolean> {
  const adapter = getAdapter();
  if (!adapter) return false;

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
  const adapter = getAdapter();
  if (!adapter) return;

  const code = roomCode.trim().toUpperCase();
  const room = db.prepare('SELECT * FROM couple_rooms WHERE room_code = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!room) return;

  const roomId = String(room.id);
  const players = db.prepare('SELECT * FROM couple_players WHERE room_id = ?').all(roomId) as Array<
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

  const snapshot: CoupleRoomSnapshot = {
    v: 1,
    room,
    players,
    profiles,
  };

  await adapter.setJson(`wb:couple:${code}`, snapshot);
}

export async function pullCoupleRoom(roomCode: string): Promise<boolean> {
  const adapter = getAdapter();
  if (!adapter) return false;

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
  if (!adapter) return;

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
  if (!adapter) return;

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
