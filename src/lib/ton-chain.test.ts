import { describe, expect, it, vi } from "vitest";
import { backoffMs, fetchRetry } from "./ton-chain";

describe("backoffMs", () => {
  it("grows exponentially and honors Retry-After", () => {
    expect(backoffMs(0, null, () => 0)).toBe(2_000);
    expect(backoffMs(2, null, () => 0)).toBe(8_000);
    expect(backoffMs(9, null, () => 0)).toBe(30_000);
    expect(backoffMs(0, 5)).toBe(5000);
    expect(backoffMs(0, 999)).toBe(60_000);
  });
});

describe("fetchRetry", () => {
  it("retries 429 then succeeds", async () => {
    vi.useFakeTimers();
    const fn = vi.fn()
      .mockResolvedValueOnce(new Response("slow down", { status: 429, headers: { "retry-after": "1" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const p = fetchRetry("https://tonapi.io/x", {}, 4, fn as any);
    await vi.runAllTimersAsync();
    expect((await p).status).toBe(200);
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it("does not retry 4xx other than 429", async () => {
    const fn = vi.fn().mockResolvedValue(new Response("no", { status: 404 }));
    expect((await fetchRetry("https://tonapi.io/x", {}, 4, fn as any)).status).toBe(404);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
