import { describe, expect, it, vi } from "vitest";
import { b64HashToHex, backoffMs, chainBalance, fetchRetry, matchPayoutEvent } from "./ton-chain";

describe("backoffMs", () => {
  it("grows exponentially and honors Retry-After", () => {
    expect(backoffMs(0, null, () => 0)).toBe(2_000);
    expect(backoffMs(2, null, () => 0)).toBe(8_000);
    expect(backoffMs(9, null, () => 0)).toBe(16_000);
    expect(backoffMs(0, 1)).toBe(1000);
    expect(backoffMs(0, 999)).toBe(20_000);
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

describe("matchPayoutEvent", () => {
  const ev = (id: string, amount: number) => ({ event_id: id, actions: [{ type: "TonTransfer",
    TonTransfer: { recipient: { address: "0:abc" }, amount, comment: "Fero payout" } }] });
  it("only matches new events with exact amount/recipient/comment", () => {
    expect(matchPayoutEvent([ev("old", 1000), ev("new", 1000)], new Set(["old"]), "0:abc", 1000)).toBe("new");
    expect(matchPayoutEvent([ev("new", 999)], new Set(), "0:abc", 1000)).toBeNull();
    expect(matchPayoutEvent([ev("new", 1000)], new Set(), "0:xyz", 1000)).toBeNull();
  });
  it("unique per-withdrawal comment distinguishes repeat splits", () => {
    const evc = (id: string, comment: string) => ({ event_id: id, actions: [{ type: "TonTransfer",
      TonTransfer: { recipient: { address: "0:abc" }, amount: 1000, comment } }] });
    const events = [evc("a", "Fero payout aaaaaaaa"), evc("b", "Fero payout bbbbbbbb")];
    expect(matchPayoutEvent(events, new Set(), "0:abc", 1000, "Fero payout bbbbbbbb")).toBe("b");
    expect(matchPayoutEvent(events, new Set(), "0:abc", 1000, "Fero payout cccccccc")).toBeNull();
  });
  it("converts toncenter base64 tx hash to explorer hex", () => {
    expect(b64HashToHex("qls2EthqbBWqY577VrsZre86HhQ8GcT3rxc4u/KkIkc="))
      .toBe("aa5b3612d86a6c15aa639efb56bb19adef3a1e143c19c4f7af1738bbf2a42247");
  });
});

describe("chainBalance provider fallback", () => {
  it("falls back to toncenter v3 when v2 is rate-limited", async () => {
    const fn = vi.fn(async (url: string) =>
      String(url).includes("/api/v3/account")
        ? new Response(JSON.stringify({ balance: "52573967", status: "active" }), { status: 200 })
        : new Response("rate limited", { status: 429 }));
    vi.stubGlobal("fetch", fn);
    try {
      expect(await chainBalance("EQtest")).toBe(52573967n);
      expect(fn.mock.calls.some((c) => String(c[0]).includes("/api/v3/account"))).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });
});
