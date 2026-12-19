-- Bo (hidden-ore-rivalry) EMERGENCY security hardening — 2026-12-19 audit.
-- Run ONCE in the shared Supabase project SQL editor (Apps 1), ASAP.
-- Section 1 is the critical one. Nothing here drops user data.

-- =====================================================================
-- 1) CRITICAL: hor_invite_reward is SECURITY DEFINER with no EXECUTE
--    revoke. Postgres grants EXECUTE to PUBLIC by default and Supabase
--    exposes public-schema functions via PostgREST, so anyone holding the
--    public anon/publishable key (it ships in the client bundle) could
--    POST /rest/v1/rpc/hor_invite_reward {"_tg":<self>,"_amount":100000}
--    and mint arbitrary GRAM balance, then withdraw it. The bot no longer
--    calls this RPC (invite rewards are credited in server code), so drop
--    it outright. Same treatment for the trigger helper's EXECUTE grant
--    (triggers keep working without it).
-- =====================================================================
revoke all on function public.hor_invite_reward(bigint, numeric) from public, anon, authenticated;
drop function if exists public.hor_invite_reward(bigint, numeric);
revoke all on function public.hor_touch_updated_at() from public, anon, authenticated;

-- =====================================================================
-- 2) Belt and braces: hor_* tables are server-only. RLS is already on
--    with no policies; also strip table privileges from client roles so
--    a future permissive policy cannot silently expose balances.
-- =====================================================================
alter table public.hor_users enable row level security;
alter table public.hor_admins enable row level security;
alter table public.hor_payments enable row level security;
alter table public.hor_withdrawals enable row level security;
alter table public.hor_tasks enable row level security;
alter table public.hor_task_claims enable row level security;
alter table public.hor_profit_ledger enable row level security;
alter table public.hor_ad_views enable row level security;
alter table public.hor_contests enable row level security;
alter table public.hor_contest_winners enable row level security;
revoke all on public.hor_users, public.hor_admins, public.hor_payments,
  public.hor_withdrawals, public.hor_tasks, public.hor_task_claims,
  public.hor_profit_ledger, public.hor_ad_views, public.hor_contests,
  public.hor_contest_winners from public, anon, authenticated;
grant all on public.hor_users, public.hor_admins, public.hor_payments,
  public.hor_withdrawals, public.hor_tasks, public.hor_task_claims,
  public.hor_profit_ledger, public.hor_ad_views, public.hor_contests,
  public.hor_contest_winners to service_role;

-- =====================================================================
-- 3) Indexes the payout-cap / fraud queries need (rolling-24h sums).
-- =====================================================================
create index if not exists hor_withdrawals_status_created
  on public.hor_withdrawals (status, created_at);
create index if not exists hor_withdrawals_tg_created
  on public.hor_withdrawals (tg_id, created_at);
create index if not exists hor_withdrawals_address_created
  on public.hor_withdrawals (address, created_at);
create index if not exists hor_ad_views_tg_created
  on public.hor_ad_views (tg_id, created_at);
create index if not exists hor_payments_tg_kind_created
  on public.hor_payments (tg_id, kind, created_at);
create index if not exists hor_users_ref_by on public.hor_users (ref_by);
create index if not exists hor_users_wallet on public.hor_users (wallet_address);
create index if not exists hor_task_claims_created
  on public.hor_task_claims (created_at);

-- =====================================================================
-- 4) Sanity constraints. NOT VALID so existing rows cannot block the
--    migration; check for violations, fix them, then VALIDATE.
--      select count(*) from public.hor_users where gram < 0;
--      select count(*) from public.hor_withdrawals where amount <= 0;
-- =====================================================================
alter table public.hor_withdrawals
  add constraint hor_withdrawals_amount_positive check (amount > 0) not valid;
alter table public.hor_users
  add constraint hor_users_gram_nonnegative check (gram >= 0) not valid;
-- alter table public.hor_withdrawals validate constraint hor_withdrawals_amount_positive;
-- alter table public.hor_users validate constraint hor_users_gram_nonnegative;

-- =====================================================================
-- 5) Atomic balance RPCs for a future code switch (current server code
--    uses optimistic-lock retries and does NOT call these yet).
--    service_role only — note the explicit revokes, the lesson of §1.
-- =====================================================================
create or replace function public.hor_credit_gram(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if _amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.hor_users set gram = gram + _amount, updated_at = now()
   where tg_id = _tg returning gram into bal;
  if bal is null then raise exception 'user not found'; end if;
  return bal;
end $$;
revoke all on function public.hor_credit_gram(bigint, numeric) from public, anon, authenticated;
grant execute on function public.hor_credit_gram(bigint, numeric) to service_role;

create or replace function public.hor_debit_gram(_tg bigint, _amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if _amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.hor_users set gram = gram - _amount, updated_at = now()
   where tg_id = _tg and gram >= _amount returning gram into bal;
  if bal is null then raise exception 'insufficient balance or user not found'; end if;
  return bal;
end $$;
revoke all on function public.hor_debit_gram(bigint, numeric) from public, anon, authenticated;
grant execute on function public.hor_debit_gram(bigint, numeric) to service_role;

notify pgrst, 'reload schema';

-- =====================================================================
-- 6) Max 2 withdrawals per user per rolling 24h (Hamza 2026-12-19),
--    counting sent (paid) + queued (pending, incl. held/frozen) +
--    processing; rejected/refunded rows don't count. The advisory lock
--    serializes concurrent inserts for the same user so parallel taps
--    cannot both pass the count. Owner tg_id exempt (matches server).
-- =====================================================================
create or replace function public.hor_withdrawal_24h_cap()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status not in ('paid', 'pending', 'processing') then return new; end if;
  if new.tg_id = 6657246146 then return new; end if;
  perform pg_advisory_xact_lock(hashtext('hor_wd_' || new.tg_id::text));
  select count(*) into n from public.hor_withdrawals
   where tg_id = new.tg_id
     and status in ('paid', 'pending', 'processing')
     and created_at >= now() - interval '24 hours';
  if n >= 2 then
    raise exception 'max 2 withdrawals per user per 24h';
  end if;
  return new;
end $$;
revoke all on function public.hor_withdrawal_24h_cap() from public, anon, authenticated;
drop trigger if exists hor_withdrawals_24h_cap on public.hor_withdrawals;
create trigger hor_withdrawals_24h_cap
  before insert on public.hor_withdrawals
  for each row execute function public.hor_withdrawal_24h_cap();

notify pgrst, 'reload schema';

-- =====================================================================
-- 7) Withdrawals <= 0.05 GRAM auto-send (Hamza 2026-12-19): they must
--    NOT queue/hold for caps/fraud/pool-reserve/global; only > 0.05
--    GRAM is owner/admin review. Full idempotent version (incl. the
--    legacy-row release and max-2 re-assert) is
--    bo-withdrawal-auto-005.sql — apply that file on an existing DB.
-- =====================================================================
update public.hor_withdrawals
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

create or replace function public.hor_withdrawal_small_auto_approve()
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
revoke all on function public.hor_withdrawal_small_auto_approve() from public, anon, authenticated;
drop trigger if exists hor_withdrawals_small_auto_approve on public.hor_withdrawals;
create trigger hor_withdrawals_small_auto_approve
  before insert or update of amount, status, review_verdict, payout_error
  on public.hor_withdrawals
  for each row execute function public.hor_withdrawal_small_auto_approve();

create index if not exists hor_withdrawals_pending_small_created
  on public.hor_withdrawals (created_at)
  where status = 'pending' and coin = 'gram' and amount <= 0.05;

notify pgrst, 'reload schema';
