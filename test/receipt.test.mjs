import assert from "node:assert/strict";
import test from "node:test";
import bs58 from "bs58";
import {checkReceipt, memoProgram} from "../receipt.mjs";

const memo = "NODE2/1 " + "fa".repeat(32);
const ix = {programIdIndex:1,accounts:[0],data:bs58.encode(Buffer.from(memo))};
function receipt(fields = {}) {
  return {slot:123,meta:{err:null},transaction:{signatures:["sig"],message:{
    accountKeys:["payer",memoProgram],header:{numRequiredSignatures:1},
    instructions:[ix],...fields
  }}};
}
test("a finalized publication binds the requested signature, memo and payer", () => {
  assert.deepEqual(checkReceipt(receipt(),memo,"sig"),{match:true,slot:123,payer:"payer"});
  assert.deepEqual(checkReceipt(null,memo,"sig"),{pending:true});
  assert.throws(()=>checkReceipt(receipt(),memo,"other"));
  assert.throws(()=>checkReceipt({...receipt(),meta:{err:"failed"}},memo,"sig"));
  assert.equal(checkReceipt(receipt(),memo+"0","sig").match,false);
});
test("reject other programs, unsigned memos and additional instructions", () => {
  for (const changes of [
    {accountKeys:["payer","other"]}, {instructions:[ix,ix]},
    {instructions:[{...ix,accounts:[]}]}, {header:{numRequiredSignatures:0}}
  ]) assert.equal(checkReceipt(receipt(changes),memo,"sig").match,false);
});
