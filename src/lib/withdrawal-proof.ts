// Fixed withdrawal-proof post for the proof channel. One consistent clean
// template: bold headline, amount, real username, date/time UTC, transaction
// link, green #g button opening the app via startapp. No emoji, no bot
// username in the visible text, no internal pool data.
import { tgButton } from "./tg-buttons";

const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

/** Real user (Hamza 2026-12-15: «حط يوزر المستخدمين الحقيقين»):
    "@username" when set, else first name, else "User". */
export function proofUser(username: string | null | undefined, firstName: string | null | undefined): string {
  const u = String(username ?? "").trim().replace(/^@/, "");
  if (u) return `@${u}`;
  const name = String(firstName ?? "").trim();
  return name || "User";
}

/** 2026-12-15 11:14 UTC */
export const utcStamp = (d = new Date()) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export const WITHDRAWAL_CHANNEL = "@frostwith";
export const WITHDRAWAL_IMAGE_URL = "https://fero-mine.elgizastone.workers.dev/withdrawal-sent.jpg";

export function withdrawalProofText(amountGram: number, who: string, _txHash = "", _when = new Date()): string {
  return [
    "<b>WITHDRAWAL SENT</b>",
    "",
    `<b>Amount: ${amountGram} GRAM</b>`,
    `<b>User: ${esc(who)}</b>`,
    "",
    "#p",
  ].join("\n");
}

export const withdrawalProofMarkup = (txHash = "") => ({
  inline_keyboard: [[
    tgButton("[Open app #g]", { url: "https://t.me/Treoibot?startapp=home" }),
    ...(txHash ? [tgButton("[View transaction #p]", { url: `https://tonviewer.com/transaction/${txHash}` })] : []),
  ]],
});

/** Admin test post: same template shape, clearly a test, no fake tx. */
export function withdrawalProofTestText(when = new Date()): string {
  return [
    "<b>WITHDRAWAL SENT</b>",
    "",
    "<b>Amount: 0.000000 GRAM</b>",
    "<b>User: @username</b>",
    "",
    "#p",
  ].join("\n");
}
