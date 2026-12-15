import { describe, expect, it } from "vitest";
import { CONTEST_SPLIT, contestPrize, contestShare, minedGram, poolState, serverTier } from "./hor-economy";

describe("payout pool", () => {
  it("funds 1 GRAM per 10 GRAM profit", () => {
    expect(poolState(100, 0, 0)).toMatchObject({ poolTotal: 10, available: 10 });
    expect(poolState(100, 4, 1).available).toBe(5);
    expect(poolState(10, 5, 0).available).toBe(0);
  });
});

describe("contests", () => {
  it("prize is capped at 10,000 and at 10% of period profit", () => {
    expect(contestPrize(500)).toBe(50);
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
});
