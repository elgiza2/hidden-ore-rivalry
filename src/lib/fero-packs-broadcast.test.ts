import { describe, expect, it } from "vitest";
import { FERO_PACKS_BUTTON, FERO_PACKS_CAPTION, feroPacksBroadcastMemo } from "./fero-packs-broadcast";
describe("Fero packs broadcast", () => {
  it("clean bold caption, #p before button, no emoji", () => {
    expect(FERO_PACKS_CAPTION.endsWith("\n\n#p")).toBe(true);
    expect(FERO_PACKS_CAPTION).toContain("<b>10 GRAM mines 30 GRAM</b>");
    expect(FERO_PACKS_CAPTION).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(FERO_PACKS_BUTTON).toBe("[Open app #g]");
    expect(feroPacksBroadcastMemo(42)).toBe("fero-packs-2026-12-26b:42");
  });
});
