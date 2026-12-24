// Every GRAM balance change happens here, on the server, against the hor_*
// tables. GRAM mining only: activation, mining servers, ads, tasks, invites,
// contests and withdrawals. The caller is identified by Telegram's signed
// initData, checked with the bot token. (File/function names keep the legacy
// "zro" prefix internally; nothing user-facing uses it.)
import { createServerFn } from "@tanstack/react-start";
import { proofUser, withdrawalProofText } from "./withdrawal-proof";
import { verificationState, verificationFeeTon } from "./verification";
import { GAME_REWARD_GRAM, gameRewardMemo, gameScorePasses, isGameId } from "@/factory/games";
import { getAppConfig } from "@/factory/runtime";
import { appGiftGram, appWithdrawalFeeGram, appWithdrawalServerGram } from "@/factory/economy";
import { classifyChatMember, isCrossPromoJoinChat } from "./task-verify";
import {
  FROST_COMMUNITY_CHAT, FROST_COMMUNITY_TASK_TITLE, FROST_COMMUNITY_URL,
  FROST_TASK_TITLE, FROST_URL,
  FROST_WITHDRAWALS_CHAT, FROST_WITHDRAWALS_TASK_TITLE, FROST_WITHDRAWALS_URL,
} from "./frost";
import {
  AD_MILESTONE_ADS, AD_MILESTONE_GRAM, CONTEST_DAYS, milestoneProgress, SERVERS, megaActive, boostActive, isTimedServer, timedServerEndsAt,
  AD_MAX_PER_HOUR, AD_MAX_PER_DAY, AD_MIN_INTERVAL_MS, CONTEST_AD_SCORE_MAX_PER_DAY, canAutoSendWithdrawal, WITHDRAWALS_PER_USER_24H_MAX, WITHDRAWAL_COUNTED_STATUSES, INVITE_REWARD_GRAM, OFFER_START, OFFER_END, offerActive, offerClaimTier, PAYOUT_FEE_GRAM, TASK_LISTING_GRAM, TASK_REWARD_GRAM, contestPrize, contestShare,
  isStuckProcessing, minedGram, PAID_CONTEST_ENTRY_GRAM, PAID_CONTEST_REF, PAID_CONTEST_START, PAID_CONTEST_END, paidContestActive, paidContestPrize, paidContestShare, paidContestEntrants, anonymousPaidContestBoard, contestTicketsEarned, contestTicketsAvailable, MINER_PASS_PRICE_GRAM, MINER_PASS_DAYS, minerPassPriceGram, minerPassEntryEligible, MINER_PASS_REF, minerPassActive, effectiveStorageHours, needsOwnerApproval, isAutoSendWithdrawal, OWNER_APPROVAL_THRESHOLD_GRAM, GIFT_GRAM, WITHDRAWAL_FEE_GRAM, WITHDRAWAL_SERVER_GRAM, WITHDRAWAL_SERVER_HOLD_REASON, withdrawalDebitGram, withdrawalRefundGram, poolState, round, serverTier, type PoolState,
} from "./hor-economy";
import { brandedServerPrice } from "@/factory/servers";
import { crossAppTasks } from "@/factory/tasks";

/** Test player used only in the browser preview (never in the published app). */
export const PREVIEW_PLAYER_ID = 123456789;
type TgUser = { id: number; username?: string; first_name?: string; photo_url?: string };
type Input = { initData: string };
const v = <T extends object>(i: unknown) => i as Input & T;

async function hmac(key: BufferSource, msg: string) {
  const k = await crypto.subtle.importKey("raw", key as ArrayBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)));
}

export async function verifyUser(initData: string): Promise<{ user: TgUser; ref: number | null }> {
  const token = process.env["ZRO_BOT_TOKEN"];
  if (!initData) {
    // Browser preview only (outside Telegram): a fixed test player. Never in the published app.
    if (process.env["NODE_ENV"] !== "production") return { user: { id: PREVIEW_PLAYER_ID, first_name: "Player" }, ref: null };
    throw new Error("افتح التطبيق من تيليجرام");
  }
  if (!token) throw new Error("bot token missing");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") ?? "";
  params.delete("hash");
  const check = [...params.entries()].map(([k, x]) => `${k}=${x}`).sort().join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), token);
  const sig = [...(await hmac(secret, check))].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Constant-time compare; replay window 24h, no future auth_date.
  let diff = sig.length ^ hash.length;
  for (let i = 0; i < Math.max(sig.length, hash.length); i++) diff |= (sig.charCodeAt(i) || 0) ^ (hash.charCodeAt(i) || 0);
  if (diff !== 0) throw new Error("invalid telegram data");
  const authDate = Number(params.get("auth_date") ?? 0);
  const age = Date.now() / 1000 - authDate;
  if (!authDate || age > 86400 || age < -300) throw new Error("session expired");
  const user = JSON.parse(params.get("user") ?? "{}") as TgUser;
  if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("invalid telegram data");
  const sp = params.get("start_param") ?? "";
  const ref = /^ref_?(\d+)$/.test(sp) ? Number(sp.replace(/\D/g, "")) : null;
  return { user, ref: ref && ref !== user.id ? ref : null };
}

export async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
  return supabaseAdmin;
}

type Row = Record<string, any>;

async function loadUser(initData: string) {
  const { user, ref } = await verifyUser(initData);
  const sb = await db();
  let { data: row } = await sb.from("hor_users").select("*").eq("tg_id", user.id).maybeSingle();
  if (!row) {
    const ins = await sb.from("hor_users").insert({
      tg_id: user.id, username: user.username ?? null, first_name: user.first_name ?? null,
      photo_url: user.photo_url ?? null, ref_by: ref,
      mining_from: verificationFeeTon() > 0 ? null : new Date().toISOString(),
    } as any).select("*").single();
    if (ins.error) { // parallel first-open race: row may now exist
      const again = await sb.from("hor_users").select("*").eq("tg_id", user.id).maybeSingle();
      if (!again.data) throw new Error(ins.error.message);
      row = again.data;
    } else row = ins.data;
    // Gift trigger (bo-gift-3000-withdrawal-fee.sql) credits +3,000
    // after insert; reload so the first screen already shows it.
    const fresh = await sb.from("hor_users").select("*").eq("tg_id", user.id).maybeSingle();
    if (fresh.data) row = fresh.data;
  }
  const profile: Row = {};
  if (user.username && row.username !== user.username) profile.username = user.username;
  if (user.first_name && row.first_name !== user.first_name) profile.first_name = user.first_name;
  if (user.photo_url && row.photo_url !== user.photo_url) profile.photo_url = user.photo_url;
  if (Object.keys(profile).length) {
    await sb.from("hor_users").update(profile as any).eq("tg_id", user.id);
    Object.assign(row, profile);
  }
  // Miner Pass entitlement (bo-miner-pass.sql). A missing table (SQL not
  // applied yet) reads as no pass instead of breaking every screen; the
  // purchase grant itself fails closed and retries via confirm replay.
  let passUntil: string | null = null;
  try {
    const passRes = await tbl(sb, "hor_miner_pass").select("expires_at").eq("tg_id", user.id).maybeSingle();
    if (!passRes.error) passUntil = (passRes.data as Row | null)?.expires_at ?? null;
  } catch { /* pre-SQL: no pass */ }
  (row as Row)._minerPassUntil = passUntil;
  // Entry offer: eligible only with no prior Miner Pass payment ever.
  const { data: priorPass } = await sb.from("hor_payments").select("memo")
    .eq("tg_id", user.id).eq("kind", "P").limit(1).maybeSingle();
  (row as Row)._minerPassEver = !!priorPass;
  // Gift claim probe: missing table (SQL not applied) reads as not
  // claimed instead of breaking every screen.
  let giftClaimed = false;
  try {
    const giftRes = await tbl(sb, "hor_gift_3000_claims").select("tg_id").eq("tg_id", user.id).maybeSingle();
    if (!giftRes.error) giftClaimed = !!giftRes.data;
  } catch { /* pre-SQL: no gift yet */ }
  (row as Row)._giftClaimed = giftClaimed;
  const fee = verificationFeeTon();
  (row as Row)._verificationExempt = fee <= 0;
  if (!(row as Row).mining_from && (fee <= 0 || (row as Row).verified)) {
    // Bo starts the clock on first open. Factory apps wait for the one-time fee.
    const startedAt = new Date().toISOString();
    const { data: started } = await sb.from("hor_users").update({ mining_from: startedAt } as any)
      .eq("tg_id", user.id).is("mining_from", null).select("mining_from").maybeSingle();
    (row as Row).mining_from = (started as Row | null)?.mining_from ?? startedAt;
  }
  // Timed BOOST/TURBO servers mine 7 days from purchase only: the end is
  // derived from the latest server payment (no schema change needed).
  if (isTimedServer((row as Row).mining_server)) {
    const { data: pay } = await sb.from("hor_payments").select("created_at")
      .eq("tg_id", user.id).eq("kind", "S").eq("ref", (row as Row).mining_server)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    (row as Row)._serverEndsAt = pay ? timedServerEndsAt(new Date(pay.created_at).getTime()) : null;
  }
  return { sb, row: row as Row, tg: user.id };
}

/** Writes only if nobody changed the row since we read it (stops double-spend from parallel taps). */
async function save(sb: Awaited<ReturnType<typeof db>>, r: Row, patch: Row) {
  const { data, error } = await sb.from("hor_users").update(patch as any).eq("tg_id", r.tg_id).eq("updated_at", r.updated_at).select("*");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("حاول تاني");
  return data[0] as Row;
}

/** What the client sees: GRAM only — no legacy coin/energy/xp/spins/premium. */
function dto(r: Row) {
  const tier = serverTier(r.mining_server as string | null);
  return {
    gram: Number(r.gram),
    verified: verificationFeeTon() <= 0 ? true : !!r.verified,
    verification: verificationState(!!r.verified, !!r._verificationExempt),
    ads: r.ads_watched as number,
    wallet: (r.wallet_address as string | null) ?? null,
    tgId: Number(r.tg_id),
    server: tier.id,
    mined: r.mining_from ? minedGram(tier, new Date(r.mining_from).getTime(), Date.now(), r._serverEndsAt ?? null, effectiveStorageHours(tier, minerPassActive(r._minerPassUntil))) : 0,
    minerPassActive: minerPassActive(r._minerPassUntil),
    giftGram: appGiftGram(),
    giftClaimed: appGiftGram() > 0 && !!r._giftClaimed,
    withdrawalFeeGram: appWithdrawalFeeGram(),
    minerPassUntil: (r._minerPassUntil as string | null) ?? null,
    minerPassEntryEligible: minerPassEntryEligible(!!r._minerPassEver),
    minerPassPriceGram: minerPassPriceGram(!!r._minerPassEver),
    serverEndsAt: (r._serverEndsAt as number | null) ?? null,
    adMilestone: milestoneProgress(Number(r.ads_watched ?? 0)),
  };
}
export type ZroMe = ReturnType<typeof dto>;

