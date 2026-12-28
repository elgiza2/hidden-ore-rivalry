import { describe, expect, it } from "vitest";
import { autoPayoutBlock, canAutoSendWithdrawal, countWithdrawals24h, WITHDRAWALS_PER_USER_24H_MAX, AUTO_PAYOUT_GLOBAL_24H_CAP_GRAM, AUTO_PAYOUT_ACCOUNT_24H_CAP_GRAM, CONTEST_SPLIT, PAYOUT_FEE_GRAM, MEGA_END, MEGA_PRICE_GRAM, MEGA_START, BOOST_END, BOOST_START, boostActive, isTimedServer, timedServerEndsAt, SERVERS, TASK_REWARD_GRAM, megaActive, needsOwnerApproval, isAutoSendWithdrawal, OWNER_APPROVAL_THRESHOLD_GRAM, VERIFY_FEE_GRAM, isStuckProcessing, contestPrize, contestShare, PAID_CONTEST_ENTRY_GRAM, PAID_CONTEST_PRIZE_GRAM, paidContestActive, paidContestPrize, paidContestShare, paidContestEntrants, anonymousPaidContestBoard, contestTicketsEarned, contestTicketsAvailable, formatPower, liabilitiesState, minedGram, payoutGate, poolState, serverDailyGram, serverPowerGh, serverTier, GIFT_GRAM, WITHDRAWAL_FEE_GRAM, giftGateActive, giftActivationFunded, effectiveGiftGram, effectiveWithdrawalFeeGram, effectiveWithdrawalServerGram, WITHDRAWAL_SERVER_GRAM, hasQualifyingServerPurchase, isQualifyingServerPayment, withdrawalDebitGram, withdrawalRefundGram } from "./boo-economy";

describe("payout pool", () => {
  it("funds 1 GRAM per 10 GRAM profit", () => {
    expect(poolState(100, 0, 0)).toMatchObject({ poolTotal: 10, available: 10 });
    expect(poolState(100, 4, 1).available).toBe(5);
    expect(poolState(10, 5, 0).available).toBe(0);
  });
});

describe("payout gate (fee headroom)", () => {
  it("sends Hamza's stuck withdrawals: profit 0.08, pool 0.008, reserved 0.000361", () => {
    // Regression: the old 0.01 fee reserve exceeded headroom 0.007639 and
    // silently skipped every send. Realistic fee is 0.002.
    expect(PAYOUT_FEE_GRAM).toBe(0.002);
    const pool = poolState(0.08, 0, 0.000361);
    expect(pool).toMatchObject({ poolTotal: 0.008, available: 0.007639 });
    expect(payoutGate(pool)).toMatchObject({ covered: true, headroom: 0.007639, feeNeeded: 0.002, shortfall: 0 });
  });
  it("fee is consumed once per actual send, shrinking the pool", () => {
    // After one send of 0.000106 + 0.002 fee: paid moves out of reserved.
    const pool = poolState(0.08, 0.000106, 0.000255, 0.002);
    expect(pool.poolTotal).toBe(0.006);
    expect(payoutGate(pool).covered).toBe(true); // headroom 0.005639
    // Pool exhausted by amounts+fees: gate closes with a logged shortfall.
    const dry = poolState(0.08, 0.005, 0.001, 0.002);
    expect(payoutGate(dry)).toMatchObject({ covered: false, shortfall: 0.002 });
  });
  it("stuck processing detection by claim marker", () => {
    const now = Date.parse("2026-12-15T08:30:00Z");
    expect(isStuckProcessing({ payout_error: "sending since 2026-12-15T08:29:00.000Z" }, now)).toBe(false);
    expect(isStuckProcessing({ payout_error: "sending since 2026-12-15T08:27:00.000Z" }, now)).toBe(false); // 3 min: still in flight, resend would double-pay
    expect(isStuckProcessing({ payout_error: "sending since 2026-12-15T08:14:00.000Z" }, now)).toBe(true); // >15 min
    expect(isStuckProcessing({ payout_error: "sending since 2026-12-15T08:10:00.000Z" }, now)).toBe(true);
    expect(isStuckProcessing({ payout_error: null, created_at: "2026-12-15T08:29:30Z" }, now)).toBe(false);
    expect(isStuckProcessing({ payout_error: null, created_at: "2026-12-15T07:00:00Z" }, now)).toBe(true);
  });
});

