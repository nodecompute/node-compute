import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import bs58 from "bs58";
import { batch, receipt, fly, position } from "../fly-api.mjs";
import {
  NODE,
  LOCK,
  TOK,
  VA,
  WEEK,
  ata,
  escrowFor,
  paymentPlan,
} from "../fly.mjs";
import { wire } from "../fly-wire.mjs";
const pub = () => bs58.encode(crypto.getRandomValues(new Uint8Array(32)));
const rows = [
  ["one", "1"],
  ["two", "2"],
  ["three", "3"],
];
test("batch receipts match the browser leaf and branch format", () => {
  const r = batch(rows, true);
  for (const p of r.proofs) {
    let h = createHash("sha256")
      .update("BIFOLD/1|" + p.key + "|" + p.value)
      .digest("hex");
    for (const s of p.siblings)
      h = createHash("sha256")
        .update(Buffer.from("01" + (s.left ? s.hash + h : h + s.hash), "hex"))
        .digest("hex");
    assert.equal(h, r.root);
  }
  assert.throws(() => batch([rows[0], rows[0]]));
  assert.throws(() => batch([["a", "18446744073709551616"]]));
  assert.throws(() => batch([["b", "-1"]]));
});
test("payment validates actual instructions, destinations, amounts and root", async () => {
  const w = pub(),
    tmp = pub(),
    operator = pub(),
    infra = pub(),
    digest = batch(rows).root;
  const q = {
    rent: 2039280,
    max: 7070,
    opFee: 4200,
    infraFee: 2800,
    operator,
    infra,
    digest,
  };
  const plan = await paymentPlan(w, tmp, q);
  assert.ok(
    (await wire(w, plan, { blockhash: pub(), lastValidBlockHeight: 123 }))
      .length < 1232,
  );
  const keys = [w, tmp];
  const idx = (k) => {
    if (!keys.includes(k)) keys.push(k);
    return keys.indexOf(k);
  };
  const instructions = plan.map((i) => ({
    programIdIndex: idx(i.programAddress),
    accounts: i.accounts.map((a) => idx(a.address)),
    data: bs58.encode(i.data),
  }));
  const balance = (n) => [
    { accountIndex: idx(VA), uiTokenAmount: { amount: String(n) } },
  ];
  const t = {
    transaction: {
      signatures: ["s"],
      message: {
        header: { numRequiredSignatures: 2 },
        accountKeys: keys,
        instructions,
      },
    },
    meta: {
      err: null,
      preTokenBalances: balance(123),
      postTokenBalances: balance(7123),
    },
  };
  assert.equal((await receipt(t, digest, q)).paid, 7000);
  await assert.rejects(receipt(t, "a".repeat(64), q));
  await assert.rejects(receipt(t, digest, { operator: pub(), infra }));
  for (const n of [3, 4, 6, 7]) {
    const copy = structuredClone(t);
    copy.transaction.message.instructions[n].data = "1";
    await assert.rejects(receipt(copy, digest, q));
  }
  t.meta.err = {};
  await assert.rejects(receipt(t, digest, q));
});
test("stake capacity requires authenticated recipient and a backed, active, immutable escrow", async () => {
  const pair = generateKeyPairSync("ed25519"),
    wallet = bs58.encode(
      pair.publicKey.export({ type: "spki", format: "der" }).subarray(-32),
    );
  const base = pub(),
    escrow = await escrowFor(base),
    b = Buffer.alloc(296),
    v = Buffer.alloc(165);
  b.set([244, 119, 183, 4, 73, 116, 135, 195]);
  [wallet, NODE, wallet, base].forEach((a, i) =>
    b.set(bs58.decode(a), 8 + 32 * i),
  );
  const start = Math.floor(Date.now() / 1000) - 60;
  for (const [offset, n] of [
    [144, start],
    [152, WEEK],
    [168, 1e11],
    [176, 1],
    [192, start],
  ])
    b.writeBigUInt64LE(BigInt(n), offset);
  v.set(bs58.decode(NODE));
  v.set(bs58.decode(escrow), 32);
  v.writeBigUInt64LE(100000000000n, 64);
  const rpc = async (method, keys) => {
    assert.deepEqual(keys, [escrow, await ata(escrow)]);
    return {
      value: [
        { owner: LOCK, data: [b.toString("base64")] },
        { owner: TOK, data: [v.toString("base64")] },
      ],
    };
  };
  const signature = bs58.encode(
    sign(
      null,
      Buffer.from(
        "Node² Compute | mainnet | " + escrow + " | " + batch(rows).root,
      ),
      pair.privateKey,
    ),
  );
  const p = { mode: "access", wallet, rows, signature, escrow };
  assert.equal((await fly(p, rpc)).proofs.length, 3);
  await assert.rejects(fly({ ...p, wallet: pub() }, rpc));
  await assert.rejects(fly({ ...p, rows: rows.slice(1) }, rpc));
  await assert.rejects(fly({ ...p, rows: Array(1025).fill(rows[0]) }, rpc));
  b[138] = 1;
  await assert.rejects(position(rpc, escrow));
  b[138] = 0;
  v.writeBigUInt64LE(0n, 64);
  await assert.rejects(position(rpc, escrow));
});

test("Vercel routes previews through the workspace without a saved session", async () => {
  const { default: handler } = await import("../api/index.mjs");
  let result;
  await handler({method:"POST",headers:{"content-type":"application/json"},body:{action:"fly",mode:"preview",rows}},
    {setHeader(){},json(v){result=v},status(){return this}});
  assert.deepEqual(result,batch(rows));
});
