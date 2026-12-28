// Fero Miner Pass announcement (Hamza 2026-12-19): one clean community post
// to @oraien plus a one-time broadcast to every Fero user. Cosmetic/
// convenience only — gold mine frame + 24h longer storage for 30 days,
// 1.75 GRAM from the wallet (GRAM only, no Stars, no ads). The mining
// rate never changes and no withdrawable currency is granted; the copy
// says so plainly. House style: spaced, bold, no emoji, no raw link and
// no bot username in the text; the link lives only on the inline button.
import { MINER_PASS_DAYS, MINER_PASS_PRICE_GRAM, MINER_PASS_STORAGE_BONUS_HOURS } from "./boo-economy";

export const MINER_PASS_TEXT = [
  "<b>Fero Miner Pass</b>",
  "",
  "A cleaner look for your mine,",
  "and more room to store what you mine.",
  "",
  "<b>Gold mine frame</b>",
  "",
  `<b>+${MINER_PASS_STORAGE_BONUS_HOURS} hours of mining storage</b>`,
  "",
  `<b>${MINER_PASS_DAYS} days</b>`,
  "",
  `<b>Only ${MINER_PASS_PRICE_GRAM} GRAM</b>`,
  "",
  "Pay from your wallet in Fero.",
  "Your mining rate stays the same.",
  "",
  "Get it with the button below.",
].join("\n");

export const MINER_PASS_BUTTON = "[Get Miner Pass #g]";
export const MINER_PASS_URL = "https://t.me/Treoibot?startapp=home";
export const MINER_PASS_COMMUNITY_CHAT = "@oraien";

/** One-time announcement identity. Dedupe markers live in
 *  boo_profit_ledger (amount_gram 0, so pool/profit sums are untouched)
 *  with these memos — the ledger's unique memo constraint makes a second
 *  marker impossible, so neither the community post nor any user's
 *  broadcast can ever repeat, however many times the tick is hit. */
export const MINER_PASS_ANNOUNCE_ID = "miner-pass-2026-12-19";
export const MINER_PASS_BROADCAST_SOURCE = "miner_pass_broadcast";
export const MINER_PASS_BROADCAST_DONE_SOURCE = "miner_pass_broadcast_done";
export const MINER_PASS_COMMUNITY_SOURCE = "miner_pass_community";
export const minerPassBroadcastMemo = (tgId: number): string =>
  `${MINER_PASS_ANNOUNCE_ID}:${tgId}`;
export const MINER_PASS_BROADCAST_DONE_MEMO = `${MINER_PASS_ANNOUNCE_ID}:done`;
export const MINER_PASS_COMMUNITY_MEMO = `${MINER_PASS_ANNOUNCE_ID}:community:oraien`;

/** Recipients still needing the broadcast: the slice minus already-marked
 *  users, order preserved, duplicates collapsed. */
export function minerPassRecipientsToSend(ids: number[], alreadyMarked: Iterable<number>): number[] {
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

/** Auto-tick pacing, same as the Frost launch: at most 100 users per
 *  health-tick hit, sent in parallel groups of 10 with group starts at
 *  least 400ms apart (<=25 messages/second, under Telegram's ~30/second
 *  broadcast limit; the sender's 429 retry_after handling sits on top). */
export const MINER_PASS_AUTO_BATCH_SIZE = 100;
export const MINER_PASS_AUTO_GROUP_SIZE = 10;
export const MINER_PASS_AUTO_GROUP_INTERVAL_MS = 400;

export type MinerPassAutoBatchPlan = {
  batch: number[];
  total: number;
  alreadyMarked: number;
  remainingBefore: number;
  remaining: number;
  done: boolean;
};

/** Plan one auto-tick batch from the full user list and marked set. Pure,
 *  so the batching/dedupe math is unit-tested without a database. */
export function minerPassAutoBatchPlan(
  allIds: number[],
  markedIds: Iterable<number>,
  batchSize: number = MINER_PASS_AUTO_BATCH_SIZE,
): MinerPassAutoBatchPlan {
  const total = new Set(allIds.filter(Boolean)).size;
  const unmarked = minerPassRecipientsToSend(allIds, markedIds);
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
