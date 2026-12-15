// Every ZRO balance change happens here, on the server, against the zro_* tables.
// The caller is identified by Telegram's signed initData, checked with the bot token.
import { createServerFn } from "@tanstack/react-start";
import {
  applyRegen, applyRoll, addReward, canRoll, rollDie, round, MIN_WITHDRAW, SEASON_PASS_GRAM,
  VERIFY_FEE_GRAM, adsForPrice, type BoardState, type Reward,
} from "./zro-board";
import {
  AD_GAP_SECONDS, BUNDLES, DRAW_ENTRY_GRAM, SEASON_TIER_COUNT, WHEEL_PRIZES, XP_PER_TIER,
  bundleReward, pickPrize, prizeReward, tierReward, tierToReward,
} from "./zro-rewards";
import { PLAY_DAILY_MAX_MINUTES, paidMinutes, playReward } from "./zro-play";
import {
  CONTEST_DAYS, DAILY_CHEST_ADS, DAILY_CHEST_GRAM, SERVERS, contestPrize, contestShare,
  minedGram, poolState, serverTier, type PoolState,
} from "./hor-economy";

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
  if (sig !== hash) throw new Error("invalid telegram data");
  const authDate = Number(params.get("auth_date") ?? 0);
  if (Date.now() / 1000 - authDate > 7 * 86400) throw new Error("session expired");
  const user = JSON.parse(params.get("user") ?? "{}") as TgUser;
  const sp = params.get("start_param") ?? "";
  const ref = /^ref_?(\d+)$/.test(sp) ? Number(sp.replace(/\D/g, "")) : null;
  return { user, ref: ref && ref !== user.id ? ref : null };
}

export async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
    }).select("*").single();
    if (ins.error) throw new Error(ins.error.message);
    row = ins.data;
  }
  if (user.username && row.username !== user.username) {
    await sb.from("hor_users").update({ username: user.username }).eq("tg_id", user.id);
    row.username = user.username;
  }
  return { sb, row: row as Row, tg: user.id };
}

const toState = (r: Row): BoardState => applyRegen({
  position: r.position, energy: r.energy, zro: Number(r.zro), xp: r.xp, gram: Number(r.gram),
  spins: r.spins, regenFrom: new Date(r.regen_from).getTime(),
}, Date.now());

const fromState = (s: BoardState) => ({
  position: s.position, energy: s.energy, zro: s.zro, xp: s.xp, gram: s.gram, spins: s.spins,
  regen_from: new Date(s.regenFrom).toISOString(),
});

/** Writes only if nobody changed the row since we read it (stops double-spend from parallel taps). */
async function save(sb: Awaited<ReturnType<typeof db>>, r: Row, patch: Row) {
  const { data, error } = await sb.from("hor_users").update(patch as any).eq("tg_id", r.tg_id).eq("updated_at", r.updated_at).select("*");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("حاول تاني");
  return data[0] as Row;
}

function dto(r: Row) {
  const s = toState(r);
  const tier = serverTier(r.mining_server as string | null);
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...s, verified: r.verified as boolean, premium: r.premium as boolean, ads: r.ads_watched as number,
    wallet: (r.wallet_address as string | null) ?? null, tgId: Number(r.tg_id),
    server: tier.id,
    mined: r.verified && r.mining_from ? minedGram(tier, new Date(r.mining_from).getTime(), Date.now()) : 0,
    adsToday: r.ads_day === today ? (r.ads_today as number) : 0,
    chestClaimed: r.chest_day === today,
  };
}
export type ZroMe = ReturnType<typeof dto>;

const needVerified = (r: Row) => { if (!r.verified) throw new Error("وثّق محفظتك الأول"); };
const spendGram = (s: BoardState, amount: number) => {
  if (s.gram < amount) throw new Error("رصيد GRAM مش كفاية");
  return { ...s, gram: round(s.gram - amount) };
};

// --- Real-payout layer: profit ledger, 10% pool, biweekly contests (hor_*) ---
type Sb = Awaited<ReturnType<typeof db>>;
/** New hor_* tables are not in the generated Database type yet. */
const tbl = (sb: Sb, name: string) => (sb as any).from(name);

