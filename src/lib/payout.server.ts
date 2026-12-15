// Automatic GRAM payouts from the payout wallet. Server-only: the wallet
// mnemonic lives in the PAYOUT_WALLET_MNEMONIC Lovable secret, never in code.
// 12 words = BIP39 multichain (Trust Wallet, m/44'/607'/0'); 24 words =
// classic TON mnemonic. Wallet contract version (V4/V5) is picked by which
// derived address actually holds balance. Without the secret (or if the
// send fails) withdrawals stay pending for the admin queue in /101.
import { Address, SendMode, TonClient, WalletContractV4, WalletContractV5R1, internal, toNano } from "@ton/ton";
import { derivePayoutKey } from "./payout-key";
import { PAYOUT_FEE_GRAM } from "./hor-economy";

/** Send `amountGram` GRAM to `address`. Returns the on-chain transaction
    hash (hex) so the wallet history can link to tonviewer. Throws when the
    secret is missing/invalid, the payout wallet is underfunded, or the send
    cannot be confirmed. */
export async function sendGramPayout(address: string, amountGram: number): Promise<string> {
  const words = (process.env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim().split(/\s+/).filter(Boolean);
  const key = await derivePayoutKey(words);
  const client = new TonClient({ endpoint: "https://toncenter.com/api/v2/jsonRPC" });
  const needed = toNano(amountGram.toFixed(9)) + toNano(String(PAYOUT_FEE_GRAM)); // amount + realistic fee buffer
  const candidates = [
    { version: "v4", wallet: WalletContractV4.create({ workchain: 0, publicKey: key.publicKey }) },
    { version: "v5", wallet: WalletContractV5R1.create({ workchain: 0, publicKey: key.publicKey }) },
  ];
  const balances = await Promise.all(candidates.map(async (c) => ({ ...c, balance: await client.getBalance(c.wallet.address) })));
  const chosen = balances.find((c) => c.balance >= needed) ?? balances.sort((a, b) => (b.balance > a.balance ? 1 : -1))[0];
  if (chosen.balance < needed) {
    const detail = balances.map((c) => `${c.version} ${c.wallet.address.toString()} = ${Number(c.balance) / 1e9} GRAM`).join("; ");
    throw new Error(`payout wallet underfunded (${key.scheme}): ${detail}; needs ${amountGram} + fees`);
  }
  const contract = client.open(chosen.wallet as WalletContractV4);
  const seqno = await contract.getSeqno();
  const message = internal({ to: address, value: amountGram.toFixed(9), bounce: false, body: "Bo payout" });
  const transfer = chosen.version === "v5"
    ? (chosen.wallet as WalletContractV5R1).createTransfer({ seqno, secretKey: key.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY, messages: [message] })
    : (chosen.wallet as WalletContractV4).createTransfer({ seqno, secretKey: key.secretKey, messages: [message] });
  await contract.send(transfer);
  // Wait until the wallet seqno moves so we only mark paid on a real send,
  // then find the actual transaction (its hash is what explorers link to;
  // the external message hash is not a transaction hash).
  const dest = Address.parse(address);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    if ((await contract.getSeqno()) > seqno) {
      try {
        const txs = await client.getTransactions(chosen.wallet.address, { limit: 5 });
        const tx = txs.find((t) => [...t.outMessages.values()].some((m) =>
          m.info.type === "internal" && m.info.dest.equals(dest) &&
          m.info.value.coins === toNano(amountGram.toFixed(9))));
        if (tx) return tx.hash().toString("hex");
      } catch { /* fall through to message hash */ }
      return transfer.hash().toString("hex");
    }
  }
  throw new Error(`payout send unconfirmed (${key.scheme} ${chosen.version} ${chosen.wallet.address.toString()})`);
}
