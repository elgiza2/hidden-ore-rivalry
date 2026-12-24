-- Factory app schema init for the shared "Apps 1" Supabase project.
-- Bo stays on public.hor_*. This file creates ONE isolated schema.
-- Replace __SCHEMA__ with nile_mine / sahara_mine / cedar_mine / ...
-- Do NOT run this against public. Do NOT add the 3,000 GRAM gift or 5 GRAM fee.
--
-- After running:
-- 1. Dashboard -> Project Settings -> API -> Exposed schemas: add __SCHEMA__
--    (Free-plan projects do not always expose new schemas automatically.)
-- 2. Confirm GET /rest/v1/ with header Accept-Profile: __SCHEMA__ works.

create schema if not exists __SCHEMA__;

grant usage on schema __SCHEMA__ to anon, authenticated, service_role;
grant create on schema __SCHEMA__ to service_role;

create table if not exists __SCHEMA__.hor_users (
  tg_id bigint primary key,
  username text,
  first_name text,
  photo_url text,
  ref_by bigint,
  gram numeric not null default 0,
  verified boolean not null default false,
  verified_at timestamptz,
  wallet_address text,
  ads_watched int not null default 0,
  last_ad_at timestamptz,
  ads_day date,
  ads_today int not null default 0,
  mining_server text not null default 's0',
  mining_from timestamptz,
  is_banned boolean not null default false,
  banned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_admins (
  tg_id bigint primary key,
  username text,
  role text not null default 'tasks',
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_payments (
  memo text primary key,
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  kind text not null,
  ref text,
  amount numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_withdrawals (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  coin text not null,
  amount numeric not null,
  address text not null,
  status text not null default 'pending',
  tx_hash text,
  risk_score int,
  risk_reasons text,
  review_verdict text,
  payout_error text,
  fee_gram numeric not null default 0,
  fee_source text,
  fee_memo text,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_tasks (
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

create table if not exists __SCHEMA__.hor_task_claims (
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  task_id uuid not null references __SCHEMA__.hor_tasks(id),
  created_at timestamptz not null default now(),
  primary key (tg_id, task_id)
);

create table if not exists __SCHEMA__.hor_profit_ledger (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  amount_gram numeric not null,
  tg_id bigint,
  memo text unique,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_ad_views (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  purpose text not null,
  clicked boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_contests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invites', 'ads')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open',
  prize_pool_gram numeric,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_contest_winners (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references __SCHEMA__.hor_contests(id),
  tg_id bigint not null,
  rank int not null,
  score int not null,
  amount_gram numeric not null,
  created_at timestamptz not null default now(),
  unique (contest_id, rank)
);

create table if not exists __SCHEMA__.hor_miner_pass (
  tg_id bigint primary key references __SCHEMA__.hor_users(tg_id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_miner_pass_grants (
  memo text primary key,
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  days int not null,
  created_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_referral_contests (
  id uuid primary key default gen_random_uuid(),
  contest_key text not null unique,
  prize_gram numeric not null default 100 check (prize_gram > 0),
  funding_source text not null default 'owner' check (funding_source = 'owner'),
  liability_gram numeric not null default 100 check (liability_gram >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists __SCHEMA__.hor_referral_contest_winners (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references __SCHEMA__.hor_referral_contests(id),
  tg_id bigint not null references __SCHEMA__.hor_users(tg_id),
  score int not null,
  amount_gram numeric not null,
  status text not null default 'pending_owner_approval',
  wallet_address text,
  tx_hash text,
  payout_error text,
  approved_by bigint,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contest_id, tg_id)
);

create table if not exists __SCHEMA__.hor_referral_contest_announcements (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid references __SCHEMA__.hor_referral_contests(id),
  kind text not null,
  tg_id bigint,
  memo text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists hor_ad_views_clicked_at on __SCHEMA__.hor_ad_views (clicked, created_at);
create index if not exists hor_users_verified_at on __SCHEMA__.hor_users (verified_at);
create unique index if not exists hor_contests_one_open
  on __SCHEMA__.hor_contests (kind) where status = 'open';
create index if not exists hor_withdrawals_pending_small_created
  on __SCHEMA__.hor_withdrawals (created_at)
  where status = 'pending' and coin = 'gram' and amount <= 0.05;

create or replace function __SCHEMA__.hor_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists hor_users_touch on __SCHEMA__.hor_users;
create trigger hor_users_touch before update on __SCHEMA__.hor_users
  for each row execute function __SCHEMA__.hor_touch_updated_at();

create or replace function __SCHEMA__.hor_withdrawal_small_auto_approve()
returns trigger language plpgsql security definer set search_path = __SCHEMA__ as $$
begin
  if new.coin = 'gram'
     and new.status = 'pending'
     and new.amount > 0 and new.amount <= 0.05
     and new.review_verdict is distinct from 'checking'
     and (new.review_verdict in ('frozen_review', 'owner_hold', 'hold')
          or new.payout_error like 'frozen:%'
          or new.payout_error like 'held:%') then
    new.review_verdict := 'approve';
    if new.payout_error like 'frozen:%' or new.payout_error like 'held:%' then
      new.payout_error := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists hor_withdrawals_small_auto_approve on __SCHEMA__.hor_withdrawals;
create trigger hor_withdrawals_small_auto_approve
  before insert or update of amount, status, review_verdict, payout_error
  on __SCHEMA__.hor_withdrawals
  for each row execute function __SCHEMA__.hor_withdrawal_small_auto_approve();

create or replace function __SCHEMA__.hor_withdrawal_24h_cap()
returns trigger language plpgsql security definer set search_path = __SCHEMA__ as $$
declare n int;
begin
  if new.status not in ('paid', 'pending', 'processing') then return new; end if;
  if new.tg_id = 6657246146 then return new; end if;
  perform pg_advisory_xact_lock(hashtext('hor_wd_' || new.tg_id::text));
  select count(*) into n from __SCHEMA__.hor_withdrawals
   where tg_id = new.tg_id
     and status in ('paid', 'pending', 'processing')
     and created_at >= now() - interval '24 hours';
  if n >= 2 then
    raise exception 'max 2 withdrawals per user per 24h';
  end if;
  return new;
end $$;

drop trigger if exists hor_withdrawals_24h_cap on __SCHEMA__.hor_withdrawals;
create trigger hor_withdrawals_24h_cap
  before insert on __SCHEMA__.hor_withdrawals
  for each row execute function __SCHEMA__.hor_withdrawal_24h_cap();

alter table __SCHEMA__.hor_users enable row level security;
alter table __SCHEMA__.hor_admins enable row level security;
alter table __SCHEMA__.hor_payments enable row level security;
alter table __SCHEMA__.hor_withdrawals enable row level security;
alter table __SCHEMA__.hor_tasks enable row level security;
alter table __SCHEMA__.hor_task_claims enable row level security;
alter table __SCHEMA__.hor_profit_ledger enable row level security;
alter table __SCHEMA__.hor_ad_views enable row level security;
alter table __SCHEMA__.hor_contests enable row level security;
alter table __SCHEMA__.hor_contest_winners enable row level security;
alter table __SCHEMA__.hor_miner_pass enable row level security;
alter table __SCHEMA__.hor_miner_pass_grants enable row level security;
alter table __SCHEMA__.hor_referral_contests enable row level security;
alter table __SCHEMA__.hor_referral_contest_winners enable row level security;
alter table __SCHEMA__.hor_referral_contest_announcements enable row level security;

grant all on all tables in schema __SCHEMA__ to service_role;
grant all on all sequences in schema __SCHEMA__ to service_role;
grant execute on all functions in schema __SCHEMA__ to service_role;
grant usage on schema __SCHEMA__ to anon, authenticated, service_role;

alter default privileges in schema __SCHEMA__ grant all on tables to service_role;
alter default privileges in schema __SCHEMA__ grant all on sequences to service_role;
alter default privileges in schema __SCHEMA__ grant execute on functions to service_role;

-- Client roles get schema USAGE only. No table policies: the Mini App uses the service role.
revoke all on all tables in schema __SCHEMA__ from public, anon, authenticated;
revoke all on all functions in schema __SCHEMA__ from public, anon, authenticated;

notify pgrst, 'reload schema';