/** Every real GRAM the app earns is profit; 10% of it funds payouts. */
export async function recordProfit(sb: Sb, source: string, amount: number, tg: number | null, memo?: string) {
  if (!(amount > 0)) return;
  const { error } = await tbl(sb, "hor_profit_ledger").insert({ source, amount_gram: amount, tg_id: tg, memo: memo ?? null });
  if (error && !/duplicate|unique/i.test(error.message)) console.error("profit ledger", error.message);
}

export async function loadPool(sb: Sb): Promise<PoolState> {
  const [{ data: profit }, { data: outs }] = await Promise.all([
    tbl(sb, "hor_profit_ledger").select("amount_gram"),
    sb.from("hor_withdrawals").select("amount,status,coin"),
  ]);
  const total = (profit ?? []).reduce((a: number, r: Row) => a + Number(r.amount_gram), 0);
  const sum = (st: string) => (outs ?? []).filter((w: Row) => w.status === st && w.coin === "gram")
    .reduce((a: number, w: Row) => a + Number(w.amount), 0);
  return poolState(total, sum("paid"), sum("pending"));
}

export type ContestKind = "invites" | "ads";
/** Scores in a window: invites = invitees who PAID activation; ads = click-verified views. */
async function contestScores(sb: Sb, kind: ContestKind, starts: string, ends: string) {
  const rows = kind === "invites"
    ? (await sb.from("hor_users").select("ref_by").not("ref_by", "is", null).gte("verified_at" as any, starts).lt("verified_at" as any, ends)).data
    : (await tbl(sb, "hor_ad_views").select("tg_id").eq("clicked", true).gte("created_at", starts).lt("created_at", ends)).data;
  const score = new Map<number, number>();
  for (const r of rows ?? []) {
    const id = Number(kind === "invites" ? r.ref_by : r.tg_id);
    if (id) score.set(id, (score.get(id) ?? 0) + 1);
  }
  return [...score.entries()].map(([tg, n]) => ({ tg, score: n })).sort((a, b) => b.score - a.score);
}

async function periodProfit(sb: Sb, starts: string, ends: string) {
  const { data } = await tbl(sb, "hor_profit_ledger").select("amount_gram").gte("created_at", starts).lt("created_at", ends);
  return (data ?? []).reduce((a: number, r: Row) => a + Number(r.amount_gram), 0);
}

/**
 * Idempotent contest cycle: closes ended contests (prize = min(10,000, 10% of
 * period profit), top-10 split credited to GRAM balance) and opens the next
 * 14-day pair. Safe to call from the tick endpoint and lazily on page loads.
 */
export async function contestsTick(sb: Sb) {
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
          await tbl(sb, "hor_contest_winners").insert({ contest_id: cur.id, tg_id: w.tg, rank: i + 1, score: w.score, amount_gram: amount });
          const { data: u } = await sb.from("hor_users").select("gram").eq("tg_id", w.tg).maybeSingle();
          if (u) await sb.from("hor_users").update({ gram: round(Number(u.gram) + amount) }).eq("tg_id", w.tg);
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

export const zroRoll = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const s = toState(row);
    if (!canRoll(s)) throw new Error("الطاقة خلصت");
    const die = rollDie();
    const res = applyRoll(s, die, Date.now());
    const saved = await save(sb, row, fromState(res.state));
    return { me: dto(saved), die, from: s.position, landed: res.landed, kind: res.kind, reward: res.reward as Reward };
  });

export const zroSpin = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const s = toState(row);
    if (s.spins <= 0) throw new Error("مفيش لفات");
    const idx = pickPrize();
    const next = addReward({ ...s, spins: s.spins - 1 }, prizeReward(WHEEL_PRIZES[idx]!));
    return { me: dto(await save(sb, row, fromState(next))), index: idx };
  });

/** Marks when a game started; the reward is computed from server time when it ends. */
export const zroGameStart = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ game: string }>(i))
  .handler(async ({ data }) => {
    const game = String(data.game ?? "").slice(0, 60);
    if (!/^[a-z0-9-]+$/.test(game)) throw new Error("لعبة غير معروفة");
    const { sb, row } = await loadUser(data.initData);
    await save(sb, row, { game_started_at: new Date().toISOString(), game_id: game });
    return { ok: true };
  });

