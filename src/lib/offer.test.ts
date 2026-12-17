import { describe, expect, it } from "vitest";
import { OFFER_TEXT, broadcastChunkMeta, parseBroadcastChunk } from "./offer";

const q = (s: string) => new URLSearchParams(s);

describe("parseBroadcastChunk", () => {
  it("defaults to offset 0, limit 150", () => {
    expect(parseBroadcastChunk(q(""), null)).toEqual({ offset: 0, limit: 150 });
  });

  it("reads query params", () => {
    expect(parseBroadcastChunk(q("offset=300&limit=100"), null)).toEqual({
      offset: 300,
      limit: 100,
    });
  });

  it("reads JSON body when query is empty", () => {
    expect(parseBroadcastChunk(q(""), { offset: 150, limit: 50 })).toEqual({
      offset: 150,
      limit: 50,
    });
  });

  it("query wins over body", () => {
    expect(parseBroadcastChunk(q("offset=10"), { offset: 99, limit: 25 })).toEqual({
      offset: 10,
      limit: 25,
    });
  });

  it("clamps bad values", () => {
    expect(parseBroadcastChunk(q("offset=-5&limit=0"), null)).toEqual({ offset: 0, limit: 1 });
    expect(parseBroadcastChunk(q("offset=abc&limit=99999"), null)).toEqual({
      offset: 0,
      limit: 500,
    });
    expect(parseBroadcastChunk(q(""), { offset: 12.9, limit: "40" })).toEqual({
      offset: 12,
      limit: 40,
    });
  });
});

describe("broadcastChunkMeta", () => {
  it("walks slices until done", () => {
    expect(broadcastChunkMeta(1239, 0, 150)).toEqual({ nextOffset: 150, done: false });
    expect(broadcastChunkMeta(1239, 1200, 39)).toEqual({ nextOffset: null, done: true });
  });

  it("exact final slice is done", () => {
    expect(broadcastChunkMeta(300, 150, 150)).toEqual({ nextOffset: null, done: true });
  });

  it("offset beyond total is done with empty slice", () => {
    expect(broadcastChunkMeta(300, 450, 0)).toEqual({ nextOffset: null, done: true });
  });
});

describe("referral offer copy (joined users, no fee)", () => {
  it("counts joined referrals and never mentions a verification fee", () => {
    expect(OFFER_TEXT).toContain("joined referrals");
    expect(OFFER_TEXT).toContain("no fee");
    expect(OFFER_TEXT.toLowerCase()).not.toContain("verified");
    expect(OFFER_TEXT.toLowerCase()).not.toContain("verification fee");
  });
});
