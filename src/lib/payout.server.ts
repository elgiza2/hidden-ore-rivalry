// Automatic GRAM payouts from the payout wallet. Server-only: the wallet
// mnemonic lives in the PAYOUT_WALLET_MNEMONIC Lovable secret, never in code.
// 12 words = BIP39 multichain (Trust Wallet, m/44'/607'/0'); 24 words =
// classic TON mnemonic. Chain access goes through ton-chain.ts (tonapi
// primary, toncenter fallback, 429 backoff) — keyless toncenter alone
// rate-limited every payout. The funded wallet version (V4/V5) is detected
// once and cached (module cache + optional PAYOUT_WALLET_VERSION secret),
// so a normal payout is: 1 balance call + 1 seqno call + 1 broadcast.
import { Address, SendMode, WalletContractV4, WalletContractV5R1, beginCell, external, internal, storeMessage, toNano } from "@ton/ton";
import { derivePayoutKey } from "./payout-key";
import { PAYOUT_FEE_GRAM } from "./hor-economy";
import { chainBalance, chainEvents, chainSendBoc, chainSeqno, chainWalletState, sleep } from "./ton-chain";

export type PayoutVersion = "v4" | "v5";
type Version = PayoutVersion;
let cachedVersion: Version | null = null;

export const makePayoutWallet = (version: Version, publicKey: Buffer) =>
  version === "v5"
    ? WalletContractV5R1.create({ workchain: 0, publicKey })
    : WalletContractV4.create({ workchain: 0, publicKey });
const makeWallet = makePayoutWallet;

/** Build the signed external message cell exactly as TonClient's provider
    does: external({to, init only when undeployed, body: createTransfer}).
    GRAM is the native coin (TON rebrand) — plain native transfer, no
    jetton. Exported for the BOC structure/signature unit test. */
export function buildPayoutExternal(args: {
  version: Version; publicKey: Buffer; secretKey: Buffer;
  seqno: number; deployed: boolean; address: string; amountGram: number;
}) {
  const wallet = makeWallet(args.version, args.publicKey);
  const message = internal({ to: args.address, value: args.amountGram.toFixed(9), bounce: false, body: "Bo payout" });
  const transfer = args.version === "v5"
    ? (wallet as WalletContractV5R1).createTransfer({ seqno: args.seqno, secretKey: args.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY, messages: [message] })
    : (wallet as WalletContractV4).createTransfer({ seqno: args.seqno, secretKey: args.secretKey, messages: [message] });
  const externalCell = beginCell()
    .store(storeMessage(external({
      to: wallet.address,
      init: args.deployed ? undefined : wallet.init,
      body: transfer,
    })))
    .endCell();
  return { wallet, transfer, externalCell, bocBase64: externalCell.toBoc().toString("base64") };
}

/** Payout wallet public info for health checks: derived addresses,
    balances, deployed state and seqno per version. No secret material. */
export async function payoutWalletInfo() {
  const words = (process.env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim().split(/\s+/).filter(Boolean);
  const key = await derivePayoutKey(words);
  const out: Record<string, unknown> = { scheme: key.scheme };
  for (const version of ["v4", "v5"] as Version[]) {
    const wallet = makeWallet(version, key.publicKey);
    const address = wallet.address.toString({ bounceable: false });
    try {
      const [balance, state] = await Promise.all([chainBalance(address), chainWalletState(address)]);
      out[version] = { address, balanceGram: Number(balance) / 1e9, deployed: state.deployed, seqno: state.seqno };
    } catch (e) {
      out[version] = { address, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return out;
}

/** Send `amountGram` GRAM to `address`. Returns the on-chain transaction
    hash (hex) so the wallet history can link to tonviewer. Throws when the
    secret is missing/invalid, the payout wallet is underfunded, or the send
    cannot be confirmed. */
export async function sendGramPayout(address: string, amountGram: number): Promise<string> {
  const words = (process.env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim().split(/\s+/).filter(Boolean);
  const key = await derivePayoutKey(words);
  const needed = toNano(amountGram.toFixed(9)) + toNano(String(PAYOUT_FEE_GRAM));
  const envVersion = process.env["PAYOUT_WALLET_VERSION"];
  const order: Version[] = cachedVersion ? [cachedVersion]
    : envVersion === "v4" || envVersion === "v5" ? [envVersion]
    : ["v4", "v5"]; // sequential: one balance call when V4 is the funded one
  let chosen: { version: Version; wallet: ReturnType<typeof makeWallet>; balance: bigint } | null = null;
  const seen: string[] = [];
  for (const version of order) {
    const wallet = makeWallet(version, key.publicKey);
    const balance = await chainBalance(wallet.address.toString());
    seen.push(`${version} ${wallet.address.toString()} = ${Number(balance) / 1e9} GRAM`);
    if (balance >= needed) { chosen = { version, wallet, balance }; break; }
    if (!chosen || balance > chosen.balance) chosen = { version, wallet, balance };
  }
  if (!chosen || chosen.balance < needed) {
    cachedVersion = null; // re-detect next time; funding may land on the other version
    throw new Error(`payout wallet underfunded (${key.scheme}): ${seen.join("; ")}; needs ${amountGram} + fees`);
  }
  cachedVersion = chosen.version;
  const from = chosen.wallet.address.toString();
  // Real deployed state + seqno (never a guessed 0): StateInit goes on
  // only when undeployed, seqno must match the contract exactly.
  const { deployed, seqno } = await chainWalletState(from);
  const { transfer, bocBase64 } = buildPayoutExternal({
    version: chosen.version, publicKey: key.publicKey, secretKey: key.secretKey,
    seqno, deployed, address, amountGram,
  });
  await chainSendBoc(bocBase64);
  // Wait until seqno moves so we only mark paid on a real send, then find
  // the transaction hash explorers link to (event_id from tonapi).
  const destRaw = Address.parse(address).toRawString();
  const nano = Number(toNano(amountGram.toFixed(9)));
  for (let i = 0; i < 8; i++) {
    await sleep(1200);
    try {
      if ((await chainSeqno(from)) <= seqno) continue;
    } catch { continue; }
    try {
      const events = await chainEvents(from, 5);
      const hit = events.find((e) => (e.actions ?? []).some((a) =>
        a.type === "TonTransfer" && a.TonTransfer?.recipient?.address === destRaw &&
        Number(a.TonTransfer?.amount ?? 0) === nano));
      if (hit) return hit.event_id;
    } catch { /* fall through to message hash */ }
    return transfer.hash().toString("hex");
  }
  // Broadcast was ACCEPTED by a provider but seqno hasn't moved in ~10s.
  // Mark paid with the message hash rather than throwing back to pending:
  // a retry would build a second transfer and double-pay.
  return transfer.hash().toString("hex");
}