/** Ends the running game and pays for the full minutes played (capped per session and per day). */
export const zroGameEnd = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    if (!row.game_started_at) return { me: dto(row), minutes: 0, zro: 0, xp: 0, capped: false };
    const today = new Date().toISOString().slice(0, 10);
    const usedToday = row.game_day === today ? (row.game_minutes_today as number) : 0;
    const minutes = paidMinutes(Date.now() - new Date(row.game_started_at).getTime(), usedToday);
    const r = playReward(minutes);
    const s = addReward(toState(row), r);
    const saved = await save(sb, row, {
      ...fromState(s), game_started_at: null, game_id: null, game_day: today, game_minutes_today: usedToday + minutes,
    });
    return { me: dto(saved), minutes, zro: r.zro, xp: r.xp, capped: minutes === 0 && usedToday >= PLAY_DAILY_MAX_MINUTES };
  });

/** Called after a Monetag rewarded ad finished. `purpose` decides the reward. */
export const zroAd = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ purpose: "spin" | "credit" | "energy" | "task"; clicked?: boolean }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    // Click condition: no tap on the ad itself, no reward (client detects the tap).
    if (!data.clicked) throw new Error("اضغط على الإعلان نفسه عشان تاخد المكافأة");
    const last = row.last_ad_at ? new Date(row.last_ad_at).getTime() : 0;
    if (Date.now() - last < AD_GAP_SECONDS * 1000) throw new Error("استنى شوية قبل الإعلان الجاي");
    let s = toState(row);
    if (data.purpose === "spin") s = { ...s, spins: s.spins + 1 };
    if (data.purpose === "energy") s = { ...s, energy: s.energy + 5 };
    const today = new Date().toISOString().slice(0, 10);
    const adsToday = (row.ads_day === today ? row.ads_today : 0) + 1;
    // Daily chest: 10 click-verified ads in a day pay 0.01 GRAM once.
    const chest = adsToday >= DAILY_CHEST_ADS && row.chest_day !== today;
    if (chest) s = { ...s, gram: round(s.gram + DAILY_CHEST_GRAM) };
    const saved = await save(sb, row, {
      ...fromState(s), last_ad_at: new Date().toISOString(),
      ads_watched: row.ads_watched + (data.purpose === "credit" ? 1 : 0),
      ads_day: today, ads_today: adsToday, ...(chest ? { chest_day: today } : {}),
    } as Row);
    await tbl(sb, "hor_ad_views").insert({ tg_id: row.tg_id, purpose: data.purpose, clicked: true });
    return { ...dto(saved), chest };
  });

export const zroBuy = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ bundle: string; withAds: boolean }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const b = BUNDLES.find((x) => x.id === data.bundle);
    if (!b) throw new Error("باقة غير موجودة");
    let s = toState(row);
    let ads = row.ads_watched as number;
    if (data.withAds) {
      const need = adsForPrice(b.gram);
      if (ads < need) throw new Error(`محتاج ${need - ads} إعلان كمان`);
      ads -= need;
    } else throw new Error("الدفع بيتم من محفظتك");
    s = addReward(s, bundleReward(b));
    return dto(await save(sb, row, { ...fromState(s), ads_watched: ads }));
  });

/** Receiving wallet for verification and premium payments. */
const PAY_TO = "UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a";

/** True when the receiving wallet got at least `minTon` with comment `memo` (checked on the TON blockchain). */
async function paidOnChain(memo: string, minTon: number) {
  const r = await fetch(`https://toncenter.com/api/v2/getTransactions?address=${PAY_TO}&limit=100&archival=true`);
  if (!r.ok) throw new Error("مقدرناش نتحقق من الدفع دلوقتي، جرب كمان شوية");
  const j = (await r.json()) as { result?: { in_msg?: { value?: string; message?: string } }[] };
  return (j.result ?? []).some((t) => t.in_msg?.message?.trim() === memo && Number(t.in_msg?.value ?? 0) >= minTon * 1e9);
}

