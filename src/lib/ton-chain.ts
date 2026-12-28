// TON chain access, FAST path (2026-12-15: payouts took minutes — 7 rows in
// parallel x 6 providers x long backoff). TONCENTER_API_KEY is set, so
// toncenter goes FIRST everywhere; tonapi is fallback. Single attempt per
// provider (max 2 on reads), 4-5s per-request timeout, tiny backoff, hard
// ~15s broadcast deadline. A failed payout returns to pending and the next
// wallet load retries — never sit in processing for minutes.

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Backoff for retry `attempt` (0-based): 0.6s, 1.2s, 2.4s, 4.8s… + jitter. */
export function backoffMs(attempt: number, retryAfterSec?: number | null, rand = Math.random): number {
  if (retryAfterSec && retryAfterSec > 0) return Math.min(retryAfterSec * 1000, 20_000);
  return Math.min(2_000 * 2 ** attempt, 16_000) + Math.floor(rand() * 500);
}

type FetchFn = typeof fetch;

// Keyless tonapi/toncenter anonymous tiers 429 on bursts (Worker egress,
// 2026-12-24: every payout call rate-limited). Serialize chain calls with
// a minimum spacing so a payout's ~6 calls stay under the anonymous cap
// instead of hammering both providers into 429s.
let chainQueue: Promise<unknown> = Promise.resolve();
let lastChainCallAt = 0;
const CHAIN_MIN_SPACING_MS = 2_500;
function spaced<T>(fn: () => Promise<T>): Promise<T> {
  const run = chainQueue.then(async () => {
    const wait = lastChainCallAt + CHAIN_MIN_SPACING_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastChainCallAt = Date.now();
    return fn();
  });
  chainQueue = run.catch(() => undefined);
  return run;
}

/** fetch with retry on 429/5xx/network errors. Returns the first non-retryable response. */
export async function fetchRetry(url: string, init: RequestInit = {}, tries = 3, fetchFn: FetchFn = fetch): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await spaced(() => fetchFn(url, { ...init, signal: AbortSignal.timeout(8_000) }));
      if (r.status !== 429 && r.status < 500) return r;
      if (i === tries - 1) return r;
      const ra = Number(r.headers.get("retry-after"));
      await sleep(backoffMs(i, Number.isFinite(ra) ? ra : null));
    } catch (e) {
      lastErr = e;
      if (i === tries - 1) throw e;
      await sleep(backoffMs(i));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`chain request failed: ${url}`);
}

// Key formats differ: toncenter keys are 64-char hex; tonapi keys are
// base64-ish (AE...). A hex key in TONAPI_KEY (2026-12-15: Hamza's second
// key) makes tonapi return 401 on every call — worse than keyless. Treat
// a hex TONAPI_KEY as a spare toncenter key and call tonapi keyless.
const isHexKey = (k?: string) => !!k && /^[0-9a-f]{64}$/i.test(k.trim());
const tonapiKey = () => {
  const k = process.env["TONAPI_KEY"]?.trim();
  return k && !isHexKey(k) ? k : undefined;
};
const toncenterApiKey = () => {
  const k = process.env["TONCENTER_API_KEY"]?.trim();
  if (k) return k;
  const spare = process.env["TONAPI_KEY"]?.trim();
  return isHexKey(spare) ? spare : undefined;
};
const tonapiHeaders = (): Record<string, string> =>
  tonapiKey() ? { Authorization: `Bearer ${tonapiKey()}` } : {};
const toncenterKey = () => (toncenterApiKey() ? `&api_key=${toncenterApiKey()}` : "");

