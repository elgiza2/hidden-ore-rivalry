import { afterEach, describe, expect, it, vi } from "vitest";
import { broadcastSendVideo } from "./broadcast-send";
import { FROST_BUTTON, FROST_CAPTION, FROST_URL, FROST_VIDEO_URL } from "./frost";
import { tgButton } from "./tg-buttons";

const button = [[tgButton(FROST_BUTTON, { url: FROST_URL })]];
const ok = () => new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
const refused = () =>
  new Response(JSON.stringify({ ok: false, description: "Bad Request: failed to get HTTP URL content" }), { status: 400 });

type Call = { method: string; body: any };
function stubFetch(handler: (call: Call, index: number) => Promise<Response> | Response) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    const call = { method: String(url).split("/").at(-1)!, body: JSON.parse(init.body) };
    calls.push(call);
    return handler(call, calls.length - 1);
  }));
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("broadcastSendVideo (Frost video broadcast)", () => {
  it("sends sendVideo with the exact video, HTML caption and single Open Frost button", async () => {
    const calls = stubFetch(() => ok());
    const r = await broadcastSendVideo("test-token", [42], FROST_VIDEO_URL, FROST_CAPTION, button);
    expect(r).toEqual({ sent: 1, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("sendVideo");
    expect(calls[0]!.body).toEqual({
      chat_id: 42,
      video: "https://gram-garden-quest.lovable.app/frost-promo.mp4",
      caption: FROST_CAPTION,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "Open Frost", style: "success", url: "https://t.me/Treoibot?startapp=home" }]],
      },
    });
    expect(FROST_CAPTION.split("\n").at(-1)).toBe("#p");
  });

  it("falls back to text with the same caption/button only after explicit video refusals", async () => {
    const calls = stubFetch((call) => (call.method === "sendVideo" ? refused() : ok()));
    const r = await broadcastSendVideo("test-token", [42], FROST_VIDEO_URL, FROST_CAPTION, button);
    expect(r).toEqual({ sent: 1, failed: 0 });
    // Styled video, plain-button video, then the text fallback.
    expect(calls.map((c) => c.method)).toEqual(["sendVideo", "sendVideo", "sendMessage"]);
    expect(calls[1]!.body.reply_markup.inline_keyboard[0][0]).not.toHaveProperty("style");
    expect(calls[2]!.body).toMatchObject({ chat_id: 42, text: FROST_CAPTION, parse_mode: "HTML" });
    expect(calls[2]!.body.reply_markup.inline_keyboard).toHaveLength(1);
    expect(calls[2]!.body.reply_markup.inline_keyboard[0]).toHaveLength(1);
  });

  it("never falls back on ambiguous network failure (video may have been delivered)", async () => {
    const calls = stubFetch(() => Promise.reject(new Error("network down")));
    const r = await broadcastSendVideo("test-token", [42], FROST_VIDEO_URL, FROST_CAPTION, button);
    expect(r).toEqual({ sent: 0, failed: 1 });
    expect(calls.map((c) => c.method)).not.toContain("sendMessage");
  });

  it("honors 429 retry_after on the video and does not fall back", async () => {
    const calls = stubFetch((_call, i) =>
      i === 0
        ? new Response(JSON.stringify({ ok: false, parameters: { retry_after: 0 } }), { status: 429 })
        : ok());
    const r = await broadcastSendVideo("test-token", [42], FROST_VIDEO_URL, FROST_CAPTION, button);
    expect(r).toEqual({ sent: 1, failed: 0 });
    expect(calls.map((c) => c.method)).toEqual(["sendVideo", "sendVideo"]);
  });
});
