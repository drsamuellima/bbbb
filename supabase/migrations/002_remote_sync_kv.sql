-- Optional shared KV sync table for serverless (Vercel) multi-instance deployments using Supabase
create table if not exists public.wb_kv_store (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
