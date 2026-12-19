import { describe, expect, it } from "vitest";
import {
  PRIZE_REMINDER_TEXT,
  PRIZE_REMINDER_URL,
  prizeReminderBatchPlan,
  prizeReminderMemo,
  prizeReminderRecipientsToSend,
} from "./prize-reminder";
import { initialRoute } from "./start-param";

describe("Bo monthly-prize private reminder", () => {
  it("copy is English, clean, bold, no emoji/raw link/username, fee clear", () => {
    expect(PRIZE_REMINDER_TEXT).toContain("<b>Reminder: your monthly prize</b>");
    expect(PRIZE_REMINDER_TEXT).toContain("You won <b>3,000 GRAM</b>.");
    expect(PRIZE_REMINDER_TEXT).toContain("already in your Bo balance");
    expect(PRIZE_REMINDER_TEXT).toContain("go to <b>Wallet</b>");
    expect(PRIZE_REMINDER_TEXT).toContain("claim your withdrawal");
    expect(PRIZE_REMINDER_TEXT).toContain("<b>Pay the 5 GRAM verification fee</b>");
    expect(PRIZE_REMINDER_TEXT).toContain("from your own wallet first");
    expect(PRIZE_REMINDER_TEXT).not.toMatch(/https?:\/\/|@\w|[\u{1F300}-\u{1FAFF}]/u);
  });
  it("button lands on Wallet via startapp=wallet", () => {
    expect(PRIZE_REMINDER_URL).toBe("https://t.me/Ceyominibot?startapp=wallet");
    expect(initialRoute({ pathname: "/", startParam: "wallet", welcomed: true, adminHandled: false })).toBe("/wallet");
    // New users still see welcome first; admin still wins.
    expect(initialRoute({ pathname: "/", startParam: "wallet", welcomed: false, adminHandled: false })).toBe("/welcome");
  });
  it("dedupe/batch math: nobody twice, <=100 per tick", () => {
    expect(prizeReminderRecipientsToSend([1, 2, 2, 3], [2])).toEqual([1, 3]);
    const plan = prizeReminderBatchPlan([1, 2, 3], [1], 1);
    expect(plan.batch).toEqual([2]);
    expect(plan.remaining).toBe(1);
    expect(plan.done).toBe(false);
    expect(prizeReminderMemo(42)).toBe("prize-reminder-2026-12-19:42");
  });
});
