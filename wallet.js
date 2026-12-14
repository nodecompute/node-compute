import { getWallets } from "@wallet-standard/app";
import bs58 from "bs58";
import { unsignedMemo } from "./memo.mjs";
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
  async signAccess(message,expected){
    if(!account||account.address!==expected||!selected.features["solana:signMessage"])throw Error("Connect a wallet supporting message signatures.");
    const [r]=await selected.features["solana:signMessage"].signMessage({account,message:new TextEncoder().encode(message)});
    return bs58.encode(r.signature);
  },
  async submitPlan(transaction,expected){
    if(!account||account.address!==expected||!selected.accounts.some(a=>a.address===expected))throw Error("Reconnect the original wallet.");
    const [sent]=await selected.features["solana:signAndSendTransaction"].signAndSendTransaction({account,chain:"solana:mainnet",transaction});
    return bs58.encode(sent.signature);
  },
  async publish(data, expected) {
    if (
      !account ||
      account.address !== expected ||
      !selected.accounts.some((x) => x.address === expected)
    )
      throw Error("Please reconnect your wallet.");
    const [sent] = await selected.features[
      "solana:signAndSendTransaction"
    ].signAndSendTransaction({
      account,
      chain: "solana:mainnet",
      transaction: unsignedMemo(expected, data),
    });
    return bs58.encode(sent.signature);
  },
};
