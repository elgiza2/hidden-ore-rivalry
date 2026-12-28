-- Boo fresh install (2026-12-23): separate boo_* tables, ZERO users, no Boo-origin users copied.
-- Gift 3000/fee 5 preserved but funded-gated OFF (boo-gift-gate.sql section).
-- Run once in Apps 1 SQL editor. Idempotent.

-- ===== boo-schema.sql =====
-- GRAM Miner (Hidden Ore Rivalry) — fresh-install schema (boo_* tables).
-- GRAM mining only; legacy columns (zro/energy/xp/spins/premium/game_*) and
-- boo_season_claims/boo_draw_entries are unused by the app and kept only so
-- existing installs do not break.
-- Run once in the shared Supabase project (Apps 1) SQL editor. Zero users
-- assumed; this creates NEW tables only and touches nothing else.
-- Server-only access: RLS on, no policies, service_role bypasses RLS.

create table if not exists public.boo_users (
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

create table if not exists public.boo_admins (
  tg_id bigint primary key,
  username text,
  role text not null default 'tasks',
  created_at timestamptz not null default now()
);

create table if not exists public.boo_payments (
  memo text primary key,
  tg_id bigint not null references public.boo_users(tg_id),
  kind text not null,
  ref text,
  amount numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists public.boo_withdrawals (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.boo_users(tg_id),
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

create table if not exists public.boo_tasks (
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

create table if not exists public.boo_task_claims (
  tg_id bigint not null references public.boo_users(tg_id),
  task_id uuid not null references public.boo_tasks(id),
  created_at timestamptz not null default now(),
  primary key (tg_id, task_id)
);

create table if not exists public.boo_season_claims (
  tg_id bigint not null references public.boo_users(tg_id),
  tier int not null,
  track text not null,
  created_at timestamptz not null default now(),
  primary key (tg_id, tier, track)
);

create table if not exists public.boo_draw_entries (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.boo_users(tg_id),
  draw_day date not null,
  created_at timestamptz not null default now(),
  unique (tg_id, draw_day)
);

-- Real-payout layer -------------------------------------------------------

-- Every real GRAM earned (activation, servers, task listing, ad revenue
-- logged in /101). 10% of the total funds payouts. Internal only.
create table if not exists public.boo_profit_ledger (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  amount_gram numeric not null,
  tg_id bigint,
  memo text unique,
  created_at timestamptz not null default now()
);

-- Click-verified ad views (contest scoring + daily chest audit).
create table if not exists public.boo_ad_views (
  id uuid primary key default gen_random_uuid(),
  tg_id bigint not null references public.boo_users(tg_id),
  purpose text not null,
  clicked boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists boo_ad_views_clicked_at on public.boo_ad_views (clicked, created_at);
create index if not exists boo_users_verified_at on public.boo_users (verified_at);

-- Two automatic biweekly contests: 'invites' (invitees who paid activation)
-- and 'ads' (click-verified views). Prize = min(10000, 10% of period profit).
create table if not exists public.boo_contests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invites', 'ads')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open',
  prize_pool_gram numeric,
  created_at timestamptz not null default now()
);
create unique index if not exists boo_contests_one_open
  on public.boo_contests (kind) where status = 'open';

create table if not exists public.boo_contest_winners (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.boo_contests(id),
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
create or replace function public.boo_invite_reward(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  update public.boo_users set gram = gram + _amount, updated_at = now()
   where tg_id = _tg returning gram into bal;
  return coalesce(bal, 0);
end $$;

-- Keep updated_at fresh (the server uses it as an optimistic-lock token).
create or replace function public.boo_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists boo_users_touch on public.boo_users;
create trigger boo_users_touch before update on public.boo_users
  for each row execute function public.boo_touch_updated_at();

alter table public.boo_users enable row level security;
alter table public.boo_admins enable row level security;
alter table public.boo_payments enable row level security;
alter table public.boo_withdrawals enable row level security;
alter table public.boo_tasks enable row level security;
alter table public.boo_task_claims enable row level security;
alter table public.boo_season_claims enable row level security;
alter table public.boo_draw_entries enable row level security;
alter table public.boo_profit_ledger enable row level security;
alter table public.boo_ad_views enable row level security;
alter table public.boo_contests enable row level security;
alter table public.boo_contest_winners enable row level security;

grant all on public.boo_users, public.boo_admins, public.boo_payments, public.boo_withdrawals,
  public.boo_tasks, public.boo_task_claims, public.boo_season_claims, public.boo_draw_entries,
  public.boo_profit_ledger, public.boo_ad_views, public.boo_contests, public.boo_contest_winners
  to service_role;
notify pgrst, 'reload schema';

-- ===== boo-miner-pass.sql =====
-- Boo Miner Pass (Hamza 2026-12-19): cosmetic/convenience ONLY — gold mine
-- frame/skin + 24h longer mining storage for 30 days. No mining-rate/yield
-- change and no withdrawable currency is ever granted here.
-- Price: 1.75 GRAM from the player's wallet (100 Stars of value:
-- 100 x $0.013 = $1.30; GRAM ~$0.75; $1.30 / $0.75 = ~1.73 -> 1.75).
-- GRAM only — no Telegram Stars, no ads.
-- Idempotent: safe to run more than once. Apply in the shared Supabase
-- project (Apps 1) SQL editor BEFORE publishing the app build and before
-- hitting the announcement tick (the tick refuses to announce until this
-- table exists). Touches nothing else; balances/withdrawals untouched.

create table if not exists public.boo_miner_pass (
  tg_id bigint primary key references public.boo_users(tg_id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per verified payment memo: the grant ledger that makes granting
-- idempotent. Replaying a payment confirm can never extend twice.
create table if not exists public.boo_miner_pass_grants (
  memo text primary key,
  tg_id bigint not null references public.boo_users(tg_id),
  days int not null,
  created_at timestamptz not null default now()
);

-- Atomic grant, called by the server only after the 1.75 GRAM transfer is
-- verified on-chain (zroPayConfirm, memo kind P). First call for a memo
-- extends the entitlement by _days from max(now, current expiry) — so
-- rebuying while active stacks time, never loses it. Any replay of the
-- same memo returns the current expiry unchanged.
create or replace function public.boo_grant_miner_pass(_memo text, _tg bigint, _days int)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_memo text;
  new_expiry timestamptz;
begin
  if _memo is null or _memo !~ '^GRAM-P-pass-[0-9]+-[a-z0-9]{6,16}$' then
    raise exception 'invalid miner pass memo';
  end if;
  if _days is null or _days < 1 or _days > 366 then
    raise exception 'invalid miner pass days';
  end if;

  insert into public.boo_miner_pass_grants (memo, tg_id, days)
  values (_memo, _tg, _days)
  on conflict (memo) do nothing
  returning memo into inserted_memo;

  if inserted_memo is null then
    -- Replay of an already-granted payment: no second extension.
    select expires_at into new_expiry
      from public.boo_miner_pass where tg_id = _tg;
    return new_expiry;
  end if;

  insert into public.boo_miner_pass (tg_id, expires_at)
  values (_tg, now() + make_interval(days => _days))
  on conflict (tg_id) do update
    set expires_at = greatest(public.boo_miner_pass.expires_at, now())
                     + make_interval(days => _days),
        updated_at = now()
  returning expires_at into new_expiry;

  return new_expiry;
end $$;

alter table public.boo_miner_pass enable row level security;
alter table public.boo_miner_pass_grants enable row level security;

grant all on public.boo_miner_pass, public.boo_miner_pass_grants to service_role;
revoke all on function public.boo_grant_miner_pass(text, bigint, int) from public, anon, authenticated;
grant execute on function public.boo_grant_miner_pass(text, bigint, int) to service_role;

notify pgrst, 'reload schema';

-- ===== boo-referral-contest.sql =====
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

-- ===== boo-withdrawal-fee-wallet.sql =====
-- Boo withdrawal fee from connected wallet (Hamza 2026-12-19 corrected).
-- 5 GRAM on-chain kind W memo, consumed once; balance debit = amount.
alter table public.boo_withdrawals add column if not exists fee_source text;
alter table public.boo_withdrawals add column if not exists fee_memo text;
create unique index if not exists boo_withdrawals_fee_memo_uidx on public.boo_withdrawals(fee_memo) where fee_memo is not null;
notify pgrst, 'reload schema';

-- ===== boo-gift-gate.sql =====
-- Boo funded gate for the preserved 3,000 GRAM gift + 5 GRAM withdrawal
-- fee + 5 GRAM server gate (2026-12-23).
--
-- DEFAULT: OFF. Creating these tables credits NOBODY and charges NO fee.
-- Activation is a separate, explicit owner action:
--   select public.boo_activate_gift3000(<funded_gram>, '<disclosure>');
-- It refuses unless funded_gram >= 3,000 x (current boo_users count),
-- credits every current account exactly once (claim PK per tg_id), and
-- only then does the app charge the 5 GRAM fee / require the 5 GRAM
-- server (server reads boo_gift_gate). New accounts after activation are
-- credited by trigger ONLY while unspent funded budget remains
-- (funded_gram - 3,000 x claims >= 3,000); otherwise no credit and the
-- owner must top up funding before more gifts. Never announce unfunded.

create table if not exists public.boo_gift_3000_claims (
  tg_id bigint primary key,
  amount_gram numeric not null default 3000 check (amount_gram = 3000),
  claimed_at timestamptz not null default now()
);

create table if not exists public.boo_gift_gate (
  id int primary key check (id = 1),
  activated boolean not null default false,
  funded_gram numeric not null default 0 check (funded_gram >= 0),
  disclosure text,
  activated_at timestamptz
);
insert into public.boo_gift_gate (id) values (1) on conflict (id) do nothing;

alter table public.boo_withdrawals
  add column if not exists fee_gram numeric not null default 0 check (fee_gram >= 0);
alter table public.boo_withdrawals
  add column if not exists fee_source text;
alter table public.boo_withdrawals
  add column if not exists fee_memo text;

create or replace function public.boo_activate_gift3000(p_funded_gram numeric, p_disclosure text)
returns table (credited bigint, required_gram numeric)
language plpgsql security definer set search_path = public as $$
declare
  v_users bigint;
  v_required numeric;
  v_credited bigint;
begin
  if p_disclosure is null or length(trim(p_disclosure)) < 10 then
    raise exception 'disclosure required: state the 3000 gift, the 5 GRAM withdrawal fee and the 5 GRAM server condition';
  end if;
  select count(*) into v_users from public.boo_users;
  v_required := 3000 * greatest(v_users, 1);
  if p_funded_gram < v_required then
    raise exception 'unfunded: % GRAM funded, % GRAM required for % accounts', p_funded_gram, v_required, v_users;
  end if;
  with claimed as (
    insert into public.boo_gift_3000_claims (tg_id)
    select tg_id from public.boo_users
    on conflict (tg_id) do nothing
    returning tg_id
  ), upd as (
    update public.boo_users u set gram = u.gram + 3000
      from claimed c where u.tg_id = c.tg_id
    returning u.tg_id
  )
  select count(*) into v_credited from upd;
  update public.boo_gift_gate
     set activated = true, funded_gram = p_funded_gram,
         disclosure = p_disclosure, activated_at = now()
   where id = 1;
  return query select v_credited, v_required;
end $$;
revoke all on function public.boo_activate_gift3000(numeric, text) from public, anon, authenticated;
grant execute on function public.boo_activate_gift3000(numeric, text) to service_role;

-- New accounts after activation: credit only from remaining funded budget.
create or replace function public.boo_gift_3000_on_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_gate record;
  v_claims bigint;
  claimed_tg bigint;
begin
  select * into v_gate from public.boo_gift_gate where id = 1;
  if not coalesce(v_gate.activated, false) then return new; end if;
  select count(*) into v_claims from public.boo_gift_3000_claims;
  if v_gate.funded_gram - 3000 * v_claims < 3000 then return new; end if;
  insert into public.boo_gift_3000_claims (tg_id) values (new.tg_id)
  on conflict (tg_id) do nothing returning tg_id into claimed_tg;
  if claimed_tg is not null then
    update public.boo_users set gram = gram + 3000 where tg_id = new.tg_id;
  end if;
  return new;
end $$;
revoke all on function public.boo_gift_3000_on_new_user() from public, anon, authenticated;
drop trigger if exists boo_users_gift_3000 on public.boo_users;
create trigger boo_users_gift_3000
  after insert on public.boo_users
  for each row execute function public.boo_gift_3000_on_new_user();

alter table public.boo_gift_3000_claims enable row level security;
alter table public.boo_gift_gate enable row level security;
revoke all on public.boo_gift_3000_claims from public, anon, authenticated;
revoke all on public.boo_gift_gate from public, anon, authenticated;
grant all on public.boo_gift_3000_claims to service_role;
grant all on public.boo_gift_gate to service_role;

notify pgrst, 'reload schema';

-- ===== boo-withdrawal-auto-005.sql =====
-- Boo withdrawals <= 0.05 GRAM auto-send (Hamza 2026-12-19).
-- Run ONCE in the shared Supabase project SQL editor (Apps 1).
-- Idempotent: safe to re-run. Nothing here drops user data.
--
-- Rule: a pending withdrawal of 0.05 GRAM or less must NOT queue/hold
-- for account/address/global caps, fraud verdict/score, pool/reserve
-- solvency or a dust minimum. Only amounts OVER 0.05 GRAM are
-- owner/admin review. The server code enforces this; this file makes
-- the database enforce it too and releases rows an older build froze.
-- Preserved: max 2 withdrawals/user/24h (section 3) and the
-- pending -> processing conditional claim that prevents double-pay
-- (server code; no schema change needed for it).

-- =====================================================================
-- 1) Release legacy held/frozen small rows so the drain sends them.
--    'checking' rows are excluded: their balance debit has not landed
--    yet, and paying one whose debit then fails would lose the amount.
--    Only frozen/held payout_error text is cleared; a real send error
--    (e.g. payout wallet underfunded) stays visible until the retry.
-- =====================================================================
update public.boo_withdrawals
   set review_verdict = 'approve',
       payout_error = case
         when payout_error like 'frozen:%' or payout_error like 'held:%'
           then null else payout_error end
 where coin = 'gram'
   and status = 'pending'
   and amount > 0 and amount <= 0.05
   and review_verdict is distinct from 'checking'
   and (review_verdict in ('frozen_review', 'owner_hold', 'hold')
        or payout_error like 'frozen:%'
        or payout_error like 'held:%');

-- =====================================================================
-- 2) Guard trigger: no writer (old build, manual SQL, future code) can
--    put a pending <=0.05 GRAM row back into a held/frozen verdict.
--    >0.05 rows are untouched (review-only). Rejected/paid/processing
--    rows are untouched, so owner reject-and-refund still works.
-- =====================================================================
create or replace function public.boo_withdrawal_small_auto_approve()
returns trigger language plpgsql security definer set search_path = public as $$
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
revoke all on function public.boo_withdrawal_small_auto_approve() from public, anon, authenticated;
drop trigger if exists boo_withdrawals_small_auto_approve on public.boo_withdrawals;
create trigger boo_withdrawals_small_auto_approve
  before insert or update of amount, status, review_verdict, payout_error
  on public.boo_withdrawals
  for each row execute function public.boo_withdrawal_small_auto_approve();

-- Drain lookup: oldest pending small rows first.
create index if not exists boo_withdrawals_pending_small_created
  on public.boo_withdrawals (created_at)
  where status = 'pending' and coin = 'gram' and amount <= 0.05;

-- =====================================================================
-- 3) Preserved: max 2 withdrawals per user per rolling 24h (Hamza
--    2026-12-19), counting paid + pending + processing;
--    rejected/refunded rows do not count. Advisory lock serializes
--    concurrent inserts for the same user. Owner tg_id exempt.
--    (Same definition as boo-security-hardening.sql section 6.)
-- =====================================================================
create or replace function public.boo_withdrawal_24h_cap()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status not in ('paid', 'pending', 'processing') then return new; end if;
  if new.tg_id = 6657246146 then return new; end if;
  perform pg_advisory_xact_lock(hashtext('boo_wd_' || new.tg_id::text));
  select count(*) into n from public.boo_withdrawals
   where tg_id = new.tg_id
     and status in ('paid', 'pending', 'processing')
     and created_at >= now() - interval '24 hours';
  if n >= 2 then
    raise exception 'max 2 withdrawals per user per 24h';
  end if;
  return new;
end $$;
revoke all on function public.boo_withdrawal_24h_cap() from public, anon, authenticated;
drop trigger if exists boo_withdrawals_24h_cap on public.boo_withdrawals;
create trigger boo_withdrawals_24h_cap
  before insert on public.boo_withdrawals
  for each row execute function public.boo_withdrawal_24h_cap();

notify pgrst, 'reload schema';

-- ===== boo-security-hardening.sql =====
-- Boo (boo-mine) EMERGENCY security hardening — 2026-12-19 audit.
-- Run ONCE in the shared Supabase project SQL editor (Apps 1), ASAP.
-- Section 1 is the critical one. Nothing here drops user data.

-- =====================================================================
-- 1) CRITICAL: boo_invite_reward is SECURITY DEFINER with no EXECUTE
--    revoke. Postgres grants EXECUTE to PUBLIC by default and Supabase
--    exposes public-schema functions via PostgREST, so anyone holding the
--    public anon/publishable key (it ships in the client bundle) could
--    POST /rest/v1/rpc/boo_invite_reward {"_tg":<self>,"_amount":100000}
--    and mint arbitrary GRAM balance, then withdraw it. The bot no longer
--    calls this RPC (invite rewards are credited in server code), so drop
--    it outright. Same treatment for the trigger helper's EXECUTE grant
--    (triggers keep working without it).
-- =====================================================================
revoke all on function public.boo_invite_reward(bigint, numeric) from public, anon, authenticated;
drop function if exists public.boo_invite_reward(bigint, numeric);
revoke all on function public.boo_touch_updated_at() from public, anon, authenticated;

-- =====================================================================
-- 2) Belt and braces: boo_* tables are server-only. RLS is already on
--    with no policies; also strip table privileges from client roles so
--    a future permissive policy cannot silently expose balances.
-- =====================================================================
alter table public.boo_users enable row level security;
alter table public.boo_admins enable row level security;
alter table public.boo_payments enable row level security;
alter table public.boo_withdrawals enable row level security;
alter table public.boo_tasks enable row level security;
alter table public.boo_task_claims enable row level security;
alter table public.boo_profit_ledger enable row level security;
alter table public.boo_ad_views enable row level security;
alter table public.boo_contests enable row level security;
alter table public.boo_contest_winners enable row level security;
revoke all on public.boo_users, public.boo_admins, public.boo_payments,
  public.boo_withdrawals, public.boo_tasks, public.boo_task_claims,
  public.boo_profit_ledger, public.boo_ad_views, public.boo_contests,
  public.boo_contest_winners from public, anon, authenticated;
grant all on public.boo_users, public.boo_admins, public.boo_payments,
  public.boo_withdrawals, public.boo_tasks, public.boo_task_claims,
  public.boo_profit_ledger, public.boo_ad_views, public.boo_contests,
  public.boo_contest_winners to service_role;

-- =====================================================================
-- 3) Indexes the payout-cap / fraud queries need (rolling-24h sums).
-- =====================================================================
create index if not exists boo_withdrawals_status_created
  on public.boo_withdrawals (status, created_at);
create index if not exists boo_withdrawals_tg_created
  on public.boo_withdrawals (tg_id, created_at);
create index if not exists boo_withdrawals_address_created
  on public.boo_withdrawals (address, created_at);
create index if not exists boo_ad_views_tg_created
  on public.boo_ad_views (tg_id, created_at);
create index if not exists boo_payments_tg_kind_created
  on public.boo_payments (tg_id, kind, created_at);
create index if not exists boo_users_ref_by on public.boo_users (ref_by);
create index if not exists boo_users_wallet on public.boo_users (wallet_address);
create index if not exists boo_task_claims_created
  on public.boo_task_claims (created_at);

-- =====================================================================
-- 4) Sanity constraints. NOT VALID so existing rows cannot block the
--    migration; check for violations, fix them, then VALIDATE.
--      select count(*) from public.boo_users where gram < 0;
--      select count(*) from public.boo_withdrawals where amount <= 0;
-- =====================================================================
alter table public.boo_withdrawals
  add constraint boo_withdrawals_amount_positive check (amount > 0) not valid;
