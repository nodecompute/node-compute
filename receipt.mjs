import bs58 from "bs58";

export const memoProgram = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

// The caller requests finalized RPC data. Match only our one-instruction
// publication format, with the fee payer explicitly signing the memo.
export function checkReceipt(tx, expectedMemo, signature) {
  if (tx === null) return { pending: true };
  if (tx?.meta?.err !== null) throw Error("Failed transaction");
  const { message, signatures } = tx.transaction;
  if (signatures[0] !== signature) throw Error("Signature mismatch");
  const [payer] = message.accountKeys;
  const [ix] = message.instructions;
  const match = message.instructions.length === 1 &&
    message.header.numRequiredSignatures === 1 &&
    message.accountKeys[ix.programIdIndex] === memoProgram &&
    ix.accounts.length === 1 && ix.accounts[0] === 0 &&
    Buffer.from(bs58.decode(ix.data)).equals(Buffer.from(expectedMemo));
  return { match, slot: tx.slot, payer };
}
