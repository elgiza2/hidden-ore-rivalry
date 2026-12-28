/** Factory D1 schema statements. Source of truth for apply is sql/factory-init-d1.sql. */

export const FACTORY_D1_TABLES = [
  "hor_users",
  "hor_admins",
  "hor_payments",
  "hor_withdrawals",
  "hor_tasks",
  "hor_task_claims",
  "hor_profit_ledger",
  "hor_ad_views",
  "hor_contests",
  "hor_contest_winners",
  "hor_miner_pass",
  "hor_miner_pass_grants",
  "hor_referral_contests",
  "hor_referral_contest_winners",
  "hor_referral_contest_announcements",
] as const;

export const UUID_TABLES = new Set([
  "hor_withdrawals",
  "hor_tasks",
  "hor_profit_ledger",
  "hor_ad_views",
  "hor_contests",
  "hor_contest_winners",
  "hor_referral_contests",
  "hor_referral_contest_winners",
  "hor_referral_contest_announcements",
]);

export const BOOLEAN_COLUMNS: Record<string, string[]> = {
  hor_users: ["verified", "is_banned"],
  hor_tasks: ["active"],
  hor_ad_views: ["clicked"],
};

export function splitSqlStatements(sql: string): string[] {
  const out: string[] = [];
  let buf = "";
  let inTrigger = false;
  for (const raw of sql.split("\n")) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("--")) continue;
    buf += `${raw}\n`;
    if (/^CREATE TRIGGER/i.test(trimmed)) inTrigger = true;
    if (inTrigger && /^END;$/i.test(trimmed)) {
      out.push(buf.trim());
      buf = "";
      inTrigger = false;
      continue;
    }
    if (!inTrigger && trimmed.endsWith(";")) {
      out.push(buf.trim());
      buf = "";
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}
