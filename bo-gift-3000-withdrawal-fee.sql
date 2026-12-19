-- Bo gift + withdrawal fee (Hamza 2026-12-19, confirmed after the
-- liability warning: ~1,644 users x 3,000 = ~4.9M GRAM owner liability;
-- the payout wallet does NOT hold this — balances are credited anyway
-- per his explicit order, real sends still need a funded wallet).
-- Run ONCE in the shared Supabase project SQL editor (Apps 1) BEFORE
-- publishing the build / hitting the announcement tick (the tick sends
-- nothing until the claim table exists). Idempotent: safe to re-run —
-- nobody is ever credited twice.
--
-- 1) Gift: +3,000 GRAM balance ONCE per account. Existing users are
--    backfilled below; every NEW hor_users row is credited by trigger
--    at insert. Verified/paid and unverified/new alike.
-- 2) Withdrawal fee: hor_withdrawals.fee_gram records the 5 GRAM fee
--    the server debits ON TOP of the entered amount for every new
--    withdrawal (amount entered = amount sent; debit = amount + 5;
--    reject refunds amount + fee). Existing rows keep fee_gram = 0:
--    no retroactive charge on already-created withdrawals.
-- Preserved: max 2 withdrawals/user/24h, <=0.05 auto-send no hold,
-- >0.05 owner review, conditional pending->processing claim.

create table if not exists public.hor_gift_3000_claims (
  tg_id bigint primary key,
  amount_gram numeric not null default 3000 check (amount_gram = 3000),
  claimed_at timestamptz not null default now()
);
-- No FK on purpose: the claim survives account deletion, so deleting
-- and re-registering the same tg_id can never farm a second gift.

alter table public.hor_withdrawals
  add column if not exists fee_gram numeric not null default 0
  check (fee_gram >= 0);

-- Backfill existing users exactly once: only tg_ids whose claim row was
-- newly inserted in THIS run get credited.
with claimed as (
  insert into public.hor_gift_3000_claims (tg_id)
  select tg_id from public.hor_users
  on conflict (tg_id) do nothing
  returning tg_id
)
update public.hor_users u
   set gram = u.gram + 3000
  from claimed c
 where u.tg_id = c.tg_id;

-- New users: credit at account creation, once per tg_id.
create or replace function public.hor_gift_3000_on_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare claimed_tg bigint;
begin
  insert into public.hor_gift_3000_claims (tg_id)
  values (new.tg_id)
  on conflict (tg_id) do nothing
  returning tg_id into claimed_tg;
  if claimed_tg is not null then
    update public.hor_users set gram = gram + 3000 where tg_id = new.tg_id;
  end if;
  return new;
end $$;
revoke all on function public.hor_gift_3000_on_new_user() from public, anon, authenticated;
drop trigger if exists hor_users_gift_3000 on public.hor_users;
create trigger hor_users_gift_3000
  after insert on public.hor_users
  for each row execute function public.hor_gift_3000_on_new_user();

alter table public.hor_gift_3000_claims enable row level security;
grant all on public.hor_gift_3000_claims to service_role;

notify pgrst, 'reload schema';
