import { describe, expect, it } from "vitest";
import { gameRewardMemo, gameScorePasses, isGameId } from "./games";

describe("factory games", () => {
  it("accepts only the three hub games and their score bars", () => {
    expect(isGameId("tap")).toBe(true);
    expect(isGameId("dice")).toBe(false);
    expect(gameScorePasses("tap", 8)).toBe(true);
    expect(gameScorePasses("tap", 7)).toBe(false);
    expect(gameScorePasses("catch", 10)).toBe(true);
    expect(gameScorePasses("memory", 1)).toBe(true);
    expect(gameRewardMemo(42, "tap", "2026-12-24")).toBe("game:42:tap:2026-12-24");
  });
});
