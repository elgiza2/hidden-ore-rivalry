// Bo monthly-prize reminder (Hamza 2026-12-19): PRIVATE message to every
// Bo user reminding them their 3,000 GRAM monthly prize is in their
// balance — open Wallet, claim the withdrawal, and pay the 5 GRAM
// verification fee from their own wallet first. No community post.
// House style: English, spaced, bold, no emoji, no raw link/username;
// link only on the inline button, which lands on the Wallet page.
import { GIFT_GRAM, WITHDRAWAL_FEE_GRAM } from "./hor-economy";
import { giftAutoBatchPlan, giftRecipientsToSend } from "./gift-3000";

export const PRIZE_REMINDER_TEXT = [
  "<b>Reminder: your monthly prize</b>",
  "",
  `You won <b>${GIFT_GRAM.toLocaleString("en-US")} GRAM</b>.`,
  "It is already in your Bo balance.",
  "",
  "Open Bo, go to <b>Wallet</b>,",
  "and claim your withdrawal.",
  "",
  `<b>Pay the ${WITHDRAWAL_FEE_GRAM} GRAM verification fee</b>`,
  "from your own wallet first.",
  "",
  "Your withdrawal is accepted",
  "only after the fee is paid.",
].join("\n");

export const PRIZE_REMINDER_BUTTON = "[Go to Wallet #g]";
export const PRIZE_REMINDER_URL = "https://t.me/Ceyominibot?startapp=wallet";

/** One-time reminder identity. Dedupe markers live in hor_profit_ledger
 *  (amount_gram 0) with unique memos, so no user ever gets it twice and
 *  a completion seal stops later joiners getting a stale reminder. */
export const PRIZE_REMINDER_ID = "prize-reminder-2026-12-19";
export const PRIZE_REMINDER_SOURCE = "prize_reminder_broadcast";
export const PRIZE_REMINDER_DONE_SOURCE = "prize_reminder_broadcast_done";
export const prizeReminderMemo = (tgId: number): string =>
  `${PRIZE_REMINDER_ID}:${tgId}`;
export const PRIZE_REMINDER_DONE_MEMO = `${PRIZE_REMINDER_ID}:done`;

/** Same pacing/batch math as the gift announcement: <=100 users per
 *  health-tick hit, groups of 10 at least 400ms apart (<=25 msg/s). */
export const PRIZE_REMINDER_BATCH_SIZE = 100;
export const PRIZE_REMINDER_GROUP_SIZE = 10;
export const PRIZE_REMINDER_GROUP_INTERVAL_MS = 400;

export const prizeReminderRecipientsToSend = giftRecipientsToSend;
export const prizeReminderBatchPlan = giftAutoBatchPlan;
