// Parallel Telegram broadcast sender: sequential sends (60ms sleep + one
// round-trip each) outlive proxy timeouts even for a 150-user chunk.
// Sends in batches of CONCURRENCY, honoring 429 retry_after (one retry,
// capped wait), plain-button fallback for styled-button refusals.
import { plainButton, type TgButton } from "@/lib/tg-buttons";

export const BROADCAST_CONCURRENCY = 20;

type SendResult = {
  ok: boolean;
  retryAfter?: number;
  /** Telegram explicitly refused (JSON ok:false), so nothing was
   *  delivered and a fallback message cannot duplicate this attempt.
   *  Network/timeout failures leave this unset: delivery is ambiguous. */
  refused?: boolean;
  error?: string;
};

async function sendOnce(token: string, method: string, payload: Record<string, unknown>): Promise<SendResult> {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!r) return { ok: false };
  const j = (await r.json().catch(() => ({}))) as any;
  if (r.ok && j?.ok) return { ok: true };
  const retryAfter = Number(j?.parameters?.retry_after);
  if (r.status === 429 && Number.isFinite(retryAfter)) return { ok: false, retryAfter };
  return { ok: false, refused: j?.ok === false, error: j?.description ? String(j.description) : `HTTP ${r.status}` };
}

/** One button, or full inline-keyboard rows. */
export type BroadcastButtons = TgButton | TgButton[][];

type MakeMessage = (markup: unknown) => [string, Record<string, unknown>];

async function sendToUser(
  token: string, chatId: number,
  make: MakeMessage,
  button: BroadcastButtons,
  fallbackMake?: MakeMessage,
): Promise<{ ok: boolean; error?: string }> {
  const rows = Array.isArray(button) ? button : [[button]];
  const markups = [
    { inline_keyboard: rows },
    { inline_keyboard: rows.map((row) => row.map(plainButton)) },
  ];
  const attempt = async (makeMessage: MakeMessage): Promise<{ ok: boolean; canFallback: boolean; error?: string }> => {
    let allRefused = true; let lastError: string | undefined;
    for (const markup of markups) {
      const [method, payload] = makeMessage(markup);
      let res = await sendOnce(token, method, payload);
      if (!res.ok && res.retryAfter !== undefined) {
        await new Promise((r) => setTimeout(r, Math.min(res.retryAfter!, 5) * 1000));
        res = await sendOnce(token, method, payload);
      }
      if (res.ok) return { ok: true, canFallback: false };
      // Still rate-limited; don't hammer with the plain/fallback message.
      if (res.retryAfter !== undefined) return { ok: false, canFallback: false };
      if (!res.refused) allRefused = false;
      if (res.error) lastError = res.error;
    }
    return { ok: false, canFallback: allRefused, error: lastError };
  };
  const primary = await attempt(make);
  if (primary.ok || !fallbackMake || !primary.canFallback) return primary;
  // Primary was explicitly refused in both styled and plain form (e.g.
  // Telegram cannot fetch the video), so the text fallback is the only
  // message this user can receive from this attempt — never a duplicate.
  return attempt(fallbackMake);
}

async function broadcast(
  token: string, ids: number[],
  make: (chatId: number, markup: unknown) => [string, Record<string, unknown>],
  button: BroadcastButtons, concurrency: number, paceMs: number,
  fallbackMake?: (chatId: number, markup: unknown) => [string, Record<string, unknown>],
): Promise<{ sent: number; failed: number; firstError: string | null }> {
  let sent = 0, failed = 0; let firstError: string | null = null;
  for (let i = 0; i < ids.length; i += concurrency) {
    if (i > 0 && paceMs > 0) await new Promise((r) => setTimeout(r, paceMs));
    const batch = ids.slice(i, i + concurrency);
    const results = await Promise.all(batch.map((id) =>
      sendToUser(token, id, (m) => make(id, m), button, fallbackMake && ((m) => fallbackMake(id, m)))));
    for (const r of results) { if (r.ok) sent++; else { failed++; if (!firstError && r.error) firstError = r.error; } }
  }
  return { sent, failed, firstError };
}

export async function broadcastSend(
  token: string, ids: number[], text: string, button: BroadcastButtons,
  concurrency = BROADCAST_CONCURRENCY,
): Promise<{ sent: number; failed: number }> {
  return broadcast(token, ids,
    (chatId, markup) => ["sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: markup }],
    button, concurrency, 0);
}

/** Photo variant (prize-3000 broadcast): sendPhoto with the exact
 *  caption (no parse_mode, so the text is delivered verbatim) and the
 *  same 429 retry_after + plain-button fallback as broadcastSend. */
export async function broadcastSendPhoto(
  token: string, ids: number[], photo: string, caption: string, button: BroadcastButtons,
  concurrency = BROADCAST_CONCURRENCY,
  /** Pause between concurrency batches (rate cap); 0 = unpaced. */
  paceMs = 0,
): Promise<{ sent: number; failed: number }> {
  return broadcast(token, ids,
    (chatId, markup) => ["sendPhoto", { chat_id: chatId, photo, caption, parse_mode: "HTML", reply_markup: markup }],
    button, concurrency, paceMs,
    (chatId, markup) => ["sendMessage", { chat_id: chatId, text: caption, parse_mode: "HTML", reply_markup: markup }]);
}

/** Video variant (Frost video broadcast): sendVideo with an HTML caption
 *  (bold markup must render) and the same 429 retry_after + plain-button
 *  fallback as broadcastSend. If Telegram explicitly refuses the video
 *  in both button forms, falls back to a text message carrying the exact
 *  same caption and button; ambiguous failures and 429s never fall back,
 *  so a user cannot receive both the video and the text. */
export async function broadcastSendVideo(
  token: string, ids: number[], video: string, caption: string, button: BroadcastButtons,
  concurrency = BROADCAST_CONCURRENCY,
  /** Pause between concurrency batches (rate cap); 0 = unpaced. */
  paceMs = 0,
): Promise<{ sent: number; failed: number }> {
  return broadcast(token, ids,
    (chatId, markup) => ["sendVideo", { chat_id: chatId, video, caption, parse_mode: "HTML", reply_markup: markup }],
    button, concurrency, paceMs,
    (chatId, markup) => ["sendMessage", { chat_id: chatId, text: caption, parse_mode: "HTML", reply_markup: markup }]);
}
