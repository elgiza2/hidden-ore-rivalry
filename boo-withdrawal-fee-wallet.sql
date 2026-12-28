-- Boo withdrawal fee from connected wallet (Hamza 2026-12-19 corrected).
-- 5 GRAM on-chain kind W memo, consumed once; balance debit = amount.
alter table public.boo_withdrawals add column if not exists fee_source text;
alter table public.boo_withdrawals add column if not exists fee_memo text;
create unique index if not exists boo_withdrawals_fee_memo_uidx on public.boo_withdrawals(fee_memo) where fee_memo is not null;
notify pgrst, 'reload schema';
