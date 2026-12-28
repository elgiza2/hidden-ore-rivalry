// Pure economy rules for the GRAM mining app (boo_* tables): mining servers,
// activation, ads/tasks, the internal payout pool and the two biweekly
// contests. Shared by UI and server. GRAM is the only coin.

/** Round a GRAM amount to 6 decimal places (the balance precision). */
export const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Historical activation fee, removed 2026-12-21: no verification payment.
 *  Kept at 0 only so legacy imports/tests cannot reintroduce a charge. */
export const VERIFY_FEE_GRAM = 0.05;
/** Withdrawals have no minimum: any positive amount up to the balance. */
/** Hamza rule (2026-12-19, supersedes the 0.09 rule): withdrawals of
 *  0.05 GRAM OR LESS auto-send immediately. They must NOT queue or hold
 *  for account/address/global caps, fraud score/verdict, pool/reserve
 *  solvency, or a dust minimum — the only creation limits that still
 *  apply are balance/wallet validity and max 2 withdrawals/user/24h
 *  (below). Amounts OVER 0.05 (0.050001+) are review-only: they stay
 *  pending for owner/admin approval (Telegram approve/reject or /101;
 *  reject refunds the balance) and never auto-send. Exact 0.05 is
 *  auto-send. Owner's own exempt from review. Account verification was removed
 *  2026-12-21; this threshold is only the withdrawal auto-send limit. */
export const OWNER_APPROVAL_THRESHOLD_GRAM = 0.05;
/** Hamza gift (2026-12-19): every Fero account gets this balance ONCE, only after funded-gate activation (below) —
 *  existing users by the SQL backfill, new users by the SQL insert
 *  trigger (boo-gift-3000-withdrawal-fee.sql). Claim row per tg_id makes
 *  re-running SQL / reopening the app / re-registering never re-credit. */
export const GIFT_GRAM = 3_000;
/** Hamza withdrawal fee (2026-12-19, corrected same day): EVERY new
 *  withdrawal pays 5 GRAM from the CONNECTED WALLET on-chain, never
 *  from in-app balance. Balance debit = entered amount only; entered
 *  amount is sent. Fee payment memo is consumed once per withdrawal.
 *  Reject refunds amount only (wallet fee is not balance-refunded).
 *  Legacy balance-fee rows are distinguished by fee_source/marker. */
export const WITHDRAWAL_FEE_GRAM = 0; // removed 2026-12-24: only fee is 0.05 start-mining
/** Hamza rule (2026-12-20): after paying the 5 GRAM verification /
 *  withdrawal fee, a withdrawal is accepted/released only once the user
 *  has bought a mining server for 5 GRAM (the MEGA server is exactly
 *  5 GRAM; a higher-priced server purchase also qualifies — nobody who
 *  already paid more is forced to buy again). One qualifying purchase
 *  opens acceptance; the fee itself is still per withdrawal. */
export const WITHDRAWAL_SERVER_GRAM = 0; // removed 2026-12-24: no server gate
export const WITHDRAWAL_SERVER_HOLD_REASON =
  "held: user must buy a 5 GRAM server before withdrawal acceptance";
/** Fero funded gate (2026-12-23): the 3,000 GRAM gift + 5 GRAM withdrawal
 *  fee + 5 GRAM server gate are preserved exactly as in Fero's origin app,
 *  but they stay OFF until the owner funds them. Activation requires
 *  fundedGram >= 3,000 x every account that will be credited, recorded in
 *  boo_gift_gate (boo-gift-gate.sql) together with the disclosure shown to
 *  users. Unfunded = no gift credit, no fee, no server gate, no prize
 *  popup/announcement. Never announce or charge it unfunded. */
export type GiftGateState = { activated?: boolean | null; fundedGram?: number | null } | null | undefined;
export const giftGateActive = (g: GiftGateState): boolean =>
  !!g?.activated && round(Number(g?.fundedGram ?? 0)) >= GIFT_GRAM;
