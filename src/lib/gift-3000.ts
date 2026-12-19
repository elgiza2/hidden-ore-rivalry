// Bo gift announcement (Hamza 2026-12-19): one clean community post to
// @oraien plus a one-time broadcast to every Bo user. Every account —
// existing and new, already-paid and not — gets +3,000 GRAM balance
// once, and every new withdrawal pays a 5 GRAM fee from balance on top
// of the amount sent. House style: spaced, bold, no emoji, no raw link
// and no bot username in the text; link only on the inline button.
import { GIFT_GRAM, WITHDRAWAL_FEE_GRAM } from "./hor-economy";

export const GIFT_TEXT = [
  "<b>3,000 GRAM gift</b>",
  "",
  "Every Bo account gets",
  `<b>+${GIFT_GRAM.toLocaleString("en-US")} GRAM</b> added to its balance.`,
  "",
  "Existing and new accounts.",
  "One time per account.",
  "",
  `<b>Withdrawal fee: ${WITHDRAWAL_FEE_GRAM} GRAM</b>`,
  "",
  "The amount you enter is the amount sent.",
  `The ${WITHDRAWAL_FEE_GRAM} GRAM fee is deducted from your balance on top,`,
  "for every withdrawal.",
  "",
  "Open Bo and check your balance.",
].join("\n");

export const GIFT_BUTTON = "[Open Bo #g]";
export const GIFT_URL = "https://t.me/Ceyominibot?startapp=home";
export const GIFT_COMMUNITY_CHAT = "@oraien";

/** One-time announcement identity. Dedupe markers live in
 *  hor_profit_ledger (amount_gram 0, so pool/profit sums are untouched)
 *  with these memos — the ledger's unique memo constraint makes a second
 *  marker impossible, so neither the community post nor any user's
 *  broadcast can ever repeat, however many times the tick is hit. */
export const GIFT_ANNOUNCE_ID = "gift-3000-2026-12-19";
export const GIFT_BROADCAST_SOURCE = "gift_3000_broadcast";
export const GIFT_BROADCAST_DONE_SOURCE = "gift_3000_broadcast_done";
export const GIFT_COMMUNITY_SOURCE = "gift_3000_community";
export const giftBroadcastMemo = (tgId: number): string =>
  `${GIFT_ANNOUNCE_ID}:${tgId}`;
export const GIFT_BROADCAST_DONE_MEMO = `${GIFT_ANNOUNCE_ID}:done`;
export const GIFT_COMMUNITY_MEMO = `${GIFT_ANNOUNCE_ID}:community:oraien`;

/** Recipients still needing the broadcast: the slice minus already-marked
 *  users, order preserved, duplicates collapsed. */
export function giftRecipientsToSend(ids: number[], alreadyMarked: Iterable<number>): number[] {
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
export const GIFT_AUTO_BATCH_SIZE = 100;
export const GIFT_AUTO_GROUP_SIZE = 10;
export const GIFT_AUTO_GROUP_INTERVAL_MS = 400;

export type GiftAutoBatchPlan = {
  batch: number[];
  total: number;
  alreadyMarked: number;
  remainingBefore: number;
  remaining: number;
  done: boolean;
};

/** Plan one auto-tick batch from the full user list and marked set. Pure,
 *  so the batching/dedupe math is unit-tested without a database. */
export function giftAutoBatchPlan(
  allIds: number[],
  markedIds: Iterable<number>,
  batchSize: number = GIFT_AUTO_BATCH_SIZE,
): GiftAutoBatchPlan {
  const total = new Set(allIds.filter(Boolean)).size;
  const unmarked = giftRecipientsToSend(allIds, markedIds);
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