alter table public.boo_users
  add constraint boo_users_gram_nonnegative check (gram >= 0) not valid;
-- alter table public.boo_withdrawals validate constraint boo_withdrawals_amount_positive;
-- alter table public.boo_users validate constraint boo_users_gram_nonnegative;

-- =====================================================================
-- 5) Atomic balance RPCs for a future code switch (current server code
--    uses optimistic-lock retries and does NOT call these yet).
--    service_role only — note the explicit revokes, the lesson of §1.
-- =====================================================================
create or replace function public.boo_credit_gram(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if _amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.boo_users set gram = gram + _amount, updated_at = now()
   where tg_id = _tg returning gram into bal;
  if bal is null then raise exception 'user not found'; end if;
  return bal;
end $$;
revoke all on function public.boo_credit_gram(bigint, numeric) from public, anon, authenticated;
grant execute on function public.boo_credit_gram(bigint, numeric) to service_role;

create or replace function public.boo_debit_gram(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if _amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.boo_users set gram = gram - _amount, updated_at = now()
   where tg_id = _tg and gram >= _amount returning gram into bal;
  if bal is null then raise exception 'insufficient balance or user not found'; end if;
  return bal;
end $$;
revoke all on function public.boo_debit_gram(bigint, numeric) from public, anon, authenticated;
grant execute on function public.boo_debit_gram(bigint, numeric) to service_role;

notify pgrst, 'reload schema';

-- =====================================================================
-- 6) Max 2 withdrawals per user per rolling 24h (Hamza 2026-12-19),
--    counting sent (paid) + queued (pending, incl. held/frozen) +
--    processing; rejected/refunded rows don't count. The advisory lock
--    serializes concurrent inserts for the same user so parallel taps
--    cannot both pass the count. Owner tg_id exempt (matches server).
-- =====================================================================
create or replace function public.boo_withdrawal_24h_cap()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status not in ('paid', 'pending', 'processing') then return new; end if;
  if new.tg_id = 6657246146 then return new; end if;
  perform pg_advisory_xact_lock(hashtext('boo_wd_' || new.tg_id::text));
  select count(*) into n from public.boo_withdrawals
   where tg_id = new.tg_id
     and status in ('paid', 'pending', 'processing')
     and created_at >= now() - interval '24 hours';
  if n >= 2 then
    raise exception 'max 2 withdrawals per user per 24h';
  end if;
  return new;
end $$;
revoke all on function public.boo_withdrawal_24h_cap() from public, anon, authenticated;
drop trigger if exists boo_withdrawals_24h_cap on public.boo_withdrawals;
create trigger boo_withdrawals_24h_cap
  before insert on public.boo_withdrawals
  for each row execute function public.boo_withdrawal_24h_cap();

notify pgrst, 'reload schema';

-- =====================================================================
-- 7) Withdrawals <= 0.05 GRAM auto-send (Hamza 2026-12-19): they must
--    NOT queue/hold for caps/fraud/pool-reserve/global; only > 0.05
--    GRAM is owner/admin review. Full idempotent version (incl. the
--    legacy-row release and max-2 re-assert) is
--    boo-withdrawal-auto-005.sql — apply that file on an existing DB.
-- =====================================================================
update public.boo_withdrawals
   set review_verdict = 'approve',
       payout_error = case
         when payout_error like 'frozen:%' or payout_error like 'held:%'
           then null else payout_error end
 where coin = 'gram'
   and status = 'pending'
   and amount > 0 and amount <= 0.05
   and review_verdict is distinct from 'checking'
   and (review_verdict in ('frozen_review', 'owner_hold', 'hold')
        or payout_error like 'frozen:%'
        or payout_error like 'held:%');

create or replace function public.boo_withdrawal_small_auto_approve()
returns trigger language plpgsql security definer set search_path = public as $$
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
revoke all on function public.boo_withdrawal_small_auto_approve() from public, anon, authenticated;
drop trigger if exists boo_withdrawals_small_auto_approve on public.boo_withdrawals;
create trigger boo_withdrawals_small_auto_approve
  before insert or update of amount, status, review_verdict, payout_error
  on public.boo_withdrawals
  for each row execute function public.boo_withdrawal_small_auto_approve();

create index if not exists boo_withdrawals_pending_small_created
  on public.boo_withdrawals (created_at)
  where status = 'pending' and coin = 'gram' and amount <= 0.05;

notify pgrst, 'reload schema';