export const zroBuyPass = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    if (row.premium) return dto(row);
    if (!(await paidOnChain(`ZRO-P-${row.tg_id}`, SEASON_PASS_GRAM))) throw new Error("لسه الدفع موصلش، استنى دقيقة وجرب تاني");
    await recordProfit(sb, "pass", SEASON_PASS_GRAM, Number(row.tg_id), `legacy-pass-${row.tg_id}`);
    return dto(await save(sb, row, { premium: true }));
  });

/** Pays the one-time verification fee from the in-app GRAM balance. */
export const zroVerify = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ wallet?: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    if (row.verified) return dto(row);
    if (!(await paidOnChain(`ZRO-V-${row.tg_id}`, VERIFY_FEE_GRAM))) throw new Error("لسه الدفع موصلش، استنى دقيقة وجرب تاني");
    await recordProfit(sb, "activation", VERIFY_FEE_GRAM, Number(row.tg_id), `legacy-verify-${row.tg_id}`);
    return dto(await save(sb, row, { verified: true, verified_at: new Date().toISOString(), mining_from: new Date().toISOString(), wallet_address: data.wallet ?? row.wallet_address } as Row));
  });

export const zroSetWallet = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ wallet: string | null }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    if (data.wallet && !/^[A-Za-z0-9_\-:]{40,70}$/.test(data.wallet)) throw new Error("عنوان غير صالح");
    return dto(await save(sb, row, { wallet_address: data.wallet }));
  });

export const zroWithdraw = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ coin: "zro" | "gram"; amount: number }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    if (!row.wallet_address) throw new Error("اربط محفظتك الأول");
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount < MIN_WITHDRAW) throw new Error(`أقل سحب ${MIN_WITHDRAW}`);
    if (data.coin !== "zro" && data.coin !== "gram") throw new Error("عملة غير معروفة");
    const s = toState(row);
    if (s[data.coin] < amount) throw new Error("رصيدك مش كفاية");
    // Real GRAM payouts come only from the 10%-of-profit pool.
    if (data.coin === "gram") {
      const pool = await loadPool(sb);
      if (amount > pool.available) throw new Error(`صندوق الدفع المتاح دلوقتي ${pool.available} GRAM بس، جرب مبلغ أصغر أو استنى أرباح جديدة`);
    }
    const saved = await save(sb, row, { [data.coin]: round(s[data.coin] - amount) });
    const w = await sb.from("hor_withdrawals").insert({ tg_id: row.tg_id, coin: data.coin, amount, address: row.wallet_address, status: "pending" });
    if (w.error) throw new Error(w.error.message);
    return dto(saved);
  });

export const zroDraw = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ join?: boolean }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const today = new Date().toISOString().slice(0, 10);
    let me = dto(row);
    const mine = await sb.from("hor_draw_entries").select("id").eq("tg_id", row.tg_id).eq("draw_day", today).maybeSingle();
    let joined = !!mine.data;
    if (data.join && !joined) throw new Error("الدخول بيتم بالدفع من محفظتك");
    const { count } = await sb.from("hor_draw_entries").select("id", { count: "exact", head: true }).eq("draw_day", today);
    return { me, joined, entrants: count ?? 0, pot: round((count ?? 0) * DRAW_ENTRY_GRAM * 0.9) };
  });

export const zroTasks = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    const [{ data: tasks }, { data: done }] = await Promise.all([
      sb.from("hor_tasks").select("id,title,url,reward_energy").eq("active", true)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order("sort"),
      sb.from("hor_task_claims").select("task_id").eq("tg_id", tg),
    ]);
    const set = new Set((done ?? []).map((d) => d.task_id));
    return (tasks ?? []).map((t) => ({ ...t, done: set.has(t.id) }));
  });

