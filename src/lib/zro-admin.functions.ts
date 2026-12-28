// Admin panel (/101). Owners (by verified Telegram username) see everything;
// task admins (hor_admins rows) can only list, add, edit and delete tasks.
import { createServerFn } from "@tanstack/react-start";
import { withdrawalProofTestText } from "./withdrawal-proof";
import { withdrawalRefundGram } from "./hor-economy";
import {
  OWNER_TG_IDS,
  PREVIEW_PLAYER_ID,
  creditGram,
  db,
  hasWithdrawalServer,
  loadPool,
  recordProfit,
  recoverStuckPayout,
  tryAutoPayout,
  verifyUser,
} from "./zro.functions";
import { APP_VERSION } from "./zro-brand";
import { profitSummary } from "./admin-profit";
import { liabilitiesState } from "./hor-economy";

type Input = { initData: string };
type Role = "owner" | "tasks" | null;

async function whoAmI(initData: string): Promise<{ role: Role; tg: number }> {
  const { user } = await verifyUser(initData);
  // tg_id ONLY: usernames are transferable and must never confer owner.
  if (OWNER_TG_IDS.includes(user.id)) return { role: "owner", tg: user.id };
  // Browser preview only: the test player sees the full panel so it can be checked outside Telegram.
  if (!initData && user.id === PREVIEW_PLAYER_ID && process.env["NODE_ENV"] !== "production")
    return { role: "owner", tg: user.id };
  const sb = await db();
  const { data } = await sb.from("hor_admins").select("role").eq("tg_id", user.id).maybeSingle();
  return { role: data ? "tasks" : null, tg: user.id };
}
async function need(initData: string, min: "owner" | "tasks") {
  const me = await whoAmI(initData);
  if (!me.role || (min === "owner" && me.role !== "owner")) throw new Error("مش مسموح");
  return me;
}

export const adminMe = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => ({
    role: (await whoAmI(data.initData)).role,
    version: APP_VERSION,
  }));

export const adminStats = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const sb = await db();
    const day = new Date(Date.now() - 86_400_000).toISOString();
    const c = (q: any) => q.then((r: any) => r.count ?? 0);
    const [users, users24, verified, withdrawals, pays] = await Promise.all([
      c(sb.from("hor_users").select("tg_id", { count: "exact", head: true })),
      c(
        sb.from("hor_users").select("tg_id", { count: "exact", head: true }).gte("created_at", day),
      ),
      c(sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("verified", true)),
      c(sb.from("hor_withdrawals").select("id", { count: "exact", head: true })),
      sb
        .from("hor_payments")
        .select("memo,tg_id,kind,ref,amount,created_at")
        .order("created_at", { ascending: false })
        .limit(10000),
    ]);
    const list = pays.data ?? [];
    const gram = list.reduce((a: number, p: any) => a + Number(p.amount), 0);
    const gram24 = list
      .filter((p: any) => p.created_at >= day)
      .reduce((a: number, p: any) => a + Number(p.amount), 0);
    const { data: admins } = await sb.from("hor_admins").select("tg_id,username");
    const [outs, ledger, adsAll, ads24] = await Promise.all([
      sb.from("hor_withdrawals").select("amount,status").limit(10000),
      (sb as any).from("hor_profit_ledger").select("source,amount_gram").limit(10000),
      (sb as any)
        .from("hor_ad_views")
        .select("id", { count: "exact", head: true })
        .eq("clicked", true),
      (sb as any)
        .from("hor_ad_views")
        .select("id", { count: "exact", head: true })
        .eq("clicked", true)
        .gte("created_at", day),
    ]);
    const profit = profitSummary(
      list,
      outs.data ?? [],
      ledger.data ?? [],
      adsAll.count ?? 0,
      ads24.count ?? 0,
      day,
    );
    return {
      users,
      users24,
      verified,
      withdrawals,
      payments: list.length,
      gram,
      gram24,
      recent: list.slice(0, 20),
      admins: admins ?? [],
      profit,
    };
  });

export const adminTasks = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "tasks");
    const sb = await db();
    const { data: rows } = await sb
      .from("hor_tasks")
      .select("id,title,url,chat_id,active,expires_at")
      .order("sort");
    return rows ?? [];
  });

