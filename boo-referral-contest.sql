-- Boo referral contest (Hamza 2026-12-19): ONE 2-day contest, activated by
-- the first announcement tick (GET /api/public/zro/bot) after this file is
-- applied and the build is published. The top referrer by verified +
-- active referrals inside the window wins 100 GRAM; a tie at the top
-- splits the prize equally.
--
-- OWNER-FUNDED LIABILITY: the 100 GRAM prize is the owner's money, NOT
-- the internal payout pool (boo_profit_ledger). It is never auto-paid:
-- at close the winners are stored as pending_owner_approval, the owner is
-- notified, and a payout send happens only after the owner explicitly
-- approves AND the payout wallet actually holds enough GRAM.
--
-- Idempotent: safe to run more than once. Apply in the shared Supabase
-- project (Apps 1) SQL editor BEFORE publishing the app build and before
-- hitting the announcement tick (the tick refuses to activate/announce
-- until these tables exist). Touches nothing else; balances, withdrawals
-- and other apps' tables are untouched.

-- Ban flag used by the contest anti-fraud rules (banned invitees and
-- banned referrers count zero). verified_at is re-asserted for installs
-- that predate it.
alter table public.boo_users add column if not exists is_banned boolean not null default false;
alter table public.boo_users add column if not exists banned_at timestamptz;
alter table public.boo_users add column if not exists verified_at timestamptz;

create table if not exists public.boo_referral_contests (
  id uuid primary key default gen_random_uuid(),
  contest_key text not null unique,
  prize_gram numeric not null default 100 check (prize_gram > 0),
  -- The prize is always owner money; the check makes pool funding
  -- impossible to record by accident.
  funding_source text not null default 'owner' check (funding_source = 'owner'),
  liability_gram numeric not null default 100 check (liability_gram >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open'
    check (status in ('open', 'closing', 'closed_pending_approval', 'approved', 'paid', 'closed_no_winner')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.boo_referral_contest_winners (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.boo_referral_contests(id),
  tg_id bigint not null references public.boo_users(tg_id),
  score int not null check (score > 0),
  amount_gram numeric not null check (amount_gram > 0),
  -- pending_owner_approval -> (owner approves) -> processing -> paid.
  -- awaiting_wallet: winner has no linked wallet yet.
  -- approved_unfunded: owner approved but the payout wallet did not hold
  -- enough GRAM; nothing was sent, owner funds it and approves again.
  status text not null default 'pending_owner_approval'
    check (status in ('pending_owner_approval', 'awaiting_wallet', 'approved_unfunded', 'processing', 'paid')),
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

-- Announcement dedupe markers (launch/result community posts, per-user
-- broadcasts, owner notice, winner wallet notices). The unique memo is
-- claimed BEFORE sending (at-most-once), so no post or message can ever
-- repeat however many times the tick is hit.
create table if not exists public.boo_referral_contest_announcements (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid references public.boo_referral_contests(id),
  kind text not null,
  tg_id bigint,
  memo text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists boo_users_ref_verified
  on public.boo_users (ref_by, verified_at);
create index if not exists boo_referral_winners_contest_status
  on public.boo_referral_contest_winners (contest_id, status);
create index if not exists boo_referral_announcements_kind
  on public.boo_referral_contest_announcements (kind);

-- Keep updated_at fresh on the contest tables (own helper so this file
-- stands alone; EXECUTE revoked like the rest of the boo_* surface).
create or replace function public.boo_referral_contest_touch()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
revoke all on function public.boo_referral_contest_touch() from public, anon, authenticated;
drop trigger if exists boo_referral_contests_touch on public.boo_referral_contests;
create trigger boo_referral_contests_touch before update on public.boo_referral_contests
  for each row execute function public.boo_referral_contest_touch();
drop trigger if exists boo_referral_winners_touch on public.boo_referral_contest_winners;
create trigger boo_referral_winners_touch before update on public.boo_referral_contest_winners
  for each row execute function public.boo_referral_contest_touch();

-- Server-only access: RLS on, no policies, no client-role privileges.
alter table public.boo_referral_contests enable row level security;
alter table public.boo_referral_contest_winners enable row level security;
alter table public.boo_referral_contest_announcements enable row level security;
revoke all on public.boo_referral_contests, public.boo_referral_contest_winners,
  public.boo_referral_contest_announcements from public, anon, authenticated;
grant all on public.boo_referral_contests, public.boo_referral_contest_winners,
  public.boo_referral_contest_announcements to service_role;

notify pgrst, 'reload schema';
