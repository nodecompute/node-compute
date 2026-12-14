import { getAddressFromPublicKey } from "@solana/addresses";
import { wire } from "./fly-wire.mjs";
import {
  NODE,
  WEEK,
  tiers,
  lockPlan,
  claimPlan,
  paymentPlan,
  escrowFor,
} from "./fly.mjs";
const solana = (n) => (n / 1e9).toFixed(9) + " SOL";
const date = (n) => new Date(n * 1000).toLocaleString();
const rpcBytes = (a) => btoa(String.fromCharCode(...a));
export function flywheel({ api, connect, download }) {
  const host = document.getElementById("flywheel");
  host.innerHTML = `<section class="lab" id="fwPanel">
 <div class="controls"><h2>Mainnet activity</h2><button id="fwRefresh">Refresh</button><a target="_blank" href="https://solscan.io/token/${NODE}">NODE mint</a></div>
 <div id="fwStats">Reading finalized transactions…</div>
 <p>Latest 12 transactions tagged by Node². Counts reflect verified payments and associated positions in this window only.</p>
 <div id="fwEvents"></div></section>
 <div class="labgrid"><section class="lab"><h2>Stake to compute</h2>
 <p>Lock NODE in a non-cancellable Jupiter Lock escrow for seven days. Sign a message to run batches during the lock with no batch fee. No yield. Claim your tokens here after expiry.</p>
 <label>Capacity per batch<select id="fwTier">${tiers.map(([name, n, cap], i) => `<option value="${i}">${name} · ${cap} rows · ${n.toLocaleString()} NODE</option>`).join("")}</select></label>
 <button id="fwLock" class="primary">Review stake</button>
 <p>Keep your escrow address for recovery. Account rent and network fees apply.</p>
 <label>Escrow address<input id="fwEsc" autocomplete="off"></label>
 <button id="fwLookup">Check lock</button> <button id="fwClaim" hidden>Review claim</button><p id="fwInfo"></p></section>
 <section class="lab"><h2>Compute to burn</h2>
 <p>Generate a Merkle root and individual proofs from your own balances. Enter one key and unsigned integer per row. Keys must be unique. Data is processed on the server. Only the root goes on chain with payment.</p>
 <label>Balance rows<textarea id="fwRows" rows="5" placeholder="alice,100&#10;bob,200"></textarea></label>
 <div class="controls"><button id="fwExample">Example</button><button id="fwPreview">Free root preview</button><button id="fwAccess">Use active stake</button></div>
 <code class="hash" id="fwRoot"></code>
 <p>Pay in SOL at a quote equivalent to 100 NODE. Raydium buys 50 NODE for immediate burn. The remaining SOL goes to operator reserves (30%) and infrastructure (20%). Actual percentages vary with rounding and slippage.</p>
 <button class="primary" id="fwPay" disabled>Review SOL payment</button><p id="fwReady"></p>
 <details><summary>Recover a paid batch</summary><p>Use the original rows in the same order and paste your finalized signature. Recovery never charges your wallet.</p><label>Transaction signature<input id="fwSig"></label><button id="fwRecover">Recover proofs</button><button id="fwForget">Clear failed submission</button></details></section></div>
 <section class="lab" id="fwReview" hidden><h2 id="fwAction"></h2><p id="fwDetails"></p><button id="fwSend">Approve in wallet</button> <button id="fwCancel">Cancel</button></section>
 <section class="lab" id="fwResult" hidden><div id="fwStatus" role="status"></div><div id="fwDownloads"></div></section>`;
  const panel = host.firstElementChild,
    $ = (id) => host.querySelector("#fw" + id),
    call = (mode, p = {}) => api("fly", { mode, ...p });
  const line = (parent, tag, t) => {
    const el = document.createElement(tag);
    el.textContent = t;
    parent.append(el);
    return el;
  };
  const link = (el, s) => {
    const a = line(el, "a", s.slice(0, 9) + "…" + s.slice(-6));
    a.href = "https://solscan.io/tx/" + s;
    a.target = "_blank";
  };
  const focus = (el) =>
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const status = (t) => {
    $("Result").hidden = false;
    $("Status").textContent = t;
    focus($("Result"));
  };
  let busy = false;
  const clear = () => {
    $("Review").hidden = true;
    $("Send").onclick = null;
  };
  const action = (id, fn) => {
    $(id).onclick = async () => {
      if (busy) return;
      busy = true;
      clear();
      $("Downloads").replaceChildren();
      status("Checking…");
      try {
        await fn();
      } catch (e) {
        if (panel.isConnected) status(e.message);
      } finally {
        busy = false;
      }
    };
  };
  const wallet = () => {
    const w = window.sol.account();
    if (!w) {
      connect();
      throw Error("Connect a wallet and retry.");
    }
    return w;
  };
  const rows = () =>
    $("Rows")
      .value.trim()
      .split(/\r?\n/)
      .map((s) => s.trim().split(/[,\s]+/));
  const show = async () => {
    const r = await call("dashboard");
    if (!panel.isConnected) return;
    const pay = r.events.filter((e) => e.digest),
      sum = (k) => pay.reduce((n, e) => n + e[k], 0);
    const locked = r.events
      .filter((e) => e.unlock > Date.now() / 1000 && !e.claimed)
      .reduce((n, e) => n + e.amount / 1e6, 0);
    $("Stats").innerHTML = `<div class="stats">${[
      ["Paid batches", pay.length],
      ["NODE burned", pay.length * 50],
      ["Buybacks", solana(sum("paid"))],
      ["Operator reserve", solana(sum("opFee"))],
      ["Infrastructure", solana(sum("infraFee"))],
      ["Active NODE", locked.toLocaleString()],
    ]
      .map(([k, v]) => `<div>${k}<strong>${v}</strong></div>`)
      .join("")}</div>`;
    $("Events").replaceChildren();
    if (r.skipped)
      line(
        $("Events"),
        "p",
        r.skipped + " records could not be verified. Totals are partial.",
      );
    for (const e of r.events) {
      const p = line(
        $("Events"),
        "p",
        e.digest
          ? "50 NODE burned · " + solana(e.paid) + " · "
          : "Lock · " + e.amount / 1e6 + " NODE · ",
      );
      link(p, e.signature);
    }
    $("Ready").textContent = r.ready
      ? "All transactions require wallet approval."
      : "Paid batches await treasury configuration. Free preview and staking are separate.";
    $("Pay").disabled = !r.ready;
  };
  $("Refresh").onclick = () =>
    show().catch((e) => {
      $("Stats").textContent = e.message;
    });
  $("Refresh").click();
  const stored = (w) => "node2/escrow/" + w;
  const restore = () => {
    const w = window.sol.account();
    if (w && !$("Esc").value)
      $("Esc").value = localStorage.getItem(stored(w)) || "";
  };
  restore();
  const lookup = async () => {
    restore();
    const escrow = $("Esc").value.trim();
    if (!escrow) throw Error("Enter your escrow address.");
    const r = await call("position", { escrow });
    $("Info").textContent =
      (r.amount / 1e6).toLocaleString() +
      " NODE · " +
      (r.claimed ? "Claimed" : "Unlocks " + date(r.unlock)) +
      " · " +
      r.wallet;
    $("Claim").hidden = !!r.claimed || Date.now() / 1000 < r.unlock;
    return r;
  };
  action("Lookup", async () => {
    await lookup();
    status("Escrow checked against finalized Solana state.");
  });
  const exportBatch = (r) => {
    status(
      r.count +
        " proofs generated. Save the root independently for verification.",
    );
    $("Root").textContent = r.root;
    const el = $("Downloads");
    line(el, "button", "Download batch").onclick = () =>
      download(r, "batch-" + r.root);
    const s = line(el, "select", "");
    s.setAttribute("aria-label", "Select receipt");
    r.proofs.forEach((p) => line(s, "option", p.key));
    line(el, "button", "Download one proof").onclick = () =>
      download(r.proofs[s.selectedIndex], "proof");
  };
  const recover = async (input, sig, wait = false) => {
    for (let i = 0; i < (wait ? 16 : 1); i++) {
      const r = await call("redeem", { rows: input, signature: sig });
      if (!r.pending) return exportBatch(r);
      if (wait) await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    status(
      "Awaiting finality. Use Recover proofs with the original rows. Do not pay again.",
    );
  };
  action("Forget", async () => {
    const { root } = await call("preview", { rows: rows() });
    const sig = localStorage.getItem("node2/batch/" + root);
    if (!sig) throw Error("No saved payment for this root.");
    if (
      !confirm(
        "Only clear after confirming failure on Solana. Paying twice cannot be reversed.",
      )
    )
      return status("Saved signature retained.");
    localStorage.removeItem("node2/batch/" + root);
    status("Local payment reminder cleared.");
  });
  action("Recover", () => recover(rows(), $("Sig").value.trim()));
  action("Preview", async () => {
    const r = await call("preview", { rows: rows() });
    $("Root").textContent = r.root;
    status("Root computed for " + r.count + " rows. No payment.");
  });
  action("Access", async () => {
    const w = wallet(),
      r = await lookup(),
      input = rows();
    if (
      r.wallet !== w ||
      r.claimed ||
      r.unlock <= Date.now() / 1000 ||
      !tiers.some(([, n, cap]) => r.amount >= n * 1e6 && input.length <= cap)
    )
      throw Error("This lock does not cover the selected batch.");
    const { root } = await call("preview", { rows: input });
    const signature = await window.sol.signAccess(
      "Node² Compute | mainnet | " + r.escrow + " | " + root,
      w,
    );
    exportBatch(
      await call("access", {
        wallet: w,
        escrow: r.escrow,
        rows: input,
        signature,
      }),
    );
  });
  const fresh = async () => {
    const pair = await crypto.subtle.generateKey("Ed25519", false, [
      "sign",
      "verify",
    ]);
    return [pair, await getAddressFromPublicKey(pair.publicKey)];
  };
  async function review(w, title, details, plan, pair, after) {
    const lifetime = await call("block", { wallet: w });
    const bytes = await wire(w, plan, lifetime, pair);
    const start = Date.now();
    const { debit } = await call("simulate", { bytes: rpcBytes(bytes) });
    if (!panel.isConnected) return;
    $("Action").textContent = title;
    $("Details").textContent =
      details +
      (debit > 0
        ? " Simulated total debit including rent and network fee " +
          solana(debit) +
          "."
        : " Network fees apply.") +
      " Wallet " +
      w;
    $("Review").hidden = false;
    $("Result").hidden = true;
    focus($("Review"));
    action("Send", async () => {
      if (Date.now() - start > 45000)
        throw Error("Review again for a fresh blockhash.");
      const sig = await window.sol.submitPlan(bytes, w);
      if (panel.isConnected) {
        status("Submitted. Save this signature before leaving.");
        link($("Downloads"), sig);
      }
      await after(sig);
    });
  }
  $("Cancel").onclick = clear;
  action("Lock", async () => {
    const w = wallet(),
      [, n, cap] = tiers[Number($("Tier").value)],
      [pair, base] = await fresh(),
      escrow = await escrowFor(base);
    const { start } = await call("clock", { wallet: w });
    await review(
      w,
      "Confirm seven-day lock",
      n.toLocaleString() +
        " NODE for " +
        cap +
        " rows per batch. Non-cancellable until " +
        date(start + WEEK) +
        ". Jupiter Lock escrow " +
        escrow +
        ". Account rent applies.",
      await lockPlan(w, base, start, n * 1e6),
      pair,
      async (sig) => {
        localStorage.setItem(stored(w), escrow);
        localStorage.setItem(stored(w) + "/" + escrow, sig);
        if (!panel.isConnected) return;
        $("Esc").value = escrow;
        status(
          "Submitted. Save escrow " +
            escrow +
            " and check lock after finalization.",
        );
      },
    );
  });
  action("Claim", async () => {
    const w = wallet(),
      r = await lookup();
    if (w !== r.wallet || r.claimed || r.unlock > Date.now() / 1000)
      throw Error("This lock is not claimable by this wallet.");
    await review(
      w,
      "Withdraw unlocked NODE",
      r.amount / 1e6 +
        " NODE from " +
        r.escrow +
        " to your associated account.",
      await claimPlan(w, r.escrow, r.amount),
      null,
      async () => {},
    );
  });
  action("Pay", async () => {
    const w = wallet(),
      input = rows(),
      q = await call("quote", { wallet: w, rows: input }),
      [pair, temp] = await fresh();
    const previous = localStorage.getItem("node2/batch/" + q.digest);
    if (previous) {
      $("Sig").value = previous;
      $("Sig").closest("details").open = true;
      throw Error(
        "A submission is already saved for this root. Recover proofs first. If Solana confirms failure, clear the saved signature below.",
      );
    }
    const build = (cost) =>
      paymentPlan(w, temp, {
        ...q,
        max: Math.ceil(cost * 1.01),
        opFee: Math.round(cost * 0.6),
        infraFee: cost - Math.round(cost * 0.6),
      });
    const block = await call("block", { wallet: w });
    const { cost } = await call("simulate", {
      bytes: rpcBytes(
        await wire(w, await build(Math.ceil(q.estimate * 1.1)), block),
      ),
    });
    if (!cost || cost > 1e6) throw Error("No safe quote available.");
    $("Root").textContent = q.digest;
    const op = Math.round(cost * 0.6);
    await review(
      w,
      "Review " + input.length + " rows",
      solana(2 * cost) +
        " estimated. Maximum " +
        solana(cost + Math.ceil(cost * 1.01)) +
        " before fees and rent. Buy and burn 50 NODE via Raydium (1% slippage). Operator reserve " +
        solana(op) +
        " to " +
        q.operator +
        ". Infrastructure " +
        solana(cost - op) +
        " to " +
        q.infra +
        ". Temporary wrapped SOL rent returned. NODE account rent of " +
        solana(q.rent) +
        " if needed. Save your original rows.",
      await build(cost),
      pair,
      async (sig) => {
        localStorage.setItem("node2/batch/" + q.digest, sig);
        if (!panel.isConnected) return;
        $("Sig").value = sig;
        await recover(input, sig, true);
      },
    );
  });
  for (const id of ["Rows", "Tier", "Esc"])
    $(id).oninput = () => {
      clear();
      $("Root").textContent = "";
      $("Claim").hidden = true;
    };
  $("Example").onclick = () => {
    if (busy) return;
    clear();
    $("Rows").value = "alice,100\nbob,200\ncarol,300";
    $("Rows").oninput();
  };
}
