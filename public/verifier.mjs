import {
  createHash,
  generateKeyPairSync,
  createPublicKey,
  createPrivateKey,
  sign,
  verify,
} from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const h = (v) => createHash("sha256").update(v).digest();
function requireValid(v) {
  if (!v) throw Error("Invalid replay package or balance transition");
}
function tree(keys, values) {
  let layer = keys.map((key, i) => h("BIFOLD/1|" + key + "|" + values[i]));
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2)
      next.push(h(Buffer.concat([Buffer.from([1]), layer[i], layer[i + 1]])));
    layer = next;
  }
  return layer[0].toString("hex");
}
export function replay({ keys, balances, tx, parent, root }) {
  const n = keys.length;
  requireValid(
    Array.isArray(keys) &&
      n >= 2 &&
      n <= 131072 &&
      !(n & (n - 1)) &&
      new Set(keys).size === n &&
      keys.every(
        (k) => typeof k === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(k),
      ) &&
      Array.isArray(balances) &&
      balances.length === n &&
      balances.every(
        (v) =>
          typeof v === "string" &&
          /^(0|[1-9]\d{0,19})$/.test(v) &&
          BigInt(v) < 2n ** 64n,
      ) &&
      Array.isArray(tx) &&
      tx.length &&
      tx.length <= 5000 &&
      /^[0-9a-f]{64}$/.test(root),
  );
  const v = balances.map(BigInt);
  requireValid(tree(keys, v) === parent);
  for (const row of tx) {
    requireValid(
      Array.isArray(row) && row.length === 3 && row.every(Number.isSafeInteger),
    );
    const [a, b, x] = row;
    requireValid(
      a !== b &&
        a >= 0 &&
        b >= 0 &&
        a < n &&
        b < n &&
        x > 0 &&
        v[a] >= BigInt(x),
    );
    v[a] -= BigInt(x);
    v[b] += BigInt(x);
    requireValid(v[b] < 2n ** 64n);
  }
  const result = tree(keys, v),
    batch = h(JSON.stringify(["NODE2/1", parent, tx, root])).toString("hex");
  return { batch, result, match: result === root };
}
const message = (batch, result) =>
  Buffer.from("NODE2-VOTE/1 " + batch + " " + result);
export function accept(v, batch) {
  requireValid(
    v.batch === batch &&
      typeof v.result === "string" &&
      /^[a-f0-9]{64}$/.test(v.result) &&
      typeof v.worker === "string" &&
      /^[a-f0-9]{64}$/.test(v.worker) &&
      typeof v.signature === "string" &&
      /^[a-f0-9]{128}$/.test(v.signature),
  );
  const key = createPublicKey({
    key: Buffer.from("302a300506032b6570032100" + v.worker, "hex"),
    type: "spki",
    format: "der",
  });
  requireValid(
    verify(
      null,
      message(batch, v.result),
      key,
      Buffer.from(v.signature, "hex"),
    ),
  );
  return { worker: v.worker, result: v.result, signature: v.signature, batch };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , file, keyFile] = process.argv;
  if (!keyFile)
    throw Error("node verifier.mjs batch.json worker.pem > vote.json");
  const { batch, result } = replay(JSON.parse(fs.readFileSync(file)));
  if (!fs.existsSync(keyFile))
    fs.writeFileSync(
      keyFile,
      generateKeyPairSync("ed25519").privateKey.export({
        type: "pkcs8",
        format: "pem",
      }),
      { flag: "wx", mode: 0o600 },
    );
  const key = createPrivateKey(fs.readFileSync(keyFile));
  requireValid(key.asymmetricKeyType === "ed25519");
  const worker = createPublicKey(key)
    .export({ type: "spki", format: "der" })
    .subarray(-32)
    .toString("hex");
  console.log(
    JSON.stringify({
      batch,
      result,
      worker,
      signature: sign(null, message(batch, result), key).toString("hex"),
    }),
  );
}
