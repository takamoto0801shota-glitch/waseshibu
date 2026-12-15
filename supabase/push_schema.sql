-- AstroFocus Web Push 用テーブル
-- Supabase Dashboard → SQL Editor で実行（既存 schema.sql に追記しても可）

-- Push 購読（端末ごと。同一 endpoint は1行）
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_unique unique (endpoint)
);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "Users can read own push subscriptions"
  on public.push_subscriptions for select
  using (auth.uid() = user_id);

create policy "Users can insert own push subscriptions"
  on public.push_subscriptions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own push subscriptions"
  on public.push_subscriptions for update
  using (auth.uid() = user_id);

create policy "Users can delete own push subscriptions"
  on public.push_subscriptions for delete
  using (auth.uid() = user_id);

-- サーバー側スケジュール（ends_at 基準で dispatch）
create table if not exists public.scheduled_pushes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  group_key text not null default 'default',
  dedupe_key text not null,
  fire_at timestamptz not null,
  title text not null,
  body text not null,
  url text not null default '/',
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'cancelled', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_pushes_user_dedupe unique (user_id, dedupe_key)
);

create index if not exists scheduled_pushes_dispatch_idx
  on public.scheduled_pushes (status, fire_at)
  where status = 'pending';

create index if not exists scheduled_pushes_user_group_idx
  on public.scheduled_pushes (user_id, group_key, status);

alter table public.scheduled_pushes enable row level security;

create policy "Users can read own scheduled pushes"
  on public.scheduled_pushes for select
  using (auth.uid() = user_id);

create policy "Users can insert own scheduled pushes"
  on public.scheduled_pushes for insert
  with check (auth.uid() = user_id);

create policy "Users can update own scheduled pushes"
  on public.scheduled_pushes for update
  using (auth.uid() = user_id);
