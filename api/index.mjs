import { replay, accept } from "../public/verifier.mjs";
import http from "node:http";
import { get,put,list } from "@vercel/blob";
import {randomBytes,createHash} from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import bs58 from "bs58";
import os from "node:os";
import { fileURLToPath } from "node:url";
const port = Number(process.env.PORT || 8916),
  host = "127.0.0.1:" + port,
  main = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  memo = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const need = (v, m = "Invalid input") => {
  if (!v) throw Error(m);
};
const run = (keys, values, seed, count, threads, tx = []) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.cwd()+"/engine", [], {
      env: { PATH: process.env.PATH, PARLAY_NUM_THREADS: String(threads) },
      timeout: 45000,
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on('data',d=>console.error(d.toString().slice(0,150)))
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
async function workspace(p,store){
const {history,files}=store
const fs={
 writeFileSync:(key,v)=>{files[key]=Buffer.from(v).toString("base64")},
 readFileSync:key=>Buffer.from(files[key],"base64"),
 mkdirSync:()=>{},
 existsSync:key=>Object.hasOwn(files,key),
 readdirSync:dir=>Object.keys(files).filter(k=>k.startsWith(dir+"/")).map(k=>k.slice(dir.length+1))
}
fs.promises={readFile:fs.readFileSync}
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
let starterDeadline = 0;
async function rpc(method, ...params) {
  for (const url of urls)
    try {
      const get = async (method, params) => {
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(starterDeadline ? Math.max(1,starterDeadline-Date.now()) : 8500),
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

if(!history.length)await bench(1024,4)
// Initialize only untouched workspaces. Never import a developer's saved addresses.
if (p.action === "view" && !p.id && history.length === 1 && history[0].kind === "bench") {
  const benchmark = history[0];
  let base = benchmark;
  try {
    starterDeadline = Date.now()+4000;
    base = (await capture([])).meta;
  } catch {
    console.warn("Starter validator snapshot unavailable, using benchmark rows");
  } finally { starterDeadline = 0; }
  const tx = [[0,1,5],[2,3,8],[1,2,3]];
  const parent = await read(base.id);
  if (BigInt(parent.balances[0]) < 5n || BigInt(parent.balances[2]) < 8n) base = benchmark;
  const source = await read(base.id);
  const fork = await create({kind:"fork", keys:source.keys, values:source.balances, parent:base.id, count:tx.length, tx, threads:4});
  fork.meta.example = true;
}
return action(p)
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","private,no-store")
 try{
 need(req.method==="POST"&&req.headers["content-type"]?.startsWith("application/json")&&(!req.headers.origin||req.headers.origin==="https://"+req.headers.host),"Invalid request")
 const p=req.body
 need(JSON.stringify(p).length<250000)
 const cookie=req.headers.cookie?.match(/(?:^|; *)__Host-n2=([a-f0-9]{64})(?:;|$)/)?.[1]
 if(!cookie&&['slot','profile','scale'].includes(p.action))return res.json(await workspace(p,{history:[{}],files:{}}))
 const sid=cookie||randomBytes(32).toString('hex')
 const prefix='states/'+createHash('sha256').update(sid).digest('hex')+'/'
 const paths=cookie?(await list({prefix,limit:1000})).blobs:[]
 need(paths.length<1000,"Archive full")
 const data={history:[],files:{}}
 const load=async path=>{
 const r=await get(path,{access:'private',useCache:false})
 need(r?.statusCode===200,'Snapshot read failed')
 return new Response(r.stream).json()
 }
 const revisions=paths.filter(x=>x.pathname.endsWith('.index')).sort((a,b)=>b.pathname.localeCompare(a.pathname))
 if(revisions.length){
 const idx=await load(revisions[0].pathname)
 data.history=idx.history
 const selected=data.history.find(m=>m.id===(p.id||data.history[0].id))
 const wanted=p.action==='trace'?data.history.slice(0,100):[selected,selected?.parent&&data.history.find(m=>m.id===selected.parent)].filter(Boolean)
 if(!['slot','scale','profile','capture'].includes(p.action)){
 for(let i=0;i<wanted.length;i+=6)await Promise.all(wanted.slice(i,i+6).map(async m=>{data.files['data/'+m.id+'.gz']=(await load(prefix+m.id+'.data')).content}))
 }
 if(['vote','batch'].includes(p.action)||p.batch){
 await Promise.all(paths.filter(x=>x.pathname.endsWith('.vote')).map(async x=>{const v=await load(x.pathname);data.files[v.key]=v.content}))
 }
 }else need(!cookie||!p.id,'Session unavailable')
 const old=data.history.length,known=new Set(Object.keys(data.files))
 const result=await workspace(p,data)
 const save=(path,v)=>put(prefix+path,JSON.stringify(v),{access:'private',contentType:'application/json',addRandomSuffix:false})
 if(data.history.length>old){
 need(data.history.length<400,'Workspace full')
 for(const m of data.history.slice(0,data.history.length-old))await save(m.id+'.data',{content:data.files['data/'+m.id+'.gz']})
 await save(String(revisions.length+1).padStart(6,'0')+'.index',{history:data.history})
 }
 for(const k of Object.keys(data.files))if(k.startsWith('data/votes/')&&!known.has(k))await save(createHash('sha256').update(k).digest('hex')+'.vote',{key:k,content:data.files[k]})
 if(!cookie)res.setHeader('Set-Cookie','__Host-n2='+sid+'; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax')
 res.setHeader('Content-Type','application/json')
 res.setHeader('Content-Encoding','gzip')
 res.end(gzipSync(JSON.stringify(result)))
 }catch(e){res.status(400).json({error:/blob|token|https:|ENOENT/i.test(e.message)?"Storage or engine unavailable":e.message})}
}
