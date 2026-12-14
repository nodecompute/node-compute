# Contributing

Start with the local build in the README. Use synthetic balances for examples. Run `npm run build` and `npm test` before opening a pull request. Include the reproduction steps and expected result for a bug, or a focused regression test for engine changes.

Keep the C++ commitment format and the independent JavaScript verifier compatible. Changes to the wire format should include a versioning plan and deterministic test vectors. For performance results, report compiler, hardware, worker count, input size and run count.

Edit ui.js and wallet.js directly. The build regenerates browser bundles. Keep local data, keys, credentials and deployment state out of commits.
