const enc = new TextEncoder();
const alphabet = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0"),
);
const hex = (bytes) => Array.from(bytes, (x) => alphabet[x]).join("");
const check = (ok, msg = "Invalid proof structure") => {
  if (!ok) throw Error(msg);
};
const valid = (h) => typeof h === "string" && /^[a-f0-9]{64}$/.test(h);
function decode(h) {
  check(valid(h), "Invalid SHA-256 digest");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
async function sha(data) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}
function leaf(key, value) {
  check(
    typeof key === "string" &&
      /^[A-Za-z0-9_-]{1,256}$/.test(key) &&
      (typeof value === "string" || Number.isSafeInteger(value)) &&
      /^(0|[1-9][0-9]{0,19})$/.test(String(value)) &&
      BigInt(value) < 2n ** 64n,
    "Invalid leaf",
  );
  return sha(enc.encode("BIFOLD/1|" + key + "|" + value));
}
function parent(left, right) {
  const b = new Uint8Array(65);
  b[0] = 1;
  b.set(left, 1);
  b.set(right, 33);
  return sha(b);
}
function width(n) {
  check(
    Number.isInteger(n) && n >= 2 && n <= 131072 && !(n & (n - 1)),
    "Invalid tree size",
  );
}
async function mapBounded(items, f) {
  const out = [];
  for (let i = 0; i < items.length; i += 512)
    out.push(...(await Promise.all(items.slice(i, i + 512).map(f))));
  return out;
}
// Build a disjoint subtree. Paths are in bottom-up order.
export async function paths({ keys, balances, ranks, roots }) {
  let layer = roots
    ? roots.map(decode)
    : await mapBounded(
        keys.map((k, i) => [k, balances[i]]),
        ([k, v]) => leaf(k, v),
      );
  const proofs = ranks.map((rank) => ({ rank, siblings: [] }));
  for (let shift = 0; layer.length > 1; shift++) {
    for (const p of proofs) {
      const i = p.rank >> shift;
      p.siblings.push({ left: !!(i & 1), hash: hex(layer[i ^ 1]) });
    }
    layer = await mapBounded(
      Array.from({ length: layer.length / 2 }, (_, j) => 2 * j),
      (i) => parent(layer[i], layer[i + 1]),
    );
  }
  return { root: hex(layer[0]), proofs };
}
export async function generate(snapshot, ranks, workers, run) {
  const {
    keys,
    balances,
    meta: { root, n },
  } = snapshot;
  width(n);
  check(keys.length === n && balances.length === n);
  check(
    Number.isInteger(workers) &&
      workers >= 1 &&
      workers <= 8 &&
      workers <= n &&
      !(workers & (workers - 1)),
  );
  check(
    ranks.length > 0 &&
      ranks.length <= 8192 &&
      new Set(ranks).size === ranks.length &&
      ranks.every((i) => Number.isInteger(i) && i >= 0 && i < n),
    "Choose up to 8,192 distinct ranks within the snapshot.",
  );
  const span = n / workers;
  const groups = await Promise.all(
    Array.from({ length: workers }, (_, i) => {
      const start = i * span,
        end = start + span;
      return run({
        keys: keys.slice(start, end),
        balances: balances.slice(start, end),
        ranks: ranks.filter((x) => x >= start && x < end).map((x) => x - start),
      });
    }),
  );
  const top = await paths({
    roots: groups.map((x) => x.root),
    ranks: groups.map((_, i) => i),
  });
  check(top.root === root, "Snapshot root mismatch");
  return Promise.all(
    groups.flatMap((g, i) =>
      g.proofs.map(async (p) => {
        const j = i * span + p.rank,
          key = keys[j],
          value = String(balances[j]);
        return {
          version: 1,
          index: n + j,
          hash: hex(await leaf(key, value)),
          key,
          value,
          root,
          siblings: p.siblings.concat(top.proofs[i].siblings),
        };
      }),
    ),
  );
}
function validate(items, root) {
  check(
    valid(root) &&
      Array.isArray(items) &&
      items.length > 0 &&
      items.length <= 8192,
    "Select 1–8,192 leaf receipts and a trusted SHA-256 root.",
  );
  const n = 2 ** Math.floor(Math.log2(items[0]?.index));
  width(n);
  const seen = new Set();
  for (const p of items) {
    check(
      p?.version === 1 &&
        Number.isInteger(p.index) &&
        p.index >= n &&
        p.index < 2 * n &&
        p.root === root &&
        valid(p.hash) &&
        Array.isArray(p.siblings) &&
        p.siblings.length === Math.log2(n),
      "Receipts must share one root and depth.",
    );
    check(!seen.has(p.index), "Duplicate leaf index");
    seen.add(p.index);
    p.siblings.forEach((s, d) =>
      check(
        valid(s?.hash) && s.left === !!((p.index >> d) & 1),
        "Invalid sibling position",
      ),
    );
  }
  return n;
}
export async function verifySingles(items, root) {
  validate(items, root);
  await mapBounded(items, async (p) => {
    let h = await leaf(p.key, p.value);
    check(hex(h) === p.hash, "Leaf hash mismatch");
    for (const s of p.siblings)
      h = await (s.left
        ? parent(decode(s.hash), h)
        : parent(h, decode(s.hash)));
    check(hex(h) === root, "Individual root mismatch");
  });
}
// Sorted heap indices determine every witness position. No direction bits on wire.
function compact(items, root) {
  const n = validate(items, root);
  const leaves = items
    .map((p) => [p.index, p.key, String(p.value)])
    .sort((a, b) => a[0] - b[0]);
  let active = new Map(
    items
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((p) => [p.index, p]),
  );
  const siblings = [];
  for (let d = 0; active.size && !active.has(1); d++) {
    const next = new Map();
    for (const [i, p] of active) {
      if (!active.has(i ^ 1)) siblings.push(p.siblings[d].hash);
      next.set(i >> 1, p);
    }
    active = next;
  }
  return { format: "node2-multi-v1", root, n, leaves, siblings };
}
export async function verifyMulti(proof, expected) {
  check(valid(expected) && proof?.root === expected, "Expected root mismatch");
  const { format, n, leaves, siblings } = proof;
  width(n);
  check(
    format === "node2-multi-v1" &&
      Array.isArray(leaves) &&
      leaves.length > 0 &&
      leaves.length <= Math.min(n, 8192) &&
      Array.isArray(siblings) &&
      siblings.length <= n - leaves.length,
  );
  let prev = n - 1;
  for (const row of leaves) {
    check(
      Array.isArray(row) &&
        row.length === 3 &&
        Number.isInteger(row[0]) &&
        row[0] > prev &&
        row[0] < 2 * n &&
        typeof row[2] === "string",
      "Invalid or duplicate leaf position",
    );
    prev = row[0];
  }
  let active = new Map(
    await mapBounded(leaves, async ([i, k, v]) => [i, await leaf(k, v)]),
  );
  let count = 0,
    parents = 0;
  while (!active.has(1)) {
    const pairs = [];
    for (const [i, h] of active) {
      if (i & 1 && active.has(i - 1)) continue;
      const other = active.get(i ^ 1) ?? decode(siblings[count++]);
      pairs.push([i >> 1, ...(i & 1 ? [other, h] : [h, other])]);
    }
    parents += pairs.length;
    active = new Map(
      await mapBounded(pairs, async ([i, l, r]) => [i, await parent(l, r)]),
    );
  }
  check(count === siblings.length, "Unused sibling hashes");
  check(hex(active.get(1)) === expected, "Multiproof root mismatch");
  return { parents, leaves: leaves.length };
}
export async function compare(items, root) {
  const start = performance.now();
  await verifySingles(items, root);
  const verified = performance.now(),
    proof = compact(items, root),
    built = performance.now();
  const stats = await verifyMulti(proof, root),
    end = performance.now();
  const size = (o) => enc.encode(JSON.stringify(o)).length;
  return {
    proof,
    stats,
    baseline: items.length * Math.log2(proof.n),
    singleBytes: size(items),
    multiBytes: size(proof),
    singleMs: verified - start,
    buildMs: built - verified,
    verifyMs: end - built,
  };
}
