import { address, getAddressEncoder, getProgramDerivedAddress } from "@solana/addresses";
import {createHash} from "node:crypto";
export const mint = "CdVAzq6Q5Uuj1dkCnF8Zawpyyn6hAspSqhQ9zuQ2node";
const token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ata = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const hash = input => createHash("sha256").update(input).digest();

export function allocate(rows, tasks) {
  const total = rows.reduce((s,r)=>s+BigInt(r.amount),0n);
  if (!total) return rows.map(()=>0);
  const weights = rows.map(r=>BigInt(r.amount)*BigInt(tasks));
  const counts = weights.map(v=>Number(v/total));
  const remaining = tasks-counts.reduce((s,n)=>s+n,0);
  const order = weights.map((v,i)=>({i,rest:v%total}))
    .sort((a,b)=>a.rest===b.rest ? a.i-b.i : a.rest>b.rest ? -1 : 1);
  for(const {i} of order.slice(0,remaining)) counts[i]++;
  return counts;
}

export async function holders({wallets,tasks},rpc) {
  if(!Array.isArray(wallets)||!wallets.length||wallets.length>64||
     wallets.some(w=>typeof w!=="string"||w.length>44)||new Set(wallets).size!==wallets.length)
    throw Error("Enter 1–64 distinct wallet addresses.");
  if(!Number.isSafeInteger(tasks)||tasks<1||tasks>1000000) throw Error("Choose 1–1,000,000 tasks.");
  const keys=[...wallets].sort();
  const encoder=getAddressEncoder();
  const accounts=await Promise.all(keys.map(async w=>{
    try {
      return (await getProgramDerivedAddress({programAddress:ata,
        seeds:[w,token,mint].map(k=>encoder.encode(address(k)))}))[0];
    } catch {throw Error("Invalid Solana wallet address.");}
  }));
  const {context:{slot},value}=await rpc("getMultipleAccounts", accounts, {encoding:"jsonParsed",commitment:"finalized"});
  if(!Number.isSafeInteger(slot)||value.length!==accounts.length) throw Error("Incomplete snapshot.");
  const rows=keys.map((wallet,i)=>{
    const account=value[i], info=account?.data?.parsed?.info;
    if(account!==null && (account.owner!==token||info?.owner!==wallet||info?.mint!==mint||
      info?.tokenAmount?.decimals!==6||!/^\d+$/.test(info.tokenAmount.amount))) throw Error("Unexpected token account.");
    return {wallet,ata:accounts[i],amount:info?.tokenAmount.amount??"0"};
  });
  const counts=allocate(rows,tasks);
  let start=0;
  const leaves=rows.map((row,i)=>{
    row.start=start;
    row.count=counts[i];
    start+=row.count;
    row.key=[mint,slot,row.wallet].join("_");
    return hash("BIFOLD/1|"+row.key+"|"+row.amount);
  });
  while(leaves.length<2||(leaves.length&(leaves.length-1))) leaves.push(hash("NODE2/PAD"));
  const levels=[leaves];
  while(levels.at(-1).length>1){
    const layer=levels.at(-1), next=[];
    for(let i=0;i<layer.length;i+=2) next.push(hash(Buffer.concat([Buffer.from([1]),layer[i],layer[i+1]])));
    levels.push(next);
  }
  const root=levels.at(-1)[0].toString("hex");
  rows.forEach((row,i)=>{
    row.proof={version:1,index:leaves.length+i,key:row.key,value:row.amount,hash:leaves[i].toString("hex"),root,
      siblings:levels.slice(0,-1).map((layer,d)=>({left:Boolean((i>>d)&1),hash:layer[(i>>d)^1].toString("hex")}))};
  });
  return {mint,slot,root,tasks,assigned:start,rows};
}
