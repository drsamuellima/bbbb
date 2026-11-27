-- WORD BATTLE — Supabase PostgreSQL Schema & Row Level Security
-- Apply via Supabase CLI (`supabase db push`) or Supabase SQL Editor

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 32),
  avatar text not null default 'cartographer',
  location_label text not null default 'Global 🌍',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Word Bank (NEVER exposed directly to clients via RLS)
create table if not exists public.word_bank (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  category text not null,
  difficulty text not null check (difficulty in ('easy', 'mixed', 'hard', 'expert')),
  hints jsonb not null,
  aliases jsonb not null default '[]'::jsonb,
  attributes jsonb not null default '{}'::jsonb,
  mcqs jsonb not null default '[]'::jsonb,
  explanation text not null,
  created_at timestamptz not null default now()
);

alter table public.word_bank enable row level security;
-- Intentionally NO select policy for anon/authenticated roles.
-- Only Supabase Edge Functions using the Service Role Key can read word_bank.

-- 3. Game Rooms
create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  host_id uuid not null references public.profiles(id),
  status text not null check (status in ('waiting', 'active', 'round_complete', 'completed')) default 'waiting',
  settings jsonb not null,
  current_round integer not null default 0,
  current_player_id uuid,
  turn_started_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.game_rooms enable row level security;

-- 4. Game Players
create table if not exists public.game_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  display_name text not null,
  avatar text not null default 'cartographer',
  location_label text not null default 'Global 🌍',
  score integer not null default 0,
  rounds_won integer not null default 0,
  correct_guesses integer not null default 0,
  total_guesses integer not null default 0,
  seat smallint not null check (seat in (1, 2)),
  joined_at timestamptz not null default now(),
  unique(room_id, user_id),
  unique(room_id, seat)
);

alter table public.game_players enable row level security;

-- Players in a room can read the room and players, but NEVER mutate score/turn columns directly
create policy "Players can view rooms they participate in"
  on public.game_rooms for select
  to authenticated
  using (
    exists (
      select 1 from public.game_players gp
      where gp.room_id = game_rooms.id and gp.user_id = auth.uid()
    )
  );

create policy "Players can view participants in their rooms"
  on public.game_players for select
  to authenticated
  using (
    exists (
      select 1 from public.game_players self_gp
      where self_gp.room_id = game_players.room_id and self_gp.user_id = auth.uid()
    )
  );

-- 5. Game Rounds (secret_word_id restricted; public view exposes revealed answer only after completion)
create table if not exists public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  round_number integer not null,
  category text not null,
  difficulty text not null,
  secret_word_id uuid not null references public.word_bank(id),
  hints_revealed integer not null default 1,
  status text not null check (status in ('active', 'won', 'unanswered')) default 'active',
  winner_id uuid references public.game_players(id),
  points_awarded integer not null default 0,
  revealed_word text,
  revealed_explanation text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.game_rounds enable row level security;

-- Safe view for Realtime / client queries that hides secret_word_id while active
create or replace view public.public_game_rounds as
select
  id,
  room_id,
  round_number,
  category,
  difficulty,
  hints_revealed,
  status,
  winner_id,
  points_awarded,
  case when status <> 'active' then revealed_word else null end as revealed_word,
  case when status <> 'active' then revealed_explanation else null end as revealed_explanation,
  started_at,
  completed_at
from public.game_rounds;

-- 6. Game Actions
create table if not exists public.game_actions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  player_id uuid references public.game_players(id),
  action_type text not null,
  action_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.game_actions enable row level security;

create policy "Players can view actions in their rooms"
  on public.game_actions for select
  to authenticated
  using (
    exists (
      select 1 from public.game_players gp
      where gp.room_id = game_actions.room_id and gp.user_id = auth.uid()
    )
  );

-- Enable Supabase Realtime publications for live state synchronization
alter publication supabase_realtime add table public.game_rooms;
alter publication supabase_realtime add table public.game_players;
alter publication supabase_realtime add table public.game_actions;
