// Prize notice for NEW Bo users (Hamza 2026-12-21): the prize-3000
// broadcast to existing users is sealed, so anyone joining after it
// gets this private photo message inside @Ceyominibot instead — the
// 3,000 GRAM monthly prize, the 5 GRAM prize verification fee paid
// from the user's own wallet, AND the server purchase requirement
// (buy a server for 5 GRAM or more) before a withdrawal is accepted.
// Sender: prize-new-user-notice.server.ts (on /start, on first app
// open, plus a health-tick catch-up for joiners since the cutoff).

export const PRIZE_NEW_USER_ID = "prize-new-user-20261221";

/** Users created at/after this missed the sealed prize-3000 broadcast
 *  (completed 2026-12-20 ~21:07 Cairo = 19:07 UTC) and are "new" for
 *  this notice. Older users already got the broadcast. */
export const PRIZE_NEW_USER_CUTOFF = "2026-12-20T19:07:00.000Z";

export const PRIZE_NEW_USER_CAPTION =
  "You won the monthly prize of 3000 GRAM.\n\n" +
  "Check your account and go to Wallet to claim it.\n\n" +
  "To accept your withdrawal, first pay the 5 GRAM prize verification fee from your own wallet, then buy a server for 5 GRAM or more.";

export const PRIZE_NEW_USER_BUTTON = "[Claim Your Gift #g]";
export const PRIZE_NEW_USER_BUTTON_TEXT = "Claim Your Gift";
export const PRIZE_NEW_USER_WALLET_URL = "https://hidden-ore-rivalry.lovable.app/wallet";
export const PRIZE_NEW_USER_PHOTO_URL = "https://hidden-ore-rivalry.lovable.app/prize-3000.jpg";

/** Catch-up tick batch cap (same pacing as the prize-3000 broadcast). */
export const PRIZE_NEW_USER_BATCH_SIZE = 100;

/** Deterministic per-user claim marker memo (unique in the ledger). */
export const prizeNewUserMemo = (tgId: number): string => `${PRIZE_NEW_USER_ID}:${tgId}`;

/** New users still needing the notice: ids minus anyone already marked
 *  for this notice OR for the original prize-3000 broadcast, order
 *  preserved, duplicates collapsed. Pure, unit-tested. */
export function prizeNewUserRecipients(
  ids: number[],
  markedNew: Iterable<number>,
  markedBroadcast: Iterable<number>,
): number[] {
  const marked = new Set([...markedNew, ...markedBroadcast]);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of ids) {
    if (!id || marked.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
