// Automatic GRAM payouts from the payout wallet. Server-only: the wallet
// mnemonic lives in the PAYOUT_WALLET_MNEMONIC Lovable secret, never in code.
// Without the secret (or if the send fails) withdrawals stay pending for the
// admin queue in /101 — nothing is lost, the balance is already reserved.
import { mnemonicToPrivateKey } from "@ton/crypto";
import { TonClient, WalletContractV4, internal } from "@ton/ton";

/** Send `amountGram` GRAM to `address`. Returns the external message hash.
    Throws when the secret is missing or the send cannot be confirmed. */
export async function sendGramPayout(address: string, amountGram: number): Promise<string> {
  const mnemonic = (process.env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim().split(/\s+/).filter(Boolean);
  if (mnemonic.length < 12) throw new Error("payout wallet not configured");
  const key = await mnemonicToPrivateKey(mnemonic);
  const client = new TonClient({ endpoint: "https://toncenter.com/api/v2/jsonRPC" });
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: key.publicKey });
  const contract = client.open(wallet);
  const seqno = await contract.getSeqno();
  const transfer = contract.createTransfer({
    seqno,
    secretKey: key.secretKey,
    messages: [internal({ to: address, value: amountGram.toFixed(9), bounce: false, body: "GRAM Miner payout" })],
  });
  await contract.send(transfer);
  // Wait until the wallet seqno moves so we only mark paid on a real send.
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    if ((await contract.getSeqno()) > seqno) return transfer.hash().toString("hex");
  }
  throw new Error("payout send unconfirmed");
}
