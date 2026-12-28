// One-time Fero Miner Pass announcement: a clean community post to @oraien
// plus a broadcast to every Fero user (boo_users), each exactly once.
//
// Trigger: the existing post-publish health tick (GET /api/public/zro/bot)
// calls sendMinerPassAnnouncementTick() on every hit. The FIRST hit after
// boo-miner-pass.sql is applied and the build is published posts to the
// community and sends the first broadcast batch of at most 100 users,
// paced at <=25 msg/s; hitting the tick again sends the next batch until
// done=true, after which a completion marker makes the tick a permanent
// no-op (later joiners are never sent a stale announcement).
//
// Safety order: if boo_miner_pass does not exist yet (SQL not applied),
// the tick sends NOTHING and writes no markers — publishing before the
// SQL can never announce a pass users cannot buy.
//
// Idempotency (same house pattern as the Frost launch): before sending,
// a dedupe marker is inserted into boo_profit_ledger (amount_gram 0,
// unique memo). Only newly-marked recipients get a message, so parallel
// ticks split users via the unique memo instead of duplicating. Markers
// are written BEFORE sending (at-most-once): a failed send is counted,
// never retried automatically, so a lost Telegram response can never
// become a duplicate. A marker-insert failure sends nothing (fail closed).
import { broadcastSend } from "./broadcast-send";
import { plainButton, tgButton } from "./tg-buttons";
import {
  MINER_PASS_AUTO_BATCH_SIZE,
  MINER_PASS_AUTO_GROUP_INTERVAL_MS,
  MINER_PASS_AUTO_GROUP_SIZE,
  MINER_PASS_BROADCAST_DONE_MEMO,
  MINER_PASS_BROADCAST_DONE_SOURCE,
  MINER_PASS_BROADCAST_SOURCE,
  MINER_PASS_BUTTON,
  MINER_PASS_COMMUNITY_CHAT,
  MINER_PASS_COMMUNITY_MEMO,
  MINER_PASS_COMMUNITY_SOURCE,
  MINER_PASS_TEXT,
  MINER_PASS_URL,
  minerPassAutoBatchPlan,
  minerPassBroadcastMemo,
  minerPassRecipientsToSend,
} from "./miner-pass";

