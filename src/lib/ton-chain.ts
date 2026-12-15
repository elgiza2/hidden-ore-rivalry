// TON chain access, FAST path (2026-12-15: payouts took minutes — 7 rows in
// parallel x 6 providers x long backoff). TONCENTER_API_KEY is set, so
// toncenter goes FIRST everywhere; tonapi is fallback. Single attempt per
// provider (max 2 on reads), 4-5s per-request timeout, tiny backoff, hard
// ~15s broadcast deadline. A failed payout returns to pending and the next
// wallet load retries — never sit in processing for minutes.

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Backoff for retry `attempt` (0-based): 0.6s, 1.2s, 2.4s, 4.8s… + jitter. */
export function backoffMs(attempt: number, retryAfterSec?: number | null, rand = Math.random): number {
  if (retryAfterSec && retryAfterSec > 0) return Math.min(retryAfterSec * 1000, 2_000);
  return Math.min(400 * 2 ** attempt, 1_500) + Math.floor(rand() * 200);
}

type FetchFn = typeof fetch;

/** fetch with retry on 429/5xx/network errors. Returns the first non-retryable response. */
export async function fetchRetry(url: string, init: RequestInit = {}, tries = 2, fetchFn: FetchFn = fetch): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetchFn(url, { ...init, signal: init.signal ?? AbortSignal.timeout(5_000) });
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

const tonapiHeaders = (): Record<string, string> =>
  process.env["TONAPI_KEY"] ? { Authorization: `Bearer ${process.env["TONAPI_KEY"]}` } : {};
const toncenterKey = () => (process.env["TONCENTER_API_KEY"] ? `&api_key=${process.env["TONCENTER_API_KEY"]}` : "");

async function tonapi(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetchRetry(`https://tonapi.io${path}`, { ...init, headers: { ...(init.headers as object), ...tonapiHeaders() } });
  if (!r.ok) throw new Error(`tonapi ${path} -> ${r.status}`);
  return r.json();
}
async function toncenter(path: string, init: RequestInit = {}): Promise<any> {
  const sep = path.includes("?") ? "" : "?";
  const r = await fetchRetry(`https://toncenter.com/api/v2/${path}${sep}${toncenterKey()}`);
  if (!r.ok) throw new Error(`toncenter ${path} -> ${r.status}`);
  const j = await r.json();
  if (j?.ok === false) throw new Error(`toncenter ${path}: ${j.error ?? "error"}`);
  return j.result;
}

/** Balance in nanoGRAM. One tonapi call; toncenter only if tonapi is down. */
export async function chainBalance(address: string): Promise<bigint> {
  const viaToncenter = async () => BigInt(await toncenter(`getAddressBalance?address=${encodeURIComponent(address)}`));
  const viaTonapi = async () => BigInt((await tonapi(`/v2/accounts/${encodeURIComponent(address)}`)).balance ?? 0);
  const [first, second] = process.env["TONCENTER_API_KEY"] ? [viaToncenter, viaTonapi] : [viaTonapi, viaToncenter];
  try { return await first(); } catch { return second(); }
}

/** Wallet seqno (0 for a never-deployed wallet). */
export async function chainSeqno(address: string): Promise<number> {
  const viaToncenter = async () => {
    const j = await toncenter(`runGetMethod?address=${encodeURIComponent(address)}&method=seqno&stack=%5B%5D`);
    const v = j?.stack?.[0]?.[1];
    if (v == null) throw new Error("toncenter seqno: empty stack");
    return parseInt(String(v), 16);
  };
  const viaTonapi = async () => Number((await tonapi(`/v2/wallet/${encodeURIComponent(address)}/seqno`)).seqno ?? 0);
  const [first, second] = process.env["TONCENTER_API_KEY"] ? [viaToncenter, viaTonapi] : [viaTonapi, viaToncenter];
  try { return await first(); }
  catch (e) {
    // 404 = wallet contract never deployed: seqno is 0 and the first
    // external message must carry StateInit (handled in payout.server).
    if (String(e).includes("-> 404")) return 0;
    try { return await second(); } catch { return 0; }
  }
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
      body: JSON.stringify(body), signal: AbortSignal.timeout(4_000),
    }, 1); // single attempt per provider — fall through fast
    if (!r.ok) throw new Error(`${name} -> ${r.status}`);
    const j = await r.json().catch(() => ({}));
    if (j?.ok === false) throw new Error(`${name}: ${j.error ?? "rejected"}`);
    if (Array.isArray(j?.errors) && j.errors.length) throw new Error(`${name}: ${j.errors[0]?.message ?? "error"}`);
  };
  // Keyed toncenter FIRST (key set in Lovable 2026-12-15); tonapi fallback.
  const attempts: [string, () => Promise<void>][] = [
    ["toncenter-v2", () => post("toncenter-v2", `https://toncenter.com/api/v2/sendBoc${toncenterKey() ? `?${toncenterKey().slice(1)}` : ""}`, { boc: bocBase64 })],
    ["toncenter-v3", () => post("toncenter-v3", "https://toncenter.com/api/v3/message", { boc: bocBase64 },
      process.env["TONCENTER_API_KEY"] ? { "X-API-Key": process.env["TONCENTER_API_KEY"] } : {})],
    ["tonapi", () => post("tonapi", "https://tonapi.io/v2/blockchain/message", { boc: bocBase64 }, tonapiHeaders())],
    ["tonhub-v4", () => post("tonhub-v4", "https://mainnet-v4.tonhubapi.com/send", { boc: bocBase64 })],
    ["orbs", async () => {
      const r = await fetchRetry("https://ton.access.orbs.network/mngr/nodes?proto=toncenter-api-v2&network=mainnet", { signal: AbortSignal.timeout(4_000) }, 1);
      if (!r.ok) throw new Error(`orbs nodes -> ${r.status}`);
      const nodes = await r.json().catch(() => []);
      const list = (Array.isArray(nodes) ? nodes : nodes?.nodes ?? []) as any[];
      if (!list.length) throw new Error("orbs: no nodes");
      const node = list[Math.floor(Math.random() * list.length)];
      const id = node?.nodeId ?? node?.id ?? node;
      await post("orbs", `https://ton.access.orbs.network/${id}/1/mainnet/toncenter-api-v2/sendBoc`, { boc: bocBase64 });
    }],
    ["dton", () => post("dton", "https://dton.io/graphql", {
      query: "mutation($boc: String!) { send_message(message: $boc) }",
      variables: { boc: bocBase64 },
    })],
  ];
  const deadline = Date.now() + 15_000;
  for (const [name, fn] of attempts) {
    if (Date.now() > deadline) { errors.push("deadline 15s"); break; }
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

/** True when `address` received >= minNano with exact comment `memo`. tonapi first, toncenter fallback. */
export async function chainPaidWithMemo(address: string, memo: string, minNano: number): Promise<boolean> {
  try {
    const events = await chainEvents(address, 100);
    return events.some((e) => (e.actions ?? []).some((a) =>
      a.type === "TonTransfer" && a.status === "ok" &&
      a.TonTransfer?.comment?.trim() === memo &&
      Number(a.TonTransfer?.amount ?? 0) >= minNano));
  } catch {
    const txs = await toncenter(`getTransactions?address=${encodeURIComponent(address)}&limit=100&archival=true`);
    return (txs ?? []).some((t: any) => t.in_msg?.message?.trim() === memo && Number(t.in_msg?.value ?? 0) >= minNano);
  }
}