export const zroClaimTask = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ taskId: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const { data: t } = await sb.from("hor_tasks").select("*").eq("id", data.taskId).eq("active", true).maybeSingle();
    if (!t) throw new Error("المهمة مش موجودة");
    if (t.chat_id) {
      const token = process.env["ZRO_BOT_TOKEN"];
      const r = await fetch(`https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(t.chat_id)}&user_id=${row.tg_id}`);
      const j = (await r.json()) as { ok: boolean; result?: { status: string } };
      // If the bot isn't admin there Telegram refuses; then we can't check and we trust the tap.
      if (j.ok && ["left", "kicked"].includes(j.result?.status ?? "")) throw new Error("انضم الأول وبعدين اضغط تحقق");
    }
    const c = await sb.from("hor_task_claims").insert({ tg_id: row.tg_id, task_id: t.id });
    if (c.error) throw new Error("خدت المكافأة قبل كده");
    const s = toState(row);
    return dto(await save(sb, row, fromState({ ...s, energy: s.energy + t.reward_energy })));
  });

export const zroSeason = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ claim?: { tier: number; track: "free" | "premium" } }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    let me = dto(row);
    if (data.claim) {
      needVerified(row);
      const { tier, track } = data.claim;
      if (!Number.isInteger(tier) || tier < 1 || tier > SEASON_TIER_COUNT) throw new Error("مستوى غلط");
      if (track === "premium" && !row.premium) throw new Error("محتاج البريميوم");
      if (row.xp < tier * XP_PER_TIER) throw new Error("لسه موصلتش للمستوى ده");
      const c = await sb.from("hor_season_claims").insert({ tg_id: row.tg_id, tier, track });
      if (c.error) throw new Error("خدتها قبل كده");
      me = dto(await save(sb, row, fromState(addReward(toState(row), tierToReward(tierReward(tier, track))))));
    }
    const { data: claims } = await sb.from("hor_season_claims").select("tier,track").eq("tg_id", row.tg_id);
    return { me, claims: (claims ?? []).map((c) => `${c.track}:${c.tier}`) };
  });

export const zroInvites = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    const { count } = await sb.from("hor_users").select("tg_id", { count: "exact", head: true }).eq("ref_by", tg);
    return { count: count ?? 0, tg };
  });

/** Price in GRAM for each thing bought straight from the player's wallet. */
function payPrice(kind: string, ref: string): number {
  if (kind === "V") return VERIFY_FEE_GRAM;
  if (kind === "P") return SEASON_PASS_GRAM;
  if (kind === "D") return DRAW_ENTRY_GRAM;
  if (kind === "T") return TASK_LISTING_GRAM;
  if (kind === "B") { const b = BUNDLES.find((x) => x.id === ref); if (b) return b.gram; }
  if (kind === "S") { const t = SERVERS.find((x) => x.id === ref); if (t && t.priceGram > 0) return t.priceGram; }
  throw new Error("دفع غير معروف");
}

/**
 * Called right after the wallet sends GRAM. Looks for the transfer on the TON chain
 * (comment = memo) and applies it once; returns { paid:false } until it lands.
 * Memo: ZRO-<kind>-<ref>-<tg>-<nonce>
 */
const TASK_LISTING_GRAM = 1;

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

/** Telegram usernames of the app owners (full admin panel + payment alerts). */
export const OWNER_USERNAMES = ["eigiza", "torker", "torekr"];

async function notifyOwners(html: string) {
  try {
    const token = process.env["ZRO_BOT_TOKEN"];
    const sb = await db();
    const { data } = await sb.from("hor_users").select("tg_id,username").not("username", "is", null);
    const ids = (data ?? []).filter((u) => OWNER_USERNAMES.includes(String(u.username).toLowerCase())).map((u) => u.tg_id);
    await Promise.all(ids.map((id) => fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: id, text: html, parse_mode: "HTML" }),
    })));
  } catch (e) { console.error("notify owners failed", e); }
}