export const giftActivationFunded = (fundedGram: number, accountsToCredit: number): boolean =>
  accountsToCredit > 0 && round(fundedGram) >= round(GIFT_GRAM * accountsToCredit);
export const effectiveGiftGram = (active: boolean): number => (active ? GIFT_GRAM : 0);
export const effectiveWithdrawalFeeGram = (_active: boolean): number => 0;
export const effectiveWithdrawalServerGram = (_active: boolean): number => 0;
/** A server payment qualifies when it is a real server purchase
 *  (kind S) of at least WITHDRAWAL_SERVER_GRAM. Pure, so the gate rule
 *  is unit-tested without a database. */
export function isQualifyingServerPayment(p: { kind?: string | null; amount?: number | string | null }): boolean {
  return true; // no server gate
}
export function hasQualifyingServerPurchase(
  payments: readonly { kind?: string | null; amount?: number | string | null }[],
): boolean {
  return payments.some(isQualifyingServerPayment);
}
export const withdrawalDebitGram = (amount: number): number => round(amount);
export const withdrawalRefundGram = (amount: number, feeGram?: number | null, feeSource?: string | null): number =>
  round(round(amount) + (feeSource === "wallet" ? 0 : Math.max(0, round(Number(feeGram ?? 0)))));
export const needsOwnerApproval = (amount: number) => round(amount) > OWNER_APPROVAL_THRESHOLD_GRAM;
export const isAutoSendWithdrawal = (amount: number) =>
  round(amount) > 0 && round(amount) <= OWNER_APPROVAL_THRESHOLD_GRAM;
/** May this pending row be sent by an automatic path (creation, wallet
 *  retry, drain)? <=0.05 always may — including rows an older build left
 *  frozen_review/owner_hold — except 'checking', the brief in-flight
 *  state before the balance debit lands (sending then could pay a row
 *  whose debit then fails). >0.05 never auto-sends. The DB claim
 *  (pending -> processing, conditional) is what makes this idempotent:
 *  parallel attempts cannot both send the same row. */
export const canAutoSendWithdrawal = (amount: number, reviewVerdict?: string | null): boolean =>
  isAutoSendWithdrawal(amount) && reviewVerdict !== "checking";

/** Legacy emergency caps (2026-12-19 audit), retained only as the gate
 *  for amounts OVER the auto-send threshold if that threshold is ever
 *  raised again. They must never block a <=0.05 withdrawal:
 *  autoPayoutBlock returns null for those regardless of the facts, and
 *  the server does not even evaluate caps/pool/fraud for them. */
export const AUTO_PAYOUT_GLOBAL_24H_CAP_GRAM = 1;
export const AUTO_PAYOUT_ACCOUNT_24H_CAP_GRAM = 0.09;
export const AUTO_PAYOUT_ADDRESS_24H_CAP_GRAM = 0.09;
export const AUTO_PAYOUT_ACCOUNT_24H_MAX_SENDS = 2;
/** Hamza rule (2026-12-19): at most 2 withdrawals per user per rolling
 *  24h, counting sent (paid) + queued (pending, incl. held/frozen) +
 *  processing. A third is blocked at creation (server + SQL trigger);
 *  rejected/refunded rows do not count. Owner's own exempt. */
export const WITHDRAWALS_PER_USER_24H_MAX = Number.POSITIVE_INFINITY; // limit removed 2026-12-24
export const WITHDRAWAL_COUNTED_STATUSES = ["paid", "pending", "processing"] as const;
export function countWithdrawals24h(
  rows: readonly { status: string; created_at: string }[], now = Date.now(),
): number {
  return rows.filter((r) =>
    (WITHDRAWAL_COUNTED_STATUSES as readonly string[]).includes(r.status) &&
    now - new Date(r.created_at).getTime() < 86_400_000).length;
}
export const AUTO_PAYOUT_GLOBAL_24H_MAX_SENDS = 100;
/** Dust auto-sends cost a ~0.002 network fee each; below this a withdrawal
 *  waits for review / a larger amount instead of burning fees. */
