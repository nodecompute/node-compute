# Node² Compute

[Open the explorer](https://nodecompute.online/#explorer) · [Run a batch](https://nodecompute.online/#planner) · [Verify a proof](https://nodecompute.online/#audit) · [MIT license](LICENSE)

Node² Compute is a workspace for exploring parallel updates to Solana account balances. Capture a set of public balances, simulate transfers, and check the resulting Merkle root with an independent serial replay.

![Binary tree in the local state explorer, showing a benchmark snapshot and a selected branch](docs/explorer.png)

## Try it locally

Use Node.js 24, npm, and a 64-bit C++ compiler. On macOS install Xcode Command Line Tools. On Linux install g++ and OpenSSL 3 (on Ubuntu, `sudo apt install build-essential libssl-dev`). Install curl and tar. The first build downloads pinned PAM, CPAM and Parlay archives from GitHub. [The bootstrap script](scripts/headers.mjs) checks each SHA-256 digest before extracting headers. Subsequent builds reuse verified archives in .native/. Delete this directory to refresh the cache.

```sh
git clone https://github.com/nodecompute/node-compute.git
cd node-compute
npm ci
npm run build
npm test
npm start
```

Open [localhost](http://127.0.0.1:8916/#explorer). A new local workspace starts with a synthetic benchmark. No wallet or RPC key is needed for this example.

1. Select the root, choose **Inspect first leaf**, and verify its Merkle proof.
2. Download the JSON. Open the proof verifier and check the file against the saved snapshot root.
3. Change the decimal balance in a copy of the file. Keep the original root. Verification should fail.

For a 64-leaf tree, a single account proof includes six sibling hashes. It proves membership relative to the supplied root. The source of that root still matters.

## Architecture

The [receipt checker](receipt.mjs) accepts the exact Node² single-instruction format. A wallet that inserts extra instructions can produce a valid Solana transaction outside this format. Inspect the signature before retrying. The [receipt tests](test/receipt.test.mjs) use synthetic RPC responses. The [engine tests](test/engine.test.mjs) execute the compiled binary and independently reconstruct every proof path in a 64-account fixture.

| Component | Responsibility |
| --- | --- |
| [Native engine](engine.cpp) | Schedule disjoint writes, update two persistent maps, and hash the ordered state |
| [Local server](server.mjs) | Read RPC data, launch the engine and save compressed archives under data/ |
| [Hosted API](api/index.mjs) | Store session-scoped snapshots in a private Vercel Blob store |
| [Workspace](ui.js) | Inspect trees, compare snapshots, plan batches and verify proof paths |
| [Independent verifier](public/verifier.mjs) | Replay transfers in order and sign a result locally |
| [Wallet adapter](wallet.js) and [memo encoder](memo.mjs) | Request wallet approval to publish a commitment |

## Configuration and deployment

Set `PORT` to change the local port. Optionally set `SOLANA_RPC` on the server. Public RPC fallback endpoints can receive account queries. Keep RPC credentials out of browser bundles and source control.

For Vercel, import the repository root, select Node 24 and connect a **private** Blob store. Vercel supplies `BLOB_READ_WRITE_TOKEN`. The build compiles the native engine and browser bundles. The hosted workspace uses a secure session cookie. Clearing it can disconnect you from saved data. Configure rate limits and a retention policy before accepting untrusted traffic.

## Explorer

Capture a finalized Solana account set or bring your own public addresses. A snapshot contains native lamport balances for the exact set, ordered by public key string. It excludes token accounts' SPL balances, program data and every other part of blockchain state. The default account selection uses upcoming leader identities. Solana RPC is trusted for the reads. Recapture reuses those same addresses.

Use **Run batch** for generated disjoint transfers or **Use custom transfers** to fork the selected state. Each line specifies source rank, destination rank and positive integer amount. An input like the following runs the first two transfers concurrently when workers are available, followed by the dependent third transfer.

    0,1,5
    2,3,8
    1,2,3

Local forks never submit transfers. Dependencies preserve the order of operations on each account. The entire batch fails on insufficient funds. The C++ engine updates a persistent PAM map and a separate differential CPAM map indexed by numeric rank, checking every resulting balance and each prior version. ParlayLib schedules disjoint writes, value comparisons and hash reductions. A local gzip archive stores the resulting ordered keys and balances plus custom transfer inputs. Opening an older snapshot rebuilds both maps and checks the hash root. The history panel lists the latest 100 runs.

## Commitments

The displayed tree is a canonical binary Merkle tree independent of physical map layout. Each leaf is SHA-256 of the UTF-8 string BIFOLD/1|key|value with decimal integer values. Parent hashes cover one byte 0x01 followed by the ordered raw 32-byte left and right hashes. A branch proof checks inclusion of a subtree digest. A leaf proof also binds a key and value.

Wallet approval publishes a single SPL Memo containing BIFOLD/1, kind, slot (or dash), entry count and hex root separated by spaces. A finalized transaction with a matching memo proves publication only. Anyone can copy a memo. Check the payer identity separately. The system makes no claim of validator consensus over local computation. No custom on-chain program is deployed.

## Measurements

The Benchmarks view reports per-run write time in milliseconds on identical writes, with PAM first and CPAM second. Index estimates exclude allocator overhead, external key strings, hash arrays and archives. Check + hash includes cross-checking entries and constructing the Merkle tree. Worker bars count scheduled transfers, not CPU utilization. Replay shows the dependency order rather than a recorded thread trace.

## Upstream revisions

- https://github.com/cmuparlay/PAM/tree/3574543ad84c34acb22edbeecb9d11a97a5eb87d
- https://github.com/ParAlg/CPAM/tree/049ad573ef5844a7f4e59c92111749df1da7b6ba
- https://github.com/cmuparlay/parlaylib/tree/51017699dcc421f80479cdb238d3092233ad0d26

The engine uses CommonCrypto on macOS and OpenSSL 3 on Linux. Font notices are in public/. Keep data/ private unless you intend to share all captured addresses.

## Protocol labs
Profiler imports finalized mainnet signatures and schedules declared read/write sets in input order. The step ratio assumes equal costs and unlimited workers. It does not predict latency.

Planner creates local forks. Rollup lab serially replays a fork against its parent. NODE2/1 commits to SHA-256 of the compact JSON array ["NODE2/1",parentRoot,orderedTransfers,resultRoot]. The Solana memo is a publication receipt only. There is no bridge, custody, validity proof or on-chain settlement.

Export the batch and verifier.mjs from Verifiers. On another machine with Node 22+, inspect the verifier and run:

    node verifier.mjs node2-compute-batch.json worker.pem > vote.json

Keep the Ed25519 PEM private. Compare the worker public key over a separate trusted channel. Import vote.json on the original host. Votes are local, unauthenticated as to operator identity, and never authorize spending. No incentives or stake are implemented.

## Development

See [contributing](CONTRIBUTING.md) for the test workflow and [security](SECURITY.md) for private reporting. Original code is MIT licensed. The native dependencies retain their upstream licenses and the font notices ship in [public](public/).

## [Holder lab](https://nodecompute.online/#holders)

Plan a batch of up to one million tasks across 1–64 selected wallets using Node² mint `CdVAzq6Q5Uuj1dkCnF8Zawpyyn6hAspSqhQ9zuQ2node`. The server reads standard associated token accounts at one finalized slot. Other token accounts are excluded. Addresses go to the server and RPC provider. A missing account counts as zero.

The planner uses integer division and assigns leftover tasks by largest fractional remainder, breaking ties by sorted wallet address. With a zero total, all tasks remain unassigned. The JSON plan uses zero-based starts and counts. It does not schedule hardware, transfer assets or grant access.

The proof binds mint, slot, wallet and raw balance to the selected set's root. The tree pads to a power of two with SHA-256 of `NODE2/PAD`. Verify against an independently trusted root. A proof alone cannot certify RPC accuracy, control of a wallet, or execution of a task.

## Compute flywheel

[Mainnet dashboard](https://nodecompute.online/#flywheel) reads the latest 12 finalized transactions referencing the app's public marker. A reference alone is insufficient. The server validates the payment instructions or reads the Jupiter Lock escrow and vault before including a record. These are recent activity metrics, not lifetime revenue, total supply burned, or an audit of all positions.

Enter up to 4,096 unique key,balance rows in order. Previewing the root is free. Use unsigned decimal integers (u64) and keys of 1–44 letters, digits, underscores or hyphens. The server sees these inputs. Keep the original rows in order for recovery. Only the root is in the payment memo. Generated proofs show membership in this input, not independent confirmation of an on-chain balance.

- Compute-to-Burn quotes a 100 NODE equivalent in SOL. A single transaction buys exactly 50 NODE via the Raydium CPMM pool with a 1% input cap, burns 50 using SPL BurnChecked and pays the two reserves in SOL. The 50/30/20 allocation is approximate due to price changes and rounding. Rent and network fees are additional. Use NODE_OPERATOR and NODE_INFRA for funded public Solana recipient addresses. NODE_INFRA defaults to NODE_OPERATOR. Without NODE_OPERATOR checkout is unavailable. Operator reserves are not automatic operator payouts. Keep recipients stable because historical checks use these addresses.
- Stake-to-Compute uses Jupiter Lock on Solana mainnet. A non-cancellable self-vesting position unlocks in a single installment after seven days. Save the escrow address to claim after maturity. Claim transfers unlocked tokens, not escrow rent. There is no yield. Builder (100,000 NODE), Operator (1,000,000) and Infrastructure (10,000,000) grant 1,024, 2,048 and 4,096 rows respectively per batch. The server verifies the escrow and wallet signature over the batch root. Wallets must support Ed25519 message signing for this path.
- For a submitted payment use Recover proofs with the original rows and signature. Wait for finalization before retrying. Transactions are irreversible. Mainnet simulations do not guarantee settlement.

### Parallel Merkle aggregation

Open [Multiproofs](http://127.0.0.1:8916/#multi) after building and starting the workspace. Select a saved snapshot and generate up to 8,192 leaf paths with 1, 2, 4 or 8 browser workers. Workers each build a disjoint subtree. The browser combines their roots, checks the snapshot commitment and extends each local path through the top of the tree. Generation reads the entire snapshot. Checking an exported multiproof only needs the file and a separately trusted root.

To reproduce an import, use Combine leaf receipts with original.json, leaf-65.json and leaf-66.json from examples/batch-audit. Paste the trusted root from that directory's README. Three paths with 18 sibling hashes reduce to five witnesses. Adding the modified receipt must fail.

The node2-multi-v1 JSON object contains root, n (power-of-two tree width), leaves and siblings. Leaves are strictly ascending arrays of heap index, key and decimal balance string. At each level visit active indices in ascending order, pair active siblings and consume the next witness only for a missing sibling. Keep parents in ascending order and repeat until index 1. Verification requires exact witness consumption and a matching trusted root. This proves membership only. Sharing the file reveals selected keys and balances.

Bandwidth compares UTF-8 byte lengths of minified receipt-array and proof JSON before transport compression. Verification timings are independent single runs in the same worker and exclude file handling, generation and aggregation. Parent hash counts omit leaf hashing. Position, batch size and device affect results.