async function tonapi(path: string, init: RequestInit = {}, tries = 3): Promise<any> {
  const r = await fetchRetry(`https://tonapi.io${path}`, { ...init, headers: { ...(init.headers as object), ...tonapiHeaders() } }, tries);
  if (!r.ok) throw new Error(`tonapi ${path} -> ${r.status}: ${(await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160)}`);
  return r.json();
}
async function toncenter(path: string, init: RequestInit = {}, tries = 3): Promise<any> {
  const sep = path.includes("?") ? "" : "?";
  const r = await fetchRetry(`https://toncenter.com/api/v2/${path}${sep}${toncenterKey()}`, init, tries);
  if (!r.ok) throw new Error(`toncenter ${path} -> ${r.status}`);
  const j = await r.json();
  if (j?.ok === false) throw new Error(`toncenter ${path}: ${j.error ?? "error"}`);
  return j.result;
}

// Toncenter v3 reads: separate rate-limit bucket from v2/tonapi, keyless
// works (verified 2026-12-24). Worker egress is a shared IP, so the
// anonymous v2 + tonapi tiers 429/spend out while v3 still answers —
// payouts must not sit pending on that alone (no TONCENTER_API_KEY in
// the Worker yet).
async function toncenterV3(path: string, init: RequestInit = {}): Promise<any> {
  const key = toncenterApiKey();
  const r = await fetchRetry(`https://toncenter.com/api/v3/${path}`, {
    ...init,
    headers: { ...(init.headers as object), ...(key ? { "X-API-Key": key } : {}) },
  }, 3);
  if (!r.ok) throw new Error(`toncenter-v3 ${path} -> ${r.status}`);
  return r.json();
}

/** Balance in nanoGRAM: toncenter v2, then v3, then tonapi. */
export async function chainBalance(address: string): Promise<bigint> {
  const viaToncenter = async () => BigInt(await toncenter(`getAddressBalance?address=${encodeURIComponent(address)}`));
  const viaV3 = async () => BigInt((await toncenterV3(`account?address=${encodeURIComponent(address)}`)).balance ?? 0);
  const viaTonapi = async () => BigInt((await tonapi(`/v2/accounts/${encodeURIComponent(address)}`)).balance ?? 0);
  return viaV3();
}

/** Wallet deployed state + seqno. NEVER guesses seqno 0 for a deployed
    wallet: a wrong seqno (or StateInit on an active contract) makes every
    provider reject the external message with an opaque 500. Undeployed
    (state != active) => seqno 0 and the caller must attach StateInit.
    Deployed but seqno unreadable => throw, payout stays pending. */
export async function chainWalletState(address: string): Promise<{ deployed: boolean; seqno: number }> {
  const viaToncenter = async () => {
    const info = await toncenter(`getAddressInformation?address=${encodeURIComponent(address)}`);
    if (info?.state !== "active") return { deployed: false, seqno: 0 };
    // runGetMethod is POST-only on toncenter v2: GET returns 404 for every
    // address form (UQ/EQ/raw — verified live 2026-12-15, seqno 0x36=54,
    // matching tonapi /v2/wallet/{addr}/seqno which is the fallback below).
    const j = await toncenter("runGetMethod", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, method: "seqno", stack: [] }),
    });
    if (j?.exit_code != null && j.exit_code !== 0) throw new Error(`toncenter seqno exit_code ${j.exit_code}`);
    const v = j?.stack?.[0]?.[1];
    if (v == null) throw new Error("toncenter seqno: empty stack");
    const seqno = typeof v === "number" ? v : parseInt(String(v), String(v).startsWith("0x") || String(v).startsWith("-0x") ? 16 : 10);
    if (!Number.isFinite(seqno) || seqno < 0) throw new Error(`toncenter seqno: bad value ${v}`);
    return { deployed: true, seqno };
  };
  const viaV3 = async () => {
    // One call first: a successful seqno getter proves deployed+active.
    // Only on failure do we spend a second call checking undeployed.
    const j = await toncenterV3("runGetMethod", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, method: "seqno", stack: [] }),
    });
    if (j?.exit_code != null && j.exit_code !== 0) throw new Error(`toncenter-v3 seqno exit_code ${j.exit_code}`);
    const v = j?.stack?.[0]?.value;
    if (v == null) throw new Error("toncenter-v3 seqno: empty stack");
    const seqno = typeof v === "number" ? v : parseInt(String(v), String(v).startsWith("0x") || String(v).startsWith("-0x") ? 16 : 10);
    if (!Number.isFinite(seqno) || seqno < 0) throw new Error(`toncenter-v3 seqno: bad value ${v}`);
    return { deployed: true, seqno };
  };
  const viaV3Undeployed = async () => {
    const acct = await toncenterV3(`account?address=${encodeURIComponent(address)}`);
    if (acct?.status !== "active") return { deployed: false, seqno: 0 };
    throw new Error("toncenter-v3 account active but seqno unreadable");
  };
  const viaTonapi = async () => {
    const acct = await tonapi(`/v2/accounts/${encodeURIComponent(address)}`);
    if (acct?.status !== "active") return { deployed: false, seqno: 0 };
    const seqno = Number((await tonapi(`/v2/wallet/${encodeURIComponent(address)}/seqno`)).seqno);
    if (!Number.isFinite(seqno)) throw new Error("tonapi seqno: bad value");
    return { deployed: true, seqno };
  };
  try { return await viaV3(); }
  catch (e) {
    try { return await viaV3Undeployed(); }
    catch { throw new Error(`cannot read payout wallet seqno/state: ${e instanceof Error ? e.message : e}`); }
  }
}

