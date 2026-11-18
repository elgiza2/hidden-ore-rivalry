import { describe, expect, it } from "vitest";
import { paidMinutes, playReward } from "./zro-play";

const min = (n: number) => n * 60_000;
describe("game play rewards", () => {
  it("pays only full minutes", () => expect(paidMinutes(min(2) + 59_000, 0)).toBe(2));
  it("under a minute pays nothing", () => expect(paidMinutes(59_000, 0)).toBe(0));
  it("one session pays at most 10 minutes", () => expect(paidMinutes(min(45), 0)).toBe(10));
  it("a day pays at most 30 minutes", () => expect(paidMinutes(min(10), 25)).toBe(5));
  it("nothing once the daily 30 minutes are used", () => expect(paidMinutes(min(10), 30)).toBe(0));
  it("each minute is 0.002 ZRO and 5 XP", () => expect(playReward(3)).toMatchObject({ zro: 0.006, xp: 15 }));
});
