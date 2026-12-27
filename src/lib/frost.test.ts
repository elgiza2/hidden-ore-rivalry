import { describe, expect, it } from "vitest";
import {
  FROST_AUTO_BATCH_SIZE,
  FROST_AUTO_GROUP_INTERVAL_MS,
  FROST_AUTO_GROUP_SIZE,
  FROST_BROADCAST_DONE_MEMO,
  FROST_BROADCAST_DONE_SOURCE,
  FROST_BROADCAST_ID,
  FROST_BROADCAST_SOURCE,
  FROST_BUTTON,
  FROST_CAPTION,
  FROST_COMMUNITY_CHAT,
  FROST_COMMUNITY_TASK_TITLE,
  FROST_COMMUNITY_URL,
  FROST_TASK_TITLE,
  FROST_URL,
  FROST_VIDEO_URL,
  FROST_WITHDRAWALS_CHAT,
  FROST_WITHDRAWALS_TASK_TITLE,
  FROST_WITHDRAWALS_URL,
  frostAutoBatchPlan,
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

describe("Frost video broadcast copy", () => {
  it("is the exact fully bold caption, ending in a lone #p line", () => {
    expect(FROST_VIDEO_URL).toBe("https://fero-mine.elgizastone.workers.dev/frost-sunrise-2026-12-27.webp");
    expect(FROST_CAPTION).toBe([
      "<b>FROST</b>",
      "",
      "<b>Mine with the sunrise.</b>",
      "",
      "<b>Start mining, collect often, and invite friends to grow together.</b>",
      "",
      "<b>The one-time 0.05 GRAM mining start fee applies if not already paid.</b>",
      "",
      "#p",
    ].join("\n"));
    const lines = FROST_CAPTION.split("\n");
    expect(lines.at(-1)).toBe("#p");
    expect(lines.at(-2)).toBe("");
    for (const line of lines.filter((l) => l && l !== "#p")) {
      expect(line).toMatch(/^<b>.+<\/b>$/);
    }
    expect(FROST_CAPTION).not.toContain("http");
    expect(FROST_CAPTION).not.toContain("t.me");
    expect(FROST_CAPTION).not.toContain("@");
    expect(FROST_CAPTION.toLowerCase()).not.toContain("frostbot");
    // No emoji anywhere in the caption.
    expect(FROST_CAPTION).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("single button reads Mine now (green) to Hamza's exact link", () => {
    expect(FROST_BUTTON).toBe("[Mine now #g]");
    expect(parseButtonDef(FROST_BUTTON)).toEqual({ text: "Mine now", style: "success" });
    expect(FROST_URL).toBe("https://t.me/Treoibot?startapp=home");
  });
});

describe("Frost broadcast dedupe", () => {
  it("fresh 2026-12-22 campaign id/source, distinct from the launch broadcast", () => {
    expect(FROST_BROADCAST_ID).toBe("frost-sunrise-2026-12-27");
    expect(FROST_BROADCAST_SOURCE).toBe("frost_sunrise_broadcast");
    expect(FROST_BROADCAST_SOURCE).not.toBe("frost_broadcast");
    expect(FROST_BROADCAST_DONE_SOURCE).toBe("frost_sunrise_broadcast_done");
    expect(FROST_BROADCAST_DONE_MEMO).toBe("frost-sunrise-2026-12-27:done");
  });

  it("memo is stable per user and distinct across users", () => {
    expect(frostBroadcastMemo(42)).toBe("frost-sunrise-2026-12-27:42");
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

describe("Frost broadcast auto-start batching", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it("first tick claims at most one batch and reports remaining", () => {
    const plan = frostAutoBatchPlan(ids(250), []);
    expect(plan.batch).toHaveLength(FROST_AUTO_BATCH_SIZE);
    expect(plan.batch[0]).toBe(1);
    expect(plan.total).toBe(250);
    expect(plan.alreadyMarked).toBe(0);
    expect(plan.remainingBefore).toBe(250);
    expect(plan.remaining).toBe(150);
    expect(plan.done).toBe(false);
  });

  it("later ticks skip marked users; the last batch is done", () => {
    const plan = frostAutoBatchPlan(ids(250), ids(200));
    expect(plan.batch).toEqual(ids(250).slice(200));
    expect(plan.alreadyMarked).toBe(200);
    expect(plan.remaining).toBe(0);
    expect(plan.done).toBe(true);
  });

  it("everyone marked (or no users) plans an empty, done batch", () => {
    expect(frostAutoBatchPlan(ids(3), ids(3))).toMatchObject({ batch: [], remaining: 0, done: true });
    expect(frostAutoBatchPlan([], [])).toMatchObject({ batch: [], total: 0, remaining: 0, done: true });
  });

  it("duplicates and empty ids never inflate the batch or totals", () => {
    const plan = frostAutoBatchPlan([5, 5, 0, 6, 7], [6], 10);
    expect(plan.batch).toEqual([5, 7]);
    expect(plan.total).toBe(3);
    expect(plan.alreadyMarked).toBe(1);
  });

  it("pacing stays under Telegram's ~30 msg/s broadcast limit", () => {
    const maxPerSecond = FROST_AUTO_GROUP_SIZE / (FROST_AUTO_GROUP_INTERVAL_MS / 1000);
    expect(maxPerSecond).toBeLessThanOrEqual(25);
    expect(FROST_AUTO_BATCH_SIZE).toBe(100);
  });

  it("completion marker cannot collide with a per-user marker or count", () => {
    expect(FROST_BROADCAST_DONE_MEMO).not.toBe(frostBroadcastMemo(0));
    expect(FROST_BROADCAST_DONE_SOURCE).not.toBe(FROST_BROADCAST_SOURCE);
  });
});
