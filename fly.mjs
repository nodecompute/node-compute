import bs58 from "bs58";
import { getProgramDerivedAddress } from "@solana/addresses";
export const NODE = "CdVAzq6Q5Uuj1dkCnF8Zawpyyn6hAspSqhQ9zuQ2node",
  SYS = "11111111111111111111111111111111",
  TOK = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  WSOL = "So11111111111111111111111111111111111111112",
  LOCK = "LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn",
  CP = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  POOL = "5GntugbgHKQkjxX6Cm6PmfP8rM9X5J4ZRMRCezoFTqPm",
  VA = "52PVEdsV1e7oWcTyZtaNsdMezoYnE9mazQSuM54j1Zg1",
  VB = "8kGmeuL1rpSfoo3wGSMjxajaj4AeDAZNSP7X8wyDuQ2f",
  MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  WEEK = 604800,
  BURN = 50000000,
  tiers = [
    ["Builder", 100000, 1024],
    ["Operator", 1000000, 2048],
    ["Infrastructure", 10000000, 4096],
  ];
export const text = (s) => new TextEncoder().encode(s);
export const ref = bs58.encode(text("NodeSquared/Flywheel/Mainnet/v01"));
const key = bs58.decode;
export const pda = async (programAddress, ...seeds) =>
  (await getProgramDerivedAddress({ programAddress, seeds }))[0];
export const ata = (w) => pda(ATA, key(w), key(TOK), key(NODE));
const u = (n) => {
  const a = new Uint8Array(8);
  new DataView(a.buffer).setBigUint64(0, BigInt(n), true);
  return a;
};
const ix = (programAddress, keys, ...parts) => ({
  programAddress,
  accounts: keys.map((k) =>
    typeof k === "string"
      ? { address: k, role: 0 }
      : { address: k[0], role: k[1] ?? 1 },
  ),
  data: Uint8Array.from(parts.flatMap((v) => Array.from(v))),
});
const create = async (w, owner) =>
  ix(ATA, [[w, 3], [await ata(owner)], owner, NODE, SYS, TOK, ref], [1]);
export const escrowFor = (base) => pda(LOCK, text("escrow"), key(base));
export async function lockPlan(w, base, start, amount) {
  const escrow = await escrowFor(base),
    vault = await ata(escrow),
    event = await pda(LOCK, text("__event_authority"));
  return [
    await create(w, escrow),
    ix(
      LOCK,
      [
        [base, 3],
        [escrow],
        NODE,
        [vault],
        [w, 3],
        [await ata(w)],
        w,
        TOK,
        SYS,
        event,
        LOCK,
      ],
      [181, 155, 104, 183, 182, 128, 35, 47],
      u(start),
      u(start),
      u(WEEK),
      u(0),
      u(amount),
      u(1),
      [0, 0, 0],
    ),
  ];
}
export async function claimPlan(w, escrow, amount) {
  return [
    await create(w, w),
    ix(
      LOCK,
      [
        [escrow],
        NODE,
        [await ata(escrow)],
        [w, 3],
        [await ata(w)],
        MEMO,
        TOK,
        await pda(LOCK, text("__event_authority")),
        LOCK,
      ],
      [229, 87, 46, 162, 21, 157, 231, 114],
      u(amount),
      [0],
    ),
  ];
}
export async function paymentPlan(
  w,
  temp,
  { rent, max, operator, infra, opFee, infraFee, digest },
) {
  const dest = await ata(w);
  const pay = (to, n) => ix(SYS, [[w, 3], [to]], [2, 0, 0, 0], u(n));
  return [
    await create(w, w),
    ix(
      SYS,
      [
        [w, 3],
        [temp, 3],
      ],
      [0, 0, 0, 0],
      u(rent + max),
      u(165),
      key(TOK),
    ),
    ix(TOK, [[temp], WSOL], [18], key(w)),
    ix(
      CP,
      [
        [w, 3],
        "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL",
        "2fGXL8uhqxJ4tpgtosHZXT4zcQap6j62z3bMDxdkMvy5",
        [POOL],
        [temp],
        [dest],
        [VA],
        [VB],
        TOK,
        TOK,
        WSOL,
        NODE,
        ["GktANikAaiHpoEPixHeWSnipZsKFPFLYWmLcg7jiuSCd"],
      ],
      [55, 217, 98, 86, 163, 74, 180, 173],
      u(max),
      u(BURN),
    ),
    ix(TOK, [[dest], [NODE], [w, 3]], [15], u(BURN), [6]),
    ix(TOK, [[temp], [w], [w, 3]], [9]),
    pay(operator, opFee),
    pay(infra, infraFee),
    ix(MEMO, [[w, 2]], text("N2/v1/" + digest)),
  ];
}