const needVerified = (r: Row) => {
  if (verificationState(!!r.verified, !!r._verificationExempt).miningBlocked)
    throw new Error("ادفع رسوم التوثيق الأول عشان تبدأ التعدين");
};

// --- Internal payout layer: profit ledger, pool, biweekly contests (hor_*) ---
// Pool numbers are internal data: server + admin /101 only, never the UI.
type Sb = Awaited<ReturnType<typeof db>>;
/** New hor_* tables are not in the generated Database type yet. */
const tbl = (sb: Sb, name: string) => (sb as any).from(name);

/** PostgREST silently caps a select at 1000 rows: pool/cap sums over an
 *  unpaginated select undercount exactly when an attack floods the table.
 *  Page through with range() until a short page (bounded). */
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

/** Credit GRAM with optimistic-lock retries (a single attempt lost rewards
 *  whenever a parallel write touched the row first). Returns success. */
export async function creditGram(sb: Sb, tg: number, amount: number): Promise<boolean> {
  if (!(amount > 0)) return true;
  for (let i = 0; i < 10; i++) {
    const { data: u } = await sb.from("hor_users").select("gram,updated_at").eq("tg_id", tg).maybeSingle();
    if (!u) return false;
    const { data: done } = await sb.from("hor_users")
      .update({ gram: round(Number(u.gram) + amount) } as any)
      .eq("tg_id", tg).eq("updated_at", u.updated_at).select("tg_id");
    if (done?.length) return true;
  }
  console.error("creditGram failed after retries", tg, amount);
  return false;
}

/** Every real GRAM the app earns is profit; 10% of it funds payouts. */
export async function recordProfit(sb: Sb, source: string, amount: number, tg: number | null, memo?: string) {
  if (!(amount > 0)) return;
  const { error } = await tbl(sb, "hor_profit_ledger").insert({ source, amount_gram: amount, tg_id: tg, memo: memo ?? null });
  if (error && !/duplicate|unique/i.test(error.message)) console.error("profit ledger", error.message);
}

/** Ledger source for network fees spent on payout sends (charged to the
    pool once per actual send, memo `payout-fee:<withdrawal id>`). */
export const PAYOUT_FEE_SOURCE = "payout_fee";

export async function loadPool(sb: Sb): Promise<PoolState> {
  const [profit, outs] = await Promise.all([
    fetchAll(() => tbl(sb, "hor_profit_ledger").select("source,amount_gram").order("created_at")),
    fetchAll(() => sb.from("hor_withdrawals").select("amount,status,coin").order("created_at")),
  ]);
  const total = profit.filter((r: Row) => r.source !== PAYOUT_FEE_SOURCE)
    .reduce((a: number, r: Row) => a + Number(r.amount_gram), 0);
  const fees = profit.filter((r: Row) => r.source === PAYOUT_FEE_SOURCE)
    .reduce((a: number, r: Row) => a + Number(r.amount_gram), 0);
  const sum = (st: string) => outs.filter((w: Row) => w.status === st && w.coin === "gram")
    .reduce((a: number, w: Row) => a + Number(w.amount), 0);
  return poolState(total, sum("paid"), sum("pending") + sum("processing"), fees);
}

export type ContestKind = "invites" | "ads";
/** Scores in a window: invites = invitees who PAID activation; ads = click-verified views. */
async function contestScores(sb: Sb, kind: ContestKind, starts: string, ends: string) {
  const rows = kind === "invites"
    ? await fetchAll(() => sb.from("hor_users").select("ref_by").not("ref_by", "is", null).gte("verified_at" as any, starts).lt("verified_at" as any, ends).order("verified_at" as any))
    : await fetchAll(() => tbl(sb, "hor_ad_views").select("tg_id,created_at").eq("clicked", true).gte("created_at", starts).lt("created_at", ends).order("created_at"));
  const score = new Map<number, number>();
  const perDay = new Map<string, number>();
  for (const r of rows) {
    const id = Number(kind === "invites" ? r.ref_by : r.tg_id);
    if (!id) continue;
    if (kind === "ads") { // scripted clicks: cap counted score per account/day
      const key = `${id}:${String(r.created_at).slice(0, 10)}`;
      const n = (perDay.get(key) ?? 0) + 1;
      perDay.set(key, n);
      if (n > CONTEST_AD_SCORE_MAX_PER_DAY) continue;
    }
    score.set(id, (score.get(id) ?? 0) + 1);
  }
  return [...score.entries()].map(([tg, n]) => ({ tg, score: n })).sort((a, b) => b.score - a.score);
}

async function periodProfit(sb: Sb, starts: string, ends: string) {
  const { data } = await tbl(sb, "hor_profit_ledger").select("amount_gram").neq("source", PAYOUT_FEE_SOURCE).gte("created_at", starts).lt("created_at", ends);
  return (data ?? []).reduce((a: number, r: Row) => a + Number(r.amount_gram), 0);
}

/** Paid contest state: entries are verified kind-C payments (ref paid1000),
 *  one per user. Fixed 1,000 GRAM prize paid by Hamza. */
async function paidContestBoard(sb: Sb) {
  // C = paid entry, F = free referral-ticket entry.
  const { data: pays } = await sb.from("hor_payments").select("tg_id,created_at,kind")
    .in("kind", ["C", "F"]).eq("ref", PAID_CONTEST_REF).order("created_at", { ascending: true });
  const entrants = paidContestEntrants(pays ?? []);
  const ids = new Set(entrants.map((e: Row) => Number(e.tg_id)));
  const ads = ids.size
    ? await fetchAll(() => tbl(sb, "hor_ad_views").select("tg_id,created_at").eq("clicked", true)
        .gte("created_at", PAID_CONTEST_START).lt("created_at", PAID_CONTEST_END).order("created_at"))
    : [];
  const score = new Map<number, number>();
  const perDay = new Map<string, number>();
  for (const r of ads) {
    const id = Number(r.tg_id);
    if (!ids.has(id)) continue;
    const key = `${id}:${String(r.created_at).slice(0, 10)}`;
    const n = (perDay.get(key) ?? 0) + 1;
    perDay.set(key, n);
    if (n > CONTEST_AD_SCORE_MAX_PER_DAY) continue;
    score.set(id, (score.get(id) ?? 0) + 1);
  }
  const entryAt = new Map(entrants.map((e: Row) => [Number(e.tg_id), String(e.created_at ?? "")]));
  const board = entrants.map((e: Row) => ({ tg: Number(e.tg_id), score: score.get(Number(e.tg_id)) ?? 0 }))
    .sort((a, b) => b.score - a.score || String(entryAt.get(a.tg)).localeCompare(String(entryAt.get(b.tg))));
  return { entrants: entrants.length, prize: paidContestPrize(entrants.length), board };
}

/** Lazy-close the paid contest: after the window, credit top-10 shares of
 *  the fixed 1,000 to balances. Idempotent via a deterministic marker row
 *  (kind X, memo PAID1000-PRIZE-<tg>) inserted before each credit. */
export async function paidContestTick(sb: Sb) {
  if (Date.now() < Date.parse(PAID_CONTEST_END)) return;
  const { prize, board } = await paidContestBoard(sb);
  if (!(prize > 0)) return;
  for (const [i, w] of board.slice(0, 10).entries()) {
    const amount = paidContestShare(i + 1, Math.min(10, board.length));
    if (!(amount > 0)) continue;
    const ins = await sb.from("hor_payments").insert({
      memo: `PAID1000-PRIZE-${w.tg}`, tg_id: w.tg, kind: "X", ref: String(i + 1), amount: -amount,
    });
    if (ins.error) continue; // already credited (or user row gone)
    if (!(await creditGram(sb, w.tg, amount)))
      console.error("paid contest prize credit failed", w.tg, amount);
  }
}

/**
 * Idempotent contest cycle: closes ended contests (prize = min(10,000, 10% of
 * period profit), top-10 split credited to GRAM balance) and opens the next
 * 14-day pair. Safe to call from the tick endpoint and lazily on page loads.
 */
export async function contestsTick(sb: Sb) {
  await paidContestTick(sb).catch((e) => console.error("paid contest tick", e));
  const now = new Date();
  const { data: open } = await tbl(sb, "hor_contests").select("*").eq("status", "open");
  const kinds: ContestKind[] = ["invites", "ads"];
  for (const kind of kinds) {
    let cur = (open ?? []).find((c: Row) => c.kind === kind);
    if (cur && new Date(cur.ends_at) <= now) {
      // Claim the close first so parallel ticks can't pay twice.
      const { data: claimed } = await tbl(sb, "hor_contests")
        .update({ status: "closed" }).eq("id", cur.id).eq("status", "open").select("id");
      if (claimed?.length) {
        const prize = contestPrize(await periodProfit(sb, cur.starts_at, cur.ends_at));
        const board = (await contestScores(sb, kind, cur.starts_at, cur.ends_at)).slice(0, 10);
        for (const [i, w] of board.entries()) {
          const amount = contestShare(prize, i + 1);
          if (!(amount > 0)) continue;
          const win = await tbl(sb, "hor_contest_winners").insert({ contest_id: cur.id, tg_id: w.tg, rank: i + 1, score: w.score, amount_gram: amount });
          if (!win.error) await creditGram(sb, w.tg, amount);
        }
        await tbl(sb, "hor_contests").update({ prize_pool_gram: prize }).eq("id", cur.id);
      }
      const starts = new Date(cur.ends_at);
      const ends = new Date(starts.getTime() + CONTEST_DAYS * 86_400_000);
      await tbl(sb, "hor_contests").insert({ kind, starts_at: starts.toISOString(), ends_at: ends.toISOString(), status: "open" });
      cur = null;
    }
    if (!cur) {
      const { data: again } = await tbl(sb, "hor_contests").select("id").eq("kind", kind).eq("status", "open").maybeSingle();
      if (!again) {
        const ends = new Date(now.getTime() + CONTEST_DAYS * 86_400_000);
        await tbl(sb, "hor_contests").insert({ kind, starts_at: now.toISOString(), ends_at: ends.toISOString(), status: "open" });
      }
    }
  }
}

export const zroMe = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => dto((await loadUser(data.initData)).row));

/** Claims mined GRAM from the player's server into their balance. */
export const zroMiningClaim = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const endsAt = (row._serverEndsAt as number | null) ?? null;
    const claimTier = serverTier(row.mining_server);
    const mined = row.mining_from ? minedGram(claimTier, new Date(row.mining_from).getTime(), Date.now(), endsAt, effectiveStorageHours(claimTier, minerPassActive(row._minerPassUntil))) : 0;
    const expired = isTimedServer((row as Row).mining_server) && !!endsAt && Date.now() >= endsAt;
    if (!(mined > 0) && !expired) throw new Error("لسه مفيش تعدين يتجمع");
    // After its 7 days a timed server reverts to the free starter server.
    const patch = expired
      ? { gram: round(Number(row.gram) + mined), mining_server: "s0", mining_from: new Date().toISOString() }
      : { gram: round(Number(row.gram) + mined), mining_from: new Date().toISOString() };
    const saved = await save(sb, row, patch as Row);
    if (expired) saved._serverEndsAt = null;
    return { me: dto(saved), mined };
  });

