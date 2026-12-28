import { describe, expect, it } from "vitest";
import { proofUser, withdrawalProofMarkup, withdrawalProofTestText, withdrawalProofText } from "./withdrawal-proof";

const when = new Date("2026-12-15T11:14:00Z");

describe("withdrawal proof template", () => {
  it("is the fixed clean format with real username, no emoji", () => {
    const text = withdrawalProofText(0.000106, proofUser("eigiza", "Hamza"), "abc123", when);
    expect(text).toBe([
      "<b>WITHDRAWAL SENT</b>", "",
      "<b>Amount: 0.000106 GRAM</b>",
      "<b>User: @eigiza</b>",
      "",
      "#p",
    ].join("\n"));
    expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(proofUser(null, "Hamza")).toBe("Hamza");
    expect(proofUser("", null)).toBe("User");
  });
  it("buttons side by side: Open app + TON transaction", () => {
    expect(withdrawalProofMarkup("abc123").inline_keyboard).toEqual([[
      { text: "Open app", style: "success", url: "https://t.me/Treoibot?startapp=home" },
      { text: "View transaction", style: "primary", url: "https://tonviewer.com/transaction/abc123" },
    ]]);
  });
  it("test post mirrors the template without a fake tx", () => {
    const t = withdrawalProofTestText(when);
    expect(t).toContain("<b>WITHDRAWAL SENT</b>");
    expect(t).not.toContain("tonviewer.com/transaction/");
  });
});
