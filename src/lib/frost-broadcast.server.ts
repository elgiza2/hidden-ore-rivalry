// One-time Frost video broadcast (frost-video-2026-12-22) to every Bo
// user (hor_users): sendVideo + bold caption + single [Open Frost #g]
// button. No community/withdrawal buttons and no channel post.
//
// Auto-start: the existing post-publish health tick
// (GET /api/public/zro/bot) calls sendFrostBroadcastAutoBatch() on every
// hit. Each hit claims+sends the next batch of at most
// FROST_AUTO_BATCH_SIZE (100) not-yet-marked users, paced at <=25 msg/s,
// and reports { sent, remaining, done }; hitting the tick again sends the
// next batch until done=true, after which a completion marker makes the
// tick a permanent no-op for Frost. Publishing + hitting the health tick
// until done is therefore the whole launch. The owner /101 button and the
// keyed endpoint (offset chunks) still work exactly as before and share
// the same dedupe, so mixing triggers can never double-send.
//
// Idempotency: before sending to anyone we insert a per-user dedupe marker
// into hor_profit_ledger (source "frost_video_broadcast", amount_gram 0,
// unique memo "frost-video-2026-12-22:<tg_id>") — fresh id/source, so the
// 2026-12-18 launch markers/seal do not block this campaign. Only users
// whose marker was newly inserted get a message, so parallel ticks
// racing on the same users split them via the unique memo instead of duplicating. Markers
// are written BEFORE sending (at-most-once): if a send fails (blocked bot,
// transient Telegram error) that user is counted as failed and is not
// retried automatically — deliberate, so a lost Telegram response can
// never turn into a duplicate message. If the marker insert itself fails,
// nothing is sent (fail closed).
import { broadcastSendVideo } from "./broadcast-send";
import { tgButton } from "./tg-buttons";
import { broadcastChunkMeta } from "./offer";
import {
  FROST_AUTO_BATCH_SIZE,
  FROST_AUTO_GROUP_INTERVAL_MS,
  FROST_AUTO_GROUP_SIZE,
  FROST_BROADCAST_DONE_MEMO,
  FROST_BROADCAST_DONE_SOURCE,
  FROST_BROADCAST_SOURCE,
  FROST_BUTTON,
  FROST_CAPTION,
  FROST_URL,
  FROST_VIDEO_URL,
  frostAutoBatchPlan,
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

export type FrostBroadcastAutoBatch = {
  /** Messages Telegram accepted this tick. */
  sent: number;
  /** Claimed this tick but Telegram refused (blocked bot etc.); not retried. */
  failed: number;
  /** In this tick's batch but already claimed by a parallel trigger. */
  skippedAlreadySent: number;
  /** Users claimed+attempted this tick (sent + failed). */
  batch: number;
  /** Per-tick cap (FROST_AUTO_BATCH_SIZE). */
  batchSize: number;
  /** Distinct Bo users, or null when the campaign was already done. */
  total: number | null;
  /** Users already marked before this tick, or null when already done. */
  alreadyMarked: number | null;
  /** Unmarked users left after this tick. */
  remaining: number;
  /** True once every user is claimed; further ticks send nothing. */
  done: boolean;
  /** True when a previous tick already finished the campaign. */
  alreadyDone: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function frostButtons() {
  return [[tgButton(FROST_BUTTON, { url: FROST_URL })]];
}

/** Claim `slice` via dedupe markers, then send to the newly claimed only.
 *  Paced mode (auto tick) sends groups of FROST_AUTO_GROUP_SIZE with group
 *  starts >= FROST_AUTO_GROUP_INTERVAL_MS apart (<=25 msg/s); unpaced mode
 *  (owner/keyed chunks) keeps the shared sender's default concurrency. */
async function claimAndSend(
  sb: any,
  token: string,
  slice: number[],
  paced: boolean,
): Promise<{ sent: number; failed: number; skippedAlreadySent: number }> {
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

  const claimed = new Set((inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
  const recipients = frostRecipientsToSend(slice, slice.filter((id) => !claimed.has(id)));
  const skippedAlreadySent = slice.length - recipients.length;
  if (!recipients.length) return { sent: 0, failed: 0, skippedAlreadySent };

  const buttons = frostButtons();
  if (!paced) {
    const { sent, failed } = await broadcastSendVideo(token, recipients, FROST_VIDEO_URL, FROST_CAPTION, buttons);
    return { sent, failed, skippedAlreadySent };
  }
  let sent = 0, failed = 0;
  for (let i = 0; i < recipients.length; i += FROST_AUTO_GROUP_SIZE) {
    const started = Date.now();
    const group = recipients.slice(i, i + FROST_AUTO_GROUP_SIZE);
    const r = await broadcastSendVideo(token, group, FROST_VIDEO_URL, FROST_CAPTION, buttons, FROST_AUTO_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (i + FROST_AUTO_GROUP_SIZE < recipients.length) {
      const wait = FROST_AUTO_GROUP_INTERVAL_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return { sent, failed, skippedAlreadySent };
}

export async function sendFrostBroadcastChunk(
  offset: number,
  limit: number,
): Promise<FrostBroadcastChunk> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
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

  const r = await claimAndSend(sb, token, slice, false);
  return { ...base, ...r };
}

/** All tg_ids from a table, paged past PostgREST's 1000-row cap. */
async function fetchAllTgIds(sb: any, table: string, source?: string): Promise<number[]> {
  const ids: number[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = sb.from(table).select("tg_id").order("tg_id", { ascending: true });
    if (source) q = q.eq("source", source);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows: number[] = (data ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean);
    ids.push(...rows);
    if ((data ?? []).length < PAGE) return ids;
  }
}

/** One auto-tick batch: claim+send the next <=100 unmarked users, paced.
 *  Safe to call on every health hit and in parallel — dedupe markers split
 *  racing ticks, and the completion marker turns later hits into no-ops. */
export async function sendFrostBroadcastAutoBatch(): Promise<FrostBroadcastAutoBatch> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
  const sb = supabaseAdmin as any;
  const base = { batchSize: FROST_AUTO_BATCH_SIZE };

  const { data: doneRow, error: doneError } = await sb
    .from("hor_profit_ledger")
    .select("id")
    .eq("memo", FROST_BROADCAST_DONE_MEMO)
    .maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) {
    return {
      ...base, sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0,
      total: null, alreadyMarked: null, remaining: 0, done: true, alreadyDone: true,
    };
  }

  const [allIds, markedIds] = await Promise.all([
    fetchAllTgIds(sb, "hor_users"),
    fetchAllTgIds(sb, "hor_profit_ledger", FROST_BROADCAST_SOURCE),
  ]);
  const plan = frostAutoBatchPlan(allIds, markedIds);

  let sent = 0, failed = 0, skippedAlreadySent = 0;
  if (plan.batch.length) {
    ({ sent, failed, skippedAlreadySent } = await claimAndSend(sb, token, plan.batch, true));
  }

  // Last unmarked user claimed: seal the campaign so future health hits
  // never message later joiners. Skipped when there are no users at all,
  // so an empty-database tick cannot seal it before anyone exists. If this
  // insert fails, the next tick sees an empty batch and retries the seal.
  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("hor_profit_ledger").upsert(
      [{ source: FROST_BROADCAST_DONE_SOURCE, amount_gram: 0, tg_id: null, memo: FROST_BROADCAST_DONE_MEMO }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`frost broadcast done-marker failed: ${error.message}`);
  }

  return {
    ...base,
    sent,
    failed,
    skippedAlreadySent,
    batch: sent + failed,
    total: plan.total,
    alreadyMarked: plan.alreadyMarked,
    remaining: plan.remaining,
    done: plan.done,
    alreadyDone: false,
  };
}

/** How many users already carry the Frost broadcast marker (for /101). */
export async function frostBroadcastSentCount(): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
  const { count, error } = await (supabaseAdmin as any)
    .from("hor_profit_ledger")
    .select("id", { count: "exact", head: true })
    .eq("source", FROST_BROADCAST_SOURCE);
  if (error) throw new Error(error.message);
  return count ?? 0;
}
