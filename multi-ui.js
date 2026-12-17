import { generate } from "./multiproof.mjs";
const fmt = (n) => n.toLocaleString("en-US"),
  ms = (n) => n.toFixed(2) + " ms";
function worker(data) {
  return new Promise((ok, fail) => {
    const w = new Worker("/multi-worker.js");
    w.onmessage = ({ data }) => {
      w.terminate();
      data.error ? fail(Error(data.error)) : ok(data.value);
    };
    w.onerror = () => {
      w.terminate();
      fail(Error("Proof worker failed. Reload and try again."));
    };
    w.postMessage(data);
  });
}
export function multiproofLab({ container, history, api, pick, download }) {
  container.innerHTML = `<div class="labgrid"><section class="lab"><h2>Proof source</h2>
 <fieldset><label>Mode<select id=mpMode><option value=generate>Generate from snapshot</option><option value=import>Combine leaf receipts</option><option value=verify>Verify multiproof</option></select></label>
 ${pick("mpSnapshot", "Saved root")}
 <label>Trusted SHA-256 root<textarea id=mpRoot rows=3 spellcheck=false></textarea></label>
 <div id=mpSetup><label>Leaf selection<select id=mpPattern><option value=spread>Evenly spaced</option><option value=range>Consecutive from rank 0</option><option value=custom>Custom ranks</option></select></label>
 <label id=mpNumber>Leaves<input id=mpCount type=number min=1 max=8192></label>
 <label hidden id=mpRanksLabel>Zero-based ranks<textarea id=mpRanks placeholder="0, 1, 7, 19"></textarea></label>
 <label>Parallel workers<select id=mpWorkers><option>4</option><option>8</option><option>2</option><option>1</option></select></label></div>
 <label id=mpImport hidden>JSON input<input type=file accept=".json" multiple id=mpFiles></label>
 <button class=primary id=mpGo>Generate & verify</button></fieldset>
 <p id=mpHint></p></section>
 <section class=lab><h2>Verification report</h2><div id=mpStatus role=status></div><div id=mpReport></div></section></div>`;
  const el = (id) => container.querySelector("#mp" + id),
    mode = el("Mode"),
    root = el("Root"),
    status = el("Status"),
    report = el("Report"),
    set = container.querySelector("fieldset");
  const selected = () => history.find((m) => m.id === el("Snapshot").value);
  function reset() {
    report.replaceChildren();
    status.textContent = "Ready to verify against the selected root.";
  }
  function setup() {
    reset();
    const m = selected(),
      gen = mode.value === "generate",
      verify = mode.value === "verify";
    root.value = m.root;
    root.readOnly = gen;
    el("Setup").hidden = !gen;
    el("Import").hidden = gen;
    el("Files").multiple = !verify;
    el("Files").value = "";
    el("Count").value = Math.min(m.n, 2048);
    el("Count").max = Math.min(m.n, 8192);
    el("Go").textContent = gen
      ? "Generate & verify"
      : verify
        ? "Verify multiproof"
        : "Combine & verify";
    el("Hint").textContent = gen
      ? "Up to 8,192 leaves. Your browser rebuilds the tree using the saved keys and balances."
      : "Choose a trusted root independently. " +
        (verify
          ? "Select one exported multiproof."
          : "Select leaf receipt files or a JSON array of receipts.") +
        " Files stay in this browser.";
  }
  mode.onchange = el("Snapshot").onchange = setup;
  el("Pattern").onchange = () => {
    const custom = el("Pattern").value === "custom";
    el("RanksLabel").hidden = !custom;
    el("Number").hidden = custom;
  };
  set.oninput = reset;
  setup();
  function display(proof, stats, extra) {
    status.textContent =
      "Verified · " +
      fmt(stats.leaves) +
      " leaves · " +
      fmt(proof.n) +
      " tree positions";
    const count = stats.leaves,
      base = count * Math.log2(proof.n);
    const row = (title, a, b, unit = fmt) =>
      `<tr><td>${title}</td><td>${unit(a)}</td><td>${unit(b)}</td></tr>`;
    const bar = (label, a, b) =>
      `<div class=mpBar><span>${label}</span><b>${((1 - b / a) * 100).toFixed(1)}% saved</b></div><div class=mpTrack><div style="width:${Math.max(0, 100 - (100 * b) / a)}%"></div></div>`;
    report.innerHTML =
      (extra
        ? bar("JSON bandwidth", extra.singleBytes, extra.multiBytes)
        : "") +
      bar("Parent hash operations", base, stats.parents) +
      "<div class=table><table><thead><tr><th>Measure</th><th>Separate</th><th>Combined</th></tr></thead><tbody>" +
      row("Sibling hashes", base, proof.siblings.length) +
      row("Parent hashes", base, stats.parents) +
      (extra
        ? row("JSON bytes", extra.singleBytes, extra.multiBytes) +
          row("Verification", extra.singleMs, extra.verifyMs, ms)
        : "") +
      "</tbody></table></div><p id=mpDetails></p><code class=hash></code><div class=controls><button id=mpSave>Export multiproof</button></div><p>Membership only. Verification includes leaf hashing. Parent counts exclude the identical leaf work. Times are single runs on this device.</p>";
    report.querySelector("code").textContent = proof.root;
    el("Details").textContent = extra
      ? extra.info +
        "Aggregation " +
        ms(extra.buildMs) +
        " · " +
        (extra.singleMs >= extra.verifyMs
          ? ms(extra.singleMs - extra.verifyMs) + " faster"
          : ms(extra.verifyMs - extra.singleMs) + " slower") +
        " to verify. Sizes compare compact JSON, including leaf data."
      : "Reconstructed the trusted root from the uploaded proof.";
    el("Save").onclick = () =>
      download(proof, "multiproof-" + proof.root.slice(0, 12));
  }
  el("Go").onclick = async () => {
    reset();
    set.disabled = true;
    try {
      const expected = root.value.trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expected))
        throw Error("Enter a trusted SHA-256 root.");
      let items,
        info = "";
      if (mode.value === "generate") {
        const m = selected(),
          pattern = el("Pattern").value,
          k = el("Count").valueAsNumber;
        if (
          pattern !== "custom" &&
          (!Number.isInteger(k) || k < 1 || k > Math.min(m.n, 8192))
        )
          throw Error("Choose a valid number of leaves.");
        const ranks =
          pattern === "custom"
            ? el("Ranks")
                .value.trim()
                .split(/[\s,]+/)
                .map((x) => (/^\d+$/.test(x) ? Number(x) : NaN))
            : Array.from({ length: k }, (_, i) =>
                pattern === "spread" ? Math.floor((i * m.n) / k) : i,
              );
        status.textContent = "Loading snapshot…";
        const state = await api("export", { id: m.id }),
          workers = Math.min(+el("Workers").value, m.n);
        status.textContent =
          "Building " + fmt(m.n) + " leaves across " + workers + " workers…";
        const t = performance.now();
        items = await generate(state, ranks, workers, (args) =>
          worker({ type: "paths", args }),
        );
        info =
          workers +
          " workers · Proof generation " +
          ms(performance.now() - t) +
          " · ";
      } else {
        const files = Array.from(el("Files").files);
        if (
          !files.length ||
          files.length > 8192 ||
          files.reduce((s, f) => s + f.size, 0) > 32 * 1024 * 1024
        )
          throw Error("Choose up to 8,192 files totaling at most 32 MiB.");
        status.textContent = "Reading proofs locally…";
        if (mode.value === "verify") {
          const proof = JSON.parse(await files[0].text());
          return display(
            proof,
            await worker({ type: "verify", proof, root: expected }),
          );
        }
        items = [];
        for (const file of files) {
          const data = JSON.parse(await file.text());
          for (const p of Array.isArray(data) ? data : [data]) {
            if (items.length >= 8192) throw Error("Too many receipts.");
            items.push(p);
          }
        }
      }
      status.textContent =
        "Checking " +
        fmt(items.length) +
        " paths and reconstructing the shared root…";
      const result = await worker({ type: "compare", items, root: expected });
      display(result.proof, result.stats, { ...result, info });
      report
        .querySelector(".controls")
        .insertAdjacentHTML(
          "beforeend",
          "<button id=mpOriginal>Export receipts</button>",
        );
      el("Original").onclick = () => download(items, "receipts");
    } catch (e) {
      status.textContent = e.message;
      report.replaceChildren();
    } finally {
      set.disabled = false;
    }
  };
}
