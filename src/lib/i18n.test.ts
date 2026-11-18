import { describe, expect, it } from "vitest";
import DICT from "./i18n-dict";

describe("translations", () => {
  it("every entry has English, Russian and Persian", () => {
    for (const [k, v] of Object.entries(DICT)) {
      expect(v.en, k).toBeTruthy();
      expect(v.ru, k).toBeTruthy();
      expect(v.fa, k).toBeTruthy();
    }
  });
});