/** Called after a rewarded ad finished. `purpose` is credit (watch button) or
 *  task (sponsored task, pays TASK_REWARD_GRAM like a normal task); both
 *  count toward the 1000-ad milestone and the ad contest. Unlimited. */
export const zroAd = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ purpose: "credit" | "task"; clicked?: boolean }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    if (data.purpose !== "credit" && data.purpose !== "task") throw new Error("إعلان غير معروف");
    // Click condition: no tap on the ad itself, no reward (client detects the tap).
    if (!data.clicked) throw new Error("اضغط على الإعلان نفسه عشان تاخد المكافأة");
    // Emergency pace (2026-12-19): `clicked` is client-reported with no
    // AdsGram server postback, so the server enforces a minimum interval
    // between credits plus hourly/daily caps. A real clicked ad takes
    // longer than AD_MIN_INTERVAL_MS end to end.
    if (row.last_ad_at && Date.now() - new Date(row.last_ad_at).getTime() < AD_MIN_INTERVAL_MS)
      throw new Error("استنى شوية بين كل إعلان والتاني");
    const [{ count: adsHour }, { count: adsDay }] = await Promise.all([
      tbl(sb, "hor_ad_views").select("id", { count: "exact", head: true })
        .eq("tg_id", row.tg_id).eq("clicked", true)
        .gte("created_at", new Date(Date.now() - 3_600_000).toISOString()),
      tbl(sb, "hor_ad_views").select("id", { count: "exact", head: true })
        .eq("tg_id", row.tg_id).eq("clicked", true)
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString()),
    ]);
    if ((adsHour ?? 0) >= AD_MAX_PER_HOUR) throw new Error("وصلت لحد الإعلانات في الساعة، كمل بعدين");
    if ((adsDay ?? 0) >= AD_MAX_PER_DAY) throw new Error("وصلت لحد الإعلانات النهاردة، كمل بكرة");
    // Milestone: ads_watched is the lifetime click-verified counter (both
    // purposes); every AD_MILESTONE_ADS-th ad pays once, cycle repeats.
    // Sponsored ad tasks pay like normal tasks: flat TASK_REWARD_GRAM each.
    // (The every-10-ads chest was cancelled 2026-12-15; hor_ad_views below
    // still counts click-verified ads for the contest.)
    const totalClicked = Number(row.ads_watched ?? 0) + 1;
    const milestone = totalClicked % AD_MILESTONE_ADS === 0;
    const reward = (data.purpose === "task" ? TASK_REWARD_GRAM : 0) + (milestone ? AD_MILESTONE_GRAM : 0);
    const saved = await save(sb, row, {
      gram: reward ? round(Number(row.gram) + reward) : Number(row.gram),
      last_ad_at: new Date().toISOString(),
      ads_watched: totalClicked,
    } as Row);
    await tbl(sb, "hor_ad_views").insert({ tg_id: row.tg_id, purpose: data.purpose, clicked: true });
    return { ...dto(saved), milestone };
  });

export const zroSetWallet = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ wallet: string | null }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    if (data.wallet && !/^((EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}|-?\d+:[0-9a-fA-F]{64})$/.test(data.wallet)) throw new Error("عنوان غير صالح");
    return dto(await save(sb, row, { wallet_address: data.wallet }));
  });


