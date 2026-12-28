// Private fee notice to Fero users with a pending GRAM withdrawal whose
// 5 GRAM verification fee is unpaid (Hamza 2026-12-19): pay the fee
// from your own wallet first so the withdrawal can be accepted.
// PRIVATE messages only — no community post, ever.
//
// Trigger: the existing post-publish health tick (GET /api/public/zro/bot)
// calls sendPendingFeeNoticeTick() on every hit. Each hit messages the
// next batch of at most 100 not-yet-notified users, paced at <=25 msg/s;
// hit again while pendingFeeNotice.remaining > 0. There is no done-seal:
// once everyone current is notified the tick is a cheap no-op query, and
// a future pending withdrawal that somehow lands unpaid gets its own
// notice on a later hit.
//
// Safety order: if boo_withdrawals.fee_memo does not exist yet
// (boo-withdrawal-fee-wallet.sql not applied), the tick sends NOTHING and
// writes no markers — publishing before the SQL can never tell users to
// pay a fee the app cannot record yet.
//
// Idempotency (same house pattern as the gift announcement): before
// sending, a dedupe marker per withdrawal id is inserted into
// boo_profit_ledger (amount_gram 0, unique memo). Only users with a
// newly-marked withdrawal get a message, so parallel ticks split users
// via the unique memo instead of duplicating. Markers are written
// BEFORE sending (at-most-once): a failed send is counted, never
// retried automatically, so a lost Telegram response can never become
// a duplicate. A marker-insert failure sends nothing (fail closed).
import { broadcastSend } from "./broadcast-send";
import { tgButton } from "./tg-buttons";
import {
  PENDING_FEE_BATCH_SIZE,
  PENDING_FEE_BUTTON,
  PENDING_FEE_GROUP_INTERVAL_MS,
  PENDING_FEE_GROUP_SIZE,
  PENDING_FEE_NOTICE_ID,
  PENDING_FEE_SOURCE,
  PENDING_FEE_TEXT,
  PENDING_FEE_URL,
  pendingFeeMemo,
  pendingFeePlan,
  type PendingWithdrawalRow,
} from "./pending-fee-notice";

export type PendingFeeNoticeTick = {
  /** True when boo-withdrawal-fee-wallet.sql has not been applied. */
  skippedSqlMissing: boolean;
  sent: number;
  failed: number;
  /** Users messaged this tick (sent + failed). */
  batch: number;
  batchSize: number;
  /** Distinct users with an unpaid pending withdrawal. */
  totalUsers: number | null;
  /** Unpaid pending withdrawals not yet notified before this tick. */
  unnotifiedWithdrawals: number | null;
  /** Unnotified withdrawals left after this tick; hit again while > 0. */
  remaining: number;
  done: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** All pending GRAM withdrawals, paged past PostgREST's 1000-row cap. */
async function fetchPending(sb: any): Promise<PendingWithdrawalRow[]> {
  const rows: PendingWithdrawalRow[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("boo_withdrawals")
      .select("id,tg_id,fee_source,fee_memo,risk_reasons")
      .eq("coin", "gram").eq("status", "pending")
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return rows;
  }
}

/** Withdrawal ids already notified, from the ledger markers. */
async function fetchMarkedIds(sb: any): Promise<string[]> {
  const ids: string[] = [];
  const PAGE = 1000;
  const prefix = `${PENDING_FEE_NOTICE_ID}:`;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("boo_profit_ledger").select("memo")
      .eq("source", PENDING_FEE_SOURCE)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const memo = String(r.memo ?? "");
      if (memo.startsWith(prefix)) ids.push(memo.slice(prefix.length));
    }
    if ((data ?? []).length < PAGE) return ids;
  }
}

/** Claim this tick's markers, then message only the users whose
 *  withdrawal was newly claimed by THIS tick. */
async function claimAndSend(
  sb: any, token: string,
  recipients: { tgId: number; withdrawalIds: string[] }[],
) {
  const { data: inserted, error } = await sb
    .from("boo_profit_ledger")
    .upsert(
      recipients.flatMap((r) => r.withdrawalIds.map((id) => ({
        source: PENDING_FEE_SOURCE,
        amount_gram: 0,
        tg_id: r.tgId,
        memo: pendingFeeMemo(id),
      }))),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("memo");
  if (error) throw new Error(`pending fee notice dedupe failed, nothing sent: ${error.message}`);

  const prefix = `${PENDING_FEE_NOTICE_ID}:`;
  const claimed = new Set((inserted ?? []).map((r: any) => String(r.memo ?? "").slice(prefix.length)));
  const toMessage = recipients
    .filter((r) => r.withdrawalIds.some((id) => claimed.has(id)))
    .map((r) => r.tgId);
  if (!toMessage.length) return { sent: 0, failed: 0 };

  const button = tgButton(PENDING_FEE_BUTTON, { url: PENDING_FEE_URL });
  let sent = 0, failed = 0;
  for (let i = 0; i < toMessage.length; i += PENDING_FEE_GROUP_SIZE) {
    const started = Date.now();
    const group = toMessage.slice(i, i + PENDING_FEE_GROUP_SIZE);
    const r = await broadcastSend(token, group, PENDING_FEE_TEXT, button, PENDING_FEE_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (i + PENDING_FEE_GROUP_SIZE < toMessage.length) {
      const wait = PENDING_FEE_GROUP_INTERVAL_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return { sent, failed };
}

/** One notice tick: message the next batch of pending-withdrawal users
 *  who still owe the fee. Safe on every health hit and in parallel. */
export async function sendPendingFeeNoticeTick(): Promise<PendingFeeNoticeTick> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  // SQL gate: never tell users to pay before the fee columns exist.
  const probe = await sb.from("boo_withdrawals").select("fee_memo").limit(1);
  if (probe.error) {
    return {
      skippedSqlMissing: true, sent: 0, failed: 0, batch: 0,
      batchSize: PENDING_FEE_BATCH_SIZE, totalUsers: null,
      unnotifiedWithdrawals: null, remaining: 0, done: false,
    };
  }

  const [pending, markedIds] = await Promise.all([fetchPending(sb), fetchMarkedIds(sb)]);
  const plan = pendingFeePlan(pending, markedIds);

  let sent = 0, failed = 0;
  if (plan.recipients.length) {
    ({ sent, failed } = await claimAndSend(sb, token, plan.recipients));
  }

  return {
    skippedSqlMissing: false,
    sent, failed, batch: sent + failed,
    batchSize: PENDING_FEE_BATCH_SIZE,
    totalUsers: plan.totalUsers,
    unnotifiedWithdrawals: plan.unnotifiedWithdrawals,
    remaining: plan.remaining,
    done: plan.done,
  };
}
