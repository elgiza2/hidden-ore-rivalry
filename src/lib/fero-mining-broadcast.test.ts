import { describe, expect, it } from "vitest";
import { FERO_MINING_BUTTON, FERO_MINING_CAPTION, feroMiningBroadcastMemo } from "./fero-mining-broadcast";
describe("Fero mining broadcast", () => { it("clean bold dedupe", () => { expect(FERO_MINING_CAPTION).toContain("<b>"); expect(FERO_MINING_CAPTION.endsWith("#p")).toBe(true); expect(FERO_MINING_BUTTON).toBe("[Mine now #g]"); expect(feroMiningBroadcastMemo(42)).toBe("fero-mining-2026-12-26:42"); }); });
