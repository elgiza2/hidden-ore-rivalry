/** Embedded copy of sql/factory-init-d1.sql for Worker bootstrap. */
export const FACTORY_D1_SQL = `-- Factory Mini App schema for Cloudflare D1 (SQLite).
-- One isolated D1 database per app (nile-mine-db / sahara-mine-db / cedar-mine-db).
-- Bo stays on Supabase public.hor_*. Factory D1 has no gift table and no extra fee columns.
-- Apply:
--   npx wrangler d1 execute nile-mine-db --remote --file=sql/factory-init-d1.sql -c deploy/cloudflare/nile.wrangler.jsonc

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hor_users (
  tg_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  photo_url TEXT,
  ref_by INTEGER,
  gram REAL NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  wallet_address TEXT,
  ads_watched INTEGER NOT NULL DEFAULT 0,
  last_ad_at TEXT,
  ads_day TEXT,
  ads_today INTEGER NOT NULL DEFAULT 0,
  mining_server TEXT NOT NULL DEFAULT 's0',
  mining_from TEXT,
  is_banned INTEGER NOT NULL DEFAULT 0,
  banned_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_admins (
  tg_id INTEGER PRIMARY KEY,
  username TEXT,
  role TEXT NOT NULL DEFAULT 'tasks',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_payments (
  memo TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  kind TEXT NOT NULL,
  ref TEXT,
  amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_withdrawals (
  id TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  coin TEXT NOT NULL,
  amount REAL NOT NULL,
  address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  tx_hash TEXT,
  risk_score INTEGER,
  risk_reasons TEXT,
  review_verdict TEXT,
  payout_error TEXT,
  fee_gram REAL NOT NULL DEFAULT 0,
  fee_source TEXT,
  fee_memo TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  chat_id TEXT,
  reward_energy INTEGER NOT NULL DEFAULT 5,
  sort INTEGER NOT NULL DEFAULT 50,
  active INTEGER NOT NULL DEFAULT 1,
  owner_tg INTEGER,
  pay_memo TEXT UNIQUE,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_task_claims (
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  task_id TEXT NOT NULL REFERENCES hor_tasks(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (tg_id, task_id)
);

CREATE TABLE IF NOT EXISTS hor_profit_ledger (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  amount_gram REAL NOT NULL,
  tg_id INTEGER,
  memo TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_ad_views (
  id TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  purpose TEXT NOT NULL,
  clicked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_contests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('invites', 'ads')),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  prize_pool_gram REAL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_contest_winners (
  id TEXT PRIMARY KEY,
  contest_id TEXT NOT NULL REFERENCES hor_contests(id),
  tg_id INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  score INTEGER NOT NULL,
  amount_gram REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (contest_id, rank)
);

CREATE TABLE IF NOT EXISTS hor_miner_pass (
  tg_id INTEGER PRIMARY KEY REFERENCES hor_users(tg_id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_miner_pass_grants (
  memo TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  days INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_referral_contests (
  id TEXT PRIMARY KEY,
  contest_key TEXT NOT NULL UNIQUE,
  prize_gram REAL NOT NULL DEFAULT 100 CHECK (prize_gram > 0),
  funding_source TEXT NOT NULL DEFAULT 'owner' CHECK (funding_source = 'owner'),
  liability_gram REAL NOT NULL DEFAULT 100 CHECK (liability_gram >= 0),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hor_referral_contest_winners (
  id TEXT PRIMARY KEY,
  contest_id TEXT NOT NULL REFERENCES hor_referral_contests(id),
  tg_id INTEGER NOT NULL REFERENCES hor_users(tg_id),
  score INTEGER NOT NULL,
  amount_gram REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_owner_approval',
  wallet_address TEXT,
  tx_hash TEXT,
  payout_error TEXT,
  approved_by INTEGER,
  approved_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (contest_id, tg_id)
);

CREATE TABLE IF NOT EXISTS hor_referral_contest_announcements (
  id TEXT PRIMARY KEY,
  contest_id TEXT REFERENCES hor_referral_contests(id),
  kind TEXT NOT NULL,
  tg_id INTEGER,
  memo TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS hor_ad_views_clicked_at ON hor_ad_views (clicked, created_at);
CREATE INDEX IF NOT EXISTS hor_users_verified_at ON hor_users (verified_at);
CREATE UNIQUE INDEX IF NOT EXISTS hor_contests_one_open ON hor_contests (kind) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS hor_withdrawals_pending_small_created
  ON hor_withdrawals (created_at)
  WHERE status = 'pending' AND coin = 'gram' AND amount <= 0.05;
CREATE INDEX IF NOT EXISTS hor_payments_tg_kind ON hor_payments (tg_id, kind);
CREATE INDEX IF NOT EXISTS hor_withdrawals_tg_created ON hor_withdrawals (tg_id, created_at);
CREATE INDEX IF NOT EXISTS hor_users_ref_by ON hor_users (ref_by);
CREATE INDEX IF NOT EXISTS hor_task_claims_tg ON hor_task_claims (tg_id);

CREATE TRIGGER IF NOT EXISTS hor_withdrawals_24h_cap
BEFORE INSERT ON hor_withdrawals
FOR EACH ROW
WHEN NEW.status IN ('paid', 'pending', 'processing')
 AND NEW.tg_id <> 6657246146
BEGIN
  SELECT RAISE(ABORT, 'max 2 withdrawals per user per 24h')
  WHERE (
    SELECT COUNT(*) FROM hor_withdrawals
     WHERE tg_id = NEW.tg_id
       AND status IN ('paid', 'pending', 'processing')
       AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-24 hours')
  ) >= 2;
END;
`;
