// Fero pending-withdrawal fee notice (Hamza 2026-12-19): a PRIVATE
// Telegram message to every user with a pending GRAM withdrawal whose
// 5 GRAM verification fee is not paid yet — pay the fee from your own
// wallet first, then the withdrawal can be accepted/released. Private
// only: no community post. House style: spaced, bold, no emoji, no raw
// link and no bot username in the text; link only on the inline button.
import { WITHDRAWAL_FEE_GRAM } from "./boo-economy";

export const PENDING_FEE_TEXT = [
  "<b>Your withdrawal is pending</b>",
  "",
  `Pay the <b>${WITHDRAWAL_FEE_GRAM} GRAM verification fee</b>`,
  "from your own wallet first.",
  "",
  "Your withdrawal is accepted",
  "only after the fee is paid.",
  "",
  "Open Fero, go to Wallet,",
  "and tap Pay fee on your pending withdrawal.",
].join("\n");

export const PENDING_FEE_BUTTON = "[Open Fero #g]";
export const PENDING_FEE_URL = "https://t.me/Treoibot?startapp=home";

/** Notice identity. Dedupe markers live in boo_profit_ledger
 *  (amount_gram 0, so pool/profit sums are untouched), one marker PER
 *  WITHDRAWAL id — the ledger's unique memo makes a second marker for
 *  the same withdrawal impossible, so nobody is ever notified twice
 *  about the same pending withdrawal, however many times the tick is
 *  hit. A later, different pending withdrawal gets its own notice. */
export const PENDING_FEE_NOTICE_ID = "pending-fee-notice-2026-12-19";
export const PENDING_FEE_SOURCE = "pending_fee_notice";
export const pendingFeeMemo = (withdrawalId: string): string =>
  `${PENDING_FEE_NOTICE_ID}:${withdrawalId}`;

export type PendingWithdrawalRow = {
  id: string;
  tg_id: number;
  fee_source?: string | null;
  fee_memo?: string | null;
  risk_reasons?: string | null;
};

/** Same fee-paid rule as withdrawalFeePaid in zro.functions: the fee
 *  counts as paid only when a wallet fee memo was attached/consumed
 *  (fee_memo column, or the pre-SQL risk_reasons marker). */
export function pendingFeePaid(w: PendingWithdrawalRow): boolean {
  const source = w.fee_source
    ? String(w.fee_source)
    : /withdrawal_fee_wallet:/.test(String(w.risk_reasons ?? ""))
      ? "wallet"
      : null;
  return source === "wallet" && !!(w.fee_memo || /withdrawal_fee_wallet:/.test(String(w.risk_reasons ?? "")));
}

export type PendingFeePlan = {
  /** One entry per user to message this tick, with every unmarked
   *  unpaid pending withdrawal id of theirs to mark before sending. */
  recipients: { tgId: number; withdrawalIds: string[] }[];
  /** Distinct users with an unpaid pending withdrawal. */
  totalUsers: number;
  /** Unpaid pending withdrawals not yet notified (before this batch). */
  unnotifiedWithdrawals: number;
  /** Unnotified withdrawals left after this batch. */
  remaining: number;
  done: boolean;
};

/** Plan one tick from the unpaid pending rows and the already-marked
 *  withdrawal ids. Pure, so the dedupe/batch math is unit-tested
 *  without a database. A user with several pending withdrawals gets
 *  ONE message per tick; all of their withdrawal ids are marked. */
export function pendingFeePlan(
  rows: PendingWithdrawalRow[],
  markedWithdrawalIds: Iterable<string>,
  batchSize: number = PENDING_FEE_BATCH_SIZE,
): PendingFeePlan {
  const marked = new Set(markedWithdrawalIds);
  const byUser = new Map<number, string[]>();
  let unnotified = 0;
  for (const w of rows) {
    const tgId = Number(w.tg_id);
    if (!tgId || !w.id || pendingFeePaid(w)) continue;
    if (!byUser.has(tgId)) byUser.set(tgId, []);
    if (!marked.has(w.id) && !byUser.get(tgId)!.includes(w.id)) {
      byUser.get(tgId)!.push(w.id);
      unnotified++;
    }
  }
  const needing = [...byUser.entries()]
    .filter(([, ids]) => ids.length > 0)
    .map(([tgId, withdrawalIds]) => ({ tgId, withdrawalIds }));
  const recipients = needing.slice(0, Math.max(0, Math.floor(batchSize)));
  const inBatch = recipients.reduce((n, r) => n + r.withdrawalIds.length, 0);
  const remaining = unnotified - inBatch;
  return {
    recipients,
    totalUsers: byUser.size,
    unnotifiedWithdrawals: unnotified,
    remaining,
    done: remaining === 0,
  };
}

/** Auto-tick pacing, same as the other Fero announcements: at most 100
 *  users per health-tick hit, sent in parallel groups of 10 with group
 *  starts at least 400ms apart (<=25 messages/second, under Telegram's
 *  ~30/second broadcast limit; the sender's 429 handling sits on top).
 *  Pending counts are small, so one hit normally finishes. */
export const PENDING_FEE_BATCH_SIZE = 100;
export const PENDING_FEE_GROUP_SIZE = 10;
export const PENDING_FEE_GROUP_INTERVAL_MS = 400;
