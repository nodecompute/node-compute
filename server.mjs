import { replay, accept } from "./public/verifier.mjs";
import http from "node:http";
import fs from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import bs58 from "bs58";
import os from "node:os";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
fs.mkdirSync("data", { recursive: true });
const port = Number(process.env.PORT || 8916),
  host = "127.0.0.1:" + port,
  main = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  memo = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const need = (v, m = "Invalid input") => {
  if (!v) throw Error(m);
};
const history = fs
  .readdirSync("data")
  .filter((x) => x.endsWith(".meta"))
  .map((x) => JSON.parse(fs.readFileSync("data/" + x)))
  .sort((a, b) => b.time - a.time);
const run = (keys, values, seed, count, threads, tx = []) =>
  new Promise((resolve, reject) => {
    const child = spawn("./engine", [], {
      env: { PATH: process.env.PATH, PARLAY_NUM_THREADS: String(threads) },
      timeout: 45000,
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("close", (code) => {
      try {
        need(
          code !== 6,
          "Insufficient balance or overflow. No changes applied.",
        );
        need(code === 0, "Tree execution failed (" + code + ")");
        resolve(JSON.parse(out));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.end(
      [keys.length, seed, count, Number(tx.length > 0)].join(" ") +
        "\n" +
        keys.map((k, i) => k + " " + values[i]).join("\n") +
        "\n" +
        tx.map((row) => row.join(" ")).join("\n") +
        "\n",
    );
  });
let cache;
async function create({
  kind = "bench",
  keys,
  values,
  slot = null,
  parent = null,
  threads = 8,
  count = 0,
  tx = [],
}) {
  const seed = history.length + 1;
  const { balances, hashes, ...metrics } = await run(
    keys,
    values,
    seed,
    count,
    threads,
    tx,
  );
  need(
    balances.reduce((a, b) => a + BigInt(b), 0n) ===
      values.reduce((a, b) => a + BigInt(b), 0n),
    "State sum changed",
  );
  const id = randomUUID(),
    meta = {
      id,
      seq: seed,
      time: Date.now(),
      kind,
      slot,
      parent,
      threads,
      count,
      n: keys.length,
      root: hashes[1],
      ...metrics,
    };
  const zipped = gzipSync(JSON.stringify({ keys, balances, tx }));
  meta.bytes = zipped.length;
  fs.writeFileSync("data/" + id + ".gz", zipped);
  fs.writeFileSync("data/" + id + ".meta", JSON.stringify(meta));
  history.unshift(meta);
  cache = { meta, keys, balances, hashes, tx };
  return cache;
}
async function read(id) {
  if (cache?.meta.id === id) return cache;
  const meta = history.find((m) => m.id === id);
  need(meta, "Snapshot unavailable");
  const {
    keys,
    balances,
    tx = [],
  } = JSON.parse(gunzipSync(fs.readFileSync("data/" + id + ".gz")));
  const { hashes } = await run(keys, balances, 0, 0, meta.threads);
  need(hashes[1] === meta.root, "Stored commitment mismatch");
  return (cache = { meta, keys, balances, hashes, tx });
}
async function bench(n, threads, parent) {
  need(
    [1024, 8192, 32768, 65536, 131072].includes(n) &&
      [1, 2, 4, 8].includes(threads),
  );
  const prev = parent ? await read(parent) : null;
  const same = prev?.meta.n === n && prev.meta.kind === "bench";
  const keys = same
    ? prev.keys
    : Array.from({ length: n }, (_, i) => "row-" + String(i).padStart(6, "0"));
  return create({
    keys,
    values: same ? prev.balances : keys.map((_, i) => String(1000000 + i * 3)),
    parent: same ? parent : null,
    threads,
    count: n / 2,
  });
}
const urls = [
  process.env.SOLANA_RPC,
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
].filter(Boolean);
const trusted = new Set();
async function rpc(method, ...params) {
  for (const url of urls)
    try {
      const get = async (method, params) => {
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(8500),
        });
        const x = method==="getMultipleAccounts"?JSON.parse(await r.text(),(k,v,ctx)=>k==="lamports"&&typeof v==="number"?ctx.source:v):await r.json();
        need(r.ok && !x.error);
        return x.result;
      };
      if (!trusted.has(url)) {
        need((await get("getGenesisHash", [])) === main);
        trusted.add(url);
      }
      return await get(method, params);
    } catch {}
  throw Error("Mainnet RPC unavailable. Retry shortly.");
}
async function capture(input) {
  const auto=!input?.length;let keys = input;
  if (!keys?.length) {
    const slot = await rpc("getSlot", { commitment: "finalized" });
    keys = [...new Set(await rpc("getSlotLeaders", slot, 2048))].slice(0, 100);
  }
  need(
    Array.isArray(keys) &&
      (auto||[2, 4, 8, 16, 32, 64].includes(keys.length)) &&
      keys.every(
        (k) =>
          typeof k === "string" &&
          k.length <= 44 &&
          bs58.decode(k).length === 32,
      ) &&
      new Set(keys).size === keys.length,
    "Use 2, 4, 8, 16, 32 or 64 distinct Solana addresses.",
  );
  keys.sort();
  let { context, value } = await rpc("getMultipleAccounts", keys, {
    commitment: "finalized",
    encoding: "base64",
    dataSlice: { offset: 0, length: 0 },
  });
  if(auto){
 const selected=keys.map((key,i)=>[key,value[i]]).filter(([,v])=>v&&/^\d+$/.test(v.lamports)&&BigInt(v.lamports)>0n).slice(0,64)
 need(selected.length===64,"Too few active validators. Retry shortly.")
 keys=selected.map(r=>r[0]);value=selected.map(r=>r[1])
 }
 need(value.length===keys.length&&value.every((x) => x && /^\d+$/.test(x.lamports)&&BigInt(x.lamports)<2n**64n),
    "An account is missing or its balance exceeds safe integer precision.",
  );
  return create({
    kind: "mainnet",
    keys,
    values: value.map((v) => String(v.lamports)),
    slot: context.slot,
  });
}
function view({ meta, hashes, keys, balances }, index = 1) {
  const n = keys.length;
  need(Number.isInteger(index) && index > 0 && index < 2 * n);
  const range = (i) => {
    let size = n / 2 ** Math.floor(Math.log2(i)),
      start = i * size - n;
    return { i, start, size, hash: hashes[i] };
  };
  const nodes = [];
  for (let width = 1; width <= 32 && width * index <= 2 * n - 1; width *= 2)
    for (let i = index * width; i < (index + 1) * width; i++)
      nodes.push(range(i));
  const proof = [];
  for (let i = index; i > 1; i >>= 1)
    proof.push({ left: !!(i % 2), hash: hashes[i ^ 1] });
  const { start, size } = range(index);
  return {
    meta,
    nodes,
    proof,
    key: keys[start],
    value: balances[start],
    endKey: keys[start + size - 1],
    history: history.slice(0, 100),
    cpu: os.cpus()[0].model,
  };
}
function note(m) {
  return (
    "BIFOLD/1 " + m.kind + " " + (m.slot ?? "-") + " " + m.n + " " + m.root
  );
}
let busy = false;
async function action(p) {
  if (p.action === "profile") {
    let sigs = p.sigs;
    if (!sigs?.length)
      sigs = (
        await rpc("getSignaturesForAddress", memo, {
          limit: 3,
          commitment: "finalized",
        })
      ).map((r) => r.signature);
    need(
      Array.isArray(sigs) &&
        sigs.length &&
        sigs.length <= 12 &&
        new Set(sigs).size === sigs.length &&
        sigs.every(
          (x) =>
            typeof x === "string" &&
            x.length <= 88 &&
            bs58.decode(x).length === 64,
        ),
      "Use 1–12 unique transaction signatures.",
    );
    const jobs = [];
    for (const sig of sigs) {
      const t = await rpc("getTransaction", sig, {
        encoding: "jsonParsed",
        commitment: "finalized",
        maxSupportedTransactionVersion: 1,
      });
      need(
        t?.transaction?.signatures[0] === sig,
        "Finalized transaction unavailable",
      );
      const accounts = t.transaction.message.accountKeys;
      const blocked = new Map();
      for (const prior of jobs) {
        const shared = accounts.filter(
          (k) =>
            prior.access.has(k.pubkey) &&
            (k.writable || prior.access.get(k.pubkey)),
        );
        if (shared.length)
          blocked.set(
            prior.id,
            shared.map((x) => x.pubkey),
          );
      }
      jobs.push({
        id: jobs.length + 1,
        sig,
        slot: t.slot,
        failed: !!t.meta?.err,
        cu: t.meta?.computeUnitsConsumed ?? null,
        access: new Map(accounts.map((k) => [k.pubkey, k.writable])),
        writes: accounts.filter((k) => k.writable).length,
        wave:
          1 +
          Math.max(0, ...Array.from(blocked.keys(), (id) => jobs[id - 1].wave)),
        blocked: Object.fromEntries(blocked),
      });
    }
    return jobs.map(({ access, ...j }) => j);
  }
  if (["batch", "vote"].includes(p.action)) {
    const child = await read(p.id);
    need(child.meta.kind === "fork", "Choose a saved local fork.");
    const base = await read(child.meta.parent);
    const packet = {
      keys: base.keys,
      balances: base.balances,
      parent: base.meta.root,
      root: child.meta.root,
      tx: child.tx,
    };
    const result = replay(packet);
    const dir = "data/votes/" + result.batch;
    fs.mkdirSync(dir, { recursive: true });
    if (p.action === "vote") {
      const vote = accept(p.vote, result.batch);
      const path = dir + "/" + vote.worker + ".json";
      if (fs.existsSync(path))
        need(
          JSON.parse(fs.readFileSync(path)).result === vote.result,
          "Conflicting second vote from same key",
        );
      else fs.writeFileSync(path, JSON.stringify(vote), { flag: "wx" });
    }
    return {
      ...result,
      packet: p.export ? packet : undefined,
      parent: packet.parent,
      root: packet.root,
      votes: fs
        .readdirSync(dir)
        .map((f) =>
          accept(JSON.parse(fs.readFileSync(dir + "/" + f)), result.batch),
        ),
    };
  }

  if (p.action === "scale") {
    need(!busy, "Executor busy");
    need([4096, 16384, 32768].includes(p.size), "Invalid workload");
    busy = true;
    try {
      const keys = Array.from(
          { length: p.size },
          (_, i) => "row-" + String(i).padStart(6, "0"),
        ),
        values = keys.map((_, i) => String(1000000 + 3 * i));
      const results = [];
      let root;
      for (const order of [
        [1, 2, 4, 8],
        [8, 4, 2, 1],
        [2, 4, 1, 8],
      ])
        for (const threads of order) {
          const { hashes, pam, cpam, check } = await run(
            keys,
            values,
            42,
            p.size / 2,
            threads,
          );
          root ??= hashes[1];
          need(root === hashes[1], "Result mismatch between trials");
          results.push({ threads, pam, cpam, check });
        }
      return { root, results, size: p.size, seed: 42, cpu: os.cpus()[0].model };
    } finally {
      busy = false;
    }
  }
  if (p.action === "trace") {
    need(
      typeof p.key === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(p.key),
      "Enter an exact account or row key",
    );
    const rows = [];
    for (const m of history.slice(0, 100)) {
      const { keys, balances } = JSON.parse(
        gunzipSync(await fs.promises.readFile("data/" + m.id + ".gz")),
      );
      const rank = keys.indexOf(p.key);
      if (rank >= 0)
        rows.push({
          id: m.id,
          seq: m.seq,
          kind: m.kind,
          slot: m.slot,
          time: m.time,
          rank,
          value: String(balances[rank]),
          root: m.root,
        });
    }
    return rows;
  }
  if (p.action === "slot")
    return { slot: await rpc("getSlot", { commitment: "finalized" }) };
  if (
    p.action === "custom" ||
    p.action === "create" ||
    p.action === "capture"
  ) {
    need(!busy, "Executor busy");
    busy = true;
    try {
      if (p.action === "custom") {
        const prev = await read(p.id),
          tx = p.tx;
        need(
          Array.isArray(tx) &&
            tx.length > 0 &&
            tx.length <= 5000 &&
            tx.every(
              (r) =>
                Array.isArray(r) &&
                r.length === 3 &&
                r.every(Number.isSafeInteger) &&
                r[0] >= 0 &&
                r[1] >= 0 &&
                r[0] < prev.keys.length &&
                r[1] < prev.keys.length &&
                r[0] !== r[1] &&
                r[2] > 0,
            ),
          "Invalid transfer. Use two different ranks and a positive integer amount.",
        );
        return view(
          await create({
            kind: "fork",
            keys: prev.keys,
            values: prev.balances,
            parent: p.id,
            count: tx.length,
            tx,
          }),
        );
      }
      return view(
        await (p.action === "create"
          ? bench(p.n, p.threads, p.id)
          : capture(p.keys)),
      );
    } finally {
      busy = false;
    }
  }
  const state = await read(p.id || history[0].id);
  if (p.action === "export")
    return {
      meta: state.meta,
      keys: state.keys,
      balances: state.balances,
      transfers: state.tx,
    };
  if (p.action === "view") {
    let idx = p.index;
    if (p.search) {
      let i = state.keys.indexOf(p.search.trim());
      need(i >= 0, "Key not in this snapshot");
      idx = i + state.meta.n;
    }
    return view(state, idx);
  }
  let expectedMemo = note(state.meta);
  if (p.batch) {
    const r = await action({ action: "batch", id: state.meta.id });
    need(r.match && r.batch === p.batch, "Batch replay mismatch");
    expectedMemo = "NODE2/1 " + r.batch;
  }
  if (p.action === "block")
    return {
      ...(await rpc("getLatestBlockhash", { commitment: "confirmed" })).value,
      memo: expectedMemo,
    };
  if (p.action === "verify") {
    need(
      typeof p.sig === "string" &&
        p.sig.length <= 90 &&
        bs58.decode(p.sig).length === 64,
      "Invalid transaction signature",
    );
    const tx = await rpc("getTransaction", p.sig, {
      encoding: "json",
      commitment: "finalized",
      maxSupportedTransactionVersion: 1,
    });
    if (!tx) return { pending: true };
    need(tx.meta && tx.meta.err === null, "Failed transaction");
    const msg = tx.transaction.message;
    const match = msg.instructions.some(
      (i) =>
        msg.accountKeys[i.programIdIndex] === memo &&
        Buffer.from(bs58.decode(i.data)).toString() === expectedMemo,
    );
    return { match, slot: tx.slot, payer: msg.accountKeys[0] };
  }
  throw Error("Unknown action");
}
if (!history.length) await bench(32768, 8);
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    try {
      need(
        req.headers.host === host || req.headers.host === "localhost:" + port,
      );
      if (req.url === "/api" && req.method === "POST") {
        need(
          req.headers["content-type"] === "application/json" &&
            (!req.headers.origin ||
              req.headers.origin === "http://" + req.headers.host),
        );
        let body = "";
        for await (const part of req) {
          body += part;
          need(body.length < 250000);
        }
        const str = JSON.stringify(await action(JSON.parse(body)));
        res.setHeader("Content-Type", "application/json");
        res.end(str);
        return;
      }
      const file = req.url === "/" ? "index.html" : req.url.slice(1);
      if (
        !/^[\w.-]+$/.test(file) ||
        !fs.existsSync("public/" + file) ||
        !fs.statSync("public/" + file).isFile()
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        {
          mjs: "application/octet-stream",
          js: "application/javascript",
          html: "text/html",
          css: "text/css",
          woff2: "font/woff2",
          svg: "image/svg+xml",
        }[file.split(".").pop()] || "text/plain",
      );
      fs.createReadStream("public/" + file).pipe(res);
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://" + host));
