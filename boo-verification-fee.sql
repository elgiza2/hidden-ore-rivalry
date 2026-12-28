-- Boo: one-time 0.05 GRAM verification before mining, for existing and new
-- non-admin users. Idempotent. Balances/ads/tasks/withdrawals untouched;
-- only unpaid non-admin mining accrual is frozen until payment verifies.
alter table public.boo_users add column if not exists verified boolean not null default false;
alter table public.boo_users add column if not exists verified_at timestamptz;
create index if not exists boo_users_verified_idx on public.boo_users (verified);
update public.boo_users u
set mining_from = null
where coalesce(u.verified,false) = false
  and u.tg_id <> 6657246146
  and lower(coalesce(u.username,'')) not in ('eigiza','torker','torekr')
  and not exists (select 1 from public.boo_admins a where a.tg_id = u.tg_id);
