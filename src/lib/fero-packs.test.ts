import { describe, expect, it } from "vitest";
import { PACKS, packsActive, packTier, serverTier, timedServerEndsAt } from "./boo-economy";
describe("Fero graduated packs", () => {
  it("prices 0.1 to 25 with disclosed 30-day totals", () => {
    expect(PACKS.map(p=>p.priceGram)).toEqual([0.1,0.25,0.5,1,2,5,10,25]);
    expect(PACKS.map(p=>p.totalGram)).toEqual([0.21,0.55,1.05,2.25,4.8,13.5,30,80]);
    for (const p of PACKS) expect(Math.round(p.dailyGram*30*100)/100).toBe(p.totalGram);
  });
  it("extras and expiry", () => {
    expect(PACKS.map(p=>p.passDays)).toEqual([0,7,7,7,30,30,60,90]);
    expect(PACKS.map(p=>p.taskHours)).toEqual([0,0,0,0,0,24,72,168]);
    expect(serverTier("pack10").priceGram).toBe(10);
    expect(packTier("pack5")?.taskHours).toBe(24);
    expect(timedServerEndsAt(0,"pack10")).toBe(30*86400000);
    expect(packsActive(Date.parse("2026-12-26T00:00:00Z"))).toBe(true);
    expect(packsActive(Date.parse("2027-01-01T00:00:00Z"))).toBe(false);
  });
});
