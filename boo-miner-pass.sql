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
