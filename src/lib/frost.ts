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
