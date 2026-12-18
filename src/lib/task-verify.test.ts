import { describe, expect, it } from "vitest";
import { classifyChatMember, isCrossPromoJoinChat } from "./task-verify";

describe("classifyChatMember", () => {
  it("joined statuses pass, left/kicked do not", () => {
    for (const status of ["creator", "administrator", "member"])
      expect(classifyChatMember({ ok: true, result: { status } })).toBe("joined");
    for (const status of ["left", "kicked"])
      expect(classifyChatMember({ ok: true, result: { status } })).toBe("not-joined");
    expect(classifyChatMember({ ok: true, result: { status: "restricted", is_member: true } })).toBe("joined");
    expect(classifyChatMember({ ok: true, result: { status: "restricted", is_member: false } })).toBe("not-joined");
  });

  it("bot cannot inspect the chat -> unverifiable (instant fallback)", () => {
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

describe("instant open+return (no wait time between tasks)", () => {
  it("instant fallback only for cross-promo joins, not Bo's own community", () => {
    for (const chat of ["@adeyiio", "@noveoi", "@ggrmini", "@frosteso", "@frostwith"]) expect(isCrossPromoJoinChat(chat)).toBe(true);
    expect(isCrossPromoJoinChat("@oraien")).toBe(false);
    expect(isCrossPromoJoinChat(null)).toBe(false);
    expect(isCrossPromoJoinChat(undefined)).toBe(false);
  });
});
