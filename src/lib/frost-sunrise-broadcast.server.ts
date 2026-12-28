// One-time Frost video broadcast (frost-video-2026-12-22) to every Fero
// user (boo_users): sendVideo + bold caption + single [Open Frost #g]
// button. No community/withdrawal buttons and no channel post.
//
// Auto-start: the existing post-publish health tick
// (GET /api/public/zro/bot) calls sendFrostSunriseBroadcastAutoBatch() on every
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
// into boo_profit_ledger (source "frost_video_broadcast", amount_gram 0,
// unique memo "frost-video-2026-12-22:<tg_id>") — fresh id/source, so the
// 2026-12-18 launch markers/seal do not block this campaign. Only users
// whose marker was newly inserted get a message, so parallel ticks
// racing on the same users split them via the unique memo instead of duplicating. Markers
// are written BEFORE sending (at-most-once): if a send fails (blocked bot,
// transient Telegram error) that user is counted as failed and is not
// retried automatically — deliberate, so a lost Telegram response can
// never turn into a duplicate message. If the marker insert itself fails,
// nothing is sent (fail closed).
import { broadcastSendPhoto } from "./broadcast-send";
import { plainButton, tgButton } from "./tg-buttons";
import { broadcastChunkMeta } from "./offer";
import { FROST_AUTO_BATCH_SIZE, FROST_AUTO_GROUP_INTERVAL_MS, FROST_AUTO_GROUP_SIZE, frostAutoBatchPlan, frostRecipientsToSend } from "./frost";
import { FROST_SUNRISE_BROADCAST_DONE_MEMO as FROST_BROADCAST_DONE_MEMO, FROST_SUNRISE_BROADCAST_DONE_SOURCE as FROST_BROADCAST_DONE_SOURCE, FROST_SUNRISE_BROADCAST_SOURCE as FROST_BROADCAST_SOURCE, FROST_SUNRISE_BUTTON as FROST_BUTTON, FROST_SUNRISE_CAPTION as FROST_CAPTION, FROST_SUNRISE_BROADCAST_ENABLED, FROST_SUNRISE_BROADCAST_ID, FROST_SUNRISE_COMMUNITY_CHAT, FROST_SUNRISE_COMMUNITY_MEMO, FROST_SUNRISE_COMMUNITY_SOURCE, FROST_SUNRISE_URL as FROST_URL, FROST_SUNRISE_IMAGE_URL as FROST_VIDEO_URL, frostSunriseBroadcastMemo as frostBroadcastMemo } from "./frost-sunrise-broadcast";

export type FrostSunriseBroadcastChunk = {
  total: number;
  offset: number;
  limit: number;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  nextOffset: number | null;
  done: boolean;
};

