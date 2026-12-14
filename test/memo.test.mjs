import test from "node:test";
import assert from "node:assert/strict";
import { unsignedMemo } from "../memo.mjs";

// Reference bytes serialized with @solana/web3.js 1.99.0, using synthetic inputs.
test("memo wire format matches the original single-instruction transaction", () => {
  const bytes = unsignedMemo("LbUiWL3xVV8hTFYBVdbTNrpDo41NKS6o3LHHuDzjfcY", {
    blockhash: "QWmroo4YnnMqYW3cnxWkFdaTxGD3P7vMSzwMHGbUzwF",
    lastValidBlockHeight: 100,
    memo: "NODE2/1 " + "af".repeat(32)
  });
  assert.equal(Buffer.from(bytes).toString("base64"), "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAECBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFSlNamSkhBk0k6HFg2jh8fDW13bySu4HkH6hAQQVEjQYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGAQEBAEhOT0RFMi8xIGFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWZhZmFmYWY=");
});