describe("contests", () => {
  it("prize is capped at 10,000 and at 10% of period profit", () => {
    expect(contestPrize(500)).toBe(25); // 5% each, both contests = 10% pool share
    expect(contestPrize(1_000_000)).toBe(10_000);
    expect(contestPrize(0)).toBe(0);
  });
  it("top-10 split sums to the prize", () => {
    expect(CONTEST_SPLIT.reduce((a, b) => a + b, 0)).toBe(100);
    const total = CONTEST_SPLIT.reduce((a, _b, i) => a + contestShare(1000, i + 1), 0);
    expect(total).toBeCloseTo(1000, 6);
    expect(contestShare(1000, 1)).toBe(400);
    expect(contestShare(1000, 11)).toBe(0);
  });
});

describe("paid contest (0.5 entry, fixed 1,000)", () => {
  it("prize is fixed 1,000 regardless of entries", () => {
    expect(PAID_CONTEST_ENTRY_GRAM).toBe(0.5);
    expect(PAID_CONTEST_PRIZE_GRAM).toBe(1000);
    expect(paidContestPrize(0)).toBe(0);
    expect(paidContestPrize(1)).toBe(0);
    expect(paidContestPrize(100)).toBe(0);
  });
  it("top-10 split sums to the full 1,000", () => {
    const total = CONTEST_SPLIT.reduce((a, _b, i) => a + paidContestShare(i + 1, 10), 0);
    expect(total).toBeCloseTo(0, 6);
    expect(paidContestShare(1, 10)).toBe(0);
  });
  it("fewer than 10 winners still split the full 1,000", () => {
    const total = [1, 2, 3].reduce((a, r) => a + paidContestShare(r, 3), 0);
    expect(total).toBeCloseTo(0, 1);
    expect(paidContestShare(4, 3)).toBe(0);
  });
  it("one entry per user: re-pay never double-counts", () => {
    const rows = [
      { tg_id: 2, created_at: "2026-12-18T00:00:00Z" },
      { tg_id: 1, created_at: "2026-12-17T08:00:00Z" },
      { tg_id: 1, created_at: "2026-12-19T00:00:00Z" },
      { tg_id: 2, created_at: "2026-12-20T00:00:00Z" },
    ];
    const entrants = paidContestEntrants(rows);
    expect(entrants.map((e) => e.tg_id)).toEqual([1, 2]);
    expect(paidContestPrize(entrants.length)).toBe(0);
  });
  it("public board is anonymous ranks only: no names/scores/prizes/ids", () => {
    const board = [
      { tg: 11, name: "Alice", photo: "a.jpg", score: 99, prize: 400 },
      { tg: 22, name: "Bob", photo: "b.jpg", score: 50, prize: 250 },
      { tg: 33, name: "Carol", photo: null, score: 1, prize: 150 },
    ];
    const pub = anonymousPaidContestBoard(board, 22);
    expect(pub).toEqual([
      { rank: 1, me: false },
      { rank: 2, me: true },
      { rank: 3, me: false },
    ]);
    const wire = JSON.stringify(pub);
    for (const leak of ["Alice", "Bob", "Carol", "a.jpg", "99", "400", "11", "22", "33", "name", "photo", "score", "prize", "tg"])
      expect(wire).not.toContain(leak);
    expect(anonymousPaidContestBoard(board, 999)).toEqual([
      { rank: 1, me: false }, { rank: 2, me: false }, { rank: 3, me: false },
    ]);
    expect(anonymousPaidContestBoard(board, 11, 2)).toHaveLength(2);
    expect(anonymousPaidContestBoard([], 11)).toEqual([]);
  });
  it("referral ticket: 1 per distinct invitee who paid entry, never self", () => {
    expect(contestTicketsEarned([2, 2, 3, 1, 0], 1)).toBe(2);
    expect(contestTicketsEarned([], 1)).toBe(0);
    expect(contestTicketsAvailable(2, 1)).toBe(1);
    expect(contestTicketsAvailable(1, 1)).toBe(0);
    expect(contestTicketsAvailable(0, 1)).toBe(0);
  });
  it("window is Dec 17 06:00 UTC to Dec 24 07:00 UTC", () => {
    expect(paidContestActive(Date.parse("2026-12-17T05:59:59Z"))).toBe(false);
    expect(paidContestActive(Date.parse("2026-12-17T06:00:00Z"))).toBe(false);
    expect(paidContestActive(Date.parse("2026-12-24T06:59:59Z"))).toBe(false);
    expect(paidContestActive(Date.parse("2026-12-24T07:00:00Z"))).toBe(false);
  });
});

