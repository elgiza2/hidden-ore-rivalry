import { describe, expect, it } from "vitest";
import { TASK_OPEN_WAIT_MS, classifyChatMember, isCrossPromoJoinChat, isServerVerifiedTask, taskWaitLeftMs } from "./task-verify";

describe("classifyChatMember", () => {
  it("joined statuses pass, left/kicked do not", () => {
    for (const status of ["creator", "administrator", "member"])
      expect(classifyChatMember({ ok: true, result: { status } })).toBe("joined");
    for (const status of ["left", "kicked"])
      expect(classifyChatMember({ ok: true, result: { status } })).toBe("not-joined");
    expect(classifyChatMember({ ok: true, result: { status: "restricted", is_member: true } })).toBe("joined");
    expect(classifyChatMember({ ok: true, result: { status: "restricted", is_member: false } })).toBe("not-joined");
  });

  it("bot cannot inspect the chat -> unverifiable (timed fallback)", () => {
    for (const description of [
      "Bad Request: chat not found",
      "Bad Request: member list is inaccessible",
      "Forbidden: bot is not a member of the channel chat",
      "Bad Request: CHAT_ADMIN_REQUIRED",
      "Bad Request: not enough rights to get chat member",
    ]) {
      const error_code = description.startsWith("Forbidden") ? 403 : 400;
      expect(classifyChatMember({ ok: false, error_code, description })).toBe("unverifiable");
    }
  });

  it("unknown user means not joined, transient failures retry", () => {
    expect(classifyChatMember({ ok: false, error_code: 400, description: "Bad Request: user not found" })).toBe("not-joined");
    expect(classifyChatMember({ ok: false, error_code: 429, description: "Too Many Requests: retry after 5" })).toBe("retry");
    expect(classifyChatMember({ ok: false, error_code: 500, description: "Internal Server Error" })).toBe("retry");
    expect(classifyChatMember({ ok: false })).toBe("retry");
    expect(classifyChatMember({ ok: true, result: {} })).toBe("retry");
  });
});

describe("timed open+return", () => {
  it("waits the full window from open, then clears", () => {
    const opened = 1_000_000;
    expect(taskWaitLeftMs(opened, opened)).toBe(TASK_OPEN_WAIT_MS);
    expect(taskWaitLeftMs(opened, opened + TASK_OPEN_WAIT_MS - 1)).toBe(1);
    expect(taskWaitLeftMs(opened, opened + TASK_OPEN_WAIT_MS)).toBe(0);
    expect(taskWaitLeftMs(null, opened)).toBe(TASK_OPEN_WAIT_MS);
    expect(taskWaitLeftMs(undefined, opened)).toBe(TASK_OPEN_WAIT_MS);
  });

  it("join and FIGGO-open tasks are server-verified, open-bot tasks are timed", () => {
    expect(isServerVerifiedTask({ url: "https://t.me/noveoi", chat_id: "@noveoi" })).toBe(true);
    expect(isServerVerifiedTask({ url: "https://t.me/micaxabot?startapp=home", chat_id: null })).toBe(true);
    expect(isServerVerifiedTask({ url: "https://t.me/gramcraftiobot?startapp=home", chat_id: null })).toBe(false);
    expect(isServerVerifiedTask({ url: "https://t.me/PawMineAppBot?startapp=home", chat_id: null })).toBe(false);
    expect(isServerVerifiedTask({ url: "https://ceyo.si", chat_id: null })).toBe(false);
  });

  it("timed fallback only for cross-promo joins, not Bo's own community", () => {
    for (const chat of ["@adeyiio", "@noveoi", "@ggrmini"]) expect(isCrossPromoJoinChat(chat)).toBe(true);
    expect(isCrossPromoJoinChat("@oraien")).toBe(false);
    expect(isCrossPromoJoinChat(null)).toBe(false);
    expect(isCrossPromoJoinChat(undefined)).toBe(false);
  });
});
