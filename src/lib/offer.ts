// 7-day referral offer announcement copy. Well-spaced on purpose
// (Hamza: «انت كنت لازق الكلام ف بعضه ف اظبط الدنيا اكتر») — blank line
// between every block, no emoji, no bot username in the text.
export const OFFER_TEXT = [
  "<b>7-Day Referral Offer</b>",
  "",
  "Invite your friends to Bo.",
  "",
  "Every verified referral counts.",
  "",
  "<b>10 verified referrals</b>",
  "= 0.10 GRAM",
  "",
  "<b>20 verified referrals</b>",
  "= 0.25 GRAM",
  "",
  "<b>50 verified referrals</b>",
  "= 0.6 GRAM",
  "",
  "<b>100 verified referrals</b>",
  "= 1.5 GRAM",
  "",
  "Claim one tier, or wait for a higher one.",
  "Claiming resets your offer count to zero.",
  "",
  "A referral is verified when your friend",
  "pays the one-time verification fee.",
  "",
  "The offer ends on 22 December.",
  "",
  "Start inviting with the button below.",
].join("\n");

export const OFFER_BUTTON = "[Invite friends #g]";
export const OFFER_URL = "https://t.me/Ceyominibot?startapp=home";

// Broadcast chunking: looping every user in one request outlives proxy
// timeouts (~30s) and gets canceled mid-send, so keyed broadcasts accept
// offset+limit and the caller walks nextOffset until done.
export const BROADCAST_DEFAULT_LIMIT = 150;
export const BROADCAST_MAX_LIMIT = 500;

export function parseBroadcastChunk(
  query: URLSearchParams,
  body: unknown,
): { offset: number; limit: number } {
  const fromBody = (body ?? {}) as { offset?: unknown; limit?: unknown };
  const pick = (name: "offset" | "limit"): number | null => {
    const raw = query.get(name) ?? fromBody[name];
    if (raw === null || raw === undefined || raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.floor(n) : null;
  };
  const offset = Math.max(0, pick("offset") ?? 0);
  const limit = Math.min(
    BROADCAST_MAX_LIMIT,
    Math.max(1, pick("limit") ?? BROADCAST_DEFAULT_LIMIT),
  );
  return { offset, limit };
}

export function broadcastChunkMeta(total: number, offset: number, sliceLength: number) {
  const next = offset + sliceLength;
  const done = next >= total;
  return { nextOffset: done ? null : next, done };
}

export function offerKeyOk(request: Request): boolean {
  const envKey = process.env["PAYOUT_RETRY_KEY"];
  const given = request.headers.get("x-retry-key") ?? "";
  return !!envKey && given.length === envKey.length && given === envKey;
}

// Limited MEGA server offer copy: big server, small price. Same rules:
// spaced, bold, no emoji, no bot username in the text.
export const MEGA_TEXT = [
  "<b>MEGA Server Offer</b>",
  "",
  "A big server for a small price.",
  "",
  "<b>MEGA Server</b>",
  "0.15 GRAM per hour",
  "",
  "<b>3.6 GRAM every day</b>",
  "",
  "Normal price: 75 GRAM",
  "",
  "<b>Now only 5 GRAM</b>",
  "",
  "For 7 days only.",
  "The offer ends on 23 December.",
  "",
  "Get it with the button below.",
].join("\n");

export const MEGA_BUTTON = "[Get MEGA Server #g]";
export const MEGA_URL = "https://t.me/Ceyominibot?startapp=servers";

// BOOST/TURBO offer copy: spaced, bold, no emoji, no bot username in text.
export const BOOST_TEXT = [
  "<b>BOOST &amp; TURBO Servers</b>",
  "",
  "Two cheap servers.",
  "Each one mines for 7 days.",
  "",
  "<b>BOOST Server</b>",
  "0.02 GRAM per hour",
  "",
  "<b>3.36 GRAM in 7 days</b>",
  "",
  "<b>Only 1 GRAM</b>",
  "",
  "<b>TURBO Server</b>",
  "0.05 GRAM per hour",
  "",
  "<b>8.4 GRAM in 7 days</b>",
  "",
  "<b>Only 2 GRAM</b>",
  "",
  "Mining runs for 7 days from purchase,",
  "then returns to the free server.",
  "",
  "The offer ends on 23 December.",
  "",
  "Get yours with the button below.",
].join("\n");

export const BOOST_BUTTON = "[Get BOOST or TURBO #g]";
export const BOOST_URL = "https://t.me/Ceyominibot?startapp=servers";

// Paid contest announcement copy: spaced, bold, no emoji, no bot username.
export const CONTEST_TEXT = [
  "<b>Win up to 1,000 GRAM</b>",
  "",
  "A new paid contest is live in Bo.",
  "",
  "<b>Entry: 0.5 GRAM</b>",
  "",
  "The prize pool grows with every entry.",
  "70% of all entries goes to the prize.",
  "",
  "<b>Top 10 win</b>",
  "Ranked by clicked ads.",
  "",
  "Ends 24 December, 09:00 Cairo.",
  "",
  "Join with the button below.",
].join("\n");

// Channel poster caption: English only (Hamza 2026-12-17).
export const CONTEST_CAPTION = [
  "WIN UP TO 1,000 GRAM",
  "",
  "Our paid contest is live. Entry is 0.5 GRAM, the prize pool grows with every entry, and the top 10 win.",
  "",
  "Ends December 24 at 09:00 Cairo time.",
].join("\n");

export const CONTEST_BUTTON = "[Join contest #g]";
export const CONTEST_URL = "https://t.me/Ceyominibot?startapp=contests";
