// Private server-gate notice to Fero users who paid the 5 GRAM
// verification/withdrawal fee on a pending GRAM withdrawal but have not
// bought a 5 GRAM server yet (Hamza 2026-12-20): buy the server first
// so the withdrawal can be accepted. PRIVATE messages only — no
// community post, ever.
//
// Trigger: the existing post-publish health tick (GET /api/public/zro/bot)
// calls sendServerGateNoticeTick() on every hit. Each hit messages the
// next batch of at most 100 not-yet-notified users, paced at <=25 msg/s;
// hit again while serverGateNotice.remaining > 0. There is no done-seal:
// once everyone current is notified the tick is a cheap no-op query, and
// a future fee-paid pending withdrawal gets its own notice on a later
// hit. sendServerGateNoticeForWithdrawal() also fires immediately when
// a fee is paid/attached, through the same dedupe marker.
//
// Safety order: if boo_withdrawals.fee_memo does not exist yet
// (boo-withdrawal-fee-wallet.sql not applied), the tick sends NOTHING and
// writes no markers.
//
// Idempotency (same house pattern as the pending fee notice): before
// sending, a dedupe marker per withdrawal id is inserted into
// boo_profit_ledger (amount_gram 0, unique memo). Only users with a
// newly-marked withdrawal get a message, so parallel ticks split users
// via the unique memo instead of duplicating. Markers are written
// BEFORE sending (at-most-once): a failed send is counted, never
// retried automatically, so a lost Telegram response can never become
// a duplicate. A marker-insert failure sends nothing (fail closed).
import { broadcastSend } from "./broadcast-send";
import { WITHDRAWAL_SERVER_GRAM } from "./boo-economy";
import type { PendingWithdrawalRow } from "./pending-fee-notice";
import { tgButton } from "./tg-buttons";
import {
  SERVER_GATE_BATCH_SIZE,
  SERVER_GATE_BUTTON,
  SERVER_GATE_GROUP_INTERVAL_MS,
  SERVER_GATE_GROUP_SIZE,
  SERVER_GATE_NOTICE_ID,
  SERVER_GATE_SOURCE,
  SERVER_GATE_TEXT,
  SERVER_GATE_URL,
  serverGateMemo,
  serverGatePlan,
} from "./server-gate-notice";

/** Owner's own withdrawals are exempt from the server gate. */
const OWNER_TG_IDS = [6657246146];

export type ServerGateNoticeTick = {
  /** True when boo-withdrawal-fee-wallet.sql has not been applied. */
  skippedSqlMissing: boolean;
  sent: number;
  failed: number;
  /** Users messaged this tick (sent + failed). */
  batch: number;
  batchSize: number;
  /** Distinct fee-paid pending users still missing the server. */
  totalUsers: number | null;
  /** Unnotified fee-paid pending withdrawals before this tick. */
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

/** Users who already bought a qualifying (>=5 GRAM) server, paged. */
async function fetchQualifiedUserIds(sb: any): Promise<number[]> {
  const ids = new Set<number>(OWNER_TG_IDS);
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("boo_payments").select("tg_id")
      .eq("kind", "S").gte("amount", WITHDRAWAL_SERVER_GRAM)
      .order("memo", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) ids.add(Number(r.tg_id));
    if ((data ?? []).length < PAGE) return [...ids];
  }
}

/** Withdrawal ids already notified, from the ledger markers. */
async function fetchMarkedIds(sb: any): Promise<string[]> {
  const ids: string[] = [];
  const PAGE = 1000;
  const prefix = `${SERVER_GATE_NOTICE_ID}:`;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("boo_profit_ledger").select("memo")
      .eq("source", SERVER_GATE_SOURCE)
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
        source: SERVER_GATE_SOURCE,
        amount_gram: 0,
        tg_id: r.tgId,
        memo: serverGateMemo(id),
      }))),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("memo");
  if (error) throw new Error(`server gate notice dedupe failed, nothing sent: ${error.message}`);

  const prefix = `${SERVER_GATE_NOTICE_ID}:`;
  const claimed = new Set((inserted ?? []).map((r: any) => String(r.memo ?? "").slice(prefix.length)));
  const toMessage = recipients
    .filter((r) => r.withdrawalIds.some((id) => claimed.has(id)))
    .map((r) => r.tgId);
  if (!toMessage.length) return { sent: 0, failed: 0 };

  const button = tgButton(SERVER_GATE_BUTTON, { url: SERVER_GATE_URL });
  let sent = 0, failed = 0;
  for (let i = 0; i < toMessage.length; i += SERVER_GATE_GROUP_SIZE) {
    const started = Date.now();
    const group = toMessage.slice(i, i + SERVER_GATE_GROUP_SIZE);
    const r = await broadcastSend(token, group, SERVER_GATE_TEXT, button, SERVER_GATE_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (i + SERVER_GATE_GROUP_SIZE < toMessage.length) {
      const wait = SERVER_GATE_GROUP_INTERVAL_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return { sent, failed };
}

/** One notice tick: message the next batch of fee-paid pending users
 *  who still must buy the 5 GRAM server. Safe on every health hit and
 *  in parallel. */
export async function sendServerGateNoticeTick(): Promise<ServerGateNoticeTick> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  // SQL gate: never message before the fee columns exist.
  const probe = await sb.from("boo_withdrawals").select("fee_memo").limit(1);
  if (probe.error) {
    return {
      skippedSqlMissing: true, sent: 0, failed: 0, batch: 0,
      batchSize: SERVER_GATE_BATCH_SIZE, totalUsers: null,
      unnotifiedWithdrawals: null, remaining: 0, done: false,
    };
  }

  const [pending, qualifiedIds, markedIds] = await Promise.all([
    fetchPending(sb), fetchQualifiedUserIds(sb), fetchMarkedIds(sb),
  ]);
  const plan = serverGatePlan(pending, qualifiedIds, markedIds);

  let sent = 0, failed = 0;
  if (plan.recipients.length) {
    ({ sent, failed } = await claimAndSend(sb, token, plan.recipients));
  }

  return {
    skippedSqlMissing: false,
    sent, failed, batch: sent + failed,
    batchSize: SERVER_GATE_BATCH_SIZE,
    totalUsers: plan.totalUsers,
    unnotifiedWithdrawals: plan.unnotifiedWithdrawals,
    remaining: plan.remaining,
    done: plan.done,
  };
}

/** Immediate notice for ONE withdrawal whose fee was just paid/attached
 *  and whose owner has no qualifying server yet. Same dedupe marker as
 *  the tick, so the tick can never repeat it. Best-effort: callers
 *  catch — a notice failure must never fail the withdrawal itself. */
export async function sendServerGateNoticeForWithdrawal(
  sb: any, w: { id: string; tg_id: number },
): Promise<{ sent: boolean; already: boolean }> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token || OWNER_TG_IDS.includes(Number(w.tg_id))) return { sent: false, already: false };
  const { data: serverPay } = await sb.from("boo_payments").select("memo")
    .eq("tg_id", w.tg_id).eq("kind", "S").gte("amount", WITHDRAWAL_SERVER_GRAM)
    .limit(1).maybeSingle();
  if (serverPay) return { sent: false, already: false };
  const { sent, failed } = await claimAndSend(sb, token, [{ tgId: Number(w.tg_id), withdrawalIds: [w.id] }]);
  return { sent: sent > 0, already: sent + failed === 0 };
}