export const zroPayConfirm = createServerFn({ method: "POST" }).inputValidator((i: unknown) => v<{ memo: string }>(i))
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    const m = /^ZRO-([VPDBTS])-([a-z0-9]*)-(\d+)-([a-z0-9]{6,16})$/.exec(data.memo ?? "");
    if (!m || Number(m[3]) !== Number(row.tg_id)) throw new Error("دفع غير صالح");
    const [, kind, ref] = m as unknown as [string, string, string];
    const amount = payPrice(kind, ref);
    const seen = await sb.from("hor_payments").select("memo").eq("memo", data.memo).maybeSingle();
    if (seen.data) return { paid: true, me: dto(row) };
    if (!(await paidOnChain(data.memo, amount))) return { paid: false, me: dto(row) };
    // The memo is the primary key, so one transfer can only ever count once.
    const ins = await sb.from("hor_payments").insert({ memo: data.memo, tg_id: row.tg_id, kind, ref, amount });
    if (ins.error) return { paid: true, me: dto(row) };
    await recordProfit(sb, kind === "V" ? "activation" : kind === "S" ? "server" : kind === "P" ? "pass" : "store", amount, Number(row.tg_id), data.memo);
    await notifyOwners(`💎 <b>دفع جديد</b>\n${kind} ${ref} · <b>${amount} GRAM</b>\n👤 ${row.username ? "@" + row.username : row.tg_id}`);
    let patch: Record<string, unknown> = {};
    if (kind === "V") patch = { verified: true, verified_at: new Date().toISOString(), mining_from: row.mining_from ?? new Date().toISOString() };
    if (kind === "S") {
      // Buying a server first claims whatever the old one mined.
      const mined = row.verified && row.mining_from ? minedGram(serverTier(row.mining_server), new Date(row.mining_from).getTime(), Date.now()) : 0;
      patch = { mining_server: ref, mining_from: new Date().toISOString(), gram: round(toState(row).gram + mined) };
    }
    if (kind === "P") patch = { premium: true };
    if (kind === "B") patch = fromState(addReward(toState(row), bundleReward(BUNDLES.find((x) => x.id === ref)!)));
    if (kind === "D") {
      await sb.from("hor_draw_entries").insert({ tg_id: row.tg_id, draw_day: new Date().toISOString().slice(0, 10) });
    }
    const saved = Object.keys(patch).length ? await save(sb, row, patch as Row) : row;
    return { paid: true, me: dto(saved) };
  });

/** Claims mined GRAM from the player's server into their balance. */
export const zroMiningClaim = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, row } = await loadUser(data.initData);
    needVerified(row);
    const mined = row.mining_from ? minedGram(serverTier(row.mining_server), new Date(row.mining_from).getTime(), Date.now()) : 0;
    if (!(mined > 0)) throw new Error("لسه مفيش تعدين يتجمع");
    const saved = await save(sb, row, { gram: round(toState(row).gram + mined), mining_from: new Date().toISOString() } as Row);
    return { me: dto(saved), mined };
  });

/** Payout pool transparency for the wallet page. */
export const zroPool = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb } = await loadUser(data.initData);
    return loadPool(sb);
  });

/** Both open contests with leaderboards, prize estimate and my score/rank. */
export const zroContests = createServerFn({ method: "POST" }).inputValidator((i: Input) => i)
  .handler(async ({ data }) => {
    const { sb, tg } = await loadUser(data.initData);
    await contestsTick(sb).catch((e) => console.error("contests tick", e));
    const { data: open } = await tbl(sb, "hor_contests").select("*").eq("status", "open").order("kind");
    const out = [];
    for (const c of open ?? []) {
      const [board, profit] = await Promise.all([
        contestScores(sb, c.kind as ContestKind, c.starts_at, c.ends_at),
        periodProfit(sb, c.starts_at, c.ends_at),
      ]);
      const ids = board.slice(0, 10).map((b) => b.tg);
      const { data: users } = ids.length
        ? await sb.from("hor_users").select("tg_id,username,first_name").in("tg_id", ids) : { data: [] };
      const name = new Map((users ?? []).map((u: Row) => [Number(u.tg_id), u.username ? `@${u.username}` : (u.first_name ?? "لاعب")]));
      const myIdx = board.findIndex((b) => b.tg === tg);
      out.push({
        kind: c.kind as ContestKind, startsAt: c.starts_at as string, endsAt: c.ends_at as string,
        prizeEstimate: contestPrize(profit),
        board: board.slice(0, 10).map((b, i) => ({ rank: i + 1, name: name.get(b.tg) ?? "لاعب", score: b.score, me: b.tg === tg })),
        myScore: myIdx >= 0 ? board[myIdx]!.score : 0, myRank: myIdx >= 0 ? myIdx + 1 : null,
      });
    }
    return out;
  });