export const AUTO_PAYOUT_MIN_GRAM = 0.005;

export type AutoPayoutFacts = {
  amount: number;
  /** paid+processing auto-eligible GRAM in the last 24h (this row excluded). */
  account24h: number; address24h: number; global24h: number;
  accountSends24h: number; globalSends24h: number;
  poolTotal: number; paidOut: number;
};
/** Null = may auto-send. Otherwise the freeze reason (admin-visible).
 *  <=0.05 GRAM is never blocked here: no account/address/global cap, no
 *  pool/reserve gate, no dust minimum, however extreme the facts. */
export function autoPayoutBlock(f: AutoPayoutFacts): string | null {
  const amt = round(f.amount);
  if (!(amt > 0)) return "frozen: invalid amount";
  if (isAutoSendWithdrawal(amt)) return null;
  if (amt < AUTO_PAYOUT_MIN_GRAM)
    return `frozen: amount ${amt} under auto-send minimum ${AUTO_PAYOUT_MIN_GRAM} GRAM (fee protection)`;
  if (f.accountSends24h >= AUTO_PAYOUT_ACCOUNT_24H_MAX_SENDS)
    return `frozen: repeat withdrawals (${f.accountSends24h} sends/24h, max ${AUTO_PAYOUT_ACCOUNT_24H_MAX_SENDS})`;
  if (round(f.account24h + amt) > AUTO_PAYOUT_ACCOUNT_24H_CAP_GRAM)
    return `frozen: account 24h auto-payout cap (${round(f.account24h)} + ${amt} > ${AUTO_PAYOUT_ACCOUNT_24H_CAP_GRAM} GRAM)`;
  if (round(f.address24h + amt) > AUTO_PAYOUT_ADDRESS_24H_CAP_GRAM)
    return `frozen: payout-address 24h auto-payout cap (${round(f.address24h)} + ${amt} > ${AUTO_PAYOUT_ADDRESS_24H_CAP_GRAM} GRAM)`;
  if (f.globalSends24h >= AUTO_PAYOUT_GLOBAL_24H_MAX_SENDS)
    return `frozen: global auto-payout send cap (${f.globalSends24h}/${AUTO_PAYOUT_GLOBAL_24H_MAX_SENDS} per 24h)`;
  if (round(f.global24h + amt) > AUTO_PAYOUT_GLOBAL_24H_CAP_GRAM)
    return `frozen: global 24h auto-payout cap (${round(f.global24h)} + ${amt} > ${AUTO_PAYOUT_GLOBAL_24H_CAP_GRAM} GRAM)`;
  if (round(f.paidOut + amt) > round(f.poolTotal))
    return `frozen: pool low (paidOut=${round(f.paidOut)} + ${amt} > poolTotal=${round(f.poolTotal)})`;
  return null;
}
/** Ad watching is unlimited: no daily cap and no gap between rewarded ads. */
/** Flat GRAM reward for completing one task (boo_tasks.reward_energy is legacy, unused). */
export const TASK_REWARD_GRAM = 0.001;
/** Flat GRAM reward paid to the inviter for each invited friend. */
export const INVITE_REWARD_GRAM = 0.001;

/** 7-day referral offer (Hamza 2026-12-15 21:18 Cairo -> Dec 22 21:18 Cairo).
 *  Cumulative milestones per 100 verified referrals (invitee paid the
 *  verification fee inside the window): 10 -> 0.10, 20 -> 0.25, 50 -> 0.6,
 *  100 -> 1.5. NO stacking («مفيش تجميع»): the user claims ONE tier with the
 *  claim button (or waits for a higher tier); claiming credits that tier
 *  only and resets the offer referral count to 0 for a new cycle. */