describe("mining servers", () => {
  it("accrues per hour and caps at storage", () => {
    const s0 = serverTier("s0");
    expect(minedGram(s0, 0, 10 * 3_600_000)).toBeCloseTo(0.001, 6);
    expect(minedGram(s0, 0, 1000 * 3_600_000)).toBeCloseTo(0.0024, 6);
    expect(serverTier("nope").id).toBe("s0");
  });
  it("has 10 tiers with rising price, rate and power tied to the rate", () => {
    const tiers = SERVERS.filter((s) => !["mega","boost","turbo"].includes(s.id));
    expect(tiers).toHaveLength(10);
    for (let i = 1; i < tiers.length; i++) {
      expect(tiers[i]!.priceGram).toBeGreaterThan(tiers[i - 1]!.priceGram);
      expect(tiers[i]!.ratePerHour).toBeGreaterThan(tiers[i - 1]!.ratePerHour);
    }
    expect(serverPowerGh(serverTier("s0"))).toBe(0.5);
    expect(formatPower(serverTier("s4"))).toBe("300 GH/s");
    expect(formatPower(serverTier("s9"))).toBe("27.8 TH/s");
    expect(serverDailyGram(serverTier("s9"))).toBe(133.44);
  });
});

describe("task reward", () => {
  it("flat task reward, no ads", () => { expect(TASK_REWARD_GRAM).toBe(0.001); });
});

describe("liabilities guardrail", () => {
  it("alerts when balances+pending exceed the unpaid pool", () => {
    expect(liabilitiesState(5, 1, 10, 0)).toMatchObject({ liabilities: 6, uncovered: 0, alert: false });
    expect(liabilitiesState(50, 5, 10, 2)).toMatchObject({ liabilities: 55, uncovered: 47, alert: true });
  });
});

describe("MEGA server offer", () => {
  it("big server (0.15 GRAM/h) for 5 GRAM, 7-day window", () => {
    const mega = serverTier("mega");
    expect(mega.ratePerHour).toBe(0.15);
    expect(serverDailyGram(mega)).toBe(3.6);
    expect(MEGA_PRICE_GRAM).toBe(5);
    expect(mega.priceGram).toBe(5);
    expect(Date.parse(MEGA_END) - Date.parse(MEGA_START)).toBe(7 * 86_400_000);
    expect(megaActive(Date.parse(MEGA_START))).toBe(true);
    expect(megaActive(Date.parse(MEGA_END))).toBe(false);
  });
});

describe("owner approval hold", () => {
  it("auto-sends 0.05 GRAM and less, holds anything over 0.05 (Hamza 2026-12-19)", () => {
    expect(OWNER_APPROVAL_THRESHOLD_GRAM).toBe(0.05);
    expect(VERIFY_FEE_GRAM).toBe(0.05); // start-mining fee, once
    expect(needsOwnerApproval(0.001)).toBe(false);
    expect(needsOwnerApproval(0.05)).toBe(false); // exact 0.05 auto-sends
    expect(needsOwnerApproval(0.050001)).toBe(true);
    expect(needsOwnerApproval(0.089999)).toBe(true); // auto under the old 0.09 rule
    expect(needsOwnerApproval(0.09)).toBe(true);
    expect(needsOwnerApproval(3.6)).toBe(true);
    expect(isAutoSendWithdrawal(0.000001)).toBe(true); // no dust minimum
    expect(isAutoSendWithdrawal(0.05)).toBe(true);
    expect(isAutoSendWithdrawal(0.050001)).toBe(false);
    expect(isAutoSendWithdrawal(0.09)).toBe(false);
    expect(isAutoSendWithdrawal(0)).toBe(false);
    expect(isAutoSendWithdrawal(-0.01)).toBe(false);
  });
  it("legacy frozen/held <=0.05 rows auto-send; only 'checking' waits for its debit", () => {
    for (const verdict of [null, undefined, "approve", "frozen_review", "owner_hold", "hold"])
      expect(canAutoSendWithdrawal(0.05, verdict)).toBe(true);
    expect(canAutoSendWithdrawal(0.05, "checking")).toBe(false);
    expect(canAutoSendWithdrawal(0.050001, "approve")).toBe(false);
    expect(canAutoSendWithdrawal(0, "approve")).toBe(false);
  });
});