type TaskIn = { id?: string; title: string; url: string; chat_id?: string | null; active: boolean };
export const adminSaveTask = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { task: TaskIn }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "tasks");
    const t = data.task;
    const title = String(t.title ?? "")
      .trim()
      .slice(0, 80);
    const url = String(t.url ?? "").trim();
    if (title.length < 2 || !/^https:\/\/\S+$/.test(url)) throw new Error("اكتب اسم ورابط صح");
    // Task reward is a flat TASK_REWARD_GRAM for every task; reward_energy is legacy.
    const chatId = t.chat_id?.trim() || null;
    if (chatId && !/^@[A-Za-z0-9_]{4,}$/.test(chatId))
      throw new Error("chat_id لازم يكون @username");
    const row = { title, url, chat_id: chatId, active: !!t.active };
    const sb = await db();
    if (!t.id && row.active) {
      // task admins can't flood paid tasks
      const { count } = await sb
        .from("hor_tasks")
        .select("id", { count: "exact", head: true })
        .eq("active", true);
      if ((count ?? 0) >= 50) throw new Error("وصلنا لحد المهام النشطة");
    }
    const r = t.id
      ? await sb.from("hor_tasks").update(row).eq("id", t.id)
      : await sb.from("hor_tasks").insert({ ...row, sort: 50 });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const adminDeleteTask = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { id: string }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "tasks");
    const sb = await db();
    // Soft-delete only: deleting claims let the same task be re-created and
    // re-claimed for another reward, repeatedly.
    const r = await sb.from("hor_tasks").update({ active: false }).eq("id", data.id);
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

/** Owners add/remove task admins by Telegram username (the person must have opened the app once). */
export const adminSetTaskAdmin = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { username: string; remove?: boolean }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const name = String(data.username ?? "")
      .replace(/^@/, "")
      .trim();
    const sb = await db();
    const { data: u } = await sb
      .from("hor_users")
      .select("tg_id,username")
      .ilike("username", name)
      .maybeSingle();
    if (!u) throw new Error("المستخدم ده لازم يفتح التطبيق الأول");
    const r = data.remove
      ? await sb.from("hor_admins").delete().eq("tg_id", u.tg_id)
      : await sb.from("hor_admins").upsert({ tg_id: u.tg_id, username: u.username, role: "tasks" });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

/** Payout pool + pending withdrawal queue (owners approve/reject real payouts). */
export const adminPool = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const sb = await db();
    const pool = await loadPool(sb);
    let { data: pending, error } = await (sb.from("hor_withdrawals") as any)
      .select(
        "id,tg_id,coin,amount,fee_gram,address,created_at,risk_score,risk_reasons,review_verdict,payout_error",
      )
      .in("status", ["pending", "processing"])
      .order("created_at");
    if (error) {
      // payout_error column not migrated yet
      ({ data: pending } = await (sb.from("hor_withdrawals") as any)
        .select("id,tg_id,coin,amount,address,created_at,risk_score,risk_reasons,review_verdict")
        .in("status", ["pending", "processing"])
        .order("created_at"));
    }
    const [{ data: balances }, { data: outs }] = await Promise.all([
      sb.from("hor_users").select("gram"),
      sb
        .from("hor_withdrawals")
        .select("amount")
        .in("status", ["pending", "processing"])
        .eq("coin", "gram"),
    ]);
    const liabilities = liabilitiesState(
      (balances ?? []).reduce((a: number, r: any) => a + Number(r.gram), 0),
      (outs ?? []).reduce((a: number, r: any) => a + Number(r.amount), 0),
      pool.poolTotal,
      pool.paidOut,
    );
    const { frostBroadcastSentCount } = await import("./frost-broadcast.server");
    const frostBroadcastSent = await frostBroadcastSentCount().catch(() => null);
    const { withdrawalsInviteUrl } = await import("./withdrawal-channel.server");
    return {
      pool,
      pending: pending ?? [],
      liabilities,
      frostBroadcastSent,
      withdrawalsChannel:
        process.env["WITHDRAWALS_CHANNEL_URL"] ||
        process.env["WITHDRAWALS_CHANNEL_ID"] ||
        withdrawalsInviteUrl(),
    };
  });

/** Owners log ad-network revenue (or any off-chain profit) into the ledger. */
export const adminAddProfit = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { amount: number; source?: string }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000)
      throw new Error("مبلغ غير صالح");
    const sb = await db();
    await recordProfit(sb, (data.source ?? "ads").slice(0, 40) || "ads", amount, null);
    return { ok: true, pool: await loadPool(sb) };
  });

