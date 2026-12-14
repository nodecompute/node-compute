import { createHash, verify, createPublicKey } from "node:crypto";
import bs58 from "bs58";
import { address } from "@solana/addresses";
import {
  NODE,
  LOCK,
  WEEK,
  tiers,
  ref,
  VA,
  VB,
  TOK,
  WSOL,
  escrowFor,
  ata,
  paymentPlan,
} from "./fly.mjs";
const operator = process.env.NODE_OPERATOR || "",
  infra = process.env.NODE_INFRA || operator;
const ready = !!(operator && infra && address(operator) && address(infra));
const must = (v, msg = "Invalid batch") => {
  if (!v) throw Error(msg);
};
const hash = (v) => createHash("sha256").update(v).digest();
const hex = (b) => b.toString("hex");
const data = (a) => Buffer.from(a.data[0], "base64");
const amt = (b, i) => Number(b.readBigUInt64LE(i));
const conf = { commitment: "finalized", encoding: "base64" };
const accounts = async (rpc, ...keys) =>
  (await rpc("getMultipleAccounts", keys, conf)).value;
export function batch(rows, full = false) {
  must(
    Array.isArray(rows) && rows.length > 0 && rows.length <= 4096,
    "Use 1–4096 rows.",
  );
  const seen = new Set();
  const tree = rows.map((r) => {
    must(
      Array.isArray(r) &&
        r.length === 2 &&
        typeof r[0] === "string" &&
        /^[A-Za-z0-9_-]{1,44}$/.test(r[0]) &&
        !seen.has(r[0]) &&
        typeof r[1] === "string" &&
        /^(0|[1-9]\d{0,19})$/.test(r[1]) &&
        BigInt(r[1]) < 2n ** 64n,
      "Use unique keys and unsigned 64-bit integer balances.",
    );
    seen.add(r[0]);
    return hash("BIFOLD/1|" + r[0] + "|" + r[1]);
  });
  while (tree.length < 2 || tree.length & (tree.length - 1))
    tree.push(hash("NODE2/PAD"));
  const levels = [tree];
  while (levels.at(-1).length > 1) {
    const a = levels.at(-1),
      next = [];
    for (let i = 0; i < a.length; i += 2)
      next.push(hash(Buffer.concat([Buffer.from([1]), a[i], a[i + 1]])));
    levels.push(next);
  }
  const root = hex(levels.at(-1)[0]);
  return {
    root,
    count: rows.length,
    ...(full
      ? {
          proofs: rows.map(([key, value], i) => ({
            version: 1,
            index: tree.length + i,
            key,
            value,
            root,
            hash: hex(tree[i]),
            siblings: levels
              .slice(0, -1)
              .map((a, d) => ({
                left: !!((i >> d) & 1),
                hash: hex(a[(i >> d) ^ 1]),
              })),
          })),
        }
      : {}),
  };
}
export async function position(rpc, escrow) {
  const [state, vault] = await accounts(
    rpc,
    address(escrow),
    await ata(escrow),
  );
  must(state?.owner === LOCK && vault?.owner === TOK, "Escrow unavailable.");
  const b = data(state),
    v = data(vault),
    pub = (i) => bs58.encode(b.subarray(i, i + 32));
  const wallet = pub(8),
    start = amt(b, 144),
    amount = amt(b, 168),
    claimed = amt(b, 184);
  must(
    b
      .subarray(0, 8)
      .equals(Buffer.from([244, 119, 183, 4, 73, 116, 135, 195])) &&
      pub(40) === NODE &&
      pub(72) === wallet &&
      (await escrowFor(pub(104))) === escrow &&
      b.readUIntLE(137, 3) === 0 &&
      amt(b, 152) === WEEK &&
      !amt(b, 160) &&
      amt(b, 176) === 1 &&
      amt(b, 192) === start &&
      !amt(b, 200) &&
      Number.isSafeInteger(amount) &&
      amount > 0 &&
      claimed <= amount &&
      bs58.encode(v.subarray(0, 32)) === NODE &&
      bs58.encode(v.subarray(32, 64)) === escrow &&
      amt(v, 64) >= amount - claimed,
    "Invalid NODE lock.",
  );
  return { wallet, escrow, start, unlock: start + WEEK, amount, claimed };
}
const tx = async (rpc, sig) => {
  must(
    typeof sig === "string" &&
      sig.length <= 88 &&
      bs58.decode(sig).length === 64,
    "Invalid signature.",
  );
  return rpc("getTransaction", sig, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 1,
  });
};
const read = (i, n) => amt(Buffer.from(bs58.decode(i.data)), n);
export async function receipt(t, digest, payout = { operator, infra }) {
  must(t?.meta?.err === null, "Transaction failed or pending.");
  const m = t.transaction.message,
    k = m.accountKeys,
    w = k[0];
  const ins = m.instructions.filter(
    (i) =>
      k[i.programIdIndex] !== "ComputeBudget111111111111111111111111111111",
  );
  must(
    ins.length === 9 && m.header.numRequiredSignatures === 2,
    "Wrong instruction count.",
  );
  const max = read(ins[3], 8),
    rent = read(ins[1], 4) - max,
    opFee = read(ins[6], 4),
    infraFee = read(ins[7], 4);
  const paid =
    Number(
      t.meta.postTokenBalances.find((b) => k[b.accountIndex] === VA)
        .uiTokenAmount.amount,
    ) -
    Number(
      t.meta.preTokenBalances.find((b) => k[b.accountIndex] === VA)
        .uiTokenAmount.amount,
    );
  must(
    paid > 0 &&
      max >= paid &&
      max === Math.ceil((opFee + infraFee) * 1.01) &&
      opFee === Math.round((opFee + infraFee) * 0.6) &&
      w !== payout.operator &&
      w !== payout.infra,
    "Invalid allocation.",
  );
  const expected = await paymentPlan(w, k[1], {
    ...payout,
    digest,
    max,
    rent,
    opFee,
    infraFee,
  });
  must(
    expected.every((ix, j) => {
      const i = ins[j];
      return (
        k[i.programIdIndex] === ix.programAddress &&
        bs58.encode(ix.data) === i.data &&
        i.accounts.length === ix.accounts.length &&
        i.accounts.every((id, n) => k[id] === ix.accounts[n].address)
      );
    }),
    "Payment does not match this batch.",
  );
  return {
    wallet: w,
    paid,
    opFee,
    infraFee,
    slot: t.slot,
    signature: t.transaction.signatures[0],
    digest,
  };
}
async function dashboard(rpc) {
  const sigs = await rpc("getSignaturesForAddress", ref, {
    limit: 12,
    commitment: "finalized",
  });
  const events = [];
  let skipped = 0;
  for (const s of sigs) {
    if (s.err) continue;
    try {
      const t = await tx(rpc, s.signature);
      if (!t) throw Error();
      const root = s.memo?.match(/N2\/v1\/([a-f0-9]{64})/)?.[1];
      if (root && ready) events.push(await receipt(t, root));
      else {
        const m = t.transaction.message,
          i = m.instructions.find(
            (x) => m.accountKeys[x.programIdIndex] === LOCK,
          );
        if (!i) continue;
        const escrow =
          m.accountKeys[i.accounts[i.accounts.length === 11 ? 1 : 0]];
        if (!events.some((e) => e.escrow === escrow))
          events.push({
            ...(await position(rpc, escrow)),
            signature: s.signature,
          });
      }
    } catch {
      skipped++;
    }
  }
  return { events, skipped, ready, operator, infra };
}
export async function fly(p, rpc) {
  const { mode, wallet: w, escrow, rows } = p;
  if (mode === "dashboard") return dashboard(rpc);
  if (mode === "position") return position(rpc, escrow);
  if (mode === "preview") return batch(rows);
  if (mode === "redeem") {
    const t = await tx(rpc, p.signature);
    if (!t) return { pending: true };
    const { root } = batch(rows);
    must(ready && t.transaction.signatures[0] === p.signature);
    const payment = await receipt(t, root);
    return { payment, ...batch(rows, true) };
  }
  if (mode === "access") {
    const lock = await position(rpc, escrow),
      now = Date.now() / 1000;
    const tier = tiers.filter((a) => lock.amount >= a[1] * 1e6).at(-1);
    must(
      lock.wallet === w &&
        lock.start <= now &&
        now < lock.unlock &&
        !lock.claimed &&
        tier &&
        rows.length <= tier[2],
      "Check stake owner, expiry and capacity.",
    );
    const { root } = batch(rows);
    const pub = createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        bs58.decode(w),
      ]),
      format: "der",
      type: "spki",
    });
    must(
      verify(
        null,
        Buffer.from("Node² Compute | mainnet | " + escrow + " | " + root),
        pub,
        bs58.decode(p.signature),
      ),
      "Wallet signature mismatch.",
    );
    return batch(rows, true);
  }
  if (mode === "simulate") {
    must(typeof p.bytes === "string" && p.bytes.length <= 1644);
    const { value } = await rpc("simulateTransaction", p.bytes, {
      encoding: "base64",
      sigVerify: false,
      commitment: "confirmed",
      innerInstructions: true,
    });
    must(
      !value.err,
      "Simulation failed. Check SOL for rent and fees, NODE balance and quote expiry. No submission.",
    );
    const transfer = value.innerInstructions
      ?.flatMap((a) => a.instructions)
      .find(
        (i) =>
          i.parsed?.info?.destination === VA && i.parsed.info.mint === WSOL,
      );
    return {
      cost: Number(transfer?.parsed.info.tokenAmount.amount) || 0,
      debit:
        value.preBalances && value.postBalances
          ? value.preBalances[0] - value.postBalances[0]
          : null,
    };
  }
  address(w);
  const latest = async () =>
    (await rpc("getLatestBlockhash", { commitment: "confirmed" })).value;
  if (mode === "block") return latest();
  if (mode === "clock") {
    const [clock] = await accounts(
      rpc,
      "SysvarC1ock11111111111111111111111111111111",
    );
    return { start: amt(data(clock), 32) };
  }
  if (mode === "quote") {
    must(ready, "Payout configuration pending.");
    must(
      w !== operator && w !== infra,
      "Use a wallet other than the receiving treasury.",
    );
    const { root } = batch(rows);
    const [a, b] = await accounts(rpc, VA, VB);
    const estimate = Math.ceil(
      ((5e7 * amt(data(a), 64)) / amt(data(b), 64)) * 1.025,
    );
    must(estimate > 0 && estimate < 1e6, "Pool price outside checkout limits.");
    const rent = await rpc("getMinimumBalanceForRentExemption", 165);
    return { operator, infra, rent, estimate, digest: root };
  }
  throw Error("Unknown flywheel action");
}
