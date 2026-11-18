ALTER TABLE public.zro_users
  ADD COLUMN IF NOT EXISTS game_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS game_id text,
  ADD COLUMN IF NOT EXISTS game_day date,
  ADD COLUMN IF NOT EXISTS game_minutes_today integer NOT NULL DEFAULT 0;