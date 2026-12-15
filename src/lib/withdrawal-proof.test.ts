import { describe, expect, it } from "vitest";
import { maskedUser, withdrawalProofMarkup, withdrawalProofTestText, withdrawalProofText } from "./withdrawal-proof";

const when = new Date("2026-12-15T11:14:00Z");

describe("withdrawal proof template", () => {
  it("is the fixed clean format, no emoji/username", () => {
    const text = withdrawalProofText(0.000106, maskedUser("Hamza", 6657246146), "abc123", when);
    expect(text).toBe([
      "<b>Withdrawal paid</b>", "",
      "Amount: <b>0.000106 GRAM</b>",
      "User: H••• (…146)",
      "Date: 2026-12-15 11:14 UTC",
      'Proof: <a href="https://tonviewer.com/transaction/abc123">View transaction</a>',
    ].join("\n"));
    expect(text).not.toMatch(/@|[\u{1F300}-\u{1FAFF}]/u);
  });
  it("button is green #g and opens the app via startapp", () => {
    expect(withdrawalProofMarkup().inline_keyboard[0]![0]).toEqual({
      text: "Mine now", style: "success", url: "https://t.me/Ceyominibot?startapp=home",
    });
  });
  it("test post mirrors the template without a fake tx", () => {
    const t = withdrawalProofTestText(when);
    expect(t).toContain("<b>Bo withdrawals</b>");
    expect(t).toContain("Date: 2026-12-15 11:14 UTC");
    expect(t).not.toContain("tonviewer.com/transaction/");
  });
});
