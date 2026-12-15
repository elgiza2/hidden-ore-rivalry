import { describe, expect, it } from "vitest";
import DICT from "./i18n-dict";
import { currentLang, pickLang } from "./i18n";

describe("translations", () => {
  it("every entry has English, Russian and Persian", () => {
    for (const [k, v] of Object.entries(DICT)) {
      expect(v.en, k).toBeTruthy();
      expect(v.ru, k).toBeTruthy();
      expect(v.fa, k).toBeTruthy();
    }
  });
});

describe("default language", () => {
  it("is English unless a known language is given", () => {
    expect(currentLang()).toBe("en");
    expect(pickLang()).toBe("en");
    expect(pickLang("de")).toBe("en");
    expect(pickLang("ar")).toBe("ar");
  });
});
