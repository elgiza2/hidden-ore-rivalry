-- Remove withdrawal limit entirely (2026-12-24)
drop trigger if exists boo_withdrawals_24h_cap on public.boo_withdrawals;
drop function if exists public.boo_withdrawal_24h_cap();
