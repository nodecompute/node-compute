import {
  createTransactionMessage, setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash, appendTransactionMessageInstruction,
} from "@solana/transaction-messages";
import { AccountRole } from "@solana/instructions";
import { compileTransaction, getTransactionEncoder } from "@solana/transactions";

export function unsignedMemo(payer, { blockhash, lastValidBlockHeight, memo }) {
  const base = setTransactionMessageFeePayer(payer, createTransactionMessage({ version: "legacy" }));
  const timed = setTransactionMessageLifetimeUsingBlockhash(
    { blockhash, lastValidBlockHeight: BigInt(lastValidBlockHeight) }, base
  );
  const message = appendTransactionMessageInstruction({
    programAddress: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    accounts: [{ address: payer, role: AccountRole.READONLY_SIGNER }],
    data: new TextEncoder().encode(memo),
  }, timed);
  return getTransactionEncoder().encode(compileTransaction(message));
}
