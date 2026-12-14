import {createHash} from "node:crypto";
const sha = input => createHash("sha256").update(input).digest();
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { replay } from "../public/verifier.mjs";

const keys = ["a","b","c","d"];
const balances = ["10","10","10","10"];
const tx = [[0,1,5],[2,3,8],[1,2,3]];
function run(rows, workers = 2) {
  const input = [
    `4 0 ${rows.length} 1`,
    ...keys.map((k,i) => k+" "+balances[i]),
    ...rows.map(r => r.join(" "))
  ].join("\n")+"\n";
  const p = spawnSync("./engine", [], {
    input, encoding: "utf8", timeout: 10000,
    env: {...process.env, PARLAY_NUM_THREADS: String(workers)}
  });
  if (p.error) throw p.error;
  return p;
}
function execute(rows, workers) {
  const p = run(rows, workers);
  assert.equal(p.status, 0, p.stderr);
  return JSON.parse(p.stdout);
}
test("disjoint writes share a wave and dependent writes wait", () => {
  const result = execute(tx);
  assert.equal(result.waves, 2);
  assert.deepEqual(result.balances, ["5","12","5","18"]);
  assert.deepEqual(result.hashes, execute(tx,1).hashes);
});
test("independent replay detects a changed leaf or claimed root", () => {
  const batch = {keys, balances, tx, parent: execute([]).hashes[1], root: execute(tx).hashes[1]};
  assert.equal(replay(batch).match, true);
  assert.equal(replay({...batch, root:"0".repeat(64)}).match, false);
  assert.throws(() => replay({...batch, balances:["11",...balances.slice(1)]}));
});
for (const row of [[0,1,11],[0,0,1],[0,4,1],[0,1,0]]) {
  test("reject invalid transfer "+row.join(","), () => {
    const p = run([row]);
    assert.ok(p.status > 0);
    assert.equal(p.stdout, "");
  });
}

test("two spends against the same balance cannot both consume it", () => {
  const p = run([[0,1,7],[0,2,7]]);
  assert.ok(p.status > 0);
  assert.equal(p.stdout, "");
});
test("all six sibling hashes reproduce a 64-account commitment", () => {
  const accounts = Array.from({length:64}, (_,i) => "key"+i+" "+i);
  const p = spawnSync("./engine", [], {
    input: ["64 0 0 1", ...accounts].join("\n")+"\n", encoding:"utf8"
  });
  assert.equal(p.status,0,p.stderr);
  const {hashes} = JSON.parse(p.stdout);
  for (let i=0; i<64; i++) {
    let node = sha(Buffer.from("BIFOLD/1|key"+i+"|"+i));
    for (let j=64+i; j>1; j>>=1) {
      const sibling = Buffer.from(hashes[j^1],"hex");
      const pair = j%2 ? [sibling,node] : [node,sibling];
      node = sha(Buffer.concat([Buffer.from([1]),...pair]));
    }
    assert.equal(node.toString("hex"), hashes[1]);
  }
});