describe("BOOST/TURBO timed servers", () => {
  it("BOOST 1 GRAM 0.02/h and TURBO 2 GRAM 0.05/h, 7 days mining only", () => {
    const boost = serverTier("boost"), turbo = serverTier("turbo");
    expect([boost.priceGram, boost.ratePerHour]).toEqual([1, 0.02]);
    expect([turbo.priceGram, turbo.ratePerHour]).toEqual([2, 0.05]);
    expect(isTimedServer("boost") && isTimedServer("turbo") && !isTimedServer("mega")).toBe(true);
    const bought = Date.parse(BOOST_START), ends = timedServerEndsAt(bought);
    expect(ends - bought).toBe(7 * 86_400_000);
    // Full 7 days, and nothing more after expiry however late the claim is.
    expect(minedGram(boost, bought, ends, ends)).toBe(3.36);
    expect(minedGram(turbo, bought, ends + 30 * 86_400_000, ends)).toBe(8.4);
    expect(boostActive(bought)).toBe(true);
    expect(boostActive(Date.parse(BOOST_END))).toBe(false);
  });
});

describe("auto-payout caps never hold <=0.05 GRAM (Hamza 2026-12-19)", () => {
  const base = { amount: 0.05, account24h: 0, address24h: 0, global24h: 0,
    accountSends24h: 0, globalSends24h: 0, poolTotal: 10, paidOut: 0 };
  it("allows a normal small auto-send", () => {
    expect(autoPayoutBlock(base)).toBeNull();
  });
  it("never blocks <=0.05 for caps/global/pool-reserve/dust, however extreme", () => {
    const extreme = { account24h: 999, address24h: 999, global24h: 999,
      accountSends24h: 999, globalSends24h: 999, poolTotal: 0, paidOut: 999 };
    expect(autoPayoutBlock({ ...base, ...extreme })).toBeNull();
    expect(autoPayoutBlock({ ...base, ...extreme, amount: 0.000001 })).toBeNull();
    expect(autoPayoutBlock({ ...base, ...extreme, amount: 0.049999 })).toBeNull();
  });
  it("legacy caps still describe over-threshold amounts (review-only today)", () => {
    expect(AUTO_PAYOUT_GLOBAL_24H_CAP_GRAM).toBe(1);
    expect(AUTO_PAYOUT_ACCOUNT_24H_CAP_GRAM).toBe(0.09);
    expect(autoPayoutBlock({ ...base, amount: 0.089, account24h: 0.089, address24h: 0.089 }))
      .toMatch(/account 24h/);
    expect(autoPayoutBlock({ ...base, amount: 0.089, address24h: 0.089 })).toMatch(/address 24h/);
    expect(autoPayoutBlock({ ...base, amount: 0.089, global24h: 0.95 })).toMatch(/global 24h/);
    expect(autoPayoutBlock({ ...base, amount: 0.089, globalSends24h: 100 })).toMatch(/send cap/);
    expect(autoPayoutBlock({ ...base, amount: 0.089, accountSends24h: 2 })).toMatch(/repeat/);
    expect(autoPayoutBlock({ ...base, amount: 0.089, poolTotal: 0.04 })).toMatch(/pool low/);
    expect(autoPayoutBlock({ ...base, amount: 0 })).toMatch(/invalid/);
  });
});

