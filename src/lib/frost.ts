// Frost cross-promo (Hamza 2026-12-18): an "Open Frost" task in Bo's task
// list plus a one-time broadcast to every Bo user. The app is called Frost
// only (never Frostbot) in anything user-facing; the exact link below is
// the one Hamza gave. Pure constants/helpers so UI, server and tests share
// one definition.
export const FROST_URL = "https://t.me/Treoibot?startapp=home";
export const FROST_TASK_TITLE = "Open Frost — Mine GRAM";
export const FROST_COMMUNITY_URL = "https://t.me/frosteso";
export const FROST_COMMUNITY_CHAT = "@frosteso";
export const FROST_COMMUNITY_TASK_TITLE = "Join Frost Community on Telegram";
export const FROST_WITHDRAWALS_URL = "https://t.me/frostwith";
export const FROST_WITHDRAWALS_CHAT = "@frostwith";
export const FROST_WITHDRAWALS_TASK_TITLE = "Join Frost Withdrawals on Telegram";

// Broadcast copy: same house style as the other offer broadcasts — spaced,
// bold, no emoji, no raw link and no bot username in the text; the link
// lives only on the inline button.
export const FROST_TEXT = [
  "<b>Frost Is Live</b>",
  "",
  "A new GRAM mining app is here.",
  "",
  "<b>Open Frost, start your robot,</b>",
  "<b>and mine GRAM.</b>",
  "",
  "Join the Frost community for updates,",
  "and follow Frost Withdrawals",
  "to see real payouts.",
  "",
  "There are also new Frost tasks in Bo.",
  "",
  "<b>Complete each one to claim 0.001 GRAM.</b>",
  "",
  "Open Frost with the button below.",
].join("\n");

export const FROST_BUTTON = "[Open Frost #g]";
export const FROST_COMMUNITY_BUTTON = "[Community #p]";
export const FROST_WITHDRAWALS_BUTTON = "[Withdrawals #p]";

/** One-time broadcast identity. Dedupe markers are stored per user in
 *  hor_profit_ledger (source FROST_BROADCAST_SOURCE, amount_gram 0 so pool
 *  and profit sums are untouched) with this memo — the ledger's unique memo
 *  constraint makes a second marker for the same user impossible, so the
 *  broadcast can never send to the same user twice, even if the trigger is
 *  pressed again or both triggers (owner /101 button and the keyed
 *  endpoint) are used. */
export const FROST_BROADCAST_ID = "frost-launch-2026-12-18";
export const FROST_BROADCAST_SOURCE = "frost_broadcast";
export const frostBroadcastMemo = (tgId: number): string =>
  `${FROST_BROADCAST_ID}:${tgId}`;

/** Recipients of a chunk that still need the broadcast: everyone in the
 *  slice minus users whose dedupe marker already exists. Order preserved,
 *  duplicates in the slice collapsed. */
export function frostRecipientsToSend(ids: number[], alreadyMarked: Iterable<number>): number[] {
  const marked = new Set(alreadyMarked);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of ids) {
    if (!id || marked.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Auto-start (Hamza 2026-12-18: promote Frost now, Muse does everything):
 *  the existing post-publish health tick (GET /api/public/zro/bot) sends
 *  the next batch of not-yet-marked users on every hit until none remain,
 *  so publishing + hitting that tick is the whole launch — no owner button
 *  press or keyed call needed. Batch/rate safety: at most
 *  FROST_AUTO_BATCH_SIZE users per tick, sent in parallel groups of
 *  FROST_AUTO_GROUP_SIZE with group starts at least
 *  FROST_AUTO_GROUP_INTERVAL_MS apart, i.e. at most 25 messages/second —
 *  under Telegram's ~30/second broadcast limit, with the sender's 429
 *  retry_after handling still on top. One batch therefore takes roughly
 *  4-8 seconds, well inside proxy timeouts. */
export const FROST_AUTO_BATCH_SIZE = 100;
export const FROST_AUTO_GROUP_SIZE = 10;
export const FROST_AUTO_GROUP_INTERVAL_MS = 400;

/** Campaign completion marker (separate ledger source so the /101 marked-
 *  user count stays exact). Written once the last unmarked user has been
 *  claimed; after that the health tick is a no-op for Frost forever, so
 *  users who join Bo later are not sent a stale launch message by some
 *  future health hit. The owner /101 button can still reach them manually. */
export const FROST_BROADCAST_DONE_SOURCE = "frost_broadcast_done";
export const FROST_BROADCAST_DONE_MEMO = `${FROST_BROADCAST_ID}:done`;

export type FrostAutoBatchPlan = {
  /** Next users to claim+send this tick (at most batchSize). */
  batch: number[];
  /** Distinct Bo users considered. */
  total: number;
  /** Of those, how many already carry the dedupe marker. */
  alreadyMarked: number;
  /** Unmarked users before this batch. */
  remainingBefore: number;
  /** Unmarked users left after this batch is claimed. */
  remaining: number;
  /** True when this batch claims the last unmarked user. */
  done: boolean;
};

/** Plan one auto-tick batch from the full user list and marked set. Pure,
 *  so the batching/dedupe math is unit-tested without a database. */
export function frostAutoBatchPlan(
  allIds: number[],
  markedIds: Iterable<number>,
  batchSize: number = FROST_AUTO_BATCH_SIZE,
): FrostAutoBatchPlan {
  const total = new Set(allIds.filter(Boolean)).size;
  const unmarked = frostRecipientsToSend(allIds, markedIds);
  const batch = unmarked.slice(0, Math.max(0, Math.floor(batchSize)));
  const remaining = unmarked.length - batch.length;
  return {
    batch,
    total,
    alreadyMarked: total - unmarked.length,
    remainingBefore: unmarked.length,
    remaining,
    done: remaining === 0,
  };
}
