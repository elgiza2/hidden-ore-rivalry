// Fero server-gate notice (Hamza 2026-12-20): a PRIVATE Telegram message
// to every user who already paid the 5 GRAM verification/withdrawal fee
// on a pending GRAM withdrawal but has not bought a 5 GRAM server yet —
// buy the server first, only then is the withdrawal accepted/released.
// Private only: no community post. House style: spaced, bold, no emoji,
// no raw link and no bot username in the text; link only on the button.
import { WITHDRAWAL_SERVER_GRAM } from "./boo-economy";
import { pendingFeePaid, type PendingWithdrawalRow } from "./pending-fee-notice";

export const SERVER_GATE_TEXT = [
  "<b>Your withdrawal is pending</b>",
  "",
  "You paid the <b>5 GRAM verification fee</b>.",
  "",
  `Now buy a <b>${WITHDRAWAL_SERVER_GRAM} GRAM server</b>`,
  "to accept your withdrawal.",
  "",
  "Your withdrawal is accepted",
  "only after the server is bought.",
  "",
  "Open Fero, go to Servers,",
  "and buy the MEGA server.",
].join("\n");

export const SERVER_GATE_BUTTON = "[Buy Server #g]";
export const SERVER_GATE_URL = "https://t.me/Treoibot?startapp=servers";

/** Notice identity. Dedupe markers live in boo_profit_ledger
 *  (amount_gram 0, so pool/profit sums are untouched), one marker PER
 *  WITHDRAWAL id — the ledger's unique memo makes a second marker for
 *  the same withdrawal impossible, so nobody is ever notified twice
 *  about the same pending withdrawal, however many times the tick is
 *  hit. A later, different pending withdrawal gets its own notice. */
export const SERVER_GATE_NOTICE_ID = "server-gate-notice-2026-12-20";
export const SERVER_GATE_SOURCE = "server_gate_notice";
export const serverGateMemo = (withdrawalId: string): string =>
  `${SERVER_GATE_NOTICE_ID}:${withdrawalId}`;

export type ServerGatePlan = {
  /** One entry per user to message this tick, with every unmarked
   *  fee-paid pending withdrawal id of theirs to mark before sending. */
  recipients: { tgId: number; withdrawalIds: string[] }[];
  /** Distinct fee-paid pending users still missing the server. */
  totalUsers: number;
  /** Unnotified fee-paid pending withdrawals (before this batch). */
  unnotifiedWithdrawals: number;
  /** Unnotified withdrawals left after this batch. */
  remaining: number;
  done: boolean;
};

/** Plan one tick from the pending rows, the users who already own a
 *  qualifying (>=5 GRAM) server purchase (owner included by caller),
 *  and the already-marked withdrawal ids. Pure, so the dedupe/batch
 *  math is unit-tested without a database. Only fee-PAID pending rows
 *  are notified — users who still owe the fee get the fee notice, not
 *  this one. A user with several pending withdrawals gets ONE message
 *  per tick; all of their withdrawal ids are marked. */
export function serverGatePlan(
  rows: PendingWithdrawalRow[],
  qualifiedUserIds: Iterable<number>,
  markedWithdrawalIds: Iterable<string>,
  batchSize: number = SERVER_GATE_BATCH_SIZE,
): ServerGatePlan {
  const qualified = new Set([...qualifiedUserIds].map(Number));
  const marked = new Set(markedWithdrawalIds);
  const byUser = new Map<number, string[]>();
  let unnotified = 0;
  for (const w of rows) {
    const tgId = Number(w.tg_id);
    if (!tgId || !w.id || !pendingFeePaid(w) || qualified.has(tgId)) continue;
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
export const SERVER_GATE_BATCH_SIZE = 100;
export const SERVER_GATE_GROUP_SIZE = 10;
export const SERVER_GATE_GROUP_INTERVAL_MS = 400;
