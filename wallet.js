import { getWallets } from "@wallet-standard/app";
import { Buffer } from "buffer";
import bs58 from "bs58";
window.Buffer = Buffer;
const {
  Transaction,
  PublicKey,
  TransactionInstruction,
} = require("@solana/web3.js");
let selected, account, off;
const wallets = () =>
  getWallets()
    .get()
    .filter(
      (w) =>
        w.chains.includes("solana:mainnet") &&
        w.features["standard:connect"] &&
        w.features["solana:signAndSendTransaction"],
    );
function reset() {
  off?.();
  selected = account = off = null;
  document.querySelector("#wallet").textContent = "Connect wallet";
}
window.sol = {
  wallets,
  account: () => account?.address,
  async connect(w) {
    const r = await w.features["standard:connect"].connect();
    const a = r.accounts.find(
      (a) =>
        a.chains.includes("solana:mainnet") &&
        a.features.includes("solana:signAndSendTransaction"),
    );
    if (!a) throw Error("Select a Solana mainnet account.");
    reset();
    selected = w;
    account = a;
    off = w.features["standard:events"]?.on("change", (ev) => {
      if (ev.accounts && !ev.accounts.some((x) => x.address === a.address))
        reset();
    });
    return a.address;
  },
  async disconnect() {
    const w = selected;
    reset();
    await w?.features["standard:disconnect"]?.disconnect();
  },
  async publish(data, expected) {
    if (
      !account ||
      account.address !== expected ||
      !selected.accounts.some((x) => x.address === expected)
    )
      throw Error("Please reconnect your wallet.");
    const key = new PublicKey(expected);
    const tx = new Transaction({
      feePayer: key,
      recentBlockhash: data.blockhash,
    });
    tx.add(
      new TransactionInstruction({
        programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
        keys: [{ pubkey: key, isSigner: true, isWritable: false }],
        data: Buffer.from(data.memo),
      }),
    );
    const [sent] = await selected.features[
      "solana:signAndSendTransaction"
    ].signAndSendTransaction({
      account,
      chain: "solana:mainnet",
      transaction: tx.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      }),
    });
    return bs58.encode(sent.signature);
  },
};
