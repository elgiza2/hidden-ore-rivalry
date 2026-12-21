// Private prize notice to NEW Bo users (Hamza 2026-12-21): users who
// join after the sealed prize-3000 broadcast get one private photo
// message inside @Ceyominibot — 3,000 GRAM monthly prize, pay the
// 5 GRAM prize verification fee from your own wallet, and buy a
// server for 5 GRAM or more before a withdrawal is accepted.
// PRIVATE messages only — no community/channel post, ever.
//
// Triggers (all deduped per user, nobody ever gets it twice):
//  1) Bot /start (notifyPrizeNewUser) — also covers a user whose
//     first app open happened before they ever started the bot.
//  2) First app open (loadUser insert in zro.functions.ts).
//  3) Health-tick catch-up (sendPrizeNewUserTick): next batch of
//     users created since PRIZE_NEW_USER_CUTOFF with no marker for
//     this notice and none for the original broadcast.
//
// Idempotency (house pattern): per-user dedupe markers in
// hor_profit_ledger (amount_gram 0, unique memo) are claimed BEFORE
// sending; only the claimer sends, so parallel triggers split users
// instead of duplicating. A marker-insert failure sends nothing
// (fail closed). The single-user path deletes its marker on an
// explicit send failure so a later /start can retry (e.g. the user
// had not started the bot yet); the tick path keeps markers
// (at-most-once, blocked users are not retried forever).
import { broadcastSendPhoto } from "./broadcast-send";
import { tgButton } from "./tg-buttons";
import { PRIZE3000_SOURCE } from "./prize-3000-broadcast.server";
import {
  PRIZE_NEW_USER_BATCH_SIZE,
  PRIZE_NEW_USER_BUTTON,
  PRIZE_NEW_USER_CAPTION,
  PRIZE_NEW_USER_CUTOFF,
  PRIZE_NEW_USER_PHOTO_URL,
  PRIZE_NEW_USER_WALLET_URL,
  prizeNewUserMemo,
  prizeNewUserRecipients,
} from "./prize-new-user-notice";

export const PRIZE_NEW_USER_SOURCE = "prize_new_user_notice";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sbAdmin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

function botToken(): string {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  return token;
}

const noticeButton = () => tgButton(PRIZE_NEW_USER_BUTTON, { web_app: { url: PRIZE_NEW_USER_WALLET_URL } });

/** Claim markers for `ids`; returns only the newly-claimed ids. */
async function claim(sb: any, ids: number[]): Promise<number[]> {
  const { data: inserted, error } = await sb
    .from("hor_profit_ledger")
    .upsert(
      ids.map((tgId) => ({
        source: PRIZE_NEW_USER_SOURCE,
        amount_gram: 0,
        tg_id: tgId,
        memo: prizeNewUserMemo(tgId),
      })),
      { onConflict: "memo", ignoreDuplicates: true },
    )
    .select("tg_id");
  if (error) throw new Error(`prize new-user dedupe failed, nothing sent: ${error.message}`);
  return (inserted ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean);
}

/** Send the notice to one user if they never got this notice nor the
 *  original prize-3000 broadcast. Safe to call on every /start and on
 *  first app open; dedupe makes repeats no-ops. */
export async function notifyPrizeNewUser(
  tgId: number,
): Promise<{ sent: boolean; skipped: "already-notified" | "got-broadcast" | null }> {
  if (!tgId) return { sent: false, skipped: null };
  const sb = await sbAdmin();
  const { data: broadcastMark, error: markError } = await sb
    .from("hor_profit_ledger").select("id")
    .eq("source", PRIZE3000_SOURCE).eq("tg_id", tgId).maybeSingle();
  if (markError) throw new Error(markError.message);
  if (broadcastMark) return { sent: false, skipped: "got-broadcast" };

  const claimed = await claim(sb, [tgId]);
  if (!claimed.length) return { sent: false, skipped: "already-notified" };

  const r = await broadcastSendPhoto(
    botToken(), [tgId], PRIZE_NEW_USER_PHOTO_URL, PRIZE_NEW_USER_CAPTION, noticeButton(), 1,
  );
  if (!r.sent) {
    // Explicit failure (e.g. bot not started yet): release the marker
    // so the next /start retries instead of losing the notice.
    await sb.from("hor_profit_ledger").delete().eq("memo", prizeNewUserMemo(tgId));
    return { sent: false, skipped: null };
  }
  return { sent: true, skipped: null };
}

export type PrizeNewUserTick = {
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  batch: number;
  batchSize: number;
  /** New users (since cutoff) still unmarked after this tick. */
  remaining: number;
  done: boolean;
};

/** All tg_ids from a table, paged past PostgREST's 1000-row cap. */
async function fetchAllTgIds(sb: any, table: string, source?: string): Promise<number[]> {
  const ids: number[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = sb.from(table).select("tg_id").order("tg_id", { ascending: true });
    if (source) q = q.eq("source", source);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    ids.push(...(data ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
    if ((data ?? []).length < PAGE) return ids;
  }
}

/** Catch-up tick: message the next batch of users who joined since
 *  the cutoff and have no marker yet. Safe on every health hit. */
export async function sendPrizeNewUserTick(): Promise<PrizeNewUserTick> {
  const token = botToken();
  const sb = await sbAdmin();

  const newIds: number[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("hor_users").select("tg_id")
      .gte("created_at", PRIZE_NEW_USER_CUTOFF)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    newIds.push(...(data ?? []).map((r: any) => Number(r.tg_id)).filter(Boolean));
    if ((data ?? []).length < PAGE) break;
  }

  const [markedNew, markedBroadcast] = await Promise.all([
    fetchAllTgIds(sb, "hor_profit_ledger", PRIZE_NEW_USER_SOURCE),
    fetchAllTgIds(sb, "hor_profit_ledger", PRIZE3000_SOURCE),
  ]);
  const pending = prizeNewUserRecipients(newIds, markedNew, markedBroadcast);
  const batch = pending.slice(0, PRIZE_NEW_USER_BATCH_SIZE);
  const remaining = pending.length - batch.length;
  if (!batch.length) {
    return { sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0, batchSize: PRIZE_NEW_USER_BATCH_SIZE, remaining, done: true };
  }

  const claimed = await claim(sb, batch);
  const recipients = prizeNewUserRecipients(batch, batch.filter((id) => !claimed.includes(id)), []);
  let sent = 0, failed = 0;
  for (let i = 0; i < recipients.length; i += 10) {
    const started = Date.now();
    const r = await broadcastSendPhoto(
      token, recipients.slice(i, i + 10), PRIZE_NEW_USER_PHOTO_URL,
      PRIZE_NEW_USER_CAPTION, noticeButton(), 10,
    );
    sent += r.sent;
    failed += r.failed;
    if (i + 10 < recipients.length) {
      const wait = 400 - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
  }
  return {
    sent, failed,
    skippedAlreadySent: batch.length - recipients.length,
    batch: sent + failed,
    batchSize: PRIZE_NEW_USER_BATCH_SIZE,
    remaining,
    done: remaining === 0,
  };
}
