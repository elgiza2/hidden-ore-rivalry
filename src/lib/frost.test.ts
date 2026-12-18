import { describe, expect, it } from "vitest";
import {
  FROST_BUTTON,
  FROST_COMMUNITY_BUTTON,
  FROST_COMMUNITY_CHAT,
  FROST_COMMUNITY_TASK_TITLE,
  FROST_COMMUNITY_URL,
  FROST_TASK_TITLE,
  FROST_TEXT,
  FROST_URL,
  FROST_WITHDRAWALS_BUTTON,
  FROST_WITHDRAWALS_CHAT,
  FROST_WITHDRAWALS_TASK_TITLE,
  FROST_WITHDRAWALS_URL,
  frostBroadcastMemo,
  frostRecipientsToSend,
} from "./frost";
import { parseButtonDef } from "./tg-buttons";

describe("Frost tasks", () => {
  it("uses Hamza's exact links and the name Frost only", () => {
    expect(FROST_URL).toBe("https://t.me/Treoibot?startapp=home");
    expect(FROST_COMMUNITY_URL).toBe("https://t.me/frosteso");
    expect(FROST_WITHDRAWALS_URL).toBe("https://t.me/frostwith");
    expect(FROST_COMMUNITY_CHAT).toBe("@frosteso");
    expect(FROST_WITHDRAWALS_CHAT).toBe("@frostwith");
    for (const title of [FROST_TASK_TITLE, FROST_COMMUNITY_TASK_TITLE, FROST_WITHDRAWALS_TASK_TITLE]) {
      expect(title).toContain("Frost");
      expect(title.toLowerCase()).not.toContain("frostbot");
    }
  });
});

describe("Frost broadcast copy", () => {
  it("is bold, has no raw link or bot username, and never says Frostbot", () => {
    expect(FROST_TEXT).toContain("<b>Frost Is Live</b>");
    expect(FROST_TEXT).toContain("0.001 GRAM");
    expect(FROST_TEXT).not.toContain("http");
    expect(FROST_TEXT).not.toContain("t.me");
    expect(FROST_TEXT).not.toContain("@");
    expect(FROST_TEXT.toLowerCase()).not.toContain("frostbot");
  });

  it("buttons read Open Frost / Community / Withdrawals", () => {
    expect(parseButtonDef(FROST_BUTTON).text).toBe("Open Frost");
    expect(parseButtonDef(FROST_COMMUNITY_BUTTON).text).toBe("Community");
    expect(parseButtonDef(FROST_WITHDRAWALS_BUTTON).text).toBe("Withdrawals");
  });
});

describe("Frost broadcast dedupe", () => {
  it("memo is stable per user and distinct across users", () => {
    expect(frostBroadcastMemo(42)).toBe(frostBroadcastMemo(42));
    expect(frostBroadcastMemo(42)).not.toBe(frostBroadcastMemo(43));
  });

  it("only unmarked users are sent to; re-running a chunk sends to nobody", () => {
    const slice = [1, 2, 3, 4];
    expect(frostRecipientsToSend(slice, [])).toEqual([1, 2, 3, 4]);
    expect(frostRecipientsToSend(slice, [2, 4])).toEqual([1, 3]);
    expect(frostRecipientsToSend(slice, slice)).toEqual([]);
  });

  it("collapses duplicates and drops empty ids, preserving order", () => {
    expect(frostRecipientsToSend([3, 0, 1, 3, 2], [2])).toEqual([3, 1]);
  });
});
