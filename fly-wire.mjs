import {
  createTransactionMessage,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  appendTransactionMessageInstructions,
} from "@solana/transaction-messages";
import {
  compileTransaction,
  getTransactionEncoder,
  partiallySignTransaction,
} from "@solana/transactions";
export async function wire(w, plan, lifetime, pair) {
  const message = setTransactionMessageLifetimeUsingBlockhash(
    {
      ...lifetime,
      lastValidBlockHeight: BigInt(lifetime.lastValidBlockHeight),
    },
    setTransactionMessageFeePayer(
      w,
      createTransactionMessage({ version: "legacy" }),
    ),
  );
  const tx = compileTransaction(
    appendTransactionMessageInstructions(plan, message),
  );
  return getTransactionEncoder().encode(
    pair ? await partiallySignTransaction([pair], tx) : tx,
  );
}
