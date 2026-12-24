import { assertNoEmoji } from "./emoji";
import type { AppConfig } from "./types";

const esc = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!,
  );

/** SVG source for the Arabic withdrawal proof card. Rasterized to PNG before Telegram sendPhoto. */
export function withdrawalProofSvg(who: string, app: AppConfig): string {
  const title = "سحب جديد";
  const user = who.trim() || "User";
  assertNoEmoji(title, "proof title");
  assertNoEmoji(user, "proof user");
  assertNoEmoji(app.name, "proof app name");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${app.theme.themeColor}"/>
  <rect x="48" y="48" width="1104" height="534" rx="36" fill="#101820" stroke="#ffffff22" stroke-width="2"/>
  <text x="600" y="250" text-anchor="middle" font-size="84" font-family="Noto Sans Arabic, Noto Naskh Arabic, sans-serif" font-weight="700" fill="#ffffff">${esc(title)}</text>
  <text x="600" y="360" text-anchor="middle" font-size="48" font-family="Noto Sans Arabic, DejaVu Sans, sans-serif" fill="#f2f2f2">${esc(user)}</text>
  <text x="600" y="450" text-anchor="middle" font-size="32" font-family="DejaVu Sans, sans-serif" fill="#c8d0d8">${esc(app.name)}</text>
</svg>`;
}

export function withdrawalProofCaption(amountGram: number, who: string, when = new Date()): string {
  const caption = [
    "<b>سحب جديد</b>",
    "",
    `المبلغ: <b>${amountGram} GRAM</b>`,
    `المستخدم: ${who.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!)}`,
    `التاريخ: ${when.toISOString().slice(0, 16).replace("T", " ")} UTC`,
  ].join("\n");
  assertNoEmoji(caption, "proof caption");
  return caption;
}

export function withdrawalProofButtons(txHash: string, miniAppUrl: string) {
  const tx = txHash ? `https://tonviewer.com/transaction/${txHash}` : "https://tonviewer.com";
  const markup = {
    inline_keyboard: [
      [
        { text: "View transaction", url: tx },
        { text: "Open App", url: miniAppUrl },
      ],
    ],
  };
  assertNoEmoji(JSON.stringify(markup), "proof buttons");
  return markup;
}
