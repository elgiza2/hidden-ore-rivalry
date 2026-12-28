import { describe, expect, it } from "vitest";
import { MONTHLY_PRIZE_CAPTION, MONTHLY_PRIZE_IMAGE_URL, MONTHLY_PRIZE_MEMO } from "./monthly-prize-post";
describe("monthly prize post", () => {
  it("approved copy/image/dedupe", () => {
    expect(MONTHLY_PRIZE_CAPTION).toContain("3,000 GRAM");
    expect(MONTHLY_PRIZE_IMAGE_URL).toMatch(/boo-monthly-prize-winner\.webp$/);
    expect(MONTHLY_PRIZE_MEMO).toContain("community:oraien");
  });
});
