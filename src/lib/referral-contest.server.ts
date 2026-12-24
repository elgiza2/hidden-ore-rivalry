// Bo referral contest server logic (Hamza 2026-12-19). One 2-day window
// from activation; top referrer by verified + active referrals wins
// 100 GRAM, ties split equally (rules in referral-contest.ts).
//
// Activation + announcements: the existing post-publish health tick
// (GET /api/public/zro/bot) calls sendReferralContestTick() on every hit.
// The FIRST hit after bo-referral-contest.sql is applied and the build is
// published activates the contest (starts_at = that moment, ends_at =
// +2 days), posts once to the community (@oraien) and broadcasts the
// first batch of at most 100 Bo users, paced at <=25 msg/s; hitting the
// tick again sends the next batch. After the window ends, the tick
// finalizes the winners, posts/broadcasts the result once, and notifies
// the owner. Every post/message is deduped by a marker row claimed
// BEFORE sending (at-most-once), so nothing ever repeats. If the SQL is
// not applied yet, the tick sends NOTHING and activates nothing.
//
// Payout: the prize is an OWNER-FUNDED liability, never pool money, and
// never auto-paid. Winners wait as pending_owner_approval until the
// owner explicitly approves (Telegram button in the owner DM, or /101)
// AND the payout wallet holds enough GRAM for every payable winner plus
// fees; otherwise nothing is sent and the rows stay approved_unfunded.
import { broadcastSend } from "./broadcast-send";
import { plainButton, tgButton } from "./tg-buttons";
import { PAYOUT_FEE_GRAM, REFERRAL_CONTEST_PRIZE_GRAM } from "./hor-economy";
import { OWNER_TG_IDS } from "./zro.functions";
import {
  REFERRAL_CONTEST_AUTO_BATCH_SIZE,
  REFERRAL_CONTEST_AUTO_GROUP_INTERVAL_MS,
  REFERRAL_CONTEST_AUTO_GROUP_SIZE,
  REFERRAL_CONTEST_BUTTON,
  REFERRAL_CONTEST_COMMUNITY_CHAT,
  REFERRAL_CONTEST_KEY,
  REFERRAL_CONTEST_RESULT_BUTTON,
  REFERRAL_CONTEST_URL,
  referralContestBatchPlan,
  referralContestBoard,
  referralContestEndsAt,
  referralContestLaunchBroadcastMemo,
  referralContestLaunchCommunityMemo,
  referralContestLaunchDoneMemo,
  referralContestLaunchText,
  referralContestOwnerNoticeMemo,
  referralContestOwnerText,
  referralContestPayoutPlan,
  referralContestRecipientsToSend,
  referralContestResultBroadcastMemo,
  referralContestResultCommunityMemo,
  referralContestResultDoneMemo,
  referralContestResultText,
  referralContestWinnerWalletMemo,
  referralContestWinnerWalletText,
  referralContestWinners,
  type ReferralContestUser,
} from "./referral-contest";

type Row = Record<string, any>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sbAdmin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
  return supabaseAdmin as any;
}

/** Page past PostgREST's 1000-row cap (bounded). */
async function fetchAll(build: () => any, maxRows = 50_000): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; from < maxRows; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const displayName = (u: Row | undefined): string =>
  u?.first_name || (u?.username ? `@${u.username}` : "Player");

/** Load the single contest row. missing=true when the SQL is not applied. */
async function loadContest(sb: any): Promise<{ contest: Row | null; missing: boolean }> {
  const { data, error } = await sb
    .from("hor_referral_contests").select("*").eq("contest_key", REFERRAL_CONTEST_KEY).maybeSingle();
  if (error) return { contest: null, missing: true };
  return { contest: data ?? null, missing: false };
}

/** Activate once: insert the contest row (unique contest_key makes a
 *  parallel tick a no-op), then read back whoever won the race. */
