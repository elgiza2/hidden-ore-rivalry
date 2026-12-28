// Private monthly-prize reminder to every Fero user (Hamza 2026-12-19):
// your 3,000 GRAM prize is in your balance — go to Wallet, claim the
// withdrawal, pay the 5 GRAM verification fee from your own wallet
// first. PRIVATE messages only — no community post, ever.
//
// Trigger: the existing post-publish health tick (GET /api/public/zro/bot)
// calls sendPrizeReminderTick() on every hit. Each hit messages the
// next batch of at most 100 not-yet-marked users, paced at <=25 msg/s;
// hit again while prizeReminder.remaining > 0. Once the last user is
// claimed a completion marker seals the campaign, so later joiners
// never get a stale reminder and the tick becomes a permanent no-op.
//
// Safety order: if boo_gift_3000_claims does not exist yet (gift SQL not
// applied), the tick sends NOTHING and writes no markers — never remind
// users about a prize that is not credited yet.
//
// Idempotency (house pattern): per-user dedupe markers in
// boo_profit_ledger (amount_gram 0, unique memo) are claimed BEFORE
// sending (at-most-once); only newly-claimed users are messaged, so
// parallel ticks split users instead of duplicating. A marker-insert
// failure sends nothing (fail closed).
import { broadcastSend } from "./broadcast-send";
import { tgButton } from "./tg-buttons";
import {
  PRIZE_REMINDER_BATCH_SIZE,
  PRIZE_REMINDER_BUTTON,
  PRIZE_REMINDER_DONE_MEMO,
  PRIZE_REMINDER_DONE_SOURCE,
  PRIZE_REMINDER_GROUP_INTERVAL_MS,
  PRIZE_REMINDER_GROUP_SIZE,
  PRIZE_REMINDER_SOURCE,
  PRIZE_REMINDER_TEXT,
  PRIZE_REMINDER_URL,
  prizeReminderBatchPlan,
  prizeReminderMemo,
  prizeReminderRecipientsToSend,
} from "./prize-reminder";

export type PrizeReminderTick = {
  /** True when the gift SQL has not been applied: nothing was sent. */
  skippedSqlMissing: boolean;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  /** Users messaged this tick (sent + failed). */
  batch: number;
  batchSize: number;
  total: number | null;
  alreadyMarked: number | null;
  /** Unmarked users left after this tick; hit again while > 0. */
  remaining: number;
  done: boolean;
  alreadyDone: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Claim `slice` via per-user markers, then send to the newly claimed
 *  only, paced in groups (see prize-reminder.ts). */
async function claimAndSend(sb: any, token: string, slice: number[]) {
  const { data: inserted, error } = await sb
    .from("boo_profit_ledger")
    .upsert(
      slice.map((tgId) => ({
        source: PRIZE_REMINDER_SOURCE,
        amount_gram: 0,
        tg_id: tgId,
        memo: prizeReminderMemo(tgId),
      })),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("tg_id");
  if (error) throw new Error(`prize reminder dedupe failed, nothing sent: ${error.message}`);

  const claimed = new Set((inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
  const recipients = prizeReminderRecipientsToSend(slice, slice.filter((id) => !claimed.has(id)));
  const skippedAlreadySent = slice.length - recipients.length;
  if (!recipients.length) return { sent: 0, failed: 0, skippedAlreadySent };

  const button = tgButton(PRIZE_REMINDER_BUTTON, { url: PRIZE_REMINDER_URL });
  let sent = 0, failed = 0;
  for (let i = 0; i < recipients.length; i += PRIZE_REMINDER_GROUP_SIZE) {
    const started = Date.now();
    const group = recipients.slice(i, i + PRIZE_REMINDER_GROUP_SIZE);
    const r = await broadcastSend(token, group, PRIZE_REMINDER_TEXT, button, PRIZE_REMINDER_GROUP_SIZE);
    sent += r.sent;
    failed += r.failed;
    if (i + PRIZE_REMINDER_GROUP_SIZE < recipients.length) {
      const wait = PRIZE_REMINDER_GROUP_INTERVAL_MS - (Date.now() - started);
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

const emptyTick = (skippedSqlMissing: boolean, alreadyDone: boolean): PrizeReminderTick => ({
  skippedSqlMissing, sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0,
  batchSize: PRIZE_REMINDER_BATCH_SIZE, total: null, alreadyMarked: null,
  remaining: 0, done: alreadyDone, alreadyDone,
});

/** One reminder tick: message the next batch of Fero users. Safe to call
 *  on every health hit and in parallel. */
export async function sendPrizeReminderTick(): Promise<PrizeReminderTick> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;

  // SQL gate: never remind before the prize gift is credited.
  const probe = await sb.from("boo_gift_3000_claims").select("tg_id").limit(1);
  if (probe.error) return emptyTick(true, false);

  const { data: doneRow, error: doneError } = await sb
    .from("boo_profit_ledger").select("id").eq("memo", PRIZE_REMINDER_DONE_MEMO).maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) return emptyTick(false, true);

  const [allIds, markedIds] = await Promise.all([
    fetchAllTgIds(sb, "boo_users"),
    fetchAllTgIds(sb, "boo_profit_ledger", PRIZE_REMINDER_SOURCE),
  ]);
  const plan = prizeReminderBatchPlan(allIds, markedIds, PRIZE_REMINDER_BATCH_SIZE);

  let sent = 0, failed = 0, skippedAlreadySent = 0;
  if (plan.batch.length) {
    ({ sent, failed, skippedAlreadySent } = await claimAndSend(sb, token, plan.batch));
  }

  // Last unmarked user claimed: seal so future health hits never message
  // later joiners. Skipped with zero users so an empty-database tick
  // cannot seal it before anyone exists.
  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("boo_profit_ledger").upsert(
      [{ source: PRIZE_REMINDER_DONE_SOURCE, amount_gram: 0, tg_id: null, memo: PRIZE_REMINDER_DONE_MEMO }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`prize reminder done-marker failed: ${error.message}`);
  }

  return {
    skippedSqlMissing: false,
    sent, failed, skippedAlreadySent, batch: sent + failed,
    batchSize: PRIZE_REMINDER_BATCH_SIZE, total: plan.total,
    alreadyMarked: plan.alreadyMarked, remaining: plan.remaining,
    done: plan.done, alreadyDone: false,
  };
}