/** Gather fraud-review facts and run rules (+ optional AI) for a withdrawal. */
async function reviewWithdrawal(sb: Sb, row: Row, amount: number) {
  const { scoreReview, aiReview } = await import("./fraud-review.server");
  const now = Date.now();
  const since = (ms: number) => new Date(now - ms).toISOString();
  const count = async (q: any) => (await q).count ?? 0;
  const [adsHour, adsDay, sameWallet, invitees, verifiedInvitees, taskClaims, winners, outs, referrer] = await Promise.all([
    count(tbl(sb, "hor_ad_views").select("id", { count: "exact", head: true }).eq("tg_id", row.tg_id).eq("clicked", true).gte("created_at", since(3_600_000))),
    count(tbl(sb, "hor_ad_views").select("id", { count: "exact", head: true }).eq("tg_id", row.tg_id).eq("clicked", true).gte("created_at", since(86_400_000))),
    count(sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("wallet_address", row.wallet_address)),
    count(sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("ref_by", row.tg_id)),
    count(sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("ref_by", row.tg_id).eq("verified", true)),
    count(sb.from("hor_task_claims").select("task_id", { count: "exact", head: true }).eq("tg_id", row.tg_id)),
    tbl(sb, "hor_contest_winners").select("amount_gram").eq("tg_id", row.tg_id),
    sb.from("hor_withdrawals").select("amount,status,created_at").eq("tg_id", row.tg_id),
    row.ref_by ? sb.from("hor_users").select("ref_by").eq("tg_id", row.ref_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const facts = {
    amount,
    accountAgeHours: Math.max(0, (now - new Date(row.created_at).getTime()) / 3_600_000),
    adsLastHour: adsHour, adsLastDay: adsDay, adsWatchedTotal: Number(row.ads_watched ?? 0),
    sameWalletAccounts: sameWallet,
    referralLoop: Number((referrer as any).data?.ref_by ?? 0) === Number(row.tg_id),
    invitees, verifiedInvitees, taskClaims,
    contestPrizes: ((winners as any).data ?? []).reduce((a: number, r: Row) => a + Number(r.amount_gram), 0),
    paidWithdrawalsTotal: (outs.data ?? []).filter((o: Row) => o.status === "paid").reduce((a: number, o: Row) => a + Number(o.amount), 0),
    withdrawalsLastDay: (outs.data ?? []).filter((o: Row) => new Date(o.created_at).getTime() > now - 86_400_000).length,
    miningServer: row.mining_server ?? null, balanceBefore: Number(row.gram),
  };
  const review = await aiReview(facts, scoreReview(facts));
  return { ...review, facts };
}

/** Server gate (Hamza 2026-12-20): a withdrawal is accepted/released
 *  only after the user bought a 5 GRAM server (MEGA is exactly 5; a
 *  higher-priced server also qualifies). Owner's own exempt. */
export async function hasWithdrawalServer(sb: Sb, tgId: number | null | undefined): Promise<boolean> {
  if (tgId == null) return false;
  if (OWNER_TG_IDS.includes(Number(tgId))) return true;
  if (!(appWithdrawalServerGram() > 0)) return true;
  const { data } = await sb.from("hor_payments").select("memo")
    .eq("tg_id", tgId).eq("kind", "S").gte("amount", appWithdrawalServerGram())
    .limit(1).maybeSingle();
  return !!data;
}

/** Best-effort immediate server-gate message for one fee-paid pending
 *  withdrawal (deduped per withdrawal; the health tick is the backstop
 *  and can never repeat it). Never fails the withdrawal itself. */
async function notifyServerGate(sb: Sb, id: string, tgId: number) {
  try {
    const { sendServerGateNoticeForWithdrawal } = await import("./server-gate-notice.server");
    await sendServerGateNoticeForWithdrawal(sb, { id, tg_id: tgId });
  } catch (e) { console.error("server gate notice failed", id, e); }
}

/** GRAM withdrawals, no minimum. Fee (Hamza 2026-12-19 corrected):
    5 GRAM paid from CONNECTED WALLET on-chain (kind W memo, verified
    + consumed once below), never balance. Balance debit = amount.
    <=0.05 auto-pays, >0.05 review, max 2/24h, reject refunds amount. */
export const zroWithdraw = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ amount: number; feeMemo: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    if (!row.wallet_address || !/^((EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}|-?\d+:[0-9a-fA-F]{64})$/.test(row.wallet_address))
      throw new Error("اربط محفظتك الأول");
    const amount = round(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new Error("اكتب مبلغ صحيح");
    const debit = withdrawalDebitGram(amount);
    if (Number(row.gram) < debit) throw new Error("Your balance is not enough for this withdrawal amount");
    const feeGram = appWithdrawalFeeGram();
    const feeMemo = String(data.feeMemo ?? "");
    if (feeGram > 0) {
      if (!new RegExp(`^GRAM-W--${row.tg_id}-[a-z0-9]{6,16}$`).test(feeMemo)) throw new Error("Pay the 5 GRAM withdrawal fee from your wallet first");
      const { data: feePay } = await sb.from("hor_payments").select("memo,tg_id,kind,ref,amount").eq("memo", feeMemo).maybeSingle();
      if (!feePay || feePay.kind !== "W" || Number(feePay.tg_id) !== Number(row.tg_id) || Number(feePay.amount) < feeGram || feePay.ref) throw new Error("The withdrawal fee is not confirmed or was already used");
    }
    // Max 2 withdrawals/user/24h (Hamza 2026-12-19), counting sent +
    // queued + processing; rejected/refunded don't count. Pre-check for
    // a friendly error, then a post-insert rank check below closes the
    // parallel-tap race. Owner's own exempt.
    const ownerOwnEarly = OWNER_TG_IDS.includes(Number(row.tg_id));
    if (!ownerOwnEarly) {
      const { count: recent } = await sb.from("hor_withdrawals")
        .select("id", { count: "exact", head: true })
        .eq("tg_id", row.tg_id).in("status", [...WITHDRAWAL_COUNTED_STATUSES])
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
      if ((recent ?? 0) >= WITHDRAWALS_PER_USER_24H_MAX)
        throw new Error("وصلت لحد السحب: مرتين كل 24 ساعة");
    }
    // Reserve the withdrawal row FIRST (verdict 'checking': no drain/retry
    // path touches it), then debit. The old debit-then-insert lost the
    // balance if the insert failed; insert-then-debit can only leave a
    // visible 'checking' row, which we reject on debit failure.
    let w = await sb.from("hor_withdrawals")
      .insert({ tg_id: row.tg_id, coin: "gram", amount, fee_gram: feeGram, fee_source: feeGram > 0 ? "wallet" : null, fee_memo: feeGram > 0 ? feeMemo : null, address: row.wallet_address, status: "pending", review_verdict: "checking" } as any)
      .select("id").single();
    if (w.error && /fee_(gram|source|memo)/i.test(w.error.message)) {
      w = await sb.from("hor_withdrawals")
        .insert({ tg_id: row.tg_id, coin: "gram", amount, address: row.wallet_address, status: "pending", review_verdict: "checking", risk_reasons: feeGram > 0 ? `withdrawal_fee_wallet:${feeGram}:${feeMemo}` : null } as any)
        .select("id").single();
    }
    if (w.error) {
      // SQL trigger (bo-security-hardening.sql §6) enforces the same cap.
      if (/max 2 withdrawals/i.test(w.error.message)) throw new Error("وصلت لحد السحب: مرتين كل 24 ساعة");
      throw new Error(w.error.message);
    }
    if (feeGram > 0) {
      const { data: feeClaim } = await sb.from("hor_payments").update({ ref: w.data.id } as any).eq("memo", feeMemo).eq("kind", "W").eq("tg_id", row.tg_id).eq("ref", "").select("memo");
      if (!feeClaim?.length) {
        await sb.from("hor_withdrawals").update({ status: "rejected", payout_error: "fee memo already consumed" } as any).eq("id", w.data.id).eq("status", "pending");
        throw new Error("The withdrawal fee was already used");
      }
    }
    if (!ownerOwnEarly) {
      const { data: recentRows } = await sb.from("hor_withdrawals")
        .select("id").eq("tg_id", row.tg_id).in("status", [...WITHDRAWAL_COUNTED_STATUSES])
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString())
        .order("created_at").order("id");
      const rank = (recentRows ?? []).findIndex((r: Row) => r.id === w.data.id);
      if (rank >= WITHDRAWALS_PER_USER_24H_MAX) {
        await sb.from("hor_withdrawals")
          .update({ status: "rejected", payout_error: "blocked: max 2 withdrawals per 24h" } as any)
          .eq("id", w.data.id).eq("status", "pending");
        throw new Error("وصلت لحد السحب: مرتين كل 24 ساعة");
      }
    }
    let saved: Row | null = null;
    for (let i = 0; i < 10 && !saved; i++) {
      const { data: u } = await sb.from("hor_users").select("*").eq("tg_id", row.tg_id).maybeSingle();
      if (!u || Number(u.gram) < debit) break;
      const { data: done } = await sb.from("hor_users")
        .update({ gram: round(Number(u.gram) - debit) } as any)
        .eq("tg_id", row.tg_id).eq("updated_at", u.updated_at).select("*");
      if (done?.length) saved = { ...(done[0] as Row), _serverEndsAt: row._serverEndsAt ?? null };
    }
    if (!saved) {
      await sb.from("hor_withdrawals")
        .update({ status: "rejected", payout_error: "debit failed: insufficient balance or contention" } as any)
        .eq("id", w.data.id).eq("status", "pending");
      throw new Error("Your balance is not enough for this withdrawal amount");
    }
    // Hamza rule (2026-12-19): <=0.05 GRAM sends immediately — no fraud
    // review, caps, pool/reserve or global hold is even evaluated for it
    // (max 2/user/24h above is the only queue limit). Only >0.05 GRAM is
    // reviewed and held for owner approval; the owner's own is exempt.
    // Hamza rule (2026-12-20): acceptance additionally requires a bought
    // 5 GRAM server — without it the row waits as 'server_hold' at any
    // amount and the user is messaged to buy the server.
    const ownerOwn = OWNER_TG_IDS.includes(Number(row.tg_id));
    const serverOk = await hasWithdrawalServer(sb, Number(row.tg_id));
    const held = needsOwnerApproval(amount) && !ownerOwn;
    let riskScore: number | null = null;
    let riskReasons: string | null = null;
    if (held) {
      try {
        const review = await reviewWithdrawal(sb, row, amount);
        riskScore = review.score;
        riskReasons = review.reasons.join(" · ") || null;
      } catch (e) {
        // A review failure must not strand the debited row in 'checking':
        // it still goes to owner review, just without a score.
        console.error("withdrawal review failed, holding for owner without score", e);
      }
    }
    const verdict = !serverOk ? "server_hold" : held ? "owner_hold" : "approve";
    await sb.from("hor_withdrawals").update({
      risk_score: riskScore,
      risk_reasons: [riskReasons, feeGram > 0 ? `withdrawal_fee_wallet:${feeGram}:${feeMemo}` : null].filter(Boolean).join(" · "),
      review_verdict: verdict, payout_error: null,
    } as any).eq("id", w.data.id).eq("status", "pending");
    if (!serverOk) {
      await notifyServerGate(sb, w.data.id, Number(row.tg_id));
      return { ...dto(saved), withdrawPaid: false, withdrawStatus: "server" };
    }
    if (held) {
      await notifyOwners(
        `⚠️ <b>Withdrawal approval needed</b>\n<b>${amount} GRAM</b>\n👤 ${row.username ? "@" + row.username : row.tg_id} (tg ${row.tg_id})\nStatus: pending — held for your approval`,
        { inline_keyboard: [[
          { text: "✅ Approve & send", callback_data: `wd:approve:${w.data.id}` },
          { text: "❌ Reject & refund", callback_data: `wd:reject:${w.data.id}` },
        ]] },
      );
      return { ...dto(saved), withdrawPaid: false, withdrawStatus: "review" };
    }
    const { paid } = await tryAutoPayout(sb, {
      id: w.data.id, tg_id: row.tg_id, address: row.wallet_address, amount,
      review_verdict: verdict, risk_score: riskScore,
    });
    // Never "review" here: an unpaid <=0.05 row is only waiting on the
    // on-chain send itself (busy/underfunded/provider), retried by the
    // wallet load and the drain — not held for caps/fraud/pool/global.
    return { ...dto(saved), withdrawPaid: paid, withdrawStatus: paid ? "paid" : "processing" };
  });

/** Record why a payout was NOT sent (admin-only payout_error, never UI). */
export async function logPayoutSkip(sb: Sb, id: string, reason: string) {
  // Best-effort only: a DB/network throw here must never 500 the caller
  // (2026-12-17 retry returned HTML 500 for one row).
  try {
    const { error } = await sb.from("hor_withdrawals")
      .update({ payout_error: reason.slice(0, 500) } as any).eq("id", id).eq("status", "pending");
    if (error) console.error("payout skip log failed", error.message);
  } catch (e) { console.error("payout skip log threw", e); }
}

/** Reset a stuck processing row to pending so retry can send it. The
    conditional update means a live sender's row is never stolen. */
export async function recoverStuckPayout(sb: Sb, w: Row): Promise<boolean> {
  if (!isStuckProcessing(w)) return false;
  try {
    const { data } = await sb.from("hor_withdrawals")
      .update({ status: "pending", payout_error: `recovered stuck processing (was: ${w.payout_error ?? "no marker"})` } as any)
      .eq("id", w.id).eq("status", "processing").select("id");
    return !!data?.length;
  } catch (e) { console.error("recover stuck payout threw", w.id, e); return false; }
}

/** Claim + send one pending withdrawal on-chain. On failure it returns to
    pending with payout_error recorded (visible in /101) so the cause is
    never silent. Returns true only when actually paid. */
// Strictly sequential payout queue (2026-12-15: 7 rows processing in
// parallel, each grinding providers for minutes). One send at a time per
// instance via this promise chain; across instances the DB guard in
// attemptAutoPayoutInner skips while another fresh send is in flight.
let payoutQueue: Promise<unknown> = Promise.resolve();
export function attemptAutoPayout(sb: Sb, id: string, address: string, amount: number, tg?: number | null): Promise<boolean> {
  const run = payoutQueue.then(() => attemptAutoPayoutInner(sb, id, address, amount, tg));
  payoutQueue = run.catch(() => undefined);
  return run;
}

async function attemptAutoPayoutInner(sb: Sb, id: string, address: string, amount: number, tg?: number | null): Promise<boolean> {
  // Cross-instance guard: another withdrawal already sending (<90s marker)
  // means wait — this row stays pending for the next retry, no parallel
  // broadcasts competing for the same wallet seqno.
  // Busy-check + claim are outside the send try below; a DB/network throw
  // here used to escape and 500 the whole retry request (2026-12-17).
  try {
    const { data: busy } = await (sb.from("hor_withdrawals") as any)
      .select("id,payout_error").eq("status", "processing").neq("id", id).limit(1);
    if (busy?.length) {
      const m = /sending since (.+)$/.exec(busy[0].payout_error ?? "");
      const age = m ? Date.now() - new Date(m[1]).getTime() : 0;
      if (!m || age < 90_000) return false;
    }
    // Claim carries a timestamp marker so a crashed send can be detected and
    // recovered later instead of sticking in processing forever.
    let claim = await sb.from("hor_withdrawals")
      .update({ status: "processing", payout_error: `sending since ${new Date().toISOString()}` } as any)
      .eq("id", id).eq("status", "pending").select("id");
    if (claim.error) { // payout_error column missing: plain claim still works
      claim = await sb.from("hor_withdrawals").update({ status: "processing" })
        .eq("id", id).eq("status", "pending").select("id");
    }
    if (!claim.data?.length) return false; // parallel attempt owns it, or already settled
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("auto payout claim failed, row stays pending", msg);
    await logPayoutSkip(sb, id, `claim failed: ${msg}`);
    return false;
  }
  let txHash: string;
  try {
    const { sendGramPayout } = await import("./payout.server");
    txHash = await sendGramPayout(address, amount, `Bo payout ${id.slice(0, 8)}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("auto payout failed, back to pending", msg);
    // Revert is best-effort: if THIS update throws, the row stays
    // processing and stuck-recovery frees it later — never throw/500.
    try {
      const back = await sb.from("hor_withdrawals")
        .update({ status: "pending", payout_error: msg.slice(0, 500) } as any).eq("id", id).eq("status", "processing");
      if (back.error) await sb.from("hor_withdrawals").update({ status: "pending" }).eq("id", id).eq("status", "processing");
    } catch (e2) { console.error("payout revert to pending threw (stuck recovery will free it)", e2); }
    return false;
  }
  // Money is on-chain from here: NEVER revert to pending (double-pay risk)
  // and never throw. Marking paid / fee ledger / proof are best-effort.
  try {
    const done = await sb.from("hor_withdrawals")
      .update({ status: "paid", tx_hash: txHash, payout_error: null } as any).eq("id", id).eq("status", "processing");
    if (done.error) await sb.from("hor_withdrawals").update({ status: "paid" }).eq("id", id).eq("status", "processing");
  } catch (e) { console.error("mark paid threw after on-chain send", id, txHash, e); }
  try {
    // Charge this send's network fee to the pool, once (unique memo).
    const fee = await tbl(sb, "hor_profit_ledger").insert({
      source: PAYOUT_FEE_SOURCE, amount_gram: PAYOUT_FEE_GRAM, tg_id: tg ?? null, memo: `payout-fee:${id}`,
    });
    if (fee.error && !/duplicate|unique/i.test(fee.error.message)) console.error("payout fee ledger", fee.error.message);
  } catch (e) { console.error("payout fee ledger threw", e); }
  await postWithdrawalProof(sb, id, tg ?? null, amount, txHash); // catches internally
  return true;
}

/** Post a public proof of a paid withdrawal to the withdrawals channel
    (@bogramio; bot must be channel admin). Failure is written to the
    row's payout_error (admin-visible) — never silent, never fails payout. */
export async function postWithdrawalProof(sb: Sb, id: string, tg: number | null, amount: number, txHash: string) {
  try {
    let username: string | null = null;
    let firstName: string | null = null;
    if (tg) {
      const { data: u } = await sb.from("hor_users").select("username,first_name").eq("tg_id", tg).maybeSingle();
      username = u?.username ?? null;
      firstName = u?.first_name ?? null;
    }
    const { postToWithdrawalsChannel, postWithdrawalProofCard } = await import("./withdrawal-channel.server");
    const who = proofUser(username, firstName);
    const r = getAppConfig().proofStyle === "image-ar"
      ? await postWithdrawalProofCard(amount, who, txHash)
      : await postToWithdrawalsChannel(withdrawalProofText(amount, who, txHash));
    if (!r.ok) {
      console.error("withdrawal proof post failed", r.error);
      await sb.from("hor_withdrawals")
        .update({ payout_error: `proof post failed: ${r.error}`.slice(0, 500) } as any).eq("id", id);
    }
  } catch (e) {
    console.error("withdrawal proof post failed", e instanceof Error ? e.message : e);
  }
}

export function withdrawalFeePaid(w: Row): boolean {
  if (!(appWithdrawalFeeGram() > 0)) return true;
  return withdrawalFeeSourceOf(w) === "wallet" && !!(w.fee_memo || /withdrawal_fee_wallet:/.test(String(w.risk_reasons ?? "")));
}
export type PayoutTry = { paid: boolean; skipped?: string };
/** Send one pending withdrawal, or explain the skip in payout_error.
    <=0.05 GRAM: sent unconditionally — caps (account/address/global),
    fraud score/verdict, pool/reserve and dust minimums never hold it,
    including legacy frozen_review/owner_hold rows. The only automatic
    non-send is 'checking' (debit not landed yet) or the send itself
    failing/busy, which leaves it pending-processing for retry.
    >0.05 GRAM: review-only, never auto-sent; explicit owner approve /
    admin retry (`ownerOverride`) and the owner's own withdrawals send.
    Idempotency: attemptAutoPayout claims pending -> processing with a
    conditional update, so parallel callers cannot double-pay a row. */
export async function tryAutoPayout(
  sb: Sb,
  w: { id: string; tg_id?: number | null; address: string; amount: number; review_verdict?: string | null; risk_score?: number | null },
  opts: { ownerOverride?: boolean } = {},
): Promise<PayoutTry> {
  // Never throw to callers (retry drain / wallet retry / admin): one row's
  // DB/provider failure is a skipped result with the exact reason logged.
  try {
    return await tryAutoPayoutInner(sb, w, opts);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("tryAutoPayout threw", w.id, msg);
    await logPayoutSkip(sb, w.id, `payout error: ${msg}`);
    return { paid: false, skipped: `payout error: ${msg}` };
  }
}

async function tryAutoPayoutInner(
  sb: Sb,
  w: { id: string; tg_id?: number | null; address: string; amount: number; review_verdict?: string | null; risk_score?: number | null },
  opts: { ownerOverride?: boolean } = {},
): Promise<PayoutTry> {
  const amount = Number(w.amount);
  if (!(round(amount) > 0)) {
    const reason = "frozen: invalid amount";
    await logPayoutSkip(sb, w.id, reason);
    return { paid: false, skipped: reason };
  }
  // 'checking' = creation has not debited yet; nobody sends it, not even
  // an owner override — paying it before a debit that then fails would
  // lose the amount. Creation flips it to approve/owner_hold right after.
  if (w.review_verdict === "checking")
    return { paid: false, skipped: "processing: withdrawal creation in flight" };
  const { data: feeRow } = await (sb.from("hor_withdrawals") as any).select("*").eq("id", w.id).maybeSingle();
  if (!feeRow || !withdrawalFeePaid(feeRow)) {
    const reason = "held: user must pay 5 GRAM withdrawal fee from own wallet first";
    await logPayoutSkip(sb, w.id, reason);
    return { paid: false, skipped: reason };
  }
  const ownerOwn = w.tg_id != null && OWNER_TG_IDS.includes(Number(w.tg_id));
  // Server gate (Hamza 2026-12-20): no acceptance/release — auto, drain,
  // wallet retry or explicit owner approve/retry — until the user bought
  // a 5 GRAM server. Only the owner's own withdrawals are exempt.
  if (!ownerOwn && !(await hasWithdrawalServer(sb, w.tg_id ?? feeRow.tg_id))) {
    await logPayoutSkip(sb, w.id, WITHDRAWAL_SERVER_HOLD_REASON);
    return { paid: false, skipped: WITHDRAWAL_SERVER_HOLD_REASON };
  }
  // Explicit owner action (Telegram approve / /101 admin retry) and the
  // owner's own withdrawals send at any amount.
  if (opts.ownerOverride || ownerOwn)
    return { paid: await attemptAutoPayout(sb, w.id, w.address, amount, w.tg_id ?? null) };
  // >0.05 GRAM: owner/admin review only, no automatic send ever.
  if (needsOwnerApproval(amount)) {
    const reason = "held: waiting for owner/admin approval (>0.05 GRAM)";
    await logPayoutSkip(sb, w.id, reason);
    return { paid: false, skipped: reason };
  }
  // <=0.05 GRAM from here. 'checking' means creation has not debited yet;
  // sending now could pay a row whose debit then fails. Every other
  // verdict — approve, null, legacy frozen_review/owner_hold, any fraud
  // score — sends now: no caps, pool/reserve, global or fraud hold.
  if (!canAutoSendWithdrawal(amount, w.review_verdict))
    return { paid: false, skipped: "processing: withdrawal creation in flight" };
  if (w.review_verdict && w.review_verdict !== "approve") {
    // Clear a legacy hold so the row reads approved while it sends/retries.
    // Conditional on still-pending; best-effort — the claim below is the
    // actual idempotency guard, and a failed clear never blocks the send.
    try {
      await sb.from("hor_withdrawals")
        .update({ review_verdict: "approve" } as any)
        .eq("id", w.id).eq("status", "pending");
    } catch (e) { console.error("clear legacy withdrawal hold failed", w.id, e); }
  }
  return { paid: await attemptAutoPayout(sb, w.id, w.address, amount, w.tg_id ?? null) };
}

/** Drain the oldest pending auto-send (<=0.05 GRAM) withdrawals now,
    sequentially (max `limit` per call; call again for the next batch).
    Shared by the bot health GET (post-publish trigger) and the keyed
    payout-retry endpoint, so existing pending <=0.05 rows — including
    legacy frozen/held ones — send without waiting for each user to open
    their wallet; no caps/fraud/pool/global gate applies to them.
    >0.05 rows are excluded in the query itself and never touched
    (review-only). 'checking' rows are excluded until their debit lands.
    Stuck processing rows are recovered first; one bad row never stops
    the drain, except an underfunded payout wallet, which stops it. */
export async function drainAutoSendWithdrawals(sb: Sb, limit = 10) {
  const { drainPayoutRows } = await import("./payout-retry-drain");
  try {
    const { data: stuck } = await (sb.from("hor_withdrawals") as any)
      .select("id,payout_error,created_at").eq("coin", "gram").eq("status", "processing").limit(10);
    for (const w of stuck ?? []) {
      try { await recoverStuckPayout(sb, w); }
      catch (e) { console.error("recover stuck payout failed", w.id, e); }
    }
  } catch (e) { console.error("stuck payout scan failed", e); }
  const { data: rows, error: rowsError } = await (sb.from("hor_withdrawals") as any)
    .select("id,tg_id,amount,address,review_verdict,risk_score")
    .eq("coin", "gram").eq("status", "pending")
    .lte("amount", OWNER_APPROVAL_THRESHOLD_GRAM)
    .or("review_verdict.is.null,review_verdict.neq.checking")
    .order("created_at").limit(limit);
  if (rowsError) throw new Error(`pending query failed: ${rowsError.message}`);
  const { results, paidCount, stoppedUnderfunded } = await drainPayoutRows(rows ?? [], {
    isAutoSend: isAutoSendWithdrawal,
    tryPayout: (w: Row) => tryAutoPayout(sb, w as any),
    fetchAfter: async (w: Row) => {
      const { data: after } = await (sb.from("hor_withdrawals") as any)
        .select("id,amount,status,tx_hash,payout_error").eq("id", w.id).maybeSingle();
      return after ?? null;
    },
  });
  const countPending = async (autoOnly: boolean) => {
    try {
      let q = (sb.from("hor_withdrawals") as any)
        .select("id", { count: "exact", head: true })
        .eq("coin", "gram").eq("status", "pending");
      if (autoOnly) q = q.lte("amount", OWNER_APPROVAL_THRESHOLD_GRAM);
      const { count } = await q;
      return count ?? null;
    } catch (e) { console.error("remaining pending count failed", e); return null; }
  };
  return {
    thresholdGram: OWNER_APPROVAL_THRESHOLD_GRAM,
    attempted: results.length, paidCount, stoppedUnderfunded, results,
    remainingAutoSendPending: await countPending(true),
    remainingPending: await countPending(false),
  };
}

/** Retry own pending withdrawals (wallet page load): every <=0.05 row
    (legacy frozen/held included, no caps/fraud/pool/global hold) plus
    the owner's own at any amount. >0.05 rows stay in owner review and
    are not attempted. Stuck processing rows are recovered first. */
export const zroRetryWithdrawals = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    const { data: stuck } = await (sb.from("hor_withdrawals") as any)
      .select("id,payout_error,created_at").eq("tg_id", tg).eq("coin", "gram").eq("status", "processing").limit(5);
    for (const w of stuck ?? []) await recoverStuckPayout(sb, w);
    const { data: rows } = await (sb.from("hor_withdrawals") as any)
      .select("id,tg_id,amount,address,review_verdict,risk_score").eq("tg_id", tg).eq("coin", "gram").eq("status", "pending")
      .order("created_at").limit(50);
    // Oldest first, cap attempts at 10 per wallet load. 'checking' rows
    // (debit in flight) and >0.05 review rows are never attempted here.
    const ownerOwn = OWNER_TG_IDS.includes(Number(tg));
    const ordered = [...(rows ?? [])]
      .filter((w: Row) => canAutoSendWithdrawal(Number(w.amount), w.review_verdict)
        || (ownerOwn && w.review_verdict !== "checking"))
      .slice(0, 10);
    let paid = 0;
    for (const [i, w] of ordered.entries()) {
      // Sequential queue (lock in attemptAutoPayout); tiny spacing only.
      if (i > 0) await new Promise((r) => setTimeout(r, 500));
      try { if ((await tryAutoPayout(sb, w)).paid) paid++; }
      catch (e) { console.error("wallet payout retry row failed", w.id, e); }
    }
    return { paid };
  });

/** Own withdrawal history for the wallet page: amount, status, date, and
    the explorer tx hash once paid. Pending rows say why they wait (review
    vs processing) without leaking internal pool numbers. */
export const zroWithdrawals = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    let { data: rows, error: rowsError } = await (sb.from("hor_withdrawals") as any)
      .select("id,amount,fee_gram,fee_source,fee_memo,status,created_at,tx_hash,review_verdict,risk_reasons")
      .eq("tg_id", tg).eq("coin", "gram")
      .order("created_at", { ascending: false }).limit(50);
    if (rowsError) { // fee_gram not migrated yet
      ({ data: rows } = await (sb.from("hor_withdrawals") as any)
        .select("id,amount,status,created_at,tx_hash,review_verdict,risk_reasons")
        .eq("tg_id", tg).eq("coin", "gram")
        .order("created_at", { ascending: false }).limit(50));
    }
    const serverOk = await hasWithdrawalServer(sb, Number(tg));
    return (rows ?? []).map((w: Row) => ({
      id: w.id as string,
      amount: Number(w.amount),
      feeGram: withdrawalFeeOf(w), feePaid: withdrawalFeePaid(w),
      status: w.status as string,
      reason: w.status === "pending" && withdrawalFeePaid(w) && !serverOk ? "server"
        : w.status === "pending" && !isAutoSendWithdrawal(Number(w.amount)) && w.review_verdict && w.review_verdict !== "approve" ? "review" : null,
      createdAt: w.created_at as string,
      txHash: (w.tx_hash as string | null) ?? null,
    }));
  });

export const zroAttachWithdrawalFee = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ id: string; feeMemo: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const { data: w } = await (sb.from("hor_withdrawals") as any).select("*").eq("id", data.id).eq("tg_id", row.tg_id).eq("status", "pending").maybeSingle();
    if (!w) throw new Error("Withdrawal request not found");
    if (withdrawalFeePaid(w)) return { ok: true, already: true };
    const feeGram = appWithdrawalFeeGram();
    if (!(feeGram > 0)) return { ok: true, already: true };
    const feeMemo = String(data.feeMemo ?? "");
    if (!new RegExp(`^GRAM-W--${row.tg_id}-[a-z0-9]{6,16}$`).test(feeMemo)) throw new Error("Pay the 5 GRAM withdrawal fee from your wallet first");
    const { data: pay } = await sb.from("hor_payments").select("memo,tg_id,kind,ref,amount").eq("memo", feeMemo).maybeSingle();
    if (!pay || pay.kind !== "W" || Number(pay.tg_id) !== Number(row.tg_id) || Number(pay.amount) < feeGram || pay.ref) throw new Error("The withdrawal fee is not confirmed or was already used");
    const { data: claim } = await sb.from("hor_payments").update({ ref: w.id } as any).eq("memo", feeMemo).eq("ref", "").select("memo");
    if (!claim?.length) throw new Error("The withdrawal fee was already used");
    let upd = await (sb.from("hor_withdrawals") as any).update({ fee_gram: feeGram, fee_source: "wallet", fee_memo: feeMemo, payout_error: null }).eq("id", w.id).eq("status", "pending").select("id");
    if (upd.error) upd = await (sb.from("hor_withdrawals") as any).update({ risk_reasons: [w.risk_reasons, `withdrawal_fee_wallet:${feeGram}:${feeMemo}`].filter(Boolean).join(" · "), payout_error: null }).eq("id", w.id).eq("status", "pending").select("id");
    if (!upd.data?.length) throw new Error("Could not attach the fee to this withdrawal");
    // Fee just paid: if no 5 GRAM server yet, message them to buy it
    // before this withdrawal can be accepted (deduped per withdrawal).
    await notifyServerGate(sb, w.id, Number(row.tg_id));
    return { ok: true, already: false };
  });

const CEYO_TASKS = [
  { title: "Upvote Ceyo on Product Hunt", url: "https://www.producthunt.com/products/ceyo-2?launch=ceyo-2", chat_id: null, sort: 1 },
  { title: "Follow @ceyo_ai on X", url: "https://x.com/ceyo_ai", chat_id: null, sort: 2 },
  { title: "Join Bo Community on Telegram", url: "https://t.me/oraien", chat_id: "@oraien", sort: 3 },
  { title: "Visit Ceyo", url: "https://ceyo.si", chat_id: null, sort: 4 },
  { title: "Open FIGGO Mine — Mine NOT", url: "https://t.me/micaxabot?startapp=home", chat_id: null, sort: 5 },
  { title: "Join FIGGO Community on Telegram", url: "https://t.me/adeyiio", chat_id: "@adeyiio", sort: 6 },
  { title: "Join VEIN Community on Telegram", url: "https://t.me/noveoi", chat_id: "@noveoi", sort: 7 },
  { title: "Open VEIN — Dig GRAM", url: "https://t.me/gramcraftiobot?startapp=home", chat_id: null, sort: 8 },
  { title: "Join PawMine Community on Telegram", url: "https://t.me/ggrmini", chat_id: "@ggrmini", sort: 9 },
  { title: "Open PawMine — Mine DOGS", url: "https://t.me/PawMineAppBot?startapp=home", chat_id: null, sort: 10 },
  { title: FROST_TASK_TITLE, url: FROST_URL, chat_id: null, sort: 11 },
  { title: FROST_COMMUNITY_TASK_TITLE, url: FROST_COMMUNITY_URL, chat_id: FROST_COMMUNITY_CHAT, sort: 12 },
  { title: FROST_WITHDRAWALS_TASK_TITLE, url: FROST_WITHDRAWALS_URL, chat_id: FROST_WITHDRAWALS_CHAT, sort: 13 },
];
/** Seed Ceyo/cross-promo tasks once (by URL). Telegram joins are really
 *  verified via getChatMember in zroClaimTask where the Bo bot can inspect
 *  the chat (admin/member); where it cannot, the claim falls back to
 *  instant open+return. Opening FIGGO is verified against FIGGO's user
 *  table. Frost community/withdrawals joins are verified the same way
 *  where the Bo bot can inspect those chats, with the same honest
 *  open+return fallback where it cannot. Product Hunt/X/site and the
 *  other open-bot tasks (Frost included) have no public
 *  API to check, so those claim instantly on open+return and claim-once
 *  here — no wait time, not a fake API verification. Every task pays
 *  TASK_REWARD_GRAM (0.001). */
async function ensureCeyoTasks(sb: Sb, table: string) {
  const seeded = [...CEYO_TASKS, ...crossAppTasks().map(({ title, url, chat_id, sort }) => ({ title, url, chat_id, sort }))];
  const { data } = await sb.from(table as any).select("url").in("url", seeded.map((t) => t.url));
  const have = new Set((data ?? []).map((r: any) => r.url));
  const missing = seeded.filter((t) => !have.has(t.url));
  if (missing.length) await sb.from(table as any).insert(missing.map((t) => ({ ...t, reward_energy: 5, active: true })));
}

export const zroTasks = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    await ensureCeyoTasks(sb, "hor_tasks");
    const [{ data: tasks }, { data: done }] = await Promise.all([
      sb.from("hor_tasks").select("id,title,url,chat_id").eq("active", true)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order("sort"),
      sb.from("hor_task_claims").select("task_id").eq("tg_id", tg),
    ]);
    const set = new Set((done ?? []).map((d) => d.task_id));
    return (tasks ?? []).map((t) => ({
      id: t.id, title: t.title, url: t.url,
      rewardGram: TASK_REWARD_GRAM, done: set.has(t.id),
    }));
  });

/** Completing a task credits a flat 0.001 GRAM (TASK_REWARD_GRAM), once:
 *  the hor_task_claims primary key (tg_id, task_id) makes a second claim
 *  fail before any credit. No wait time: the claim is instant once the
 *  join/FIGGO check passes (or the instant open+return fallback applies). */
export const zroClaimTask = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ taskId: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const { data: t } = await sb.from("hor_tasks").select("*").eq("id", data.taskId).eq("active", true).maybeSingle();
    if (!t || (t.expires_at && new Date(t.expires_at) <= new Date())) throw new Error("المهمة مش موجودة");
    if (t.url?.includes("t.me/micaxabot")) {
      // Real check: same Supabase project — user exists in FIGGO (nrg_users).
      const { publicAdmin } = await import("@/integrations/supabase/hor-admin.server");
      const { data: figgoUser } = await publicAdmin().from("nrg_users" as any).select("tg_id").eq("tg_id", row.tg_id).maybeSingle();
      if (!figgoUser) throw new Error("افتح تطبيق FIGGO الأول وبعدين اضغط تحقق");
    }
    if (t.chat_id) {
      const token = process.env["ZRO_BOT_TOKEN"];
      let verdict: ReturnType<typeof classifyChatMember>;
      try {
        const r = await fetch(`https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(t.chat_id)}&user_id=${row.tg_id}`);
        verdict = classifyChatMember(await r.json());
      } catch {
        verdict = "retry";
      }
      if (verdict === "not-joined") throw new Error("انضم الأول وبعدين اضغط تحقق");
      if (verdict === "retry") throw new Error("مقدرناش نتحقق من الانضمام دلوقتي، جرب كمان شوية");
      if (verdict === "unverifiable") {
        // The Bo bot is not admin/member in that chat, so getChatMember
        // cannot check the join. Cross-promo joins fall back to the same
        // instant open+return as non-verifiable tasks instead of blocking
        // forever; Bo's own community / user-listed tasks stay strict.
        if (!isCrossPromoJoinChat(t.chat_id))
          throw new Error("مقدرناش نتحقق من الانضمام دلوقتي، جرب كمان شوية");
      }
    }
    if (t.owner_tg && Number(t.owner_tg) === Number(row.tg_id)) throw new Error("متقدرش تاخد مكافأة مهمتك انت");
    // Task-reward pace: at most 20 claims/24h/account, and a user-listed
    // task (1 GRAM listing fee) pays at most 500 claims total (0.5 GRAM
    // liability) instead of unlimited claims against the payout pool.
    const [{ count: claimsDay }, { count: taskClaims }] = await Promise.all([
      sb.from("hor_task_claims").select("task_id", { count: "exact", head: true })
        .eq("tg_id", row.tg_id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString()),
      t.owner_tg
        ? sb.from("hor_task_claims").select("task_id", { count: "exact", head: true }).eq("task_id", t.id)
        : Promise.resolve({ count: 0 }),
    ]);
    if ((claimsDay ?? 0) >= 20) throw new Error("وصلت لحد مكافآت المهام النهاردة");
    if (t.owner_tg && (taskClaims ?? 0) >= 500) throw new Error("المهمة دي خلصت مكافآتها");
    const c = await sb.from("hor_task_claims").insert({ tg_id: row.tg_id, task_id: t.id });
    if (c.error) throw new Error("خدت المكافأة قبل كده");
    if (!(await creditGram(sb, row.tg_id, TASK_REWARD_GRAM))) throw new Error("حاول تاني");
    const { data: fresh } = await sb.from("hor_users").select("*").eq("tg_id", row.tg_id).maybeSingle();
    return dto({ ...(fresh ?? row), _serverEndsAt: row._serverEndsAt ?? null });
  });

/** Offer progress: verified referrals in window minus counts already claimed
 *  (claim rows in hor_payments kind 'O', ref = count reset by that claim). */
async function offerClaimedBefore(sb: Sb, tg: number): Promise<number> {
  const { data: claims } = await sb.from("hor_payments").select("ref")
    .eq("tg_id", tg).eq("kind", "O").gte("created_at", OFFER_START);
  return (claims ?? []).reduce((a: number, c: any) => a + (Number(c.ref) || 0), 0);
}
async function offerProgress(sb: Sb, tg: number): Promise<number> {
  const { count } = await sb.from("hor_users").select("tg_id", { count: "exact", head: true })
    .eq("ref_by", tg).gte("verified_at" as any, OFFER_START).lt("verified_at" as any, OFFER_END);
  const { data: claims } = await sb.from("hor_payments").select("ref")
    .eq("tg_id", tg).eq("kind", "O").gte("created_at", OFFER_START);
  const claimed = (claims ?? []).reduce((a: number, c: any) => a + (Number(c.ref) || 0), 0);
  return Math.max(0, (count ?? 0) - claimed);
}

/** Claim ONE offer tier (no stacking): credits that tier only and resets
 *  the offer referral count to 0. Waiting instead keeps counting up. */
export const zroClaimOffer = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row, tg } = await loadUser(data.initData);
    if (!offerActive()) throw new Error("العرض خلص");
    const progress = await offerProgress(sb, tg);
    const tier = offerClaimTier(progress);
    if (!tier) throw new Error("لسه موصلتش لأول مستوى (10 إحالات موثقة)");
    // Deterministic memo (was Date.now()): parallel claims at the same
    // progress collide on the payment PK instead of double-crediting.
    const claimedBefore = await offerClaimedBefore(sb, tg);
    const ins = await sb.from("hor_payments").insert({
      memo: `OFFER-CLAIM-${tg}-${claimedBefore}-${progress}`, tg_id: tg, kind: "O",
      ref: String(progress), amount: -tier.gram,
    });
    if (ins.error) throw new Error("حاول تاني");
    if (!(await creditGram(sb, tg, tier.gram))) throw new Error("حاول تاني");
    const { data: fresh } = await sb.from("hor_users").select("*").eq("tg_id", tg).maybeSingle();
    return { me: dto({ ...(fresh ?? row), _serverEndsAt: row._serverEndsAt ?? null }), claimed: tier.gram, at: tier.at };
  });

export const zroInvites = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    const { count } = await sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("ref_by", tg);
    return { count: count ?? 0, tg, offerVerified: await offerProgress(sb, tg), offerEndsAt: OFFER_END, offerActive: offerActive() };
  });

/** Receiving wallet for activation/server/task-listing payments. */
const PAY_TO = getAppConfig().payTo;

/** True when the receiving wallet got at least `minTon` with comment `memo` (checked on the TON blockchain). */
async function paidOnChain(memo: string, minTon: number) {
  try {
    const { chainPaidWithMemo } = await import("./ton-chain");
    const { Address } = await import("@ton/core");
    return await chainPaidWithMemo(PAY_TO, memo, Math.round(minTon * 1e9), Address.parse(PAY_TO).toRawString());
  } catch {
    throw new Error("مقدرناش نتحقق من الدفع دلوقتي، جرب كمان شوية");
  }
}

/** Price in GRAM for each thing bought straight from the player's wallet.
 *  V = activation, S = mining server, T = task listing, C = contest
 *  entry, P = Miner Pass (cosmetic/storage only). Nothing else. */
function payPrice(kind: string, ref: string): number {
  if (kind === "V") {
    const fee = verificationFeeTon();
    if (!(fee > 0)) throw new Error("التوثيق اتشال، التعدين مفتوح للكل");
    return fee;
  }
  if (kind === "W") {
    const fee = appWithdrawalFeeGram();
    if (!(fee > 0)) throw new Error("رسوم السحب مش موجودة في التطبيق ده");
    return fee;
  }
  if (kind === "P") {
    if (ref !== MINER_PASS_REF) throw new Error("دفع غير معروف");
    return MINER_PASS_PRICE_GRAM;
  }
  if (kind === "T") return TASK_LISTING_GRAM;
  if (kind === "C") {
    if (ref !== PAID_CONTEST_REF) throw new Error("دفع غير معروف");
    if (Date.now() < Date.parse(PAID_CONTEST_START)) throw new Error("المسابقة لسه مبدأتش");
    // 1h confirm grace after close for transfers sent inside the window.
    if (Date.now() >= Date.parse(PAID_CONTEST_END) + 3_600_000) throw new Error("المسابقة خلصت");
    return PAID_CONTEST_ENTRY_GRAM;
  }
  if (kind === "S") {
    if (ref === "mega" && !megaActive()) throw new Error("عرض سيرفر ميجا خلص");
    if (isTimedServer(ref) && !boostActive()) throw new Error("عرض بوست وتيربو خلص");
    const price = brandedServerPrice(ref); if (price) return price;
  }
  throw new Error("دفع غير معروف");
}

/** After paying 1 GRAM (memo kind T) the player names their task; it shows for 24 hours. */
export const zroAddTask = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => v<{ memo: string; title: string; url: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const title = String(data.title ?? "").trim().slice(0, 60);
    const url = String(data.url ?? "").trim();
    if (title.length < 2) throw new Error("اكتب اسم المهمة");
    if (!/^https:\/\/\S+$/.test(url) || url.length > 300) throw new Error("الرابط لازم يبدأ بـ https://");
    const { data: p } = await sb.from("hor_payments").select("tg_id,kind").eq("memo", data.memo).maybeSingle();
    if (!p || p.kind !== "T" || Number(p.tg_id) !== Number(row.tg_id)) throw new Error("ادفع الأول");
    const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{4,})\/?$/.exec(url);
    const ins = await sb.from("hor_tasks").insert({
      title, url, reward_energy: 5, sort: 100, active: true, chat_id: m ? `@${m[1]}` : null,
      owner_tg: row.tg_id, pay_memo: data.memo, expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    });
    if (ins.error) throw new Error("المهمة دي اتضافت قبل كده");
    return { ok: true };
  });

/** App owners (full admin panel + payment alerts), by tg_id ONLY.
 *  Telegram usernames are transferable: if the owner ever releases one, a
 *  stranger registering it must not inherit owner rights or approve
 *  buttons. OWNER_USERNAMES is kept only as a display/legacy export and
 *  must never gate anything. */
export const OWNER_TG_IDS = [6657246146];
export const OWNER_USERNAMES = ["eigiza", "torker", "torekr"];

/** Owner decision on a held (>0.05 GRAM) withdrawal, from the Telegram
 *  approve/reject buttons. Approve: verdict -> approve, then the send
 *  runs (owner override; if it can't send now it stays pending-approved
 *  for retry). Reject: claim pending->rejected once and
 *  refund amount + fee to the user's balance. Idempotent: a row no
 *  longer pending+owner_hold is reported as already decided. */
/** Fee recorded on a withdrawal row: fee_gram column, else the
 *  pre-SQL risk_reasons marker, else 0 (rows created before the fee
 *  rule are never charged retroactively). */
export function withdrawalFeeOf(w: Row): number {
  if (w.fee_gram != null && Number(w.fee_gram) > 0) return Math.max(0, round(Number(w.fee_gram) || 0));
  const m = /withdrawal_fee(?:_wallet)?:([0-9.]+)/.exec(String(w.risk_reasons ?? ""));
  return m ? Math.max(0, round(Number(m[1]) || 0)) : 0;
}
export function withdrawalFeeSourceOf(w: Row): string {
  if (w.fee_source) return String(w.fee_source);
  return /withdrawal_fee_wallet:/.test(String(w.risk_reasons ?? "")) ? "wallet" : "balance";
}

export async function decideWithdrawal(id: string, approve: boolean): Promise<{ ok: boolean; status: string; amount?: number }> {
  const sb = await db();
  const { data: w } = await (sb.from("hor_withdrawals") as any).select("*").eq("id", id).maybeSingle();
  if (!w) return { ok: false, status: "not found" };
  if (w.status !== "pending" || !["owner_hold", "frozen_review", "server_hold"].includes(w.review_verdict))
    return { ok: false, status: `already ${w.status}`, amount: Number(w.amount) };
  if (approve) {
    if (!withdrawalFeePaid(w)) return { ok: false, status: "held: user must pay 5 GRAM fee from own wallet first", amount: Number(w.amount) };
    if (!(await hasWithdrawalServer(sb, Number(w.tg_id))))
      return { ok: false, status: WITHDRAWAL_SERVER_HOLD_REASON, amount: Number(w.amount) };
    const { data: claimed } = await (sb.from("hor_withdrawals") as any)
      .update({ review_verdict: "approve", payout_error: null })
      .eq("id", id).eq("status", "pending").eq("review_verdict", w.review_verdict).select("id");
    if (!claimed?.length) return { ok: false, status: "already decided", amount: Number(w.amount) };
    const r = await tryAutoPayout(sb, w, { ownerOverride: true });
    return { ok: true, status: r.paid ? "paid" : "approved — pending send", amount: Number(w.amount) };
  }
  const { data: claimed } = await (sb.from("hor_withdrawals") as any)
    .update({ status: "rejected", payout_error: "rejected by owner, refunded" })
    .eq("id", id).eq("status", "pending").eq("review_verdict", w.review_verdict).select("id");
  if (!claimed?.length) return { ok: false, status: "already decided", amount: Number(w.amount) };
  const refunded = await creditGram(sb, Number(w.tg_id), withdrawalRefundGram(Number(w.amount), withdrawalFeeOf(w), withdrawalFeeSourceOf(w)));
  return { ok: refunded, status: refunded ? "rejected & refunded" : "rejected, REFUND FAILED - credit manually", amount: Number(w.amount) };
}

async function notifyOwners(html: string, replyMarkup?: unknown) {
  try {
    const token = process.env["ZRO_BOT_TOKEN"];
    // tg_id only: approve buttons must never go to whoever currently
    // holds a formerly-owner username.
    const ids = OWNER_TG_IDS;
    await Promise.all(ids.map((id) => fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: id, text: html, parse_mode: "HTML", ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
    })));
  } catch (e) { console.error("notify owners failed", e); }
}

/**
 * Called right after the wallet sends GRAM. Looks for the transfer on the TON chain
 * (comment = memo) and applies it once; returns { paid:false } until it lands.
 * Memo: GRAM-<kind>-<ref>-<tg>-<nonce>, kind V/S/T/C/P/W (C = paid contest
 * entry, P = Miner Pass).
 */
export const zroPayConfirm = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ memo: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const m = /^GRAM-([VSTCPW])-([a-z0-9]*)-(\d+)-([a-z0-9]{6,16})$/.exec(data.memo ?? "");
    if (!m || Number(m[3]) !== Number(row.tg_id)) throw new Error("دفع غير صالح");
    const [, kind, ref] = m as unknown as [string, string, string];
    const seen = await sb.from("hor_payments").select("memo,amount").eq("memo", data.memo).maybeSingle();
    // Entry offer: first Miner Pass payment ever pays 0.175 GRAM (90% off
    // the real 1.75 renewal price) inside the window; the server decides
    // from payment history, never from a client-sent price. A replayed
    // memo keeps its originally recorded amount.
    let amount = payPrice(kind, ref);
    if (kind === "P") {
      if (seen.data) amount = Number(seen.data.amount);
      else {
        const { data: prior } = await sb.from("hor_payments").select("memo")
          .eq("tg_id", row.tg_id).eq("kind", "P").limit(1).maybeSingle();
        amount = minerPassPriceGram(!!prior);
      }
    }
    let firstTime = !seen.data;
    if (firstTime) {
      if (!(await paidOnChain(data.memo, amount))) return { paid: false, me: dto(row) };
      // The memo is the primary key, so one transfer can only ever count once.
      const ins = await sb.from("hor_payments").insert({ memo: data.memo, tg_id: row.tg_id, kind, ref, amount });
      if (ins.error) firstTime = false; // parallel confirm won; fall through to idempotent apply
    }
    if (firstTime || kind === "P") {
      await recordProfit(sb, kind === "V" ? "activation" : kind === "S" ? "server" : kind === "C" ? "contest-entry" : kind === "P" ? "miner-pass" : kind === "W" ? "withdrawal-fee" : "task-listing", amount, Number(row.tg_id), data.memo);
    }
    if (firstTime) {
      const LABEL: Record<string,string> = { V:"Verification", S:"Server", T:"Task listing", C:"Contest entry", P:"Miner Pass", W:"Withdrawal fee" };
      await notifyOwners(`💎 <b>Bo payment</b>\n${LABEL[kind] ?? kind}${ref ? ` ${ref}` : ""} · <b>${amount} GRAM (TON)</b>\n👤 ${row.username ? "@" + row.username : row.tg_id}`);
    }
    // Apply effects idempotently even on a seen memo: a crash/race after
    // the payment insert used to leave the user paid-but-not-granted
    // forever. Server re-apply only when this memo is still the latest
    // server payment, so replaying an old cheap-server memo can never
    // downgrade a newer server.
    let patch: Record<string, unknown> = {};
    if (kind === "V" && !row.verified) {
      patch = { verified: true, verified_at: new Date().toISOString(), mining_from: new Date().toISOString() };
      // Invite reward only on real activation (fake signups earn nothing),
      // once per invitee via a deterministic marker row.
      if (row.ref_by && Number(row.ref_by) !== Number(row.tg_id)) {
        const marker = await sb.from("hor_payments").insert({
          memo: `INVITE-REWARD-${row.tg_id}`, tg_id: row.ref_by, kind: "I", ref: String(row.tg_id), amount: -INVITE_REWARD_GRAM,
        });
        if (!marker.error) await creditGram(sb, Number(row.ref_by), INVITE_REWARD_GRAM);
      }
    }
    if (kind === "S" && (firstTime || row.mining_server !== ref)) {
      if (!firstTime) {
        const { data: latest } = await sb.from("hor_payments").select("memo")
          .eq("tg_id", row.tg_id).eq("kind", "S").order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (latest?.memo !== data.memo) return { paid: true, me: dto(row) };
      }
      // Buying a server first claims whatever the old one mined.
      const oldTier = serverTier(row.mining_server);
      const mined = row.mining_from ? minedGram(oldTier, new Date(row.mining_from).getTime(), Date.now(), row._serverEndsAt ?? null, effectiveStorageHours(oldTier, minerPassActive(row._minerPassUntil))) : 0;
      patch = { mining_server: ref, mining_from: new Date().toISOString(), gram: round(Number(row.gram) + mined) };
    }
    if (kind === "P") {
      // Atomic, idempotent grant (bo-miner-pass.sql): the memo is the grant
      // PK, so replaying this confirm can never extend twice, and buying
      // again with a new payment extends from the current expiry. If the
      // SQL is not applied yet this throws and the client's confirm polling
      // (or a later replay of the same memo) retries — never a silent
      // paid-but-not-granted pass.
      const grant = await (sb as any).rpc("hor_grant_miner_pass", { _memo: data.memo, _tg: Number(row.tg_id), _days: MINER_PASS_DAYS });
      if (grant.error) throw new Error("الدفع وصل، وهنفعّل Miner Pass — جرب تاني كمان شوية");
      row._minerPassUntil = grant.data ?? row._minerPassUntil;
    }
    const saved = Object.keys(patch).length ? await save(sb, row, patch as Row) : row;
    saved._minerPassUntil = row._minerPassUntil ?? null;
    if (kind === "S") saved._serverEndsAt = isTimedServer(ref) ? timedServerEndsAt(Date.now()) : null;
    return { paid: true, me: dto(saved) };
  });

/** Both open contests with leaderboards and my score/rank. Prize is shown to
 *  users only as "up to 10,000 GRAM" — no profit-derived estimate leaves here. */
export const zroContests = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    await contestsTick(sb).catch((e) => console.error("contests tick", e));
    const { data: open } = await tbl(sb, "hor_contests").select("*").eq("status", "open").order("kind");
    const out = [];
    for (const c of open ?? []) {
      const board = await contestScores(sb, c.kind as ContestKind, c.starts_at, c.ends_at);
      const ids = board.slice(0, 10).map((b) => b.tg);
      const { data: users } = ids.length
        ? await sb.from("hor_users").select("tg_id,username,first_name,photo_url").in("tg_id", ids) : { data: [] };
      const name = new Map((users ?? []).map((u: Row) => [Number(u.tg_id), u.first_name || (u.username ? `@${u.username}` : "لاعب")]));
      const photo = new Map((users ?? []).map((u: Row) => [Number(u.tg_id), (u.photo_url as string | null) ?? null]));
      const myIdx = board.findIndex((b) => b.tg === tg);
      out.push({
        kind: c.kind as ContestKind, startsAt: c.starts_at as string, endsAt: c.ends_at as string,
        board: board.slice(0, 10).map((b, i) => ({ rank: i + 1, name: name.get(b.tg) ?? "لاعب", photo: photo.get(b.tg) ?? null, score: b.score, me: b.tg === tg })),
        myScore: myIdx >= 0 ? board[myIdx]!.score : 0, myRank: myIdx >= 0 ? myIdx + 1 : null,
      });
    }
    return out;
  });

/** My referral tickets: earned = distinct invitees (ref_by = me) with a
 *  paid kind-C entry; redeemed = my kind-F ticket entries (max 1 useful,
 *  one entry per user). Computed from payments — no extra table. */
async function contestTickets(sb: Sb, tg: number) {
  const { data: invitees } = await sb.from("hor_users").select("tg_id").eq("ref_by", tg);
  const ids = (invitees ?? []).map((u: Row) => Number(u.tg_id)).filter(Boolean);
  const { data: paid } = ids.length
    ? await sb.from("hor_payments").select("tg_id").eq("kind", "C").eq("ref", PAID_CONTEST_REF).in("tg_id", ids)
    : { data: [] };
  const earned = contestTicketsEarned((paid ?? []).map((p: Row) => p.tg_id), tg);
  const { count: redeemed } = await sb.from("hor_payments")
    .select("memo", { count: "exact", head: true }).eq("kind", "F").eq("ref", PAID_CONTEST_REF).eq("tg_id", tg);
  return { earned, redeemed: redeemed ?? 0, available: contestTicketsAvailable(earned, redeemed ?? 0) };
}

/** Redeem 1 referral ticket for free contest entry. Idempotent: deterministic
 *  memo is the payment PK, and an existing C/F entry blocks a second entry. */
export const zroUseContestTicket = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    if (!paidContestActive()) throw new Error("Contest is not open");
    const { data: existing } = await sb.from("hor_payments").select("memo")
      .in("kind", ["C", "F"]).eq("ref", PAID_CONTEST_REF).eq("tg_id", tg).limit(1);
    if (existing?.length) return { ok: true, alreadyEntered: true };
    const t = await contestTickets(sb, tg);
    if (t.available < 1) throw new Error("No free ticket yet — invite a friend who joins the contest");
    const ins = await sb.from("hor_payments").insert({
      memo: `PAID1000-TICKET-ENTRY-${tg}`, tg_id: tg, kind: "F", ref: PAID_CONTEST_REF, amount: 0,
    });
    if (ins.error) return { ok: true, alreadyEntered: true };
    return { ok: true, alreadyEntered: false };
  });

/** Paid contest card data: entrants count from verified entry payments,
 *  anonymous leaderboard ranks only (participant names, photos, scores and
 *  per-rank prize amounts are hidden — Hamza 2026-12-17), plus my own
 *  entry/rank. Names/photos are not even read from the DB here. */
export const zroPaidContest = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    await paidContestTick(sb).catch((e) => console.error("paid contest tick", e));
    const { entrants, board } = await paidContestBoard(sb);
    const myIdx = board.findIndex((b) => b.tg === tg);
    const tickets = await contestTickets(sb, tg);
    return {
      entryGram: PAID_CONTEST_ENTRY_GRAM, entrants,
      tickets: tickets.available, ticketsEarned: tickets.earned,
      startsAt: PAID_CONTEST_START, endsAt: PAID_CONTEST_END, active: paidContestActive(),
      entered: myIdx >= 0,
      myRank: myIdx >= 0 ? myIdx + 1 : null,
      board: anonymousPaidContestBoard(board, tg),
    };
  });

/** Referral contest (Hamza 2026-12-19): 2-day window from activation,
 *  top referrer by verified + active referrals wins 100 GRAM (ties split
 *  equally). Clean leaderboard data only; available=false before the
 *  contest is activated (SQL + announcement tick) so the UI hides it.
 *  Prize payout is owner-funded and owner-approved, never automatic —
 *  see referral-contest.server.ts. */
export const zroReferralContest = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { tg } = await loadUser(data.initData);
    const { referralContestState } = await import("./referral-contest.server");
    return referralContestState(tg);
  });

/** Factory-only mini-game reward: small GRAM bonus, once per game per UTC day. */
export const zroGameComplete = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => v<{ game: string; score: number }>(i))
  .handler(async ({ data }) => {
    if (!getAppConfig().gamesEnabled) throw new Error("الألعاب مش متاحة في التطبيق ده");
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const game = String(data.game ?? "");
    if (!isGameId(game)) throw new Error("لعبة غير معروفة");
    if (!gameScorePasses(game, Number(data.score))) throw new Error("النتيجة مش كفاية للمكافأة");
    const memo = gameRewardMemo(Number(row.tg_id), game);
    const marker = await sb.from("hor_profit_ledger").insert({
      source: "factory_game", amount_gram: 0, tg_id: row.tg_id, memo,
    });
    if (marker.error) {
      if (/duplicate|unique/i.test(marker.error.message)) throw new Error("اخدت مكافأة اللعبة دي النهاردة");
      throw new Error(marker.error.message);
    }
    const saved = await save(sb, row, { gram: round(Number(row.gram) + GAME_REWARD_GRAM) } as Row);
    return { me: dto(saved), reward: GAME_REWARD_GRAM };
  });
