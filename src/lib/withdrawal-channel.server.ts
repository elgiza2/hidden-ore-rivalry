// Withdrawals proof channel (@bogramio) posting + health. Server-only:
// uses ZRO_BOT_TOKEN from Lovable secrets, never returns it. Every failure
// returns Telegram's exact description so admin/health can show why a
// proof did not post (2026-12-15: posts silently never arrived — the old
// code only console.error'd, invisible in production).
import { plainButton } from "./tg-buttons";
import { withdrawalProofMarkup } from "./withdrawal-proof";
import { getAppConfig, miniAppUrl } from "@/factory/runtime";
import { withdrawalProofButtons, withdrawalProofCaption } from "@/factory/proof-image";

/** Public invite / username shown in the UI. Private proof channels keep this URL. */
export const withdrawalsInviteUrl = () => getAppConfig().withdrawalsChannel;

/** Chat the bot posts proofs to. Private channels use WITHDRAWAL_PROOF_CHAT_ID (-100…). */
export const withdrawalsChannel = () =>
  process.env["WITHDRAWAL_PROOF_CHAT_ID"]?.trim() ||
  process.env["WITHDRAWALS_CHANNEL_ID"]?.trim() ||
  getAppConfig().withdrawalsChannel;

/** "@bogramio" / "bogramio" / "-100123…" / "https://t.me/bogramio" ->
    chat_id Telegram accepts (username string or numeric id). */
export function normalizeChannelId(raw: string): string | number {
  const trimmed = raw.trim();
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  const v = trimmed.replace(/^https?:\/\/t\.me\//i, "").replace(/\/$/, "");
  if (/^-?\d+$/.test(v)) return Number(v);
  if (v.startsWith("+")) return trimmed;
  return v.startsWith("@") ? v : `@${v}`;
}

type TgResult = { ok: boolean; result?: any; error?: string };
async function tg(token: string, method: string, body: Record<string, unknown>): Promise<TgResult> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await r.json().catch(() => ({}))) as any;
    if (r.ok && j.ok) return { ok: true, result: j.result };
    return {
      ok: false,
      error: `Telegram ${method} ${r.status}: ${j.description ?? "unknown error"}`,
    };
  } catch (e) {
    return {
      ok: false,
      error: `Telegram ${method} network: ${e instanceof Error ? e.message : e}`,
    };
  }
}

/** Post one proof message. Coloured (#g style) button first; if Telegram
    refuses the style field, retry once with a plain button. */
export async function postToWithdrawalsChannel(
  text: string,
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const token = process.env["ZRO_BOT_TOKEN"];
  if (!token) return { ok: false, error: "ZRO_BOT_TOKEN secret missing" };
  const chat_id = normalizeChannelId(withdrawalsChannel());
  const base = { chat_id, parse_mode: "HTML", text, link_preview_options: { is_disabled: true } };
  const fancy = await tg(token, "sendMessage", { ...base, reply_markup: withdrawalProofMarkup() });
  if (fancy.ok) return { ok: true, messageId: fancy.result?.message_id };
  const plain = withdrawalProofMarkup().inline_keyboard.map((row) => row.map(plainButton));
  const retry = await tg(token, "sendMessage", {
    ...base,
    reply_markup: { inline_keyboard: plain },
  });
  if (retry.ok) return { ok: true, messageId: retry.result?.message_id };
  return { ok: false, error: retry.error ?? fancy.error };
}

/** Factory proof: generated PNG with "NEW WITHDRAWAL" + username, English caption, two URL buttons. */
export async function postWithdrawalProofCard(
  amountGram: number,
  who: string,
  txHash: string,
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const token = process.env["ZRO_BOT_TOKEN"];
  if (!token) return { ok: false, error: "ZRO_BOT_TOKEN secret missing" };
  const app = getAppConfig();
  const chat_id = normalizeChannelId(withdrawalsChannel());
  const caption = withdrawalProofCaption(amountGram, who);
  const markup = withdrawalProofButtons(txHash, miniAppUrl("home"), app.name);
  try {
    const { withdrawalProofPng } = await import("@/factory/proof-image.server");
    const png = await withdrawalProofPng(who, app);
    const form = new FormData();
    form.set("chat_id", String(chat_id));
    form.set("caption", caption);
    form.set("parse_mode", "HTML");
    form.set("reply_markup", JSON.stringify(markup));
    form.set(
      "photo",
      new Blob([new Uint8Array(png)], { type: "image/png" }),
      "withdrawal-proof.png",
    );
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await r.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    };
    if (r.ok && j.ok) return { ok: true, messageId: j.result?.message_id };
    const fallback = await postToWithdrawalsChannel(caption);
    return fallback.ok
      ? fallback
      : { ok: false, error: j.description ?? fallback.error ?? "sendPhoto failed" };
  } catch (e) {
    const fallback = await postToWithdrawalsChannel(caption);
    return fallback.ok
      ? fallback
      : { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Health: can the bot post to the channel? No secrets in the result.
    status "administrator"/"creator" + can_post_messages is required. */
export async function withdrawalsChannelHealth() {
  const channel = withdrawalsChannel();
  const token = process.env["ZRO_BOT_TOKEN"];
  if (!token) return { channel, ok: false, error: "ZRO_BOT_TOKEN secret missing" };
  const chat_id = normalizeChannelId(channel);
  const [me, chat] = await Promise.all([tg(token, "getMe", {}), tg(token, "getChat", { chat_id })]);
  if (!me.ok) return { channel, ok: false, error: me.error };
  if (!chat.ok) return { channel, bot: me.result?.username ?? null, ok: false, error: chat.error };
  const member = await tg(token, "getChatMember", { chat_id, user_id: me.result.id });
  if (!member.ok)
    return {
      channel,
      bot: me.result?.username ?? null,
      chatTitle: chat.result?.title ?? null,
      ok: false,
      error: member.error,
    };
  const status = member.result?.status ?? null;
  const canPost =
    status === "creator" ||
    (status === "administrator" && member.result?.can_post_messages !== false);
  return {
    channel,
    bot: me.result?.username ?? null,
    chatTitle: chat.result?.title ?? null,
    chatType: chat.result?.type ?? null,
    botStatus: status,
    canPostMessages: member.result?.can_post_messages ?? null,
    ok: canPost,
    ...(canPost
      ? {}
      : { error: `bot is ${status} in channel — must be admin with post permission` }),
  };
}
