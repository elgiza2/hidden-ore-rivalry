// Automatic GRAM payouts from the payout wallet. Server-only: the wallet
// mnemonic lives in the PAYOUT_WALLET_MNEMONIC Lovable secret, never in code.
// Without the secret (or if the send fails) withdrawals stay pending for the
// admin queue in /101 — nothing is lost, the balance is already reserved.
import { mnemonicToPrivateKey, mnemonicValidate } from "@ton/crypto";
import { Address, TonClient, WalletContractV4, internal, toNano } from "@ton/ton";

/** Send `amountGram` GRAM to `address`. Returns the on-chain transaction
    hash (hex) so the wallet history can link to tonviewer. Throws when the
    secret is missing/invalid, the payout wallet is underfunded, or the send
    cannot be confirmed. */
export async function sendGramPayout(address: string, amountGram: number): Promise<string> {
  const mnemonic = (process.env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim().split(/\s+/).filter(Boolean);
  // TON wallet mnemonics are 24 words. A 12-word phrase (BIP39, from another
  // wallet app) derives a DIFFERENT, empty wallet here — fail loudly in logs
  // instead of silently sending from an unfunded address.
  if (mnemonic.length !== 24 || !(await mnemonicValidate(mnemonic))) {
    throw new Error(`payout wallet mnemonic invalid: expected a 24-word TON mnemonic, got ${mnemonic.length} words`);
  }
  const key = await mnemonicToPrivateKey(mnemonic);
  const client = new TonClient({ endpoint: "https://toncenter.com/api/v2/jsonRPC" });
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: key.publicKey });
  const contract = client.open(wallet);
  const balance = await client.getBalance(wallet.address);
  const needed = toNano(amountGram.toFixed(9)) + toNano("0.01"); // amount + fee buffer
  if (balance < needed) {
    throw new Error(`payout wallet underfunded: ${wallet.address.toString()} has ${Number(balance) / 1e9} GRAM, needs ${amountGram} + fees`);
  }
  const seqno = await contract.getSeqno();
  const transfer = contract.createTransfer({
    seqno,
    secretKey: key.secretKey,
    messages: [internal({ to: address, value: amountGram.toFixed(9), bounce: false, body: "GRAM Miner payout" })],
  });
  await contract.send(transfer);
  // Wait until the wallet seqno moves so we only mark paid on a real send,
  // then find the actual transaction (its hash is what explorers link to;
  // the external message hash is not a transaction hash).
  const dest = Address.parse(address);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    if ((await contract.getSeqno()) > seqno) {
      try {
        const txs = await client.getTransactions(wallet.address, { limit: 5 });
        const tx = txs.find((t) => [...t.outMessages.values()].some((m) =>
          m.info.type === "internal" && m.info.dest.equals(dest) &&
          m.info.value.coins === toNano(amountGram.toFixed(9))));
        if (tx) return tx.hash().toString("hex");
      } catch { /* fall through to message hash */ }
      return transfer.hash().toString("hex");
    }
  }
  throw new Error("payout send unconfirmed");
}