async function activateContest(sb: any, nowMs: number): Promise<Row> {
  const startsAt = new Date(nowMs).toISOString();
  const { error } = await sb.from("hor_referral_contests").upsert(
    [{
      contest_key: REFERRAL_CONTEST_KEY,
      prize_gram: REFERRAL_CONTEST_PRIZE_GRAM,
      funding_source: "owner",
      liability_gram: REFERRAL_CONTEST_PRIZE_GRAM,
      starts_at: startsAt,
      ends_at: referralContestEndsAt(startsAt),
      status: "open",
    }],
    { onConflict: "contest_key", ignoreDuplicates: true },
  );
  if (error) throw new Error(`referral contest activation failed: ${error.message}`);
  const { contest } = await loadContest(sb);
  if (!contest) throw new Error("referral contest activation failed: row missing after insert");
  return contest;
}

/** All users with wallets normalized to raw form, so the same wallet in
 *  friendly/raw spelling still reads as shared. Falls back to a select
 *  without is_banned if that column is not migrated yet. */
async function loadUsers(sb: any): Promise<ReferralContestUser[]> {
  const cols = "tg_id,username,first_name,photo_url,ref_by,verified,verified_at,wallet_address,created_at,mining_from,ads_watched,last_ad_at";
  let rows: Row[];
  try {
    rows = await fetchAll(() => sb.from("hor_users").select(`${cols},is_banned`).order("tg_id"));
  } catch {
    rows = await fetchAll(() => sb.from("hor_users").select(cols).order("tg_id"));
  }
  let parse: ((a: string) => string) | null = null;
  try {
    const { Address } = await import("@ton/core");
    parse = (a: string) => Address.parse(a).toRawString().toLowerCase();
  } catch { /* fall back to trimmed lowercase in the pure rules */ }
  return rows.map((r) => ({
    ...r,
    wallet_address: r.wallet_address
      ? (() => { try { return parse ? parse(String(r.wallet_address)) : String(r.wallet_address).trim().toLowerCase(); } catch { return String(r.wallet_address).trim().toLowerCase(); } })()
      : null,
  })) as ReferralContestUser[];
}

/** tg_ids with real in-window activity beyond paying verification:
 *  a clicked ad, a completed task, or another purchase (server, task
 *  listing, contest entry, Miner Pass). Mining claims are inferred in
 *  the pure rules from mining_from. */
async function activityIds(sb: any, startsAt: string, endsAt: string): Promise<Set<number>> {
  const [ads, tasks, pays] = await Promise.all([
    fetchAll(() => sb.from("hor_ad_views").select("tg_id").eq("clicked", true)
      .gte("created_at", startsAt).lt("created_at", endsAt).order("created_at")),
    fetchAll(() => sb.from("hor_task_claims").select("tg_id")
      .gte("created_at", startsAt).lt("created_at", endsAt).order("created_at")),
    fetchAll(() => sb.from("hor_payments").select("tg_id").in("kind", ["S", "T", "C", "P"])
      .gt("amount", 0).gte("created_at", startsAt).lt("created_at", endsAt).order("created_at")),
  ]);
  const out = new Set<number>();
  for (const r of [...ads, ...tasks, ...pays]) {
    const id = Number(r.tg_id);
    if (id) out.add(id);
  }
  return out;
}

async function boardWithUsers(sb: any, contest: Row) {
  const [users, activity] = await Promise.all([
    loadUsers(sb),
    activityIds(sb, contest.starts_at, contest.ends_at),
  ]);
  const board = referralContestBoard(users, contest.starts_at, contest.ends_at, activity);
  const byId = new Map(users.map((u) => [Number(u.tg_id), u as Row]));
  return { users, byId, board };
}