export type MinerPassAnnouncementTick = {
  /** True when boo-miner-pass.sql has not been applied: nothing was sent. */
  skippedSqlMissing: boolean;
  community: { sent: boolean; alreadyPosted: boolean; messageId: number | null };
  broadcast: {
    sent: number;
    failed: number;
    skippedAlreadySent: number;
    batch: number;
    batchSize: number;
    total: number | null;
    alreadyMarked: number | null;
    remaining: number;
    done: boolean;
    alreadyDone: boolean;
  };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Claim a dedupe marker; true only for the caller that newly inserted it. */
async function claimMarker(sb: any, source: string, memo: string, tgId: number | null): Promise<boolean> {
  const { data, error } = await sb
    .from("boo_profit_ledger")
    .upsert([{ source, amount_gram: 0, tg_id: tgId, memo }], { onConflict: "memo", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`miner pass announcement dedupe failed, nothing sent: ${error.message}`);
  return !!data?.length;
}

/** Community post to @oraien, once ever (marker claimed before sending). */
async function postCommunityOnce(sb: any, token: string) {
  const claimed = await claimMarker(sb, MINER_PASS_COMMUNITY_SOURCE, MINER_PASS_COMMUNITY_MEMO, null);
  if (!claimed) return { sent: false, alreadyPosted: true, messageId: null };
  const button = tgButton(MINER_PASS_BUTTON, { url: MINER_PASS_URL });
  const send = async (markup: unknown) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: MINER_PASS_COMMUNITY_CHAT, text: MINER_PASS_TEXT,
        parse_mode: "HTML", reply_markup: markup,
      }),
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

/** Claim `slice` via per-user markers, then send to the newly claimed
 *  only, paced in groups (see miner-pass.ts). */
async function claimAndSend(sb: any, token: string, slice: number[]) {
  const { data: inserted, error } = await sb
    .from("boo_profit_ledger")
    .upsert(
      slice.map((tgId) => ({
        source: MINER_PASS_BROADCAST_SOURCE,
        amount_gram: 0,
        tg_id: tgId,
        memo: minerPassBroadcastMemo(tgId),
      })),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("tg_id");
  if (error) throw new Error(`miner pass broadcast dedupe failed, nothing sent: ${error.message}`);

  const claimed = new Set((inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
  const recipients = minerPassRecipientsToSend(slice, slice.filter((id) => !claimed.has(id)));
  const skippedAlreadySent = slice.length - recipients.length;
  if (!recipients.length) return { sent: 0, failed: 0, skippedAlreadySent };

  const button = tgButton(MINER_PASS_BUTTON, { url: MINER_PASS_URL });
  let sent = 0, failed = 0;
  for (let i = 0; i < recipients.length; i += MINER_PASS_AUTO_GROUP_SIZE) {
    const started = Date.now();
    const group = recipients.slice(i, i + MINER_PASS_AUTO_GROUP_SIZE);
    const r = await broadcastSend(token, group, MINER_PASS_TEXT, button, MINER_PASS_AUTO_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (i + MINER_PASS_AUTO_GROUP_SIZE < recipients.length) {
      const wait = MINER_PASS_AUTO_GROUP_INTERVAL_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return { sent, failed, skippedAlreadySent };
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

const emptyBroadcast = (alreadyDone: boolean): MinerPassAnnouncementTick["broadcast"] => ({
  sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0,
  batchSize: MINER_PASS_AUTO_BATCH_SIZE, total: null, alreadyMarked: null,
  remaining: 0, done: alreadyDone, alreadyDone,
});

/** One announcement tick: community post (once) + next broadcast batch.
 *  Safe to call on every health hit and in parallel. */
export async function sendMinerPassAnnouncementTick(): Promise<MinerPassAnnouncementTick> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  // SQL gate: never announce before boo-miner-pass.sql is applied.
  const probe = await sb.from("boo_miner_pass").select("tg_id").limit(1);
  if (probe.error) {
    return {
      skippedSqlMissing: true,
      community: { sent: false, alreadyPosted: false, messageId: null },
      broadcast: emptyBroadcast(false),
    };
  }

  const community = await postCommunityOnce(sb, token);

  const { data: doneRow, error: doneError } = await sb
    .from("boo_profit_ledger").select("id").eq("memo", MINER_PASS_BROADCAST_DONE_MEMO).maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) {
    return { skippedSqlMissing: false, community, broadcast: emptyBroadcast(true) };
  }

  const [allIds, markedIds] = await Promise.all([
    fetchAllTgIds(sb, "boo_users"),
    fetchAllTgIds(sb, "boo_profit_ledger", MINER_PASS_BROADCAST_SOURCE),
  ]);
  const plan = minerPassAutoBatchPlan(allIds, markedIds);

  let sent = 0, failed = 0, skippedAlreadySent = 0;
  if (plan.batch.length) {
    ({ sent, failed, skippedAlreadySent } = await claimAndSend(sb, token, plan.batch));
  }

  // Last unmarked user claimed: seal the campaign so future health hits
  // never message later joiners. Skipped with zero users so an
  // empty-database tick cannot seal it before anyone exists.
  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("boo_profit_ledger").upsert(
      [{ source: MINER_PASS_BROADCAST_DONE_SOURCE, amount_gram: 0, tg_id: null, memo: MINER_PASS_BROADCAST_DONE_MEMO }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`miner pass broadcast done-marker failed: ${error.message}`);
  }

  return {
    skippedSqlMissing: false,
    community,
    broadcast: {
      sent, failed, skippedAlreadySent, batch: sent + failed,
      batchSize: MINER_PASS_AUTO_BATCH_SIZE, total: plan.total,
      alreadyMarked: plan.alreadyMarked, remaining: plan.remaining,
      done: plan.done, alreadyDone: false,
    },
  };
}