/** Approve (paid) or reject (refunds the balance) a pending payout. */
export const adminPayoutDecision = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { id: string; paid: boolean }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const sb = await db();
    const { data: w } = await sb
      .from("hor_withdrawals")
      .select("*")
      .eq("id", data.id)
      .eq("status", "pending")
      .maybeSingle();
    if (!w) throw new Error("الطلب ده اتعالج قبل كده");
    if (
      data.paid &&
      !(
        (w as any).fee_source === "wallet" &&
        ((w as any).fee_memo ||
          /withdrawal_fee_wallet:/.test(String((w as any).risk_reasons ?? "")))
      )
    )
      throw new Error("The user must pay the 5 GRAM fee from their wallet first");
    // Server gate (Hamza 2026-12-20): even owner approval cannot accept
    // a withdrawal before the user bought a 5 GRAM server.
    if (data.paid && !(await hasWithdrawalServer(sb, Number(w.tg_id))))
      throw new Error("The user must buy a 5 GRAM server before withdrawal acceptance");
    const { data: claimed } = await sb
      .from("hor_withdrawals")
      .update({ status: data.paid ? "paid" : "rejected" })
      .eq("id", data.id)
      .eq("status", "pending")
      .select("id");
    if (!claimed?.length) throw new Error("الطلب ده اتعالج قبل كده");
    if (
      !data.paid &&
      !(await creditGram(
        sb,
        Number(w.tg_id),
        withdrawalRefundGram(
          Number(w.amount),
          Number(
            (w as any).fee_gram ??
              /withdrawal_fee(?:_wallet)?:([0-9.]+)/.exec(
                String((w as any).risk_reasons ?? ""),
              )?.[1] ??
              0,
          ),
          (w as any).fee_source ??
            (/withdrawal_fee_wallet:/.test(String((w as any).risk_reasons ?? ""))
              ? "wallet"
              : "balance"),
        ),
      ))
    )
      throw new Error("اترفض بس الرصيد مرجعش — رجّعه يدوي");
    return { ok: true };
  });

/** Owner retry: re-attempt the on-chain send for one pending payout
    (explicit owner override at any amount; <=0.05 rows never needed a
    hold in the first place). Failure lands in payout_error. */
export const adminRetryPayout = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { id: string }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const sb = await db();
    const { data: w } = await (sb.from("hor_withdrawals") as any)
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!w || (w.status !== "pending" && w.status !== "processing"))
      throw new Error("الطلب ده اتعالج قبل كده");
    if (w.status === "processing" && !(await recoverStuckPayout(sb, w)))
      throw new Error("الإرسال شغال دلوقتي، استنى شوية");
    // Explicit owner override: sends even a >0.05 review row.
    const r = await tryAutoPayout(sb, w, { ownerOverride: true });
    if (r.skipped) throw new Error(r.skipped);
    return { paid: r.paid };
  });

/** Owner test post to the withdrawals proof channel (@bogramio;
    bot must be a channel admin). Surfaces Telegram's exact refusal. */
export const adminTestChannelPost = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const { postToWithdrawalsChannel, withdrawalsChannelHealth } =
      await import("./withdrawal-channel.server");
    const health = await withdrawalsChannelHealth();
    const r = await postToWithdrawalsChannel(withdrawalProofTestText());
    if (!r.ok)
      throw new Error(`Telegram refused to post: ${r.error} (health: ${JSON.stringify(health)})`);
    return { ok: true, messageId: r.messageId ?? null, health };
  });

/** Owner one-tap profit post to the community channel from /101 (no key). */
export const adminProfitPost = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const { postProfitCommunity } = await import("./profit-post.server");
    const r = await postProfitCommunity();
    if (!r.ok) throw new Error(`Telegram refused to post: ${r.error ?? "unknown"}`);
    return { ok: true, channel: r.channel, messageId: r.messageId };
  });

/** Owner one-tap Frost video broadcast from /101 (no key), one chunk per
 *  call; the panel walks nextOffset until done. Per-user dedupe markers
 *  (see frost-broadcast.server.ts) make re-pressing safe: nobody gets it
 *  twice, a re-run only reaches users who joined Bo after the first run. */
export const adminFrostBroadcast = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { offset?: number }) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const { sendFrostBroadcastChunk } = await import("./frost-broadcast.server");
    const offset = Math.max(0, Math.floor(Number(data.offset) || 0));
    return sendFrostBroadcastChunk(offset, 150);
  });

/** Referral contest owner state for /101: window, leaderboard, winners
 *  and the owner-funded liability flag. */
export const adminReferralContest = createServerFn({ method: "POST" })
  .inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    await need(data.initData, "owner");
    const { referralContestAdminState } = await import("./referral-contest.server");
    return referralContestAdminState();
  });

/** Owner approval for the referral-contest prize payout. This is the
 *  only path that sends prize money: the server first verifies the
 *  payout wallet holds enough owner-funded GRAM for every payable
 *  winner plus fees, and sends nothing when it does not. */
export const adminReferralContestApprove = createServerFn({ method: "POST" })
  .inputValidator((i: Input & { contestId: string }) => i)
  .handler(async ({ data }) => {
    const me = await need(data.initData, "owner");
    const { approveReferralContestPayout } = await import("./referral-contest.server");
    return approveReferralContestPayout(String(data.contestId), me.tg);
  });
