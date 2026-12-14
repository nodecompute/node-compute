# Security

Report a vulnerability using [private reporting](https://github.com/nodecompute/node2-compute/security/advisories/new). Include the commit, a minimal synthetic reproduction and the impact. Never send recovery phrases, signer files, RPC credentials or session cookies.

Review the wallet transaction before approving publication. The expected transaction has one SPL Memo instruction. Publication costs a network fee and makes the memo public. Local simulations do not require signatures. Verify roots and worker identities through an independent channel.

Keep the local server bound to loopback. Treat exported addresses and balances as sensitive. The verifier creates a private signing key if the supplied key file is absent. Keep that file outside the checkout.
