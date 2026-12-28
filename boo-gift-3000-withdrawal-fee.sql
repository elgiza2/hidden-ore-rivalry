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