export type FrostSunriseBroadcastAutoBatch = {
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
  /** Distinct Fero users, or null when the campaign was already done. */
  total: number | null;
  /** Users already marked before this tick, or null when already done. */
  alreadyMarked: number | null;
  /** Unmarked users left after this tick. */
  remaining: number;
  /** True once every user is claimed; further ticks send nothing. */
  done: boolean;
  /** True when a previous tick already finished the campaign. */
  alreadyDone: boolean;
  firstError: string | null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function frostSunriseButtons() {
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
): Promise<{ sent: number; failed: number; skippedAlreadySent: number; firstError: string | null }> {
  const { data: inserted, error: markError } = await sb
    .from("boo_profit_ledger")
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
  if (markError) throw new Error(`frost sunrise broadcast dedupe failed, nothing sent: ${markError.message}`);

  const claimed = new Set((inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
  const recipients = frostRecipientsToSend(slice, slice.filter((id) => !claimed.has(id)));
  const skippedAlreadySent = slice.length - recipients.length;
  if (!recipients.length) return { sent: 0, failed: 0, skippedAlreadySent, firstError: null };

  const buttons = frostSunriseButtons();
  if (!paced) {
    const { sent, failed, firstError } = await broadcastSendPhoto(token, recipients, FROST_VIDEO_URL, FROST_CAPTION, buttons);
    return { sent, failed, skippedAlreadySent, firstError };
  }
  let sent = 0, failed = 0; let firstError: string | null = null;
  for (let i = 0; i < recipients.length; i += FROST_AUTO_GROUP_SIZE) {
    const started = Date.now();
    const group = recipients.slice(i, i + FROST_AUTO_GROUP_SIZE);
    const r = await broadcastSendPhoto(token, group, FROST_VIDEO_URL, FROST_CAPTION, buttons, FROST_AUTO_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (!firstError && r.firstError) firstError = r.firstError;
    if (i + FROST_AUTO_GROUP_SIZE < recipients.length) {
      const wait = FROST_AUTO_GROUP_INTERVAL_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return { sent, failed, skippedAlreadySent, firstError };
}

export async function sendFrostSunriseBroadcastChunk(
  offset: number,
  limit: number,
): Promise<FrostSunriseBroadcastChunk> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  const { data: users, count, error } = await sb
    .from("boo_users")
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
async function fetchAllTgIds(sb: any, table: string, source?: string, memoLike?: string): Promise<number[]> {
  const ids: number[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = sb.from(table).select("tg_id").order("tg_id", { ascending: true });
    if (source) q = q.eq("source", source);
    if (memoLike) q = q.like("memo", memoLike);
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
export async function sendFrostSunriseBroadcastAutoBatch(): Promise<FrostSunriseBroadcastAutoBatch> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;
  const base = { batchSize: FROST_AUTO_BATCH_SIZE };

  const { data: doneRow, error: doneError } = await sb
    .from("boo_profit_ledger")
    .select("id")
    .eq("memo", FROST_BROADCAST_DONE_MEMO)
    .maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) {
    return {
      ...base, sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0,
      total: null, alreadyMarked: null, remaining: 0, done: true, alreadyDone: true, firstError: null,
    };
  }

  const [allIds, markedIds] = await Promise.all([
    fetchAllTgIds(sb, "boo_users"),
    fetchAllTgIds(sb, "boo_profit_ledger", FROST_BROADCAST_SOURCE, `${FROST_SUNRISE_BROADCAST_ID}:%`),
  ]);
  // Probe with 5 users until one send succeeds, so a broken photo/button
  // cannot burn dedupe markers for the whole user base.
  const { data: probeOk } = await sb.from("boo_profit_ledger").select("id")
    .eq("memo", `${FROST_SUNRISE_BROADCAST_ID}:probe-ok`).maybeSingle();
  const plan = frostAutoBatchPlan(allIds, markedIds, probeOk ? FROST_AUTO_BATCH_SIZE : 5);

  let sent = 0, failed = 0, skippedAlreadySent = 0, firstError: string | null = null;
  if (plan.batch.length) {
    ({ sent, failed, skippedAlreadySent, firstError } = await claimAndSend(sb, token, plan.batch, true));
    if (sent > 0 && !probeOk) {
      await sb.from("boo_profit_ledger").upsert(
        [{ source: "frost_sunrise_probe", amount_gram: 0, tg_id: null, memo: `${FROST_SUNRISE_BROADCAST_ID}:probe-ok` }],
        { onConflict: "memo", ignoreDuplicates: true },
      );
    }
  }

  // Last unmarked user claimed: seal the campaign so future health hits
  // never message later joiners. Skipped when there are no users at all,
  // so an empty-database tick cannot seal it before anyone exists. If this
  // insert fails, the next tick sees an empty batch and retries the seal.
  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("boo_profit_ledger").upsert(
      [{ source: FROST_BROADCAST_DONE_SOURCE, amount_gram: 0, tg_id: null, memo: FROST_BROADCAST_DONE_MEMO }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`frost sunrise broadcast done-marker failed: ${error.message}`);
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
    firstError,
  };
}

/** How many users already carry the Frost broadcast marker (for /101). */
export async function frostSunriseBroadcastSentCount(): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await (supabaseAdmin as any)
    .from("boo_profit_ledger")
    .select("id", { count: "exact", head: true })
    .eq("source", FROST_BROADCAST_SOURCE);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export type FrostSunriseCommunityPost = {
  sent: boolean;
  alreadyPosted: boolean;
  messageId: number | null;
  postUrl: string | null;
  error: string | null;
};

/** Community post to @oraien, once ever. Marker claimed before sending;
 *  on a definite Telegram refusal the marker is released so the next
 *  tick retries instead of burning the one post. */
export async function postFrostSunriseCommunityOnce(): Promise<FrostSunriseCommunityPost> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;
  const { data: claimed, error: claimError } = await sb
    .from("boo_profit_ledger")
    .upsert(
      [{ source: FROST_SUNRISE_COMMUNITY_SOURCE, amount_gram: 0, tg_id: null, memo: FROST_SUNRISE_COMMUNITY_MEMO }],
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("id");
  if (claimError) throw new Error(`frost sunrise community dedupe failed, nothing posted: ${claimError.message}`);
  if (!claimed?.length) return { sent: false, alreadyPosted: true, messageId: null, postUrl: null, error: null };

  const button = tgButton(FROST_BUTTON, { url: FROST_URL });
  const send = async (markup: unknown) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: FROST_SUNRISE_COMMUNITY_CHAT, photo: FROST_VIDEO_URL,
        caption: FROST_CAPTION, parse_mode: "HTML", reply_markup: markup,
      }),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!r) return { ok: false, messageId: null as number | null, error: "network" };
    const j = (await r.json().catch(() => ({}))) as any;
    return {
      ok: r.ok && !!j?.ok,
      messageId: (j?.result?.message_id ?? null) as number | null,
      error: j?.description ? String(j.description) : null,
    };
  };
  let r = await send({ inline_keyboard: [[button]] });
  if (!r.ok) r = await send({ inline_keyboard: [[plainButton(button)]] });
  if (!r.ok) {
    await sb.from("boo_profit_ledger").delete().eq("memo", FROST_SUNRISE_COMMUNITY_MEMO);
    return { sent: false, alreadyPosted: false, messageId: null, postUrl: null, error: r.error };
  }
  return {
    sent: true, alreadyPosted: false, messageId: r.messageId,
    postUrl: r.messageId ? `https://t.me/oraien/${r.messageId}` : null, error: null,
  };
}

const FROST_SUNRISE_FORST_DONE_MEMO = `${FROST_SUNRISE_BROADCAST_ID}:forst-done`;
const FROST_SUNRISE_BO_DONE_MEMO = `${FROST_SUNRISE_BROADCAST_ID}:bo-done`;
const FROST_SUNRISE_FIGGO_DONE_MEMO = `${FROST_SUNRISE_BROADCAST_ID}:figgo-done`;

/** Second phase (Hamza 2026-12-27): same sunrise message to old Frost
 *  users (forst_users) via @Treoibot. Same per-user dedupe memo as the
 *  boo_users phase, so anyone who already got it never gets it twice. */
export async function sendFrostSunriseTableBatch(table: string, doneMemo: string): Promise<FrostSunriseBroadcastAutoBatch> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;
  const base = { batchSize: FROST_AUTO_BATCH_SIZE };
  const { data: doneRow, error: doneError } = await sb
    .from("boo_profit_ledger").select("id").eq("memo", doneMemo).maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) return { ...base, sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0, total: null, alreadyMarked: null, remaining: 0, done: true, alreadyDone: true, firstError: null };
  const [allIds, markedIds] = await Promise.all([
    fetchAllTgIds(sb, table),
    fetchAllTgIds(sb, "boo_profit_ledger", FROST_BROADCAST_SOURCE, `${FROST_SUNRISE_BROADCAST_ID}:%`),
  ]);
  const plan = frostAutoBatchPlan(allIds, markedIds, FROST_AUTO_BATCH_SIZE);
  let sent = 0, failed = 0, skippedAlreadySent = 0, firstError: string | null = null;
  if (plan.batch.length) ({ sent, failed, skippedAlreadySent, firstError } = await claimAndSend(sb, token, plan.batch, true));
  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("boo_profit_ledger").upsert(
      [{ source: FROST_BROADCAST_DONE_SOURCE, amount_gram: 0, tg_id: null, memo: doneMemo }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`frost sunrise ${table} done-marker failed: ${error.message}`);
  }
  return { ...base, sent, failed, skippedAlreadySent, batch: sent + failed, total: plan.total, alreadyMarked: plan.alreadyMarked, remaining: plan.remaining, done: plan.done, alreadyDone: false, firstError };
}

/** One packs tick: community post (once) + next broadcast batch. */
export async function sendFrostSunriseTick() {
  if (!FROST_SUNRISE_BROADCAST_ENABLED) return { held: true, reason: "awaiting image approval" };
  const community = await postFrostSunriseCommunityOnce();
  const broadcast = await sendFrostSunriseBroadcastAutoBatch();
  const forst = broadcast.done ? await sendFrostSunriseTableBatch("forst_users", FROST_SUNRISE_FORST_DONE_MEMO) : null;
  const bo = forst?.done ? await sendFrostSunriseTableBatch("hor_users", FROST_SUNRISE_BO_DONE_MEMO) : null;
  const figgo = bo?.done ? await sendFrostSunriseTableBatch("nrg_users", FROST_SUNRISE_FIGGO_DONE_MEMO) : null;
  return { community, broadcast, forst, bo, figgo };
}
