import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { compare, generate, paths, verifyMulti } from "../multiproof.mjs";
const fixture = (name) =>
  JSON.parse(readFileSync("examples/batch-audit/" + name + ".json"));
const receipts = ["original", "leaf-65", "leaf-66"].map(fixture);
const root = "371878788f48e9c4627f3964c0cb2eb053f94500fc34bafa1deeff1b87d3c93f";
test("exported receipts can be merged in any order", async () => {
  const a = await compare(receipts, root),
    b = await compare(receipts.slice().reverse(), root);
  assert.deepEqual(a.proof, b.proof);
  assert.equal(a.proof.siblings.length, 5);
  assert.equal(a.stats.parents, 7);
  assert(a.multiBytes < a.singleBytes);
});
test("reject bad receipts even if the mutated sibling would be discarded", async () => {
  for (const change of [
    (x) => (x[0] = fixture("plus-one-lamport")),
    (x) => x.push(x[0]),
    (x) => (x[0].siblings[0].hash = "0".repeat(64)),
    (x) => (x[0].siblings[0].left = true),
    (x) => (x[0].root = "0".repeat(64)),
  ]) {
    const items = structuredClone(receipts);
    change(items);
    await assert.rejects(compare(items, root));
  }
});
test("reject malformed, incomplete and noncanonical proofs", async () => {
  const { proof } = await compare(receipts, root);
  await assert.rejects(verifyMulti(proof, "0".repeat(64)));
  for (const change of [
    (p) => p.leaves.reverse(),
    (p) => (p.n *= 2),
    (p) => p.leaves[1][0]--,
    (p) => (p.leaves[0][2] = "0"),
    (p) => (p.leaves[0][1] = "a|b"),
    (p) => p.siblings.pop(),
    (p) => p.siblings.push(root),
    (p) => (p.siblings[1] = root),
  ]) {
    const packet = structuredClone(proof);
    change(packet);
    await assert.rejects(verifyMulti(packet, root));
  }
});
test("all worker counts reconstruct independent SHA-256 root across subtree boundaries", async () => {
  const n = 32,
    keys = Array.from({ length: n }, (_, i) => "key_" + i),
    balances = keys.map((_, i) => String(i));
  const hash = (x) => createHash("sha256").update(x).digest();
  let layer = keys.map((k, i) => hash("BIFOLD/1|" + k + "|" + balances[i]));
  while (layer.length > 1)
    layer = Array.from({ length: layer.length / 2 }, (_, i) =>
      hash(Buffer.concat([Buffer.from([1]), layer[2 * i], layer[2 * i + 1]])),
    );
  const root = layer[0].toString("hex"),
    snapshot = { meta: { root, n }, keys, balances };
  for (const workers of [1, 2, 4, 8]) {
    for (const ranks of [
      [31],
      [0, 1, 5, 15, 16, 25, 31],
      keys.map((_, i) => i),
    ]) {
      const items = await generate(snapshot, ranks, workers, paths);
      const { proof, stats } = await compare(items, root);
      assert.equal(stats.leaves, ranks.length);
      assert.equal(stats.parents, proof.siblings.length + ranks.length - 1);
      if (ranks.length === n) assert.equal(proof.siblings.length, 0);
    }
  }
  for (const ranks of [[], [0, 0], [32], [-1], [0.1]])
    await assert.rejects(generate(snapshot, ranks, 4, paths));
});
