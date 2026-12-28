import { describe, expect, it } from "vitest";
import { FROST_SUNRISE_BUTTON, FROST_SUNRISE_CAPTION, frostSunriseBroadcastMemo } from "./frost-sunrise-broadcast";
describe("Frost sunrise broadcast", () => {
  it("clean bold dedupe", () => {
    expect(FROST_SUNRISE_CAPTION).toContain("<b>FROST</b>");
    expect(FROST_SUNRISE_CAPTION).toContain("0.05 GRAM");
    expect(FROST_SUNRISE_CAPTION.endsWith("\n\n#p")).toBe(true);
    expect(FROST_SUNRISE_CAPTION).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(FROST_SUNRISE_BUTTON).toBe("[Mine now #g]");
    expect(frostSunriseBroadcastMemo(42)).toBe("frost-sunrise-2026-12-27:42");
  });
});