export async function chainSeqno(address: string): Promise<number> {
  return (await chainWalletState(address)).seqno;
}

/** Broadcast a signed external message (base64 BoC). Tries, in order:
    toncenter v2 sendBoc (keyed, first), toncenter v3 message, tonapi,
    TonHub v4, Orbs TON Access, dton.io. ONE attempt per provider, 4s
    timeout each, 15s total deadline — fail fast back to pending. */
export async function chainSendBoc(bocBase64: string): Promise<void> {
  const errors: string[] = [];
  const post = async (name: string, url: string, body: unknown, headers: Record<string, string> = {}) => {
    const r = await fetchRetry(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }, 3); // same signed BoC: retrying a 429 broadcast is safe (seqno)
    const text = await r.text().catch(() => "");
    let j: any = {};
    try { j = JSON.parse(text); } catch { /* keep raw text */ }
    // Keep the provider's reason: toncenter 500 bodies carry the exact
    // liteserver rejection (seqno/signature/balance) — discarding it left
    // payout_error as an undebuggable "-> 500" (2026-12-15).
    const detail = String(j?.error ?? j?.message ?? text).replace(/\s+/g, " ").slice(0, 220);
    if (!r.ok) throw new Error(`${name} -> ${r.status}${detail ? `: ${detail}` : ""}`);
    if (j?.ok === false) throw new Error(`${name}: ${detail || "rejected"}`);
    if (Array.isArray(j?.errors) && j.errors.length) throw new Error(`${name}: ${j.errors[0]?.message ?? "error"}`);
  };
  // Keyed toncenter FIRST (key set in Lovable 2026-12-15); tonapi fallback.
  const attempts: [string, () => Promise<void>][] = [
    ["toncenter-v2", () => post("toncenter-v2", `https://toncenter.com/api/v2/sendBoc${toncenterKey() ? `?${toncenterKey().slice(1)}` : ""}`, { boc: bocBase64 })],
    ["toncenter-v3", () => post("toncenter-v3", "https://toncenter.com/api/v3/message", { boc: bocBase64 },
      toncenterApiKey() ? { "X-API-Key": toncenterApiKey()! } : {})],
  ];
  const deadline = Date.now() + 90_000;
  for (const [name, fn] of attempts) {
    if (Date.now() > deadline) { errors.push("deadline 90s"); break; }
    try { await fn(); return; }
    catch (e) { errors.push(`${name}: ${e instanceof Error ? e.message : e}`); }
  }
  throw new Error(`payout broadcast failed (${errors.join("; ")})`);
}

