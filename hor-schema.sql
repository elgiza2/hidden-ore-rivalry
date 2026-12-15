-- GRAM Miner (Hidden Ore Rivalry) — fresh-install schema (hor_* tables).
-- GRAM mining only; legacy columns (zro/energy/xp/spins/premium/game_*) and
-- hor_season_claims/hor_draw_entries are unused by the app and kept only so
-- existing installs do not break.
-- Run once in the shared Supabase project (Apps 1) SQL editor. Zero users
-- assumed; this creates NEW tables only and touches nothing else.
-- Server-only access: RLS on, no policies, service_role bypasses RLS.

create table if not exists public.hor_users (
  tg_id bigint primary key,
  username text,
  first_name text,
  photo_url text,
  ref_by bigint,
  position int not null default 0,
  energy int not null default 25,
  zro numeric not null default 0,
  gram numeric not null default 0,
  xp int not null default 0,
  spins int not null default 1,
  regen_from timestamptz not null default now(),
  verified boolean not null default false,
  verified_at timestamptz,
  premium boolean not null default false,
  wallet_address text,
  ads_watched int not null default 0,
  last_ad_at timestamptz,
  ads_day date,
  ads_today int not null default 0,
  chest_day date,
  mining_server text not null default 's0',
  mining_from timestamptz,
  game_started_at timestamptz,
  game_id text,
  game_day date,
  game_minutes_today int not null default 0,
  last_daily date,
  last_share date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hor_admins (
  tg_id bigint primary key,
  username text,
  role text not null default 'tasks',
  created_at timestamptz not null default now()
);

create table if not exists public.hor_payments (
  memo text primary key,
  tg_id bigint not null references public.hor_users(tg_id),
  kind text not null,
  ref text,
  amount numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists public.hor_withdrawals (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.hor_users(tg_id),
  coin text not null,
  amount numeric not null,
  address text not null,
  status text not null default 'pending',
  tx_hash text,
  risk_score int,
  risk_reasons text,
  review_verdict text,
  payout_error text,
  created_at timestamptz not null default now()
);

create table if not exists public.hor_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  url text not null,
  chat_id text,
  reward_energy int not null default 5,
  sort int not null default 50,
  active boolean not null default true,
  owner_tg bigint,
  pay_memo text unique,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.hor_task_claims (
  tg_id bigint not null references public.hor_users(tg_id),
  task_id uuid not null references public.hor_tasks(id),
  created_at timestamptz not null default now(),
  primary key (tg_id, task_id)
);

create table if not exists public.hor_season_claims (
  tg_id bigint not null references public.hor_users(tg_id),
  tier int not null,
  track text not null,
  created_at timestamptz not null default now(),
  primary key (tg_id, tier, track)
);

create table if not exists public.hor_draw_entries (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.hor_users(tg_id),
  draw_day date not null,
  created_at timestamptz not null default now(),
  unique (tg_id, draw_day)
);

-- Real-payout layer -------------------------------------------------------

-- Every real GRAM earned (activation, servers, task listing, ad revenue
-- logged in /101). 10% of the total funds payouts. Internal only.
create table if not exists public.hor_profit_ledger (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  amount_gram numeric not null,
  tg_id bigint,
  memo text unique,
  created_at timestamptz not null default now()
);

-- Click-verified ad views (contest scoring + daily chest audit).
create table if not exists public.hor_ad_views (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.hor_users(tg_id),
  purpose text not null,
  clicked boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists hor_ad_views_clicked_at on public.hor_ad_views (clicked, created_at);
create index if not exists hor_users_verified_at on public.hor_users (verified_at);

-- Two automatic biweekly contests: 'invites' (invitees who paid activation)
-- and 'ads' (click-verified views). Prize = min(10000, 10% of period profit).
create table if not exists public.hor_contests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invites', 'ads')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open',
  prize_pool_gram numeric,
  created_at timestamptz not null default now()
);
create unique index if not exists hor_contests_one_open
  on public.hor_contests (kind) where status = 'open';

create table if not exists public.hor_contest_winners (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.hor_contests(id),
  tg_id bigint not null,
  rank int not null,
  score int not null,
  amount_gram numeric not null,
  created_at timestamptz not null default now(),
  unique (contest_id, rank)
);

-- Invite reward (GRAM) when a referred friend first opens the app. The bot
-- credits the gram column directly in code; this RPC is kept in sync for
-- fresh installs / manual use. NOTE: on the live DB the old version credits
-- the legacy zro column until this file is re-run — the bot no longer calls it.
create or replace function public.hor_invite_reward(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  update public.hor_users set gram = gram + _amount, updated_at = now()
   where tg_id = _tg returning gram into bal;
  return coalesce(bal, 0);
end $$;

-- Keep updated_at fresh (the server uses it as an optimistic-lock token).
create or replace function public.hor_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists hor_users_touch on public.hor_users;
create trigger hor_users_touch before update on public.hor_users
  for each row execute function public.hor_touch_updated_at();

alter table public.hor_users enable row level security;
alter table public.hor_admins enable row level security;
alter table public.hor_payments enable row level security;
alter table public.hor_withdrawals enable row level security;
alter table public.hor_tasks enable row level security;
alter table public.hor_task_claims enable row level security;
alter table public.hor_season_claims enable row level security;
alter table public.hor_draw_entries enable row level security;
alter table public.hor_profit_ledger enable row level security;
alter table public.hor_ad_views enable row level security;
alter table public.hor_contests enable row level security;
alter table public.hor_contest_winners enable row level security;

grant all on public.hor_users, public.hor_admins, public.hor_payments, public.hor_withdrawals,
  public.hor_tasks, public.hor_task_claims, public.hor_season_claims, public.hor_draw_entries,
  public.hor_profit_ledger, public.hor_ad_views, public.hor_contests, public.hor_contest_winners
  to service_role;
notify pgrst, 'reload schema';
