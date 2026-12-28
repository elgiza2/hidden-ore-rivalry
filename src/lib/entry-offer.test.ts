import { describe, expect, it } from "vitest";
import { MINER_PASS_PRICE_GRAM, MINER_PASS_ENTRY_PRICE_GRAM, ENTRY_OFFER_START, ENTRY_OFFER_END, minerPassPriceGram, minerPassEntryEligible } from "./boo-economy";
describe("Fero entry offer", () => {
  const inside = Date.parse(ENTRY_OFFER_START) + 1000;
  it("first pass is exactly 90% off the real renewal price", () => {
    expect(MINER_PASS_ENTRY_PRICE_GRAM).toBeCloseTo(MINER_PASS_PRICE_GRAM * 0.1, 9);
    expect(minerPassPriceGram(false, inside)).toBe(MINER_PASS_ENTRY_PRICE_GRAM);
  });
  it("renewals and post-window purchases pay full price", () => {
    expect(minerPassPriceGram(true, inside)).toBe(MINER_PASS_PRICE_GRAM);
    expect(minerPassPriceGram(false, Date.parse(ENTRY_OFFER_END))).toBe(MINER_PASS_PRICE_GRAM);
    expect(minerPassEntryEligible(true, inside)).toBe(false);
  });
});