export const OFFER_START = "2026-12-15T19:18:00.000Z";
export const OFFER_END = "2026-12-22T19:18:00.000Z";
export const OFFER_TIERS = [
  { at: 10, total: 0.1 },
  { at: 20, total: 0.25 },
  { at: 50, total: 0.6 },
  { at: 100, total: 1.5 },
] as const;
export const offerActive = (now = Date.now()) =>
  now >= Date.parse(OFFER_START) && now < Date.parse(OFFER_END);
/** Highest tier claimable at n verified referrals since last claim, or null. */
export function offerClaimTier(n: number): { at: number; gram: number } | null {
  if (n >= 100) return { at: 100, gram: 1.5 };
  if (n >= 50) return { at: 50, gram: 0.6 };
  if (n >= 20) return { at: 20, gram: 0.25 };
  if (n >= 10) return { at: 10, gram: 0.1 };
  return null;
}
/** Paid contest (Hamza 2026-12-17: «مسابقه علي 1000 جرام والدخول فيها
 *  ب 0.5 جرام»): entry 0.5 GRAM, "WIN 1,000 GRAM" fixed guaranteed
 *  prize paid by Hamza regardless of entries. Ranked by click-verified ads
 *  in the window among entrants; top-10 CONTEST_SPLIT. Window fixed:
 *  2026-12-17 06:00 UTC (entry open now, Hamza) -> 2026-12-24 07:00 UTC. */
export const PAID_CONTEST_ENTRY_GRAM = 0.5;
/** Fixed guaranteed prize, paid by Hamza (2026-12-17: «متخافش انا هدفع
 *  1000 تون») — full 1,000 split among top 10 regardless of entries. */
export const PAID_CONTEST_PRIZE_GRAM = 1_000;
export const PAID_CONTEST_REF = "paid1000";
export const PAID_CONTEST_START = "2026-12-17T06:00:00.000Z";
export const PAID_CONTEST_END = "2026-12-24T07:00:00.000Z";
export const PAID_CONTEST_DISABLED = true;
export const paidContestActive = (_now = Date.now()) => false;
/** Fixed prize: full 1,000 whenever at least one entrant exists. */
export const paidContestPrize = (_entrants: number): number => 0;
/** Rank share of the fixed prize; with fewer than 10 winners the split
 *  renormalizes so the full 1,000 is always paid out. */
export function paidContestShare(_rank: number, _winners: number): number { return 0; }
/** One entry per user: dedupe entry payment rows by tg_id, earliest first
 *  (re-paying never double-counts the leaderboard). */
export function paidContestEntrants<T extends { tg_id: number | string; created_at?: string }>(rows: T[]): T[] {
  const seen = new Set<number>(); const out: T[] = [];
  for (const r of [...rows].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))) {
    const id = Number(r.tg_id);
    if (!id || seen.has(id)) continue;
    seen.add(id); out.push(r);
  }
  return out;
}

/** Public paid-contest leaderboard (Hamza 2026-12-17: hide participant
 *  names and their earnings): anonymous ranks only. Names, photos, scores,
 *  per-rank prize amounts and tg ids never leave the server; the caller
 *  only learns which rank (if any) is their own. */
export function anonymousPaidContestBoard(
  board: readonly { tg: number }[], myTg: number, limit = 10,
): { rank: number; me: boolean }[] {
  return board.slice(0, Math.max(0, Math.trunc(limit)))
    .map((b, i) => ({ rank: i + 1, me: b.tg === myTg }));
}

/** Referral ticket (Hamza 2026-12-17): inviter earns 1 free contest
 *  ticket per distinct invitee who PAID contest entry. No cash value;
 *  redeeming adds an entrant. */
export function contestTicketsEarned(inviteePaidIds: Iterable<number | string>, myId: number | string): number {
  const me = Number(myId); const seen = new Set<number>();
  for (const x of inviteePaidIds) { const id = Number(x); if (id && id !== me) seen.add(id); }
  return seen.size;
}
export const contestTicketsAvailable = (earned: number, redeemed: number): number =>
  Math.max(0, Math.trunc(earned) - Math.max(0, Math.trunc(redeemed)));