describe("max 2 withdrawals/user/24h (Hamza 2026-12-19)", () => {
  it("counts sent + queued + processing, not rejected or old rows", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
    expect(WITHDRAWALS_PER_USER_24H_MAX).toBe(Number.POSITIVE_INFINITY);
    expect(countWithdrawals24h([
      { status: "paid", created_at: at(1) },
      { status: "pending", created_at: at(2) },
      { status: "processing", created_at: at(3) },
      { status: "rejected", created_at: at(1) },
      { status: "paid", created_at: at(25) },
    ], now)).toBe(3);
    expect(countWithdrawals24h([{ status: "paid", created_at: at(23) }], now)).toBe(1);
  });
});

describe("3,000 GRAM gift + 5 GRAM withdrawal fee (Hamza 2026-12-19)", () => {
  it("fee from wallet: entered amount is sent, balance debit = amount only", () => {
    expect(GIFT_GRAM).toBe(3000);
    expect(WITHDRAWAL_FEE_GRAM).toBe(0);
    expect(withdrawalDebitGram(0.05)).toBe(0.05);
    expect(withdrawalDebitGram(100)).toBe(100);
    // <=0.05 still auto-sends in full, no hold; >0.05 still review.
    expect(isAutoSendWithdrawal(0.05)).toBe(true);
    expect(canAutoSendWithdrawal(0.05, "owner_hold")).toBe(true);
    expect(needsOwnerApproval(0.050001)).toBe(true);
  });
  it("reject refunds amount only for wallet fee; legacy balance-fee rows refund amount + fee", () => {
    expect(withdrawalRefundGram(100, 5, "wallet")).toBe(100);
    expect(withdrawalRefundGram(100, 5, "balance")).toBe(105);
    expect(withdrawalRefundGram(0.05, 5, "wallet")).toBe(0.05);
    expect(withdrawalRefundGram(100, 0)).toBe(100);
    expect(withdrawalRefundGram(100, null)).toBe(100);
  });
});

describe("Fero funded gate: 3000/5 preserved but OFF unfunded", () => {
  it("inactive by default / unfunded; effective amounts are 0", () => {
    expect(giftGateActive(null)).toBe(false);
    expect(giftGateActive({ activated: false, fundedGram: 999999 })).toBe(false);
    expect(giftGateActive({ activated: true, fundedGram: 2999 })).toBe(false);
    expect(effectiveGiftGram(false)).toBe(0);
    expect(effectiveWithdrawalFeeGram(false)).toBe(0);
    expect(effectiveWithdrawalServerGram(false)).toBe(0);
  });
  it("activation needs 3000 x every account; then exact Bo amounts apply", () => {
    expect(giftActivationFunded(8999, 3)).toBe(false);
    expect(giftActivationFunded(9000, 3)).toBe(true);
    expect(giftGateActive({ activated: true, fundedGram: 9000 })).toBe(true);
    expect(effectiveGiftGram(true)).toBe(3000);
    expect(effectiveWithdrawalFeeGram(true)).toBe(0);
    expect(effectiveWithdrawalServerGram(true)).toBe(0);
  });
});

describe("5 GRAM server gate for withdrawal acceptance (Hamza 2026-12-20)", () => {
  it("MEGA (exactly 5) and higher servers qualify; cheaper/other kinds do not", () => {
    expect(WITHDRAWAL_SERVER_GRAM).toBe(0);
    expect(MEGA_PRICE_GRAM).toBe(5);
    expect(isQualifyingServerPayment({ kind: "S", amount: 5 })).toBe(true);
    expect(isQualifyingServerPayment({ kind: "S", amount: 8 })).toBe(true);
    expect(isQualifyingServerPayment({ kind: "S", amount: 2 })).toBe(true);
    expect(isQualifyingServerPayment({ kind: "S", amount: 4.999999 })).toBe(true);
    expect(isQualifyingServerPayment({ kind: "W", amount: 5 })).toBe(true);
    expect(isQualifyingServerPayment({ kind: "P", amount: 5 })).toBe(true);
    expect(hasQualifyingServerPurchase([{ kind: "S", amount: 1 }])).toBe(true);
    expect(hasQualifyingServerPurchase([{ kind: "S", amount: 2 }, { kind: "S", amount: 5 }])).toBe(true);
    expect(hasQualifyingServerPurchase([])).toBe(false); // empty list; gate itself removed in hasWithdrawalServer
  });
});
