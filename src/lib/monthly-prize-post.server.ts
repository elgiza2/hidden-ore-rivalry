// One-time monthly prize photo post to @oraien on health tick.
// Marker claimed before send in hor_profit_ledger unique memo: at-most-once.
import { plainButton, tgButton } from "./tg-buttons";
import { MONTHLY_PRIZE_BUTTON, MONTHLY_PRIZE_CAPTION, MONTHLY_PRIZE_CHAT, MONTHLY_PRIZE_IMAGE_URL, MONTHLY_PRIZE_MEMO, MONTHLY_PRIZE_SOURCE, MONTHLY_PRIZE_URL } from "./monthly-prize-post";

export async function sendMonthlyPrizePostTick() {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
  const sb = supabaseAdmin as any;
  const { data, error } = await sb.from("hor_profit_ledger")
    .upsert([{ source: MONTHLY_PRIZE_SOURCE, amount_gram: 0, tg_id: null, memo: MONTHLY_PRIZE_MEMO }], { onConflict: "memo", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`monthly prize dedupe failed, nothing sent: ${error.message}`);
  if (!data?.length) return { sent: false, alreadyPosted: true, messageId: null };
  const button = tgButton(MONTHLY_PRIZE_BUTTON, { url: MONTHLY_PRIZE_URL });
  const send = async (markup: unknown) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: MONTHLY_PRIZE_CHAT, photo: MONTHLY_PRIZE_IMAGE_URL, caption: MONTHLY_PRIZE_CAPTION, parse_mode: "HTML", reply_markup: markup }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!r) return { ok: false, messageId: null as number | null };
    const j = (await r.json().catch(() => ({}))) as any;
    return { ok: r.ok && !!j?.ok, messageId: (j?.result?.message_id ?? null) as number | null };
  };
  let r = await send({ inline_keyboard: [[button]] });
  if (!r.ok) r = await send({ inline_keyboard: [[plainButton(button)]] });
  return { sent: r.ok, alreadyPosted: false, messageId: r.messageId };
}
