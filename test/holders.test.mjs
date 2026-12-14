import test from "node:test";
import assert from "node:assert/strict";
import { allocate, holders, mint } from "../holders.mjs";

test("integer quotas preserve the entire batch and break ties by address order",()=>{
  const equal = Array(3).fill({amount:"9007199254740993"});
  assert.deepEqual(allocate(equal,10),[4,3,3]);
  assert.deepEqual(allocate([{amount:"0"},{amount:"0"}],10),[0,0]);
  assert.deepEqual(allocate([{amount:"2"},{amount:"1"}],10),[7,3]);
});

test("identical finalized balances produce the same root across input order and task counts",async()=>{
  const wallets=["11111111111111111111111111111111",mint];
  const rpc=async(method,keys,opts)=>{
    assert.equal(method,"getMultipleAccounts");
    assert.equal(opts.commitment,"finalized");
    return {context:{slot:50},value:keys.map(()=>null)};
  };
  const a=await holders({wallets,tasks:5},rpc);
  const b=await holders({wallets:wallets.reverse(),tasks:12},rpc);
  assert.equal(a.root,b.root);
  assert.equal(a.assigned,0);
  await assert.rejects(holders({wallets:[mint,mint],tasks:2},rpc));
  await assert.rejects(holders({wallets,tasks:1.5},rpc));
  await assert.rejects(holders({wallets,tasks:2},async()=>({context:{slot:1},value:[{},null]})));
});