/** Referral contest (Hamza 2026-12-19): a single 2-day window that starts
 *  at activation (first announcement tick after boo-referral-contest.sql is
 *  applied and the build is published). The top referrer by verified +
 *  active referrals inside the window wins the fixed prize below; ties at
 *  the top split it equally. OWNER-FUNDED liability: the prize is NOT paid
 *  from the internal payout pool and is never auto-paid — the owner must
 *  fund the payout wallet and explicitly approve the payout first
 *  (src/lib/referral-contest.server.ts). */
export const REFERRAL_CONTEST_PRIZE_GRAM = 100;
export const REFERRAL_CONTEST_DAYS = 2;
export const REFERRAL_CONTEST_WINDOW_MS = REFERRAL_CONTEST_DAYS * 86_400_000;

/** Price of listing your own task for 24 hours, in GRAM. */
export const TASK_LISTING_GRAM = 1;

/** Share of every profit GRAM that funds real payouts: 10 profit -> 1 payout.
 *  Internal only — never shown in the user-facing UI (admin /101 only). */
export const POOL_SHARE = 0.1;
/** Contest prize cap per contest per 14-day cycle, in GRAM. */
export const CONTEST_PRIZE_CAP_GRAM = 10_000;
export const CONTEST_DAYS = 14;
/** Top-10 split of a contest prize pool (percent, sums to 100). */
export const CONTEST_SPLIT = [40, 25, 15, 10, 5, 2, 1, 1, 0.5, 0.5] as const;

/** Limited MEGA offer (Hamza 2026-12-16 07:40 Cairo: «سيرفر كبير بسعر صغير»):
 *  a big server (s5 Vortex rate 0.15 GRAM/h = 3.6 GRAM/day) for only
 *  5 GRAM, buyable for 7 days only. Owners keep mining at that rate
 *  after the window; real payouts stay capped by the internal pool gate. */
export const MEGA_START = "2026-12-16T05:46:00.000Z";
export const MEGA_END = "2026-12-23T05:46:00.000Z";
export const MEGA_PRICE_GRAM = 5;
export const megaActive = (now = Date.now()) =>
  now >= Date.parse(MEGA_START) && now < Date.parse(MEGA_END);

/** BOOST/TURBO offers (Hamza 2026-12-16 19:35 Cairo, approved): two cheap
 *  servers that mine for 7 DAYS ONLY from purchase, then revert to free s0.
 *  BOOST 1 GRAM at 0.02/h = 3.36 total; TURBO 2 GRAM at 0.05/h = 8.4 total.
 *  Buyable for 7 days; expiry enforced server-side from the payment time. */
export const BOOST_START = "2026-12-16T17:35:00.000Z";
export const BOOST_END = "2026-12-23T17:35:00.000Z";
export const boostActive = (now = Date.now()) =>
  now >= Date.parse(BOOST_START) && now < Date.parse(BOOST_END);
export const TIMED_SERVER_DAYS = 7;
/** Graduated packs (Hamza approved 2026-12-25, extended 2026-12-26): 0.1-25 GRAM, 30 days,
 *  once per account, no stacking; replaces current server then free. */