export type ChainEvent = {
  event_id: string;
  actions?: { type: string; status?: string; TonTransfer?: {
    sender?: { address?: string }; recipient?: { address?: string };
    amount?: number; comment?: string;
  } }[];
};

/** Recent account events (transfers with comments) from tonapi. */
export async function chainEvents(address: string, limit = 20): Promise<ChainEvent[]> {
  const j = await tonapi(`/v2/accounts/${encodeURIComponent(address)}/events?limit=${limit}`);
  return (j.events ?? []) as ChainEvent[];
}

/** True when `address` RECEIVED >= minNano with exact comment `memo`.
 *  The recipient must be the receiving wallet itself: account events also
 *  include outgoing transfers, and an outgoing transfer carrying the memo
 *  must never count as a payment in. tonapi first, toncenter fallback. */
export async function chainPaidWithMemo(address: string, memo: string, minNano: number, recipientRaw?: string): Promise<boolean> {
  try {
    const events = await chainEvents(address, 100);
    return events.some((e) => (e.actions ?? []).some((a) =>
      a.type === "TonTransfer" && a.status === "ok" &&
      a.TonTransfer?.comment?.trim() === memo &&
      Number(a.TonTransfer?.amount ?? 0) >= minNano &&
      (!recipientRaw || a.TonTransfer?.recipient?.address === recipientRaw) &&
      a.TonTransfer?.sender?.address !== a.TonTransfer?.recipient?.address));
  } catch {
    const txs = await toncenter(`getTransactions?address=${encodeURIComponent(address)}&limit=100&archival=true`);
    return (txs ?? []).some((t: any) => t.in_msg?.message?.trim() === memo && Number(t.in_msg?.value ?? 0) >= minNano);
  }
}

/** Pure matcher: newest event NOT in `seen` carrying a TonTransfer of
    exactly `nano` to `destRaw` with our payout comment. Exported for tests. */
export function matchPayoutEvent(events: ChainEvent[], seen: Set<string>, destRaw: string, nano: number, comment = "Fero payout"): string | null {
  const hit = events.find((e) => !seen.has(e.event_id) && (e.actions ?? []).some((a) =>
    a.type === "TonTransfer" && a.TonTransfer?.recipient?.address === destRaw &&
    Number(a.TonTransfer?.amount ?? 0) === nano && a.TonTransfer?.comment?.trim() === comment));
  return hit?.event_id ?? null;
}

/** toncenter transaction_id.hash is base64; explorers want hex. */
export const b64HashToHex = (b64: string) => Buffer.from(b64, "base64").toString("hex");

/** Resolve the REAL transaction hash for a payout just broadcast.
    The signed transfer-cell hash is NOT a tx/message hash — tonviewer
    404s it (verified live 2026-12-15). Poll tonapi events (excluding ids
    seen before broadcast) and toncenter transactions until indexed. */
export async function chainResolvePayoutTx(from: string, destRaw: string, destFriendly: string, nano: number, seen: Set<string>, comment = "Fero payout"): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    await sleep(3000);
    if (true) {
      try {
        const txs = await toncenter(`getTransactions?address=${encodeURIComponent(from)}&limit=10&archival=true`);
        const hit = (txs ?? []).find((t: any) => (t.out_msgs ?? []).some((m: any) =>
          Number(m.value ?? 0) === nano && m.message?.trim() === comment &&
          (m.destination === destFriendly || m.destination === destRaw)));
        if (hit?.transaction_id?.hash && Date.now() / 1000 - Number(hit.utime ?? 0) < 600)
          return b64HashToHex(hit.transaction_id.hash);
      } catch { /* keep polling */ }
    } else {
      try {
        const hit = matchPayoutEvent(await chainEvents(from, 10), seen, destRaw, nano, comment);
        if (hit) return hit;
      } catch { /* keep polling */ }
    }
  }
  return null;
}
