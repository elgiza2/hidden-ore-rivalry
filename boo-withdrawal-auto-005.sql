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