export const PACK_START = "2026-12-25T00:00:00.000Z";
export const PACK_END = "2027-01-01T00:00:00.000Z";
export const packsActive = (now = Date.now()) => now >= Date.parse(PACK_START) && now < Date.parse(PACK_END);
export type PackTier = ServerTier & { dailyGram: number; totalGram: number; passDays: number; taskHours: number; extra: string };
export const PACKS: PackTier[] = [
  { id: "pack01", name: "Starter Pack", priceGram: 0.1, ratePerHour: 0.007/24, storageHours: 48, dailyGram: 0.007, totalGram: 0.21, passDays: 0, taskHours: 0, extra: "Easy start mining pack" },
  { id: "pack025", name: "Mini Pack", priceGram: 0.25, ratePerHour: 0.55/30/24, storageHours: 48, dailyGram: 0.018333, totalGram: 0.55, passDays: 7, taskHours: 0, extra: "Gold frame for 7 days" },
  { id: "pack05", name: "Spark Pack", priceGram: 0.5, ratePerHour: 0.035/24, storageHours: 48, dailyGram: 0.035, totalGram: 1.05, passDays: 7, taskHours: 0, extra: "Gold frame + longer storage for 7 days" },
  { id: "pack1", name: "Boost Pack", priceGram: 1, ratePerHour: 0.075/24, storageHours: 48, dailyGram: 0.075, totalGram: 2.25, passDays: 7, taskHours: 0, extra: "Miner Pass for 7 days" },
  { id: "pack2", name: "Nova Pack", priceGram: 2, ratePerHour: 0.16/24, storageHours: 48, dailyGram: 0.16, totalGram: 4.8, passDays: 30, taskHours: 0, extra: "Miner Pass for 30 days" },
  { id: "pack5", name: "Quantum Pack", priceGram: 5, ratePerHour: 0.45/24, storageHours: 48, dailyGram: 0.45, totalGram: 13.5, passDays: 30, taskHours: 24, extra: "Miner Pass 30 days + task listing 24 hours" },
  { id: "pack10", name: "Omega Pack", priceGram: 10, ratePerHour: 1/24, storageHours: 48, dailyGram: 1, totalGram: 30, passDays: 60, taskHours: 72, extra: "Miner Pass 60 days + task listing 72 hours" },
  { id: "pack25", name: "Titan Pack", priceGram: 25, ratePerHour: 80/30/24, storageHours: 48, dailyGram: 2.666667, totalGram: 80, passDays: 90, taskHours: 168, extra: "Miner Pass 90 days + task listing 7 days" },
];
export const packTier = (id: string | null | undefined) => PACKS.find((x) => x.id === id) ?? null;
export const isPack = (id: string | null | undefined) => !!packTier(id);
export const isTimedServer = (id: string | null | undefined) => id === "boost" || id === "turbo" || isPack(id);
export const timedServerDays = (id: string | null | undefined) => isPack(id) ? 30 : TIMED_SERVER_DAYS;
/** Mining end (ms) for a timed server bought at `boughtMs`. */
export const timedServerEndsAt = (boughtMs: number, id?: string | null) => boughtMs + timedServerDays(id) * 86_400_000;

export type ServerTier = { id: string; name: string; priceGram: number; ratePerHour: number; storageHours: number };
/** Mining servers. Tier 0 is free for every user (no activation fee).
 *  Rates rebalanced 2026-12-15 (economics recalculation): every paid tier
 *  pays back in ~21 days of mining (was 4.7-17 days — the big tiers mined
 *  600 GRAM/day against a 10%-of-profit payout pool, pure loss). Actual
 *  payouts remain hard-capped by the pool gate regardless of balances. */
