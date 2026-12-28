-- Visible auto-payout failure reason on each withdrawal (admin /101).
alter table public.boo_withdrawals add column if not exists payout_error text;
notify pgrst, 'reload schema';
