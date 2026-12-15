import { describe, expect, it } from "vitest";
import { AD_MILESTONE_ADS, CHEST_ADS, CONTEST_SPLIT, PAYOUT_FEE_GRAM, SERVERS, chestProgress, isStuckProcessing, milestoneProgress, contestPrize, contestShare, formatPower, liabilitiesState, minedGram, payoutGate, poolState, serverDailyGram, serverPowerGh, serverTier } from "./hor-economy";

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
    expect(isStuckProcessing({ payout_error: "sending since 2026-12-15T08:10:00.000Z" }, now)).toBe(true);
    expect(isStuckProcessing({ payout_error: null, created_at: "2026-12-15T08:00:00Z" }, now)).toBe(false);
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

describe("mining servers", () => {
  it("accrues per hour and caps at storage", () => {
    const s0 = serverTier("s0");
    expect(minedGram(s0, 0, 10 * 3_600_000)).toBeCloseTo(0.002, 6);
    expect(minedGram(s0, 0, 1000 * 3_600_000)).toBeCloseTo(0.0048, 6);
    expect(serverTier("nope").id).toBe("s0");
  });
  it("has 10 tiers with rising price, rate and power tied to the rate", () => {
    expect(SERVERS).toHaveLength(10);
    for (let i = 1; i < SERVERS.length; i++) {
      expect(SERVERS[i]!.priceGram).toBeGreaterThan(SERVERS[i - 1]!.priceGram);
      expect(SERVERS[i]!.ratePerHour).toBeGreaterThan(SERVERS[i - 1]!.ratePerHour);
    }
    expect(serverPowerGh(serverTier("s0"))).toBe(1);
    expect(formatPower(serverTier("s4"))).toBe("750 GH/s");
    expect(formatPower(serverTier("s9"))).toBe("125 TH/s");
    expect(serverDailyGram(serverTier("s9"))).toBe(600);
  });
});

describe("unlimited ads chest", () => {
  it("cycles every CHEST_ADS clicked ads with no daily cap", () => {
    expect(chestProgress(0)).toBe(0);
    expect(chestProgress(CHEST_ADS - 1)).toBe(CHEST_ADS - 1);
    expect(chestProgress(CHEST_ADS)).toBe(0);
    expect(chestProgress(CHEST_ADS * 7 + 3)).toBe(3);
  });
});

describe("ad milestone", () => {
  it("1000 clicked ads cycle repeats", () => {
    expect(AD_MILESTONE_ADS).toBe(1000);
    expect(milestoneProgress(999)).toBe(999);
    expect(milestoneProgress(1000)).toBe(0);
    expect(milestoneProgress(2500)).toBe(500);
  });
});

describe("liabilities guardrail", () => {
  it("alerts when balances+pending exceed the unpaid pool", () => {
    expect(liabilitiesState(5, 1, 10, 0)).toMatchObject({ liabilities: 6, uncovered: 0, alert: false });
    expect(liabilitiesState(50, 5, 10, 2)).toMatchObject({ liabilities: 55, uncovered: 47, alert: true });
  });
});