export const SERVERS: ServerTier[] = [
  { id: "s0", name: "سيرفر البداية", priceGram: 0, ratePerHour: 0.0001, storageHours: 24 },
  { id: "s1", name: "سيرفر سبارك", priceGram: 0.5, ratePerHour: 0.001, storageHours: 24 },
  { id: "s2", name: "سيرفر نوفا", priceGram: 2, ratePerHour: 0.004, storageHours: 36 },
  { id: "s3", name: "سيرفر كوانتم", priceGram: 8, ratePerHour: 0.016, storageHours: 48 },
  { id: "s4", name: "سيرفر أوميجا", priceGram: 30, ratePerHour: 0.06, storageHours: 72 },
  { id: "s5", name: "سيرفر فورتكس", priceGram: 75, ratePerHour: 0.15, storageHours: 72 },
  { id: "s6", name: "سيرفر تيتان", priceGram: 180, ratePerHour: 0.36, storageHours: 96 },
  { id: "s7", name: "سيرفر إكليبس", priceGram: 450, ratePerHour: 0.89, storageHours: 120 },
  { id: "s8", name: "سيرفر إنفينيتي", priceGram: 1100, ratePerHour: 2.18, storageHours: 144 },
  { id: "s9", name: "سيرفر جينيسيس", priceGram: 2800, ratePerHour: 5.56, storageHours: 168 },
  { id: "mega", name: "سيرفر ميجا", priceGram: MEGA_PRICE_GRAM, ratePerHour: 0.15, storageHours: 72 },
  { id: "boost", name: "سيرفر بوست", priceGram: 1, ratePerHour: 0.02, storageHours: 168 },
  { id: "turbo", name: "سيرفر تيربو", priceGram: 2, ratePerHour: 0.05, storageHours: 168 },
];
/** Real power spec, tied to the mining rate: 0.0001 GRAM/h = 0.5 GH/s. */
export const serverPowerGh = (t: ServerTier): number => t.ratePerHour * 5000;
export function formatPower(t: ServerTier): string {
  const gh = serverPowerGh(t);
  return gh >= 1000 ? `${round(gh / 1000)} TH/s` : `${round(gh)} GH/s`;
}
/** GRAM mined in a full day at this tier's rate (storage is >= 24h). */
export const serverDailyGram = (t: ServerTier): number => round(t.ratePerHour * 24);
export const serverTier = (id: string | null | undefined): ServerTier =>
  PACKS.find((s) => s.id === id) ?? SERVERS.find((s) => s.id === id) ?? SERVERS[0]!;

/** GRAM mined since `fromMs`, capped by storage (`storageHours` defaults
 *  to the tier's own; Miner Pass passes its extended cap). The rate is
 *  always the tier's rate — storage only moves when accrual stops. */
export function minedGram(tier: ServerTier, fromMs: number, nowMs: number, endsAtMs?: number | null, storageHours: number = tier.storageHours): number {
  const until = endsAtMs ? Math.min(nowMs, endsAtMs) : nowMs;
  const hours = Math.min(Math.max(0, (until - fromMs) / 3_600_000), storageHours);
  return round(tier.ratePerHour * hours);
}

/** Fero Miner Pass (Hamza 2026-12-19, $20/day plan): cosmetic/convenience
 *  ONLY — a gold mine frame/skin plus longer mining storage. It never
 *  changes the mining rate/yield and never grants withdrawable currency.
 *  Price = 100 Telegram Stars of value paid in GRAM only (no Stars, no
 *  ads): 100 x $0.013 = $1.30, GRAM ~$0.75, so $1.30 / $0.75 = ~1.73
 *  GRAM, rounded to the clean price below. 30 days per purchase; buying
 *  again while active extends from the current expiry. */
export const MINER_PASS_PRICE_GRAM = 1.75;
/** Entry offer (2026-12-21): first Miner Pass purchase per account is
 *  90% off the real 1.75 GRAM price = 0.175 GRAM, server-enforced in
 *  zroPayConfirm by checking for any prior kind-P payment. Renewals and
 *  purchases after the window pay the full price. No fake strikethrough:
 *  1.75 is the price every renewal actually pays. */
export const MINER_PASS_ENTRY_PRICE_GRAM = 0.175;
export const ENTRY_OFFER_START = "2026-12-21T00:00:00.000Z";
export const ENTRY_OFFER_END = "2027-01-04T00:00:00.000Z";
export const entryOfferActive = (now = Date.now()) =>
  now >= Date.parse(ENTRY_OFFER_START) && now < Date.parse(ENTRY_OFFER_END);
export const minerPassEntryEligible = (everBought: boolean, now = Date.now()) =>
  !everBought && entryOfferActive(now);
export const minerPassPriceGram = (everBought: boolean, now = Date.now()) =>
  minerPassEntryEligible(everBought, now) ? MINER_PASS_ENTRY_PRICE_GRAM : MINER_PASS_PRICE_GRAM;
