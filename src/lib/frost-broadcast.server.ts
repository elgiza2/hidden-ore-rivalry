// One-time Frost launch broadcast to every Bo user (hor_users), in chunks
// like the contest broadcast so one request never outlives proxy timeouts.
// Triggered only by the owner /101 button or the keyed endpoint — never
// automatically, and never on publish.
//
// Idempotency: before sending to anyone in a chunk we insert a per-user
// dedupe marker into hor_profit_ledger (source "frost_broadcast",
// amount_gram 0, unique memo "frost-launch-2026-12-18:<tg_id>"). Only
// users whose marker was newly inserted get a message. Re-running a chunk,
// re-pressing the /101 button, or using both triggers therefore cannot
// send twice to the same user; a re-run only reaches users who joined Bo
// after the first run. Markers are written BEFORE sending (at-most-once):
// if a send fails (blocked bot, transient Telegram error) that user is
// counted as failed and is not retried automatically — deliberate, so a
// lost Telegram response can never turn into a duplicate message.
// If the marker insert itself fails, nothing is sent (fail closed).
import { broadcastSend } from "./broadcast-send";
import { tgButton } from "./tg-buttons";
import { broadcastChunkMeta } from "./offer";
import {
  FROST_BROADCAST_SOURCE,
  FROST_BUTTON,
  FROST_COMMUNITY_BUTTON,
  FROST_COMMUNITY_URL,
  FROST_TEXT,
  FROST_URL,
  FROST_WITHDRAWALS_BUTTON,
  FROST_WITHDRAWALS_URL,
  frostBroadcastMemo,
  frostRecipientsToSend,
} from "./frost";

export type FrostBroadcastChunk = {
  total: number;
  offset: number;
  limit: number;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  nextOffset: number | null;
  done: boolean;
};

export async function sendFrostBroadcastChunk(
  offset: number,
  limit: number,
): Promise<FrostBroadcastChunk> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  const { data: users, count, error } = await sb
    .from("hor_users")
    .select("tg_id", { count: "exact" })
    .order("tg_id", { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  const slice: number[] = (users ?? []).map((u: any) => Number(u.tg_id)).filter(Boolean);
  const total = count ?? slice.length;
  const { nextOffset, done } = broadcastChunkMeta(total, offset, slice.length);
  const base = { total, offset, limit, nextOffset, done };
  if (!slice.length) return { ...base, sent: 0, failed: 0, skippedAlreadySent: 0 };

  // Claim this chunk's recipients: insert markers, ignoring users already
  // marked. The returning rows are exactly the users we may send to now.
  const { data: inserted, error: markError } = await sb
    .from("hor_profit_ledger")
    .upsert(
      slice.map((tgId) => ({
        source: FROST_BROADCAST_SOURCE,
        amount_gram: 0,
        tg_id: tgId,
        memo: frostBroadcastMemo(tgId),
      })),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("tg_id");
  if (markError) throw new Error(`frost broadcast dedupe failed, nothing sent: ${markError.message}`);

  const claimed = (inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean);
  const recipients = frostRecipientsToSend(slice, slice.filter((id) => !claimed.includes(id)));
  const skippedAlreadySent = slice.length - recipients.length;
  if (!recipients.length) return { ...base, sent: 0, failed: 0, skippedAlreadySent };

  const buttons = [
    [tgButton(FROST_BUTTON, { url: FROST_URL })],
    [
      tgButton(FROST_COMMUNITY_BUTTON, { url: FROST_COMMUNITY_URL }),
      tgButton(FROST_WITHDRAWALS_BUTTON, { url: FROST_WITHDRAWALS_URL }),
    ],
  ];
  const { sent, failed } = await broadcastSend(token, recipients, FROST_TEXT, buttons);
  return { ...base, sent, failed, skippedAlreadySent };
}

/** How many users already carry the Frost broadcast marker (for /101). */
export async function frostBroadcastSentCount(): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await (supabaseAdmin as any)
    .from("hor_profit_ledger")
    .select("id", { count: "exact", head: true })
    .eq("source", FROST_BROADCAST_SOURCE);
  if (error) throw new Error(error.message);
  return count ?? 0;
}