async function loadWinners(sb: any, contestId: string): Promise<Row[]> {
  const { data, error } = await sb
    .from("hor_referral_contest_winners").select("*").eq("contest_id", contestId).order("created_at");
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Close an ended contest exactly once: open -> closing (claim), store
 *  the tied winners as pending_owner_approval, then -> final status.
 *  A crash mid-close leaves 'closing', which the next call re-finalizes
 *  idempotently (winner rows are unique per contest+user). No money
 *  moves here and no announcement is sent from this path. */
async function finalizeIfEnded(sb: any, contest: Row, nowMs: number): Promise<Row> {
  if (nowMs < new Date(contest.ends_at).getTime()) return contest;
  if (contest.status !== "open" && contest.status !== "closing") return contest;
  if (contest.status === "open") {
    const { data: claimed } = await sb.from("hor_referral_contests")
      .update({ status: "closing" }).eq("id", contest.id).eq("status", "open").select("id");
    if (!claimed?.length) {
      const { contest: fresh } = await loadContest(sb);
      return fresh ?? contest;
    }
    contest = { ...contest, status: "closing" };
  }
  const { byId, board } = await boardWithUsers(sb, contest);
  const winners = referralContestWinners(board, Number(contest.prize_gram));
  if (winners.length) {
    const { error } = await sb.from("hor_referral_contest_winners").upsert(
      winners.map((w) => ({
        contest_id: contest.id,
        tg_id: w.tg,
        score: w.score,
        amount_gram: w.amountGram,
        status: "pending_owner_approval",
        wallet_address: (byId.get(w.tg)?.wallet_address as string | null) ?? null,
      })),
      { onConflict: "contest_id,tg_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(`referral contest winner store failed: ${error.message}`);
  }
  const finalStatus = winners.length ? "closed_pending_approval" : "closed_no_winner";
  await sb.from("hor_referral_contests")
    .update({ status: finalStatus }).eq("id", contest.id).eq("status", "closing");
  const { contest: fresh } = await loadContest(sb);
  return fresh ?? { ...contest, status: finalStatus };
}

/** Leaderboard-page state. available=false before activation / SQL, so
 *  the UI renders nothing instead of a broken section. */
export async function referralContestState(tg: number) {
  const sb = await sbAdmin();
  const { contest: loaded, missing } = await loadContest(sb);
  if (missing || !loaded) {
    return {
      available: false, status: null as string | null, prizeGram: REFERRAL_CONTEST_PRIZE_GRAM,
      startsAt: null as string | null, endsAt: null as string | null, active: false,
      myScore: 0, myRank: null as number | null,
      board: [] as { rank: number; name: string; photo: string | null; score: number; me: boolean }[],
      winners: [] as { name: string; score: number; amountGram: number; status: string; me: boolean }[],
    };
  }
  const contest = await finalizeIfEnded(sb, loaded, Date.now());
  const { byId, board } = await boardWithUsers(sb, contest);
  const winnerRows = contest.status === "open" ? [] : await loadWinners(sb, contest.id);
  const myIdx = board.findIndex((b) => b.tg === tg);
  return {
    available: true,
    status: contest.status as string,
    prizeGram: Number(contest.prize_gram),
    startsAt: contest.starts_at as string,
    endsAt: contest.ends_at as string,
    active: contest.status === "open" && Date.now() < new Date(contest.ends_at).getTime(),
    myScore: myIdx >= 0 ? board[myIdx]!.score : 0,
    myRank: myIdx >= 0 ? myIdx + 1 : null,
    board: board.slice(0, 10).map((b, i) => ({
      rank: i + 1,
      name: displayName(byId.get(b.tg)),
      photo: (byId.get(b.tg)?.photo_url as string | null) ?? null,
      score: b.score,
      me: b.tg === tg,
    })),
    winners: winnerRows.map((w) => ({
      name: displayName(byId.get(Number(w.tg_id))),
      score: Number(w.score),
      amountGram: Number(w.amount_gram),
      status: w.status as string,
      me: Number(w.tg_id) === tg,
    })),
  };
}

// --- Announcements (deduped, bold button, no emoji, no raw links) ---

/** Claim a dedupe marker; true only for the caller that newly inserted it. */
async function claimMarker(sb: any, contestId: string, kind: string, memo: string, tgId: number | null): Promise<boolean> {
  const { data, error } = await sb.from("hor_referral_contest_announcements")
    .upsert([{ contest_id: contestId, kind, tg_id: tgId, memo }], { onConflict: "memo", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`referral contest announcement dedupe failed, nothing sent: ${error.message}`);
  return !!data?.length;
}

async function sendTelegram(token: string, chatId: string | number, text: string, buttonDef: string, url: string) {
  const button = tgButton(buttonDef, { url });
  const send = async (markup: unknown) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", reply_markup: markup }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!r) return { ok: false, messageId: null as number | null };
    const j = (await r.json().catch(() => ({}))) as any;
    return { ok: r.ok && !!j?.ok, messageId: (j?.result?.message_id ?? null) as number | null };
  };
  let r = await send({ inline_keyboard: [[button]] });
  if (!r.ok) r = await send({ inline_keyboard: [[plainButton(button)]] });
  return r;
}

async function postCommunityOnce(sb: any, token: string, contest: Row, kind: string, memo: string, text: string, buttonDef: string) {
  const claimed = await claimMarker(sb, contest.id, kind, memo, null);
  if (!claimed) return { sent: false, alreadyPosted: true, messageId: null as number | null };
  const r = await sendTelegram(token, REFERRAL_CONTEST_COMMUNITY_CHAT, text, buttonDef, REFERRAL_CONTEST_URL);
  return { sent: r.ok, alreadyPosted: false, messageId: r.messageId };
}

type BroadcastResult = {
  sent: number; failed: number; skippedAlreadySent: number; batch: number;
  batchSize: number; total: number | null; alreadyMarked: number | null;
  remaining: number; done: boolean; alreadyDone: boolean;
};
const emptyBroadcast = (alreadyDone: boolean): BroadcastResult => ({
  sent: 0, failed: 0, skippedAlreadySent: 0, batch: 0,
  batchSize: REFERRAL_CONTEST_AUTO_BATCH_SIZE, total: null, alreadyMarked: null,
  remaining: 0, done: alreadyDone, alreadyDone,
});

/** One broadcast batch (launch or result): claim per-user markers, send
 *  to the newly claimed only, paced in groups; seal with a done marker
 *  so later joiners never get a stale announcement. */
async function broadcastBatch(
  sb: any, token: string, contest: Row,
  kind: string, memoFor: (tgId: number) => string, doneMemo: string,
  text: string, buttonDef: string,
): Promise<BroadcastResult> {
  const { data: doneRow, error: doneError } = await sb
    .from("hor_referral_contest_announcements").select("id").eq("memo", doneMemo).maybeSingle();
  if (doneError) throw new Error(doneError.message);
  if (doneRow) return emptyBroadcast(true);

  const [allIds, markedIds] = await Promise.all([
    fetchAll(() => sb.from("hor_users").select("tg_id").order("tg_id"))
      .then((rows) => rows.map((r) => Number(r.tg_id)).filter(Boolean)),
    fetchAll(() => sb.from("hor_referral_contest_announcements").select("tg_id").eq("kind", kind).order("tg_id"))
      .then((rows) => rows.map((r) => Number(r.tg_id)).filter(Boolean)),
  ]);
  const plan = referralContestBatchPlan(allIds, markedIds);

  let sent = 0, failed = 0, skippedAlreadySent = 0;
  if (plan.batch.length) {
    const { data: inserted, error } = await sb.from("hor_referral_contest_announcements")
      .upsert(
        plan.batch.map((tgId) => ({ contest_id: contest.id, kind, tg_id: tgId, memo: memoFor(tgId) })),
        { onConflict: "memo", ignoreDuplicates: true },
      )
      .select("tg_id");
    if (error) throw new Error(`referral contest broadcast dedupe failed, nothing sent: ${error.message}`);
    const claimed = new Set((inserted ?? []).map((r: Row) => Number(r.tg_id)).filter(Boolean));
    const recipients = referralContestRecipientsToSend(plan.batch, plan.batch.filter((id) => !claimed.has(id)));
    skippedAlreadySent = plan.batch.length - recipients.length;
    const button = tgButton(buttonDef, { url: REFERRAL_CONTEST_URL });
    for (let i = 0; i < recipients.length; i += REFERRAL_CONTEST_AUTO_GROUP_SIZE) {
      const started = Date.now();
      const group = recipients.slice(i, i + REFERRAL_CONTEST_AUTO_GROUP_SIZE);
      const r = await broadcastSend(token, group, text, button, REFERRAL_CONTEST_AUTO_GROUP_SIZE);
      sent += r.sent;
      failed += r.failed;
      if (i + REFERRAL_CONTEST_AUTO_GROUP_SIZE < recipients.length) {
        const wait = REFERRAL_CONTEST_AUTO_GROUP_INTERVAL_MS - (Date.now() - started);
        if (wait > 0) await sleep(wait);
      }
    }
  }

  if (plan.done && plan.total > 0) {
    const { error } = await sb.from("hor_referral_contest_announcements").upsert(
      [{ contest_id: contest.id, kind: `${kind}_done`, tg_id: null, memo: doneMemo }],
      { onConflict: "memo", ignoreDuplicates: true },
    );
    if (error) throw new Error(`referral contest broadcast done-marker failed: ${error.message}`);
  }

  return {
    sent, failed, skippedAlreadySent, batch: sent + failed,
    batchSize: REFERRAL_CONTEST_AUTO_BATCH_SIZE, total: plan.total,
    alreadyMarked: plan.alreadyMarked, remaining: plan.remaining,
    done: plan.done, alreadyDone: false,
  };
}

/** Owner DM at close with the approve button. The marker is released on
 *  send failure so a later tick retries (a duplicate owner DM is
 *  harmless; a lost approval request is not). */
async function notifyOwnerOnce(sb: any, token: string, contest: Row, winnerRows: Row[], byId: Map<number, Row>) {
  const claimed = await claimMarker(sb, contest.id, "owner_result", referralContestOwnerNoticeMemo, null);
  if (!claimed) return { sent: false, alreadySent: true };
  const text = referralContestOwnerText(winnerRows.map((w) => ({
    name: displayName(byId.get(Number(w.tg_id))),
    score: Number(w.score),
    amountGram: Number(w.amount_gram),
  })));
  let ok = false;
  for (const ownerId of OWNER_TG_IDS) {
    const body: Row = { chat_id: ownerId, text, parse_mode: "HTML" };
    if (winnerRows.length) {
      body.reply_markup = {
        inline_keyboard: [[{ text: "Approve and pay winners", callback_data: `rc:approve:${contest.id}` }]],
      };
    }
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (r?.ok) ok = true;
  }
  if (!ok) {
    await sb.from("hor_referral_contest_announcements").delete().eq("memo", referralContestOwnerNoticeMemo);
  }
  return { sent: ok, alreadySent: false };
}

export type ReferralContestTick = {
  skippedSqlMissing: boolean;
  justActivated: boolean;
  contest: { status: string; startsAt: string; endsAt: string; prizeGram: number; fundingSource: string; liabilityGram: number } | null;
  launch: { community: { sent: boolean; alreadyPosted: boolean; messageId: number | null }; broadcast: BroadcastResult } | null;
  result: {
    community: { sent: boolean; alreadyPosted: boolean; messageId: number | null };
    broadcast: BroadcastResult;
    ownerNotice: { sent: boolean; alreadySent: boolean };
    winners: number;
    winnerTotalGram: number;
  } | null;
};

/** One contest tick: activate + launch announcement inside the window,
 *  finalize + result announcement after it. Safe on every health hit
 *  and in parallel. Sends nothing at all until the SQL is applied. */
export async function sendReferralContestTick(): Promise<ReferralContestTick> {
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  if (!token) throw new Error("ZRO_BOT_TOKEN secret missing");
  const sb = await sbAdmin();
  const nowMs = Date.now();

  const { contest: loaded, missing } = await loadContest(sb);
  if (missing) {
    return { skippedSqlMissing: true, justActivated: false, contest: null, launch: null, result: null };
  }
  const justActivated = !loaded;
  let contest = loaded ?? (await activateContest(sb, nowMs));
  const summary = () => ({
    status: contest.status as string,
    startsAt: contest.starts_at as string,
    endsAt: contest.ends_at as string,
    prizeGram: Number(contest.prize_gram),
    fundingSource: contest.funding_source as string,
    liabilityGram: Number(contest.liability_gram),
  });

  if (nowMs < new Date(contest.ends_at).getTime()) {
    const text = referralContestLaunchText(contest.ends_at);
    const community = await postCommunityOnce(
      sb, token, contest, "launch_community", referralContestLaunchCommunityMemo, text, REFERRAL_CONTEST_BUTTON,
    );
    const broadcast = await broadcastBatch(
      sb, token, contest, "launch_broadcast",
      referralContestLaunchBroadcastMemo, referralContestLaunchDoneMemo, text, REFERRAL_CONTEST_BUTTON,
    );
    return { skippedSqlMissing: false, justActivated, contest: summary(), launch: { community, broadcast }, result: null };
  }

  contest = await finalizeIfEnded(sb, contest, nowMs);
  const winnerRows = await loadWinners(sb, contest.id);
  const users = await loadUsers(sb);
  const byId = new Map(users.map((u) => [Number(u.tg_id), u as Row]));
  const text = referralContestResultText(winnerRows.map((w) => ({
    name: displayName(byId.get(Number(w.tg_id))),
    score: Number(w.score),
    amountGram: Number(w.amount_gram),
  })));
  const community = await postCommunityOnce(
    sb, token, contest, "result_community", referralContestResultCommunityMemo, text, REFERRAL_CONTEST_RESULT_BUTTON,
  );
  const broadcast = await broadcastBatch(
    sb, token, contest, "result_broadcast",
    referralContestResultBroadcastMemo, referralContestResultDoneMemo, text, REFERRAL_CONTEST_RESULT_BUTTON,
  );
  const ownerNotice = await notifyOwnerOnce(sb, token, contest, winnerRows, byId);
  return {
    skippedSqlMissing: false, justActivated, contest: summary(), launch: null,
    result: {
      community, broadcast, ownerNotice,
      winners: winnerRows.length,
      winnerTotalGram: winnerRows.reduce((a, w) => a + Number(w.amount_gram), 0),
    },
  };
}

// --- Owner-approved payout (never automatic, never unfunded) ---

export type ReferralContestPayoutResult = {
  ok: boolean;
  status: string;
  paid: { tg: number; amountGram: number; txHash: string }[];
  awaitingWallet: number[];
  underfunded: boolean;
  reason: string | null;
};

/** Owner approval: the ONLY path that sends prize money. Checks the
 *  payout wallet covers every payable winner + fees before the first
 *  send (underfunded = nothing sent, rows flagged approved_unfunded);
 *  winners without a linked wallet are asked to link one and wait.
 *  Each winner row is claimed (status -> processing) before its send,
 *  and the unique transfer comment makes a retry after a crash return
 *  the existing on-chain transfer instead of double-paying. */
export async function approveReferralContestPayout(contestId: string, ownerTg: number): Promise<ReferralContestPayoutResult> {
  if (!OWNER_TG_IDS.includes(Number(ownerTg))) throw new Error("Owner only");
  const sb = await sbAdmin();
  const { data: contest, error } = await sb
    .from("hor_referral_contests").select("*").eq("id", contestId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!contest) throw new Error("Referral contest not found");
  const winnerRows = await loadWinners(sb, contest.id);
  if (!winnerRows.length) {
    return { ok: true, status: contest.status, paid: [], awaitingWallet: [], underfunded: false, reason: "no winners" };
  }
  const unpaid = winnerRows.filter((w) => w.status !== "paid");
  if (!unpaid.length) {
    return { ok: true, status: "paid", paid: [], awaitingWallet: [], underfunded: false, reason: "already paid" };
  }

  // Refresh wallets at approval time (a winner may have linked one since close).
  const { data: freshUsers } = await sb.from("hor_users").select("tg_id,username,first_name,wallet_address")
    .in("tg_id", unpaid.map((w) => Number(w.tg_id)));
  const freshById = new Map<number, Row>((freshUsers ?? []).map((u: Row) => [Number(u.tg_id), u] as [number, Row]));
  for (const w of unpaid) {
    w.wallet_address = freshById.get(Number(w.tg_id))?.wallet_address ?? w.wallet_address ?? null;
  }

  const { payoutWalletInfo, sendGramPayout } = await import("./payout.server");
  let balance = 0;
  try {
    const info = (await payoutWalletInfo()) as Row;
    balance = Math.max(
      Number(info.v4?.balanceGram ?? 0) || 0,
      Number(info.v5?.balanceGram ?? 0) || 0,
    );
  } catch (e) {
    // Fail closed: without a verified funded balance, send nothing.
    const reason = `payout wallet balance check failed, nothing sent: ${e instanceof Error ? e.message : e}`;
    return { ok: false, status: contest.status, paid: [], awaitingWallet: [], underfunded: true, reason };
  }

  const plan = referralContestPayoutPlan(
    unpaid.map((w) => ({ tg: Number(w.tg_id), amountGram: Number(w.amount_gram), wallet: w.wallet_address ?? null })),
    balance,
    PAYOUT_FEE_GRAM,
  );

  // Winners without a wallet: flag + ask them to link one (once each).
  const token = process.env["ZRO_BOT_TOKEN"]?.trim();
  for (const tg of plan.awaitingWallet) {
    const w = unpaid.find((x) => Number(x.tg_id) === tg)!;
    await sb.from("hor_referral_contest_winners")
      .update({ status: "awaiting_wallet", approved_by: ownerTg, approved_at: new Date().toISOString() })
      .eq("id", w.id).neq("status", "paid");
    if (token) {
      const claimed = await claimMarker(sb, contest.id, "winner_wallet", referralContestWinnerWalletMemo(w.id), tg)
        .catch(() => false);
      if (claimed) {
        const r = await sendTelegram(token, tg, referralContestWinnerWalletText(Number(w.amount_gram)), REFERRAL_CONTEST_RESULT_BUTTON, REFERRAL_CONTEST_URL);
        if (!r.ok) await sb.from("hor_referral_contest_announcements").delete().eq("memo", referralContestWinnerWalletMemo(w.id));
      }
    }
  }

  if (!plan.canPay) {
    if (plan.payable.length) {
      await sb.from("hor_referral_contest_winners")
        .update({
          status: "approved_unfunded", payout_error: plan.reason,
          approved_by: ownerTg, approved_at: new Date().toISOString(),
        })
        .in("id", unpaid.filter((w) => w.wallet_address).map((w) => w.id))
        .neq("status", "paid");
    }
    return {
      ok: false, status: contest.status, paid: [], awaitingWallet: plan.awaitingWallet,
      underfunded: plan.payable.length > 0, reason: plan.reason,
    };
  }

  const paid: ReferralContestPayoutResult["paid"] = [];
  let failure: string | null = null;
  for (const p of plan.payable) {
    const w = unpaid.find((x) => Number(x.tg_id) === p.tg)!;
    // Recover a stale processing claim (crashed send >15 min ago); the
    // unique transfer comment below prevents a double-pay on retry.
    if (w.status === "processing" && Date.now() - new Date(w.updated_at).getTime() > 900_000) {
      await sb.from("hor_referral_contest_winners")
        .update({ status: "approved_unfunded", payout_error: "recovered stale processing claim" })
        .eq("id", w.id).eq("status", "processing");
      w.status = "approved_unfunded";
    }
    const { data: claimed } = await sb.from("hor_referral_contest_winners")
      .update({
        status: "processing", wallet_address: p.wallet, payout_error: null,
        approved_by: ownerTg, approved_at: new Date().toISOString(),
      })
      .eq("id", w.id)
      .in("status", ["pending_owner_approval", "awaiting_wallet", "approved_unfunded"])
      .select("id");
    if (!claimed?.length) continue; // parallel approval owns this row
    try {
      const txHash = await sendGramPayout(p.wallet, p.amountGram, `Bo referral contest ${String(contest.id).slice(0, 8)}-${p.tg}`);
      await sb.from("hor_referral_contest_winners")
        .update({ status: "paid", tx_hash: txHash || null, paid_at: new Date().toISOString(), payout_error: null })
        .eq("id", w.id).eq("status", "processing");
      paid.push({ tg: p.tg, amountGram: p.amountGram, txHash });
      // Public proof on the withdrawals channel (@bogramio), best-effort:
      // a failed proof post never un-pays or blocks the prize.
      try {
        const { postToWithdrawalsChannel } = await import("./withdrawal-channel.server");
        const name = displayName(freshById.get(p.tg));
        const proof = await postToWithdrawalsChannel(
          ["<b>Referral contest prize paid</b>", "", `<b>${p.amountGram} GRAM</b>`, "", `Winner: ${name.replace(/[<>&]/g, "")}`].join("\n"),
        );
        if (!proof.ok) {
          await sb.from("hor_referral_contest_winners")
            .update({ payout_error: `proof post failed: ${proof.error}`.slice(0, 500) }).eq("id", w.id);
        }
      } catch { /* proof is best-effort */ }
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
      await sb.from("hor_referral_contest_winners")
        .update({ status: "approved_unfunded", payout_error: failure.slice(0, 500) })
        .eq("id", w.id).eq("status", "processing");
      break; // funding/seqno trouble: stop, owner fixes and approves again
    }
  }

  const after = await loadWinners(sb, contest.id);
  const allPaid = after.every((w) => w.status === "paid");
  const status = allPaid ? "paid" : "approved";
  await sb.from("hor_referral_contests").update({ status }).eq("id", contest.id);
  return {
    ok: !failure, status, paid, awaitingWallet: plan.awaitingWallet,
    underfunded: !!failure && /underfunded/i.test(failure), reason: failure,
  };
}

/** Owner panel (/101) state: contest, winners, liability flag. */
export async function referralContestAdminState() {
  const sb = await sbAdmin();
  const { contest: loaded, missing } = await loadContest(sb);
  if (missing || !loaded) {
    return { available: false, contest: null, winners: [] as Row[], board: [] as Row[] };
  }
  const contest = await finalizeIfEnded(sb, loaded, Date.now());
  const { byId, board } = await boardWithUsers(sb, contest);
  const winnerRows = await loadWinners(sb, contest.id);
  return {
    available: true,
    contest: {
      id: contest.id as string,
      status: contest.status as string,
      prizeGram: Number(contest.prize_gram),
      fundingSource: contest.funding_source as string,
      liabilityGram: Number(contest.liability_gram),
      startsAt: contest.starts_at as string,
      endsAt: contest.ends_at as string,
    },
    winners: winnerRows.map((w) => ({
      id: w.id as string,
      tg: Number(w.tg_id),
      name: displayName(byId.get(Number(w.tg_id))),
      score: Number(w.score),
      amountGram: Number(w.amount_gram),
      status: w.status as string,
      wallet: (w.wallet_address as string | null) ?? null,
      txHash: (w.tx_hash as string | null) ?? null,
      payoutError: (w.payout_error as string | null) ?? null,
    })),
    board: board.slice(0, 10).map((b, i) => ({
      rank: i + 1, tg: b.tg, name: displayName(byId.get(b.tg)), score: b.score,
    })),
  };
}
