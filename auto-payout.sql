-- Automatic withdrawals: store the on-chain tx hash on paid withdrawals.
alter table public.hor_withdrawals add column if not exists tx_hash text;
notify pgrst, 'reload schema';
-- Anti-scam review log on each withdrawal.
alter table public.hor_withdrawals add column if not exists risk_score int;
alter table public.hor_withdrawals add column if not exists risk_reasons text;
alter table public.hor_withdrawals add column if not exists review_verdict text;
notify pgrst, 'reload schema';
