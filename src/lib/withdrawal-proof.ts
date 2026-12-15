// Fixed withdrawal-proof post for the proof channel. One consistent clean
// template: bold headline, amount, masked user, date/time UTC, transaction
// link, green #g button opening the app via startapp. No emoji, no bot
// username in the visible text, no internal pool data.
import { tgButton } from "./tg-buttons";

const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

/** "Hamza", 6657246146 -> "H••• (…146)". Never a username. */
export function maskedUser(firstName: string | null | undefined, tgId: number | null | undefined): string {
  const name = String(firstName ?? "").trim();
  const head = name ? `${[...name][0]}•••` : "User";
  return tgId ? `${head} (…${String(tgId).slice(-3)})` : head;
}

/** 2026-12-15 11:14 UTC */
export const utcStamp = (d = new Date()) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export function withdrawalProofText(amountGram: number, who: string, txHash: string, when = new Date()): string {
  return [
    "<b>Withdrawal paid</b>",
    "",
    `Amount: <b>${amountGram} GRAM</b>`,
    `User: ${esc(who)}`,
    `Date: ${utcStamp(when)}`,
    txHash ? `Proof: <a href="https://tonviewer.com/transaction/${txHash}">View transaction</a>` : "Proof: transaction link",
  ].join("\n");
}

export const withdrawalProofMarkup = () => ({
  inline_keyboard: [[tgButton("[Mine now #g]", { url: "https://t.me/Ceyominibot?startapp=home" })]],
});

/** Admin test post: same template shape, clearly a test, no fake tx. */
export function withdrawalProofTestText(when = new Date()): string {
  return [
    "<b>Bo withdrawals</b>",
    "",
    "Every paid withdrawal is posted here in this format:",
    "",
    "Amount: <b>0.000000 GRAM</b>",
    "User: U••• (…000)",
    `Date: ${utcStamp(when)}`,
    "Proof: transaction link",
  ].join("\n");
}