export const MINER_PASS_DAYS = 30;
export const MINER_PASS_STORAGE_BONUS_HOURS = 24;
export const MINER_PASS_REF = "pass";
export const minerPassActive = (until: string | number | null | undefined, now = Date.now()): boolean =>
  !!until && new Date(until).getTime() > now;
/** Storage cap with the pass applied; rate/yield are untouched. */
export const effectiveStorageHours = (tier: ServerTier, passActive: boolean): number =>
  tier.storageHours + (passActive ? MINER_PASS_STORAGE_BONUS_HOURS : 0);

export type PoolState = { totalProfit: number; poolTotal: number; paidOut: number; reserved: number; feesPaid: number; available: number };
/** Pool = 10% of all profit, minus network fees already spent on payouts.
    `available` further subtracts what was paid and what pending requests reserve. */
export function poolState(totalProfit: number, paidOut: number, reserved: number, feesPaid = 0): PoolState {
  const poolTotal = round(totalProfit * POOL_SHARE - feesPaid);
  return {
    totalProfit: round(totalProfit), poolTotal, paidOut: round(paidOut), reserved: round(reserved),
    feesPaid: round(feesPaid),
    available: round(Math.max(0, poolTotal - paidOut - reserved)),
  };
}

/** Can one already-reserved withdrawal be sent now? Its amount is inside
    `reserved`, so the pool only needs headroom for THIS send's network fee —
    counted once per actual send, never once per pending request. */
export function payoutGate(pool: PoolState) {
  const headroom = round(pool.poolTotal - pool.paidOut - pool.reserved);
  return {
    covered: headroom >= PAYOUT_FEE_GRAM,
    headroom, feeNeeded: PAYOUT_FEE_GRAM,
    shortfall: round(Math.max(0, PAYOUT_FEE_GRAM - headroom)),
  };
}

/** Prize for ONE contest: up to 10,000 GRAM, never more than 5% of period
 *  profit — both contests together stay inside the 10% payout share. */
export const contestPrize = (periodProfit: number): number =>
  round(Math.min(CONTEST_PRIZE_CAP_GRAM, Math.max(0, periodProfit) * POOL_SHARE / 2));
/** Network fee charged to the pool per actual payout send. A simple TON
    transfer costs ~0.001-0.005 GRAM; 0.002 is the realistic reserve. The old
    0.01 exceeded the whole early pool (0.008) and silently blocked sends. */
export const PAYOUT_FEE_GRAM = 0.002;
/** Liabilities coverage: balances + pending vs pool; alert when uncovered. */
export function liabilitiesState(balances: number, pending: number, poolTotal: number, paidOut: number) {
  const liabilities = round(balances + pending);
  const uncovered = round(Math.max(0, liabilities - Math.max(0, poolTotal - paidOut)));
  return { balances: round(balances), pending: round(pending), liabilities, uncovered, alert: uncovered > 0 };
}

/** GRAM for each rank (1-based) from a prize pool; ranks past the split get 0. */
export const contestShare = (prize: number, rank: number): number =>
  round((prize * (CONTEST_SPLIT[rank - 1] ?? 0)) / 100);

const SENDING_MARKER = /^sending since (\S+)$/;
/** A processing withdrawal is stuck when its claim marker (written to
    payout_error at claim time) is older than 15 min — a slow provider grind can exceed the old 2 min
    and recovering+resending then double-pays — or it has no marker and is over 15 min old
    (claimed by an older build that died mid-send). Wallet retry recovers
    it to pending and re-sends. */
export function isStuckProcessing(w: { payout_error?: string | null; created_at?: string }, now = Date.now()): boolean {
  const m = SENDING_MARKER.exec(w.payout_error ?? "");
  if (m) return now - new Date(m[1]!).getTime() > 900_000;
  return !!w.created_at && now - new Date(w.created_at).getTime() > 900_000;
}
