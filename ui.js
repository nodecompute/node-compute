import {multiproofLab} from "./multi-ui.js";
import {flywheel} from './fly-ui.js';
import {
  select,
  hierarchy,
  tree,
  zoom,
  zoomIdentity,
  line,
  curveBasis,
} from "d3";
import {
  createElement,
  Combine,
  Network,
  Layers,
  ChartNoAxesCombined,
  Box,
  BookOpen,
  Camera,
  Play,
  RotateCcw,
  Minus,
  Plus,
  Maximize,
  ArrowUp,
  House,
  Scan,
  Search,
  ShieldCheck,
  Download,
  Database,
  Timer,
  Minimize2,
  Blocks,
  GitFork,
  ChevronRight,
  Hash,
  Clock3,
  SquareStack,
} from "lucide";
const icons = {
  multi: Combine,
  tree: Network,
  layers: Layers,
  chart: ChartNoAxesCombined,
  box: Box,
  book: BookOpen,
  camera: Camera,
  play: Play,
  replay: RotateCcw,
  minus: Minus,
  plus: Plus,
  fit: Maximize,
  up: ArrowUp,
  home: House,
  inspect: Scan,
  search: Search,
  shield: ShieldCheck,
  download: Download,
  db: Database,
  timer: Timer,
  shrink: Minimize2,
  blocks: Blocks,
  fork: GitFork,
  right: ChevronRight,
  hash: Hash,
  clock: Clock3,
  stack: SquareStack,
};
function icon(name) {
  return createElement(icons[name], {
    width: 17,
    height: 17,
    "stroke-width": 1.7,
  }).outerHTML;
}
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
function terrain(hash, sidebar = false) {
  const path = line().curve(curveBasis);
  let html = "";
  for (let j = 0; j < 38; j++) {
    const points = Array.from({ length: 88 }, (_, i) => {
      const x = i * 8 - 20,
        k = parseInt(hash[(i + j) % hash.length], 16);
      return [
        x,
        152 +
          j * 3.1 -
          93 * Math.exp(-(((x - 330 - j * 3) / 80) ** 2)) -
          49 * Math.exp(-(((x - 165 + j * 2) / 70) ** 2)) +
          16 * Math.sin(x * 0.033 + j * 0.107) +
          k * 0.45,
      ];
    });
    html +=
      '<path d="' +
      path(points) +
      '" stroke="' +
      (sidebar ? "#838481" : j % 8 === 0 ? "#555555" : "#659aff") +
      '" opacity="' +
      (0.95 - j * 0.015) +
      '" stroke-width="1.15" fill="none"/>';
  }
  return '<svg viewBox="0 0 630 275" aria-hidden="true">' + html + "</svg>";
}
const $ = (id) => document.getElementById(id),
  dlg = document.querySelector("dialog"),
  fmt = (n) => Number(n).toLocaleString("en-US"),
  short = (s) => s.slice(0, 6) + "…" + s.slice(-5),
  ms = (x) => x.toFixed(3),
  num = (n) => String(n).padStart(3, "0"),
  main = (m) => m.kind === "mainnet",
  time = (m) => new Date(m.time).toLocaleString();
let S,
  focus,
  selected,
  loading = false,
  version = 0;
async function api(action, p = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...p }),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error);
  return v;
}
function say(t) {
  $("message").textContent = t;
}
function modal(t, content) {
  $("modalTitle").textContent = t;
  $("form").innerHTML = content + "<div class=warn id=error hidden></div>";
  dlg.showModal();
}
$("close").onclick = () => dlg.close();
function guarded(id, fn) {
  $(id).onclick = async (e) => {
    const el = e.currentTarget;
    el.disabled = true;
    try {
      await fn();
    } catch (err) {
      if (dlg.open) {
        $("error").hidden = false;
        $("error").textContent = err.message;
      } else say(err.message);
    } finally {
      el.disabled = false;
    }
  };
}
function route() {
  let name = location.hash.slice(1);
  document.body.classList.toggle(
    "front",
    ![
      "explorer",
      "bench",
      "history",
      "compare",
      "planner",
      "holders", "multi", "audit", "flywheel",
      "trace",
      "scaleLab",
      "profile",
      "network",
      "rollup",
    ].includes(name),
  );
  showPreview();
  if (S) {
    const m = S.history.find((v) => v.kind === "bench");
    $("figures").innerHTML = m
      ? '<a href="#bench">Local benchmark<small>Batch #' +
        num(m.seq) +
        "</small></a>" +
        [
          [fmt(m.count), "Transfers"],
          [m.threads, "Workers"],
          [saved(m), "Index savings"],
          [ms(m.check) + " ms", "Check + hash"],
        ]
          .map(([v, k]) => "<div>" + v + "<small>" + k + "</small></div>")
          .join("")
      : '<a href="#explorer">Run your first batch →</a>';
  }
  if (
    ![
      "history",
      "bench",
      "compare",
      "planner",
      "holders", "multi", "audit", "flywheel",
      "trace",
      "scaleLab",
      "profile",
      "network",
      "rollup",
    ].includes(name)
  )
    name = "explorer";
  for (const el of document.querySelectorAll("nav a"))
    el.classList.toggle("on", el.hash === "#" + name);
  const tab = document.querySelector("nav a.on");
  if (tab && innerWidth <= 1140 && !document.body.classList.contains("front")) {
    const nav = tab.parentElement;
    nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }
  for (const id of [
    "explorer",
    "history",
    "bench",
    "compare",
    "planner",
    "holders", "multi", "audit", "flywheel",
    "trace",
    "scaleLab",
    "profile",
    "network",
    "rollup",
  ])
    $(id).hidden = id !== name || !S;
  $("title").textContent = {
    compare: "State comparison",
    planner: "Execution planner",
    flywheel:"Compute flywheel", holders: "Holder lab", audit: "Proof verifier", multi:"Parallel Merkle aggregation",
    trace: "Key history",
    profile: "Transaction profiler",
    network: "Verifier network",
    rollup: "Rollup lab",
    scaleLab: "Scaling lab",
    history: "Snapshots",
    bench: "Benchmarks",
    explorer: "State explorer",
  }[name];
  $("path").textContent = $("title").textContent;
  $("subtitle").textContent = {
    profile: "Model account conflicts in finalized Solana transactions.",
    network: "Exchange signed replay results with independent operators.",
    rollup: "Reconstruct local batches and inspect state transitions.",
    trace: "Trace a key across the latest 100 local snapshots.",
    scaleLab: "Run the same transfers with 1, 2, 4 and 8 workers.",
    compare: "Compare saved balances by key, even when their ranks change.",
    planner:
      "See which transfers can run together before creating a local fork.",
    flywheel:"Solana mainnet · Merkle batches, NODE burns and seven-day compute locks.", holders: "Plan compute tasks by token balance and verify individual balances.",
    multi:"Combine leaf proofs, verify one root and compare the cost of both paths.",
    audit:
      "Check an exported Merkle proof against an independently selected root.",
    history: "Reconstruct an earlier state or inspect its root hash.",
    bench: "Compare parallel index performance across local runs.",
    explorer: "Trace a state transition from individual keys to the root.",
  }[name];
  for (const k of [
    "history",
    "bench",
    "compare",
    "planner",
    "holders", "multi", "audit", "flywheel",
    "trace",
    "scaleLab",
    "profile",
    "network",
    "rollup",
  ])
    if (k !== name) $(k).replaceChildren();
  if (!S) return;
  $("total").textContent = S.history.length;
  $("art").innerHTML = terrain(S.meta.root, true);
  $("help").onclick = () => $("about").click();

  if (name === "profile") profiler();
  if (["network", "rollup"].includes(name)) batchLab(name);
  if (name === "trace") traceKey();
  if (name === "scaleLab") scalingLab();
  if (name === "compare") compareStates();
  if (name === "holders") holderLab();
  if (name === "planner") planner();
  if(name==="flywheel")flywheel({api,connect,download});
  if (name === "audit") audit();
  if (name === "multi") multiproofLab({container:$("multi"),history:S.history,api,pick,download});
  if (name === "history") table("history", S.history);
  if (name === "bench")
    table(
      "bench",
      S.history.filter((m) => m.count),
    );
}
const source = (m) =>
  main(m) ? "Mainnet" : m.example ? "Example fork" : m.kind === "fork" ? "Local fork" : "Benchmark";
function table(id, rows) {
  const b = id === "bench",
    m = rows[0],
    el = $(id);
  if (!m) {
    el.innerHTML =
      "<section class=empty>Run your first batch to compare PAM and CPAM.</section>";
    return;
  }
  const top = b
    ? "<section class=chart><div><div class=label>Latest batch / " +
      num(m.seq) +
      "</div><strong>" +
      fmt(m.count) +
      " transfers</strong><p>" +
      m.threads +
      " workers · " +
      S.cpu +
      "</p></div><div class=bars>" +
      ["pam", "cpam"]
        .map(
          (k) =>
            "<div class=kv>" +
            k.toUpperCase() +
            "<b>" +
            ms(m[k]) +
            ' ms</b></div><div class=track><div style="width:' +
            (100 * m[k]) / Math.max(m.pam, m.cpam) +
            '%"></div></div>',
        )
        .join("") +
      "</div></section><p class=notes>Same writes, PAM first. Index timings exclude hashing, startup and storage. Savings compare index bytes only.</p>"
    : "<section class=banner>" +
      terrain(m.root) +
      "<div class=label>Latest snapshot</div><strong>#" +
      num(m.seq) +
      " <span>/</span> " +
      source(m) +
      "</strong><p>" +
      fmt(m.n) +
      " keys &nbsp; · &nbsp; " +
      time(m) +
      '</p><button data-id="' +
      m.id +
      '">Explore tree ' +
      "</button></section>";
  el.innerHTML =
    top +
    "<section class=records><div class=bar><h2>" +
    (b ? "Run history" : "Saved states") +
    "</h2><small id=hits></small><label class=filter>" +
    icon("search") +
    '<input id=filter aria-label="Filter rows" placeholder="Search ID, hash or source"></label></div><div class=table><table><thead><tr>' +
    (b
      ? [
          "Run",
          "Workers",
          "Transfers",
          "PAM",
          "CPAM",
          "Check + hash",
          "Savings",
          "",
        ]
      : [
          "Snapshot",
          "Source",
          "Captured",
          "Entries",
          "Archive",
          "Root hash",
          "",
        ]
    )
      .map((s) => "<th>" + s + "</th>")
      .join("") +
    "</tr></thead><tbody></tbody></table></div></section>";
  const fill = () => {
    const matches = rows.filter((v) =>
      ("#" + num(v.seq) + " " + source(v) + " " + v.root + " " + v.slot)
        .toLowerCase()
        .includes($("filter").value.trim().toLowerCase()),
    );
    $("hits").textContent = matches.length;
    el.querySelector("tbody").innerHTML =
      matches
        .map(
          (v) =>
            "<tr>" +
            (b
              ? [
                  "#" + num(v.seq),
                  v.threads,
                  fmt(v.count),
                  ms(v.pam) + " ms",
                  ms(v.cpam) + " ms",
                  ms(v.check) + " ms",
                  saved(v),
                ]
              : [
                  "<strong>" + icon("stack") + " #" + num(v.seq) + "</strong>",
                  "<small>" + source(v) + "</small>",
                  time(v),
                  fmt(v.n),
                  fmt(v.bytes) + " B",
                  short(v.root),
                ]
            )
              .map((t) => "<td>" + t + "</td>")
              .join("") +
            '<td><button data-id="' +
            v.id +
            '">Open ' +
            icon("right") +
            "</button></td></tr>",
        )
        .join("") || '<tr><td colspan="8">No matching snapshots.</td></tr>';
    el.querySelectorAll("[data-id]").forEach(
      (btn) => (btn.onclick = () => load("view", { id: btn.dataset.id })),
    );
  };
  $("filter").oninput = fill;
  fill();
}
window.onhashchange = () => {
  route();
  window.scrollTo(0, 0);
};
const saved = (m) => ((1 - m.packed / m.plain) * 100).toFixed(1) + "%";
function metric(name, value, suffix) {
  const glyph = {
    Accounts: "db",
    "State entries": "db",
    "Finalized slot": "blocks",
    Transfers: "fork",
    "Index savings": "shrink",
    "Check + hash": "timer",
  }[name];
  return (
    "<div class=metric><div>" +
    icon(glyph) +
    name +
    "</div><strong>" +
    value +
    "</strong> <span>" +
    suffix +
    "</span></div>"
  );
}
async function load(action = "view", p = {}) {
  if (loading) return;
  loading = true;
  try {
    say(
      action === "capture"
        ? "Reading finalized mainnet accounts…"
        : action === "create"
          ? "Executing disjoint transfers…"
          : "Reconstructing state…",
    );
    const data = await api(action, p);
    S = data;
    version++;
    focus = S.nodes[0];
    selected = S.nodes[Math.min(42, S.nodes.length - 1)];
    const m = S.meta,
      live = main(m);
    $("metrics").innerHTML =
      metric(
        live ? "Accounts" : "State entries",
        fmt(m.n),
        live ? "mainnet" : "keys",
        "M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5",
      ) +
      metric(
        live ? "Finalized slot" : "Transfers",
        fmt(live ? m.slot : m.count),
        live ? "" : "local",
        "M2 13h5l4-10 3 18 3-8h5",
      ) +
      metric(
        "Index savings",
        saved(m),
        "CPAM",
        "M4 4l6 6M4 10h6V4M20 20l-6-6M14 20v-6h6",
      ) +
      metric(
        "Check + hash",
        ms(m.check),
        "ms",
        "M12 7v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
      );
    $("badge").textContent =
      source(m) +
      " · #" +
      num(m.seq);
    $("root").textContent = m.root;
    $("workers").innerHTML = live
      ? '<div class=bar><h2>Account snapshot</h2><button id=refresh>Recapture same keys</button></div><p style="padding:18px 22px">Finalized SOL balances · ' +
        time(m) +
        " · " +
        fmt(m.bytes) +
        " bytes compressed. This root covers only these accounts.</p>"
      : "<div class=bar><h2>Parallel execution</h2><span class=mono>" +
        m.threads +
        " workers · " +
        (m.waves || 1) +
        ((m.waves || 1) === 1 ? " wave" : " waves") +
        "</span><button id=results>Timings</button></div><div class=lanes>" +
        m.workers
          .map(
            (w, i) =>
              "<div><div class=kv>Worker " +
              (i + 1) +
              "<b>" +
              fmt(w) +
              ' tx</b></div><div class=track><div style="width:' +
              (100 * w) / Math.max(...m.workers) +
              '%"></div></div></div>',
          )
          .join("") +
        "</div>";
    if (live)
      guarded("refresh", async () => {
        const { keys } = await api("export", { id: m.id });
        await load("capture", { keys });
      });
    else $("results").onclick = () => (location.hash = "bench");
    if (action !== "view" || p.id) {
      if (location.hash !== "#explorer") location.hash = "explorer";
      window.scrollTo(0, 0);
    }
    route();
    say("");
    draw(true);
    showPreview();
    if (p.index || p.search) {
      selected = focus;
      draw(false);
    }
    if (innerWidth <= 720)
      $("scene").scrollLeft =
        ($("scene").scrollWidth - $("scene").clientWidth) / 2;
  } catch (e) {
    $("figures").textContent = e.message;
    say(e.message);
  } finally {
    loading = false;
  }
}
const svg = select("#graph"),
  world = svg.append("g");
const z = zoom()
  .extent([
    [0, 0],
    [960, 440],
  ])
  .scaleExtent([0.6, 5])
  .filter((e) => e.type !== "wheel" || e.ctrlKey)
  .on("zoom", (e) => {
    world.attr("transform", e.transform);
    $("scale").textContent = Math.round(e.transform.k * 100) + "%";
  });
svg.call(z).on("dblclick.zoom", null);
$("fit").onclick = () => svg.transition().call(z.transform, zoomIdentity);
$("minus").onclick = () => svg.transition().call(z.scaleBy, 0.8);
$("plus").onclick = () => svg.transition().call(z.scaleBy, 1.25);
let previous;
function draw(replay = false) {
  if (previous !== focus) svg.interrupt().call(z.transform, zoomIdentity);
  previous = focus;
  const map = new Map(S.nodes.map((n) => [n.i, n])),
    root = hierarchy(focus, (n) =>
      [map.get(n.i * 2), map.get(n.i * 2 + 1)].filter(Boolean),
    );
  tree()
    .size([910, 294])
    .separation(() => 1)(root);
  const path = new Set();
  for (let i = selected.i; i; i = Math.floor(i / 2)) path.add(i);
  world.selectAll("*").remove();
  const g = world
    .append("g")
    .attr("transform", "translate(25," + (root.height ? 53 : 195) + ")");
  for (const d of root.descendants()) {
    const { data: n, x, y, parent: p, depth: h } = d,
      active = path.has(n.i),
      color = active ? "#191919" : "#e6e7eb";
    const part = g
      .append("g")
      .style(
        "animation",
        replay ? "appear .38s " + h * 0.105 + "s backwards" : null,
      );
    if (p) {
      const mid = (p.y + y) / 2,
        r = Math.sign(x - p.x) * 6;
      const wire = part
        .insert("path")
        .attr(
          "d",
          `M${p.x},${p.y} V${mid - 6} q0,6 ${r},6 H${x - r} q${r},0 ${r},6 V${y}`,
        )
        .attr("stroke", active ? color : "#b5b5b1")
        .attr("stroke-width", active ? 3 : 1.5)
        .attr("fill", "none");
      if (active)
        wire
          .clone()
          .attr("stroke", "#b7b7b7")
          .attr("stroke-dasharray", "6 54")
          .attr("class", "pulse");
    }
  }
  for (const { data: n, x, y, depth: h } of root.descendants()) {
    const active = path.has(n.i),
      w = h === 0 ? 148 : h <= 3 ? 92 : h === 4 ? 20 : 13,
      b = h <= 3 ? 32 : w;
    const click = () => {
      selected = n;
      draw();
    };
    const node = g
      .append("g")
      .attr("class", "node")
      .attr("role", "button")
      .attr("aria-label", "Node " + n.i)
      .attr("tabindex", 0)
      .attr("transform", "translate(" + x + "," + y + ")")
      .on("click", click)
      .on("keydown", (e) => {
        if (e.key === "Enter") click();
      })
      .style(
        "animation",
        replay ? "appear .38s " + h * 0.105 + "s backwards" : null,
      );
    node.append("title").text("#" + n.i + " · " + n.size + " keys · " + n.hash);
    if (n === selected)
      node
        .append("circle")
        .attr("r", h <= 3 ? 0 : 16)
        .attr("fill", "#11111122")
        .attr("stroke", "#171717");
    node
      .append("rect")
      .attr("x", -w / 2)
      .attr("y", -b / 2)
      .attr("width", w)
      .attr("height", b)
      .attr("rx", h <= 3 ? 1 : 0)
      .attr("fill", active ? "#171717" : h <= 3 ? "#ffffff" : "#bebebb")
      .attr("stroke", active ? "#555555" : "#b5b5b2");
    if (h <= 3)
      node
        .append("text")
        .attr("text-anchor", "middle")
        .attr("y", 5)
        .attr("fill", active ? "white" : "#272726")
        .text(h ? n.hash.slice(0, 7) : "ROOT " + n.hash.slice(0, 8));
  }
  $("up").disabled = $("home").disabled = focus.i === 1;
  $("depth").textContent =
    "Depth " + Math.floor(Math.log2(selected.i)) + " / " + Math.log2(S.meta.n);
  details();
}
function kv(k, v) {
  return "<div class=kv>" + k + "<b>" + v + "</b></div>";
}
function jump(index) {
  return load("view", { id: S.meta.id, index });
}
$("up").onclick = () => jump(focus.i >> 1);
$("home").onclick = () => jump(1);
$("play").onclick = () => draw(true);
function details() {
  const n = selected,
    leaf = n.size === 1;
  $("details").innerHTML =
    "<div class=kind><span>" +
    icon("fork") +
    "</span>" +
    (leaf ? "Leaf" : n.i === 1 ? "Root" : "Branch") +
    " #" +
    n.i +
    "</div>" +
    kv("Tree depth", Math.floor(Math.log2(n.i))) +
    kv("Entries", fmt(n.size)) +
    kv("Key range", fmt(n.start) + " – " + fmt(n.start + n.size - 1)) +
    "<div><span class=tag>Node hash</span><code class=hash>" +
    n.hash +
    "</code></div>" +
    (leaf
      ? "<code>" +
        S.key +
        "</code>" +
        kv(
          main(S.meta) ? "Lamports" : "Units",
          BigInt(S.value).toLocaleString(),
        )
      : "<button id=zoom>" +
        (n === focus ? "Inspect first leaf" : "Explore subtree") +
        "</button>") +
    "<button class=proof id=proof>Verify Merkle proof</button>";
  if (!leaf)
    $("zoom").onclick = () => jump(n === focus ? S.meta.n + n.start : n.i);
  $("proof").onclick = () => prove(n);
}
const hex = (a) =>
    Array.from(new Uint8Array(a), (x) => x.toString(16).padStart(2, "0")).join(
      "",
    ),
  unhex = (s) => s.match(/../g).map((v) => parseInt(v, 16)),
  sha = async (a) => hex(await crypto.subtle.digest("SHA-256", a));
async function prove(n) {
  const m = S.meta;
  modal("Merkle proof", "Checking hash path…");
  try {
    const { key, value, proof } = await api("view", { id: m.id, index: n.i });
    let h =
      n.size === 1
        ? await sha(new TextEncoder().encode("BIFOLD/1|" + key + "|" + value))
        : n.hash;
    const start = h;
    for (const p of proof)
      h = await sha(
        new Uint8Array([1, ...unhex(p.left ? p.hash + h : h + p.hash)]),
      );
    if (h !== m.root || start !== n.hash) throw Error("Root mismatch");
    const report = {
      version: 1,
      index: n.i,
      hash: n.hash,
      ...(n.size === 1 ? { key, value } : {}),
      siblings: proof,
      root: h,
    };
    modal(
      "Merkle proof",
      '<h2 style="color:var(--lime)">✓ Root matched</h2><p>Node ' +
        n.i +
        " · " +
        proof.length +
        " sibling hashes checked in your browser. " +
        (n.size === 1
          ? "The leaf was recomputed from its key and value."
          : "This checks the selected subtree hash against the local root.") +
        "</p><code class=hash>" +
        h +
        "</code><button id=saveProof>Download proof</button>",
    );
    $("saveProof").onclick = () => download(report, "proof-" + n.i);
  } catch (e) {
    modal("Verification failed", "Unable to confirm the proof.");
  }
}
function download(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = "node2-compute-" + name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
guarded("export", async () =>
  download(await api("export", { id: S.meta.id }), "snapshot-" + S.meta.seq),
);
guarded("copy", async () => {
  await navigator.clipboard.writeText(S.meta.root);
  $("copy").textContent = "Copied";
  setTimeout(() => ($("copy").textContent = "Copy"), 1500);
});
$("search").onclick = () => {
  modal(
    "Find a leaf",
    '<label>Key or zero-based index<input id=query placeholder="0 – ' +
      (S.meta.n - 1) +
      '"></label><button id=find class=primary>Inspect leaf</button>',
  );
  guarded("find", async () => {
    const v = $("query").value.trim();
    if (!v) throw Error("Enter a key or index");
    if (/^\d+$/.test(v) && Number(v) >= S.meta.n)
      throw Error("Index out of range");
    dlg.close();
    if (/^\d+$/.test(v)) await jump(S.meta.n + Number(v));
    else await load("view", { id: S.meta.id, search: v });
  });
};
$("run").onclick = () => {
  modal(
    "Run a parallel batch",
    "<p>Apply disjoint transfers to a local benchmark ledger. Matching sizes continue the selected benchmark. No SOL moves.</p><label>State size<select id=size>" +
      [1024, 8192, 32768, 65536, 131072]
        .map(
          (n) =>
            "<option " +
            (n === (main(S.meta) ? 32768 : S.meta.n) ? "selected" : "") +
            ' value="' +
            n +
            '">' +
            fmt(n) +
            " keys · " +
            fmt(n / 2) +
            " transfers</option>",
        )
        .join("") +
      "</select></label><label>Worker threads<select id=threads><option>8</option><option>4</option><option>2</option><option>1</option></select></label><button class=primary id=start>Execute batch →</button><button id=custom>Use custom transfers on snapshot #" +
      num(S.meta.seq) +
      "</button>",
  );
  $("custom").onclick = () => {
    const m = S.meta;
    modal(
      "Fork snapshot #" + num(m.seq),
      "<p>Local only. Enter one transfer per line, using ranks 0–" +
        (m.n - 1) +
        " and integer " +
        (main(m) ? "lamports" : "units") +
        ". Shared accounts execute in order. A failed transfer rejects the entire batch.</p><label>From rank, to rank, amount<textarea id=tx></textarea></label><button class=primary id=execute>Run local fork</button>",
    );
    $("tx").value = m.n >= 4 ? "0,1,5\n2,3,8\n1,2,3" : "0,1,1";
    guarded("execute", async () => {
      const tx = $("tx")
        .value.trim()
        .split(/\n/)
        .map((line) =>
          line
            .trim()
            .split(/[,\s]+/)
            .map(Number),
        );
      if (!tx.every((r) => r.length === 3 && r.every(Number.isSafeInteger)))
        throw Error("Enter three integers on each line.");
      dlg.close();
      await load("custom", { id: m.id, tx });
    });
  };
  $("start").onclick = () => {
    dlg.close();
    load("create", {
      id: S.meta.id,
      n: +$("size").value,
      threads: +$("threads").value,
    });
  };
};
$("import").onclick = () => {
  modal(
    "Capture Solana accounts",
    '<p>Read 64 upcoming validator identities at a single finalized slot, or paste 2, 4, 8, 16, 32 or 64 public addresses. Only native SOL balances are indexed.</p><textarea id=keys placeholder="Leave blank for validator accounts"></textarea><button class=primary id=capture>Capture mainnet snapshot</button>',
  );
  $("capture").onclick = () => {
    dlg.close();
    load("capture", {
      keys: $("keys")
        .value.split(/[\s,]+/)
        .filter(Boolean),
    });
  };
};
$("about").onclick = () =>
  modal(
    "How Node² Compute works",
    "<p>PAM and CPAM store ordered balances by numeric rank. Parlay processes disjoint transfer pairs concurrently. Each batch is checked for agreement between both indexes and conservation of units.</p><p>The diagram shows a canonical SHA-256 tree over sorted entries, independent of how the indexes balance. Select any node and explore its subtree. Replay animates the reduction order.</p><p>Each leaf hashes the version prefix, key and value as pipe-separated UTF-8 text using SHA-256. Parent = SHA-256 of byte 01 followed by the two raw child hashes. Gzip snapshots can rebuild the root.</p><p>Publishing writes a commitment to Solana. A memo records the hash and signer. It does not attest to the data source or execute the batch on-chain.</p>",
  );
function connect(after) {
  if (sol.account()) {
    modal(
      "Connected wallet",
      "<code>" +
        sol.account() +
        "</code><button id=disconnect>Disconnect</button>",
    );
    guarded("disconnect", async () => {
      await sol.disconnect();
      dlg.close();
    });
    return;
  }
  const ws = sol.wallets();
  modal(
    "Connect wallet",
    "<p>Connect a Solana mainnet wallet to publish a commitment. Read-only features work without one.</p>",
  );
  if (!ws.length)
    $("form").insertAdjacentHTML(
      "beforeend",
      '<p>No compatible wallet detected. Open this page in a browser with a Solana wallet extension.</p><a target=_blank href="https://phantom.com/">Phantom</a><a target=_blank href="https://solflare.com/">Solflare</a>',
    );
  ws.forEach((w, i) => {
    const b = document.createElement("button");
    b.textContent = w.name;
    b.id = "w" + i;
    $("form").append(b);
    guarded(b.id, async () => {
      const address = await sol.connect(w);
      $("wallet").textContent = short(address);
      dlg.close();
      after?.();
    });
  });
}
$("wallet").onclick = () => connect();
function publish(batchMeta) {
  const address = sol.account();
  if (!address) return connect(() => publish(batchMeta));
  const m = batchMeta || S.meta,
    expected = m.batch
      ? "NODE2/1 " + m.batch
      : "BIFOLD/1 " + m.kind + " " + (m.slot ?? "-") + " " + m.n + " " + m.root;
  modal(
    "Publish on Solana mainnet",
    "<p>" +
      (main(m)
        ? "Finalized account snapshot"
        : m.kind === "fork"
          ? "Local fork"
          : "Synthetic benchmark root") +
      " · #" +
      num(m.seq) +
      "</p><code class=hash>" +
      expected +
      "</code><p>One permanent public memo from " +
      short(address) +
      ". Your wallet pays the network fee in SOL. No balance transfers or token approvals.</p><button id=send class=primary>Review in wallet</button>",
  );
  guarded("send", async () => {
    const block = await api("block", { id: m.id, batch: m.batch });
    if (block.memo !== expected || !dlg.open || !$("send"))
      throw Error("Check the selected snapshot again");
    const sig = await sol.publish(block, address);
    localStorage.setItem(m.batch || m.root, sig);
    verify(m, sig);
  });
}
$("publish").onclick = () => publish();
function verify(m, sig) {
  modal(
    "Verify on Solana",
    (m.batch
      ? "<p>Check the batch commitment for fork #"
      : "<p>Check a finalized transaction for the exact memo of snapshot #") +
      num(m.seq) +
      ". Confirm the fee payer is the publisher you trust.</p><label>Transaction signature<input id=sig autocomplete=off></label><button id=lookup class=primary>Check finalized transaction</button><div id=match></div>",
  );
  $("sig").value = sig || localStorage.getItem(m.batch || m.root) || "";
  guarded("lookup", async () => {
    const s = $("sig").value.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s))
      throw Error("Enter a Solana transaction signature.");
    const target = $("match");
    target.textContent = "Looking up transaction…";
    const v = await api("verify", { id: m.id, sig: s, batch: m.batch });
    if (v.match) localStorage.setItem(m.batch || m.root, s);
    target.innerHTML =
      "<p>" +
      (v.pending
        ? "Not finalized or unavailable. Try again shortly."
        : v.match
          ? "✓ Exact commitment found at slot " +
            v.slot +
            "<br>Payer <code>" +
            v.payer +
            "</code>"
          : "Commitment mismatch.") +
      '</p><a target=_blank href="https://explorer.solana.com/tx/' +
      s +
      '">View transaction</a>';
  });
  if (sig) $("lookup").click();
}
$("verify").onclick = () => verify(S.meta);
async function status() {
  try {
    const v = await api("slot");
    $("net").textContent = "Solana mainnet";
    $("net").title = "Finalized slot " + v.slot;
    $("net").className = "mono";
  } catch {
    $("net").className = "mono off";
    $("net").textContent = "RPC offline";
  }
}
$("explain").onclick = () => $("about").click();
status();
setInterval(status, 60000);
load();
{
  initTree();
}
function pick(id, label, current = S.meta.id) {
  return (
    "<label>" +
    label +
    '<select id="' +
    id +
    '">' +
    S.history
      .map(
        (m) =>
          '<option value="' +
          m.id +
          '" ' +
          (m.id === current ? "selected" : "") +
          ">#" +
          num(m.seq) +
          " · " +
          source(m) +
          " · " +
          fmt(m.n) +
          " keys</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function compareStates() {
  const target = S.meta,
    prior =
      S.history.find((v) => v.id === target.parent) ||
      S.history.find((v) => v.id !== target.id && v.kind === target.kind) ||
      S.history.find((v) => v.id !== target.id);
  $("compare").innerHTML =
    "<section class=lab><div class=controls>" +
    pick("before", "From", prior?.id) +
    pick("after", "To") +
    "<button id=swap>Swap</button><button id=diffExport disabled>Export JSON</button></div><div id=deltas></div></section>";
  let request = 0;
  const render = async () => {
    const out = $("deltas"),
      run = ++request,
      from = $("before").value,
      to = $("after").value;
    $("diffExport").disabled = true;
    out.textContent = "Rebuilding both snapshots…";
    try {
      const a = await api("export", { id: from }),
        b = await api("export", { id: to });
      if (run !== request || !out.isConnected) return;
      const map = (s) =>
        new Map(s.keys.map((k, i) => [k, String(s.balances[i])]));
      const A = map(a),
        B = map(b),
        rows = Array.from(new Set([...A.keys(), ...B.keys()]), (key) => {
          const before = A.get(key),
            after = B.get(key),
            change =
              before === undefined
                ? "Added"
                : after === undefined
                  ? "Removed"
                  : before === after
                    ? "Unchanged"
                    : "Changed";
          return {
            key,
            before: before ?? null,
            after: after ?? null,
            change,
            delta:
              before != null && after != null
                ? String(BigInt(after) - BigInt(before))
                : null,
          };
        });
      const types = ["Changed", "Added", "Removed", "Unchanged"];
      out.innerHTML =
        "<div class=stats>" +
        types
          .map(
            (t) =>
              "<div>" +
              t +
              "<strong>" +
              fmt(rows.filter((r) => r.change === t).length) +
              "</strong></div>",
          )
          .join("") +
        '</div><p>Raw balances · Added and removed refer to membership in each key set. Only shared keys have a delta.</p><div class=controls><input id=keyQuery placeholder="Search full or partial key" aria-label="Search keys"><select id=typeQuery aria-label="Change type">' +
        ["All", ...types].map((t) => "<option>" + t + "</option>").join("") +
        "</select><button id=prev>Previous</button><span id=count></span><button id=next>Next</button></div><div class=table><table><thead><tr><th>Key</th><th>Status</th><th>Before</th><th>After</th><th>Delta</th></tr></thead><tbody></tbody></table></div>";
      rows.sort((a, b) => types.indexOf(a.change) - types.indexOf(b.change));
      let page = 0;
      function fill() {
        const q = $("keyQuery").value.trim(),
          t = $("typeQuery").value;
        const filtered = rows.filter(
            (r) => r.key.includes(q) && (t === "All" || r.change === t),
          ),
          start = page * 15;
        $("prev").disabled = !page;
        $("next").disabled = start + 15 >= filtered.length;
        $("count").textContent = filtered.length
          ? start +
            1 +
            "–" +
            Math.min(filtered.length, start + 15) +
            " of " +
            fmt(filtered.length)
          : "No matches";
        const body = out.querySelector("tbody");
        body.replaceChildren();
        for (const r of filtered.slice(start, start + 15)) {
          const tr = body.insertRow();
          for (const v of [r.key, r.change, r.before, r.after, r.delta])
            tr.insertCell().textContent = v ?? "—";
        }
        $("diffExport").disabled = !filtered.length;
        $("diffExport").onclick = () =>
          download({ from: a.meta, to: b.meta, rows: filtered }, "changes");
      }
      $("prev").onclick = () => {
        page--;
        fill();
      };
      $("next").onclick = () => {
        page++;
        fill();
      };
      $("typeQuery").onchange = $("keyQuery").oninput = () => {
        page = 0;
        fill();
      };
      fill();
    } catch (e) {
      if (run === request) out.textContent = e.message;
    }
  };
  $("before").onchange = $("after").onchange = render;
  $("swap").onclick = () => {
    const a = $("before"),
      b = $("after");
    [a.value, b.value] = [b.value, a.value];
    render();
  };
  render();
}
function planner() {
  $("planner").innerHTML =
    "<div class=labgrid><section class=lab>" +
    pick("baseState", "Starting snapshot") +
    "<label>Transfers · from rank, to rank, amount<textarea id=planRows rows=9></textarea></label><p id=limits></p><button id=applyPlan class=primary>Run local fork →</button><p>Local simulation only. The engine checks balances before saving a new snapshot. No funds move.</p></section><section class=lab><h2>Parallel execution schedule</h2><div id=schedule></div></section></div>";
  let tx;
  function update() {
    const base = S.history.find((m) => m.id === $("baseState").value),
      out = $("schedule");
    $("limits").textContent =
      "Ranks 0–" + (base.n - 1) + " · positive integer amounts";
    $("applyPlan").disabled = true;
    const lines = $("planRows").value.trim().split(/\n/);
    if (lines.length > 5000) {
      out.textContent = "Maximum 5,000 transfers.";
      return;
    }
    const next = new Map(),
      waves = [];
    tx = [];
    for (const [i, line] of lines.entries()) {
      const [a, b, v] = line.split(",").map(Number);
      if (
        !/^\s*\d+\s*,\s*\d+\s*,\s*\d+\s*$/.test(line) ||
        a === b ||
        Math.max(a, b) >= base.n ||
        !Number.isSafeInteger(v) ||
        v <= 0
      ) {
        out.textContent =
          "Check line " +
          (i + 1) +
          ". Use two distinct ranks in range and a positive safe integer.";
        return;
      }
      const w = Math.max(next.get(a) || 0, next.get(b) || 0);
      next.set(a, w + 1);
      next.set(b, w + 1);
      tx.push([a, b, v]);
      (waves[w] ??= []).push(
        '<span title="Amount ' +
          v +
          '">#' +
          (i + 1) +
          " · " +
          a +
          " → " +
          b +
          "</span>",
      );
    }
    out.innerHTML =
      "<div class=stats><div>Transfers<strong>" +
      tx.length +
      "</strong></div><div>Waves<strong>" +
      waves.length +
      "</strong></div><div>Peak width<strong>" +
      Math.max(...waves.map((w) => w.length)) +
      "</strong></div></div><p>Each row can run concurrently. Transfers that share an account wait for its previous write.</p><div class=waves>" +
      waves
        .map(
          (w, i) => "<div><b>Wave " + (i + 1) + "</b>" + w.join("") + "</div>",
        )
        .join("") +
      "</div>";
    $("applyPlan").disabled = false;
  }
  $("planRows").value =
    S.meta.n >= 8 ? "0,1,1\n2,3,1\n4,5,1\n6,7,1\n1,3,1\n5,7,1\n3,7,1" : "0,1,1";
  $("planRows").oninput = $("baseState").onchange = update;
  guarded("applyPlan", () => load("custom", { id: $("baseState").value, tx }));
  update();
}
function audit() {
  $("audit").innerHTML =
    "<div class=labgrid><section class=lab>" +
    pick("trust", "Use a saved root") +
    '<label>Expected SHA-256 root<textarea rows=3 id=trusted></textarea></label><label>Merkle receipts · up to 100 JSON files<input type=file multiple id=proofFile accept=".json,application/json"></label><button class=primary id=checkFile>Verify receipts</button><p>Files stay in this browser. You can paste a trusted root instead of using a saved one.</p></section><section class=lab><h2>Verification path</h2><div role=status id=verdict></div></section></div>';
  const output = $("verdict");
  let generation = 0;
  const reset = () => {
    generation++;
    output.innerHTML =
      "<p>In Explorer, select a branch or leaf, verify its Merkle proof and download the JSON file. This check proves membership against the expected root only.</p>";
  };
  $("trusted").oninput = $("proofFile").onchange = reset;
  $("trust").onchange = () => {
    $("trusted").value = S.history.find((m) => m.id === $("trust").value).root;
    reset();
  };
  $("trust").onchange();
  guarded("checkFile", async () => {
    const g = ++generation,
      files = Array.from($("proofFile").files),
      root = $("trusted").value.trim().toLowerCase();
    if (!files.length || files.length > 100) {
      output.textContent = "Select 1–100 receipts.";
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(root)) {
      output.textContent = "Enter a 64-character hexadecimal root.";
      return;
    }
    const rows = [];
    for (const file of files) {
      if (generation !== g) return;
      output.textContent = `Checking ${rows.length + 1} of ${files.length}…`;
      try {
        if (!file || file.size > 65536)
          throw Error("Select a proof JSON up to 64 KB.");
        const p = JSON.parse(await file.text()),
          valid = (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
        const check = (c) => {
          if (!c) throw Error("Invalid proof or mismatched root.");
        };
        if (!p || typeof p !== "object") throw Error("Invalid receipt.");
        if (valid(p.root) && p.root !== root) throw Error("Different snapshot root.");
        check(
          valid(root) &&
            p.version === 1 &&
            valid(p.hash) &&
            p.root === root &&
            Number.isSafeInteger(p.index) &&
            p.index >= 1 &&
            Array.isArray(p.siblings) &&
            p.siblings.length === Math.floor(Math.log2(p.index)),
        );
        let h = p.hash,
          i = p.index;
        const leaf = "key" in p || "value" in p;
        if (leaf) {
          check(
            typeof p.key === "string" &&
              /^[a-zA-Z0-9_-]+$/.test(p.key) &&
              ["string", "number"].includes(typeof p.value) &&
              /^\d+$/.test(String(p.value)),
          );
          check(
            (await sha(
              new TextEncoder().encode("BIFOLD/1|" + p.key + "|" + p.value),
            )) === h,
          );
        }
        const path = [h];
        for (const s of p.siblings) {
          check(valid(s.hash) && s.left === Boolean(i % 2));
          h = await sha(
            new Uint8Array([1, ...unhex(s.left ? s.hash + h : h + s.hash)]),
          );
          path.push(h);
          i = Math.floor(i / 2);
        }
        check(i === 1 && h === root);
        rows.push({file:file.name, verified:true, index:p.index, kind:leaf?"Leaf":"Subtree", path});
      } catch (err) {
        rows.push({file:file.name, verified:false, reason:err instanceof SyntaxError ? "Unreadable JSON." : err.message});
      }
    }
    if (generation !== g) return;
    output.replaceChildren();
    const add = (parent,tag,text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    };
    const passed = rows.filter(r=>r.verified);
    const count = new Set(passed.map(r=>r.index)).size;
    add(output,"h3",`${passed.length} of ${rows.length} verified`);
    add(output,"p",`${count} distinct tree positions · ${rows.length-passed.length} failed`);
    const save = add(output,"button","Download report");
    save.onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({root,rows},null,2)],{type:"application/json"}));
      a.download = "node2-audit-"+root.slice(0,10)+".json";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    for (const r of rows) {
      const box = add(output,r.verified?"details":"div","");
      box.style.cssText="padding:16px 0;border-bottom:1px solid #8884;overflow-wrap:anywhere";
      if (!r.verified) {
        add(box,"strong","Failed · "+r.file);
        add(box,"p",r.reason);
        continue;
      }
      box.open = rows.length===1;
      add(box,"summary","Verified · "+r.file).style.cursor="pointer";
      add(box,"p",r.kind+" "+r.index+" · "+(r.path.length-1)+" sibling hashes checked");
      r.path.forEach((hash,i)=>add(box,"code",i+" · "+hash).className="hash");
    }
  });
}
function initTree() {
  const canvas = $("circuit"),
    ctx = canvas.getContext("2d"),
    base = document.createElement("canvas"),
    c = base.getContext("2d");
  const links = [],
    nodes = [];
  let seed = 19;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pos = (level, i) => [
    [80, 214, 348, 477, 593, 690, 782][level],
    320 + ((i + 0.5) / 2 ** level - 0.5) * 570,
  ];
  function curve(x, y, X, Y, t) {
    return [x + (X - x) * t, y + (Y - y) * t * t * (3 - 2 * t)];
  }
  function dot(g, x, y, r, color) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = color;
    g.fill();
  }
  function drawBase() {
    const d = Math.min(2, devicePixelRatio || 1);
    canvas.width = base.width = 840 * d;
    canvas.height = base.height = 640 * d;
    ctx.scale(d, d);
    c.scale(d, d);
    for (let i = 0; i < 2400; i++)
      dot(
        c,
        random() * 840,
        random() * 640,
        random() * 0.9,
        "rgba(120,168,255," + random() * 0.4 + ")",
      );
    for (let l = 0; l < 7; l++)
      for (let i = 0; i < 2 ** l; i++) {
        const [x, y] = pos(l, i);
        nodes.push([x, y, l]);
        if (!l) continue;
        const [X, Y] = pos(l - 1, i >> 1);
        links.push({ x, y, X, Y, l });
        c.globalCompositeOperation = "lighter";
        for (let k = 0; k < 48; k++) {
          const f = (random() - 0.5) * Math.pow(7 - l, 1.7) * 3.1;
          c.beginPath();
          c.moveTo(x, y);
          c.bezierCurveTo(
            x - (x - X) * (0.35 + random() * 0.2),
            y + f,
            X + (x - X) * (0.35 + random() * 0.2),
            Y + f * 0.55,
            X,
            Y,
          );
          c.lineWidth = 0.65;
          c.strokeStyle = "rgba(39,83,255," + (0.08 + random() * 0.19) + ")";
          c.stroke();
        }
        c.beginPath();
        for (let j = 0; j <= 50; j++) c.lineTo(...curve(x, y, X, Y, j / 50));
        c.strokeStyle = "#578fff";
        c.lineWidth = 1;
        c.stroke();
        c.globalCompositeOperation = "source-over";
      }
    for (const [x, y, l] of nodes) {
      const r = [11, 7, 5, 4, 3, 2, 1.45][l];
      c.shadowColor = "#2e75ff";
      c.shadowBlur = r * 3;
      dot(c, x, y, r * 1.5, "#254fff");
      dot(c, x, y, r, "#d7efff");
      c.shadowBlur = 0;
      if (l < 4) {
        c.beginPath();
        c.arc(x, y, r * 2.6, 0, 7);
        c.strokeStyle = "#729aff85";
        c.stroke();
      }
    }
    c.font = "16px Plex";
    c.fillStyle = "#aac7ff";
    c.fillText("ROOT", 60, 273);
    c.fillText("64 LEAVES", 693, 18);
  }
  drawBase();
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    t = 0.31,
    last = performance.now();
  function draw() {
    ctx.clearRect(0, 0, 840, 640);
    ctx.drawImage(base, 0, 0, 840, 640);
    const a = t * 6.6;
    for (const { x, y, X, Y, l } of links) {
      const u = a - (6 - l);
      if (u < 0 || u > 1.35) continue;
      for (let j = 0; j < 22; j++) {
        const v = u - j * 0.016;
        if (v > 1 || v < 0) continue;
        const [px, py] = curve(x, y, X, Y, v);
        dot(
          ctx,
          px,
          py,
          (1 - j / 24) * (5 - l * 0.46),
          "rgba(194,241,255," + (1 - j / 22) + ")",
        );
      }
    }
    if (a > 6) {
      ctx.beginPath();
      ctx.arc(80, 320, 15 + 100 * (a - 6), 0, 7);
      ctx.strokeStyle = "rgba(130,193,255," + (1 - (a - 6) / 0.6) + ")";
      ctx.stroke();
    }
    const n = 64 >> Math.floor(a);
    $("phase").textContent =
      n > 1 ? n + " → " + n / 2 + " hashes" : "Root computed";
    $("scrub").value = t * 1000;
  }
  function set(v) {
    playing = v;
    $("pause").textContent = v ? "Ⅱ" : "▶";
    $("pause").ariaLabel = v ? "Pause animation" : "Play animation";
  }
  $("pause").onclick = () => set(!playing);
  $("scrub").oninput = (e) => {
    set(false);
    t = Number(e.target.value) / 1000;
    draw();
  };
  function tick(now) {
    if (
      playing &&
      document.body.classList.contains("front") &&
      !document.hidden
    ) {
      t = (t + Math.min(now - last, 60) / 7600) % 1;
      draw();
    }
    last = now;
    requestAnimationFrame(tick);
  }
  set(playing);
  draw();
  requestAnimationFrame(tick);
}
function traceKey() {
  $("trace").innerHTML =
    '<section class=lab><form class=controls id=traceForm><input aria-label="Account or row key" id=traceInput required placeholder="Public key or row-000001"><button class=primary>Trace key</button></form><div id=traceResults role=status></div></section>';
  const input = $("traceInput"),
    out = $("traceResults");
  input.value = S.key;
  let ticket = 0;
  async function search() {
    const key = input.value.trim(),
      seq = ++ticket;
    out.textContent = "Reading archives…";
    try {
      const rows = await api("trace", { key });
      if (seq !== ticket || !out.isConnected) return;
      if (!rows.length) {
        out.textContent = "No matching key in saved snapshots.";
        return;
      }
      const max = rows.reduce(
        (v, r) => (BigInt(r.value) > v ? BigInt(r.value) : v),
        1n,
      );
      out.innerHTML =
        "<div class=controls><h2>" +
        rows.length +
        " matching states</h2><button id=traceSave>Export JSON</button></div><code class=hash></code><p>Newest first. Mainnet balances are lamports. Forks are local simulations. Open a leaf to verify its proof.</p><div class=table><table><thead><tr><th>Snapshot</th><th>Source</th><th>Captured</th><th>Rank</th><th>Balance</th><th>Relative to peak</th><th></th></tr></thead><tbody>" +
        rows
          .map(
            (r, i) =>
              "<tr><td>#" +
              num(r.seq) +
              "</td><td>" +
              source(r) +
              "</td><td>" +
              time(r) +
              "</td><td>" +
              r.rank +
              "</td><td>" +
              BigInt(r.value).toLocaleString() +
              '</td><td><div class=track><div style="width:' +
              Number((BigInt(r.value) * 10000n) / max) / 100 +
              '%"></div></div></td><td><button data-row="' +
              i +
              '">Open leaf</button></td></tr>',
          )
          .join("") +
        "</tbody></table></div>";
      out.querySelector("code").textContent = key;
      $("traceSave").onclick = () => download({ key, rows }, "key-history");
      out
        .querySelectorAll("[data-row]")
        .forEach(
          (b) =>
            (b.onclick = () =>
              load("view", { id: rows[+b.dataset.row].id, search: key })),
        );
    } catch (e) {
      if (seq === ticket) out.textContent = e.message;
    }
  }
  $("traceForm").onsubmit = (e) => {
    e.preventDefault();
    search();
  };
  search();
}
let latestScale;
function scalingLab() {
  $("scaleLab").innerHTML =
    "<section class=lab><div class=controls><label>Local workload<select id=scaleSize>" +
    [4096, 16384, 32768]
      .map(
        (n) =>
          '<option value="' +
          n +
          '" ' +
          (n === (latestScale?.size || 16384) ? "selected" : "") +
          ">" +
          fmt(n / 2) +
          " transfers</option>",
      )
      .join("") +
    "</select></label><button class=primary id=scaleRun>Run 12 trials</button></div><p>Three trials per worker count with identical keys, starting balances and seed. Bars show median index write time. Smaller is faster. No snapshots are created.</p><div id=scaleResults role=status></div></section>";
  const out = $("scaleResults");
  function display(data) {
    const groups = [1, 2, 4, 8].map((n) => {
      const trials = data.results.filter((t) => t.threads === n);
      const median = (k) => trials.map((t) => t[k]).sort((a, b) => a - b)[1];
      return {
        n,
        pam: median("pam"),
        cpam: median("cpam"),
        check: median("check"),
      };
    });
    const max = Math.max(...groups.flatMap((g) => [g.pam, g.cpam]), 0.00001);
    out.innerHTML =
      "<div class=stats><div>Transfers<strong>" +
      fmt(data.size / 2) +
      "</strong></div><div>Matching roots<strong>12 / 12</strong></div><div>Seed<strong>42</strong></div></div><p>" +
      data.cpu +
      " · PAM runs first. Speedup compares CPAM to its single-worker median.</p><div class=table><table><thead><tr><th>Workers</th><th>PAM</th><th>CPAM</th><th>Check + hash</th><th>CPAM speedup</th></tr></thead><tbody>" +
      groups
        .map(
          (g) =>
            "<tr><td>" +
            g.n +
            "</td>" +
            ["pam", "cpam"]
              .map(
                (k) =>
                  "<td>" +
                  ms(g[k]) +
                  ' ms<div class=track><div style="background:' +
                  (k === "pam" ? "#9098ab" : "#171717") +
                  ";width:" +
                  (100 * g[k]) / max +
                  '%"></div></div></td>',
              )
              .join("") +
            "<td>" +
            ms(g.check) +
            " ms</td><td>" +
            (g.cpam ? (groups[0].cpam / g.cpam).toFixed(2) + "×" : "—") +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table></div><p>Common Merkle root</p><code class=hash>" +
      data.root +
      "</code><button id=saveScale>Download all trials</button>";
    $("saveScale").onclick = () => download(data, "scaling");
  }
  if (latestScale) display(latestScale);
  $("scaleSize").onchange = () => out.replaceChildren();
  const size = $("scaleSize");
  guarded("scaleRun", async () => {
    size.disabled = true;
    out.textContent = "Running native PAM and CPAM trials…";
    try {
      latestScale = await api("scale", { size: +size.value });
      if (out.isConnected) display(latestScale);
    } catch (e) {
      out.textContent = e.message;
    } finally {
      size.disabled = false;
    }
  });
}
function showPreview() {
  const box = $("screen");
  if (!document.body.classList.contains("front") || window.top !== window) {
    box.replaceChildren();
    return;
  }
  if (box.firstChild || !S || !$("graph").querySelector(".node")) return;
  const frame = document.createElement("iframe");
  frame.inert = true;
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.title = "Workspace preview";
  const copy = document.querySelector("main").cloneNode(true);
  copy.querySelector("#title").textContent = "State explorer";
  copy.querySelector("#subtitle").textContent =
    "Trace a state transition from individual keys to the root.";
  copy.querySelector("#explorer").hidden = false;
  copy.querySelector("#message").remove();
  copy.querySelectorAll("div[hidden]").forEach((el) => el.remove());
  const bar = document.querySelector("header").cloneNode(true);
  bar.querySelector("#wallet").textContent = "Connect wallet";
  bar.querySelector("#net").remove();
  frame.setAttribute("sandbox", "");
  frame.srcdoc =
    '<!doctype html><meta charset=utf-8><link rel="stylesheet" href="/design.css"><link rel="stylesheet" href="/landing.css"><style>*{animation:none!important}body{overflow:hidden}</style>' +
    document.querySelector("aside").outerHTML +
    bar.outerHTML +
    copy.outerHTML;
  box.append(frame);
}
new ResizeObserver(([entry]) =>
  $("screen").style.setProperty("--ratio", entry.contentRect.width / 1440),
).observe($("screen"));
$("toolJump").onclick = () =>
  document.querySelector(".directory").scrollIntoView({ behavior: "smooth" });
const toolsMenu = Array.from(document.querySelectorAll("nav a"), (a) => {
  const label = a.childNodes[1].textContent.trim();
  a.setAttribute("aria-label", label);
  a.title = label;
  a.dataset.title = label;
  return { label, url: a.hash, icon: a.querySelector("svg").outerHTML };
});
$("finder").onclick = () => {
  modal(
    "Find a tool",
    '<input id="toolQuery" placeholder="Search workspace" aria-label="Search workspace"><div id="choices"></div>',
  );
  const query = $("toolQuery");
  query.oninput = () => {
    $("choices").innerHTML =
      toolsMenu
        .filter((m) =>
          m.label.toLowerCase().includes(query.value.trim().toLowerCase()),
        )
        .map((m) => '<a href="' + m.url + '">' + m.icon + m.label + "</a>")
        .join("") || "<p>No matching tools.</p>";
  };
  query.onkeydown = (e) => {
    if (e.key === "Enter") $("choices").querySelector("a")?.click();
  };
  $("choices").onclick = (e) => {
    if (e.target.closest("a")) dlg.close();
  };
  query.oninput();
  query.focus();
};
document.addEventListener("keydown", (e) => {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "k" &&
    !dlg.open &&
    !document.body.classList.contains("front")
  ) {
    e.preventDefault();
    $("finder").click();
  }
});
function profiler() {
  $("profile").innerHTML =
    '<section class="lab protocol"><h2>Account lock schedule</h2><p>Paste up to 12 unique signatures in order. Leave blank to sample recent mainnet Memo transactions. Read-only access can overlap. A shared write requires a later wave.</p><textarea id=sigs aria-label="Transaction signatures" placeholder="One Solana transaction signature per line"></textarea><button id=analyze class=primary>Analyze transactions</button><div role=status id=analysis></div></section>';
  const out = $("analysis");
  guarded("analyze", async () => {
    const sigs = $("sigs")
      .value.trim()
      .split(/[\s,]+/)
      .filter(Boolean);
    out.textContent = "Reading finalized messages…";
    try {
      const jobs = await api("profile", { sigs });
      if (!jobs.length) throw Error("No transactions returned.");
      const depth = Math.max(...jobs.map((j) => j.wave));
      out.innerHTML =
        "<div class=stats><div>Sequential steps<strong>" +
        jobs.length +
        "</strong></div><div>Parallel waves<strong>" +
        depth +
        "</strong></div><div>Ideal step ratio<strong>" +
        (jobs.length / depth).toFixed(2) +
        "×</strong></div></div><p>Equal-duration model across the selected transactions. This does not measure runtime or reconstruct validator scheduling.</p>" +
        Array.from(
          { length: depth },
          (_, i) =>
            "<div class=waveRow><h2>Wave " +
            (i + 1) +
            "</h2>" +
            jobs
              .filter((j) => j.wave === i + 1)
              .map(
                (j) =>
                  "<details><summary>#" +
                  j.id +
                  " · " +
                  short(j.sig) +
                  " · " +
                  j.writes +
                  " writable · " +
                  (j.failed ? "Failed" : fmt(j.cu ?? 0) + " CU") +
                  '</summary><a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/' +
                  j.sig +
                  '">Slot ' +
                  j.slot +
                  "</a>" +
                  Object.entries(j.blocked)
                    .map(
                      ([k, keys]) =>
                        "<p>Waits for #" +
                        k +
                        "</p><code class=hash>" +
                        keys.join("<br>") +
                        "</code>",
                    )
                    .join("") +
                  "</details>",
              )
              .join("") +
            "</div>",
        ).join("") +
        "<button id=exportSchedule>Export schedule</button>";
      if (out.isConnected)
        $("exportSchedule").onclick = () => download(jobs, "schedule");
    } catch (e) {
      out.textContent = e.message;
    }
  });
}
let chosenBatch;
function batchLab(name) {
  const forks = S.history.filter((m) => m.kind === "fork"),
    network = name === "network",
    box = $(name);
  box.innerHTML =
    '<section class="lab protocol"><div class=controls><a href="#planner">Create local batch</a><a href="#' +
    (network ? "rollup" : "network") +
    '">' +
    (network ? "Rollup lab" : "Verifier network") +
    "</a></div><p>Experimental · Local balances only. No deposits, withdrawals, staking or rewards. A published snapshot memo records a root only.</p>" +
    (forks.length
      ? "<label>Saved batch<select id=chosen>" +
        forks
          .map(
            (m) =>
              '<option value="' +
              m.id +
              '" ' +
              (m.id === chosenBatch ? "selected" : "") +
              ">#" +
              num(m.seq) +
              " · " +
              m.count +
              (m.example ? " transfers · Example fork · " : " transfers · ") +
              time(m) +
              "</option>",
          )
          .join("") +
        "</select></label><div id=batchResult role=status></div>"
      : "<p>Run a fork in Planner to get started.</p>") +
    "</section>";
  if (!forks.length) return;
  const select = $("chosen"),
    out = $("batchResult");
  async function refresh() {
    const id = (chosenBatch = select.value);
    out.textContent = "Replaying transfers…";
    try {
      const data = await api("batch", { id, export: true });
      if (!out.isConnected || id !== select.value) return;
      const { packet, batch, match, result, votes } = data;
      const agrees = votes.filter((v) => v.result === packet.root).length;
      out.innerHTML =
        "<div class=stats><div>Serial replay<strong>" +
        (match ? "Matched" : "Mismatch") +
        "</strong></div><div>Transfers<strong>" +
        packet.tx.length +
        "</strong></div><div>Keys<strong>" +
        fmt(packet.keys.length) +
        "</strong></div></div><p>Batch commitment</p><code class=hash>" +
        batch +
        '</code><div class=controls><button id=packet>Export replay package</button><a href="/verifier.mjs" download>Download verifier ↓</a></div><p>Package includes all starting keys, balances and transfers. Share only with intended verifiers.</p>';
      $("packet").onclick = () => download(packet, "batch");
      if (network) {
        out.insertAdjacentHTML(
          "beforeend",
          "<h2>Signed results · " +
            agrees +
            " agree / " +
            (votes.length - agrees) +
            ' disagree</h2><p>Run on a separate machine with Node.js 22+. Keep worker.pem private. Only send back vote.json. Each key counts once. Distinct keys do not prove distinct operators.</p><code class=hash>node verifier.mjs node2-compute-batch.json worker.pem &gt; vote.json</code><label>Import signed result<input id=voteFile type=file accept=".json"></label><div id=voteStatus></div>' +
            votes
              .map(
                (v) =>
                  "<p>" +
                  (v.result === packet.root ? "Agrees" : "Disputes") +
                  " · Ed25519 public key</p><code class=hash>" +
                  v.worker +
                  "<br>Root " +
                  v.result +
                  "</code>",
              )
              .join(""),
        );
        $("voteFile").onchange = async (e) => {
          const msg = $("voteStatus");
          try {
            const file = e.target.files[0];
            if (!file || file.size > 4096)
              throw Error("Choose a small vote JSON file.");
            await api("vote", { id, vote: JSON.parse(await file.text()) });
            await refresh();
          } catch (err) {
            msg.textContent = err.message;
          }
        };
      } else {
        out.insertAdjacentHTML(
          "beforeend",
          "<p>Parent root</p><code class=hash>" +
            packet.parent +
            "</code><p>Recomputed root</p><code class=hash>" +
            result +
            '</code><div class=controls><button id=openBatch>Inspect snapshot</button><button id=anchor>Publish batch memo</button><button id=lookupBatch>Verify batch memo</button></div><p>The memo commits to the parent root, ordered transfers and final root. Solana does not execute or validate these transfers.</p><h2>Ordered transfers</h2><div class="table log"><table><thead><tr><th>Step</th><th>From rank</th><th>To rank</th><th>Amount</th><th>Sender after</th><th>Recipient after</th></tr></thead><tbody></tbody></table></div>',
        );
        const body = out.querySelector("tbody"),
          balances = packet.balances.map(BigInt);
        packet.tx.forEach(([a, b, x], i) => {
          balances[a] -= BigInt(x);
          balances[b] += BigInt(x);
          const row = body.insertRow();
          for (const val of [i + 1, a, b, x, balances[a], balances[b]])
            row.insertCell().textContent = val.toLocaleString();
        });
        const meta = { ...forks.find((m) => m.id === id), batch };
        $("anchor").disabled = !match;
        $("anchor").onclick = () => publish(meta);
        $("lookupBatch").onclick = () => verify(meta);
        $("openBatch").onclick = () => load("view", { id });
      }
    } catch (e) {
      out.textContent = e.message;
    }
  }
  select.onchange = refresh;
  refresh();
}

function holderLab() {
  const mint = "CdVAzq6Q5Uuj1dkCnF8Zawpyyn6hAspSqhQ9zuQ2node";
  $("holders").innerHTML = `<div class="labgrid"><section class="lab">
  <h2>Balance-weighted batch</h2>
  <p>Divide tasks among up to 64 wallets in proportion to their Node² balances. Each wallet receives a range of task IDs.</p>
  <a class="hash" style="display:block;overflow-wrap:anywhere" href="https://explorer.solana.com/address/${mint}" target="_blank" rel="noopener">${mint}</a>
  <label>Solana wallets<textarea rows="5" id="owners" placeholder="One public wallet address per line"></textarea></label>
  <button id="myOwner">Add connected wallet</button>
  <label>Tasks<input type="number" value="1024" min="1" max="1000000" id="jobs"></label>
  <button class="primary" id="distribute">Calculate allocation</button>
  <p>Reads standard associated token accounts at one finalized slot. Other token accounts are excluded. This planner does not run jobs or distribute rewards.</p></section>
  <section class="lab"><h2>Allocation plan</h2><div id="distribution" aria-live="polite"></div></section></div>`;
  const out=$("distribution"), owners=$("owners"), jobs=$("jobs");
  let generation=0;
  function reset(){
    generation++;
    out.textContent="Enter public addresses to check balances. No signature required.";
  }
  reset();
  owners.oninput=jobs.oninput=reset;
  $("myOwner").onclick=()=>{
    const address=window.sol?.account();
    if(!address) return $("wallet").click();
    owners.value=[...new Set([...owners.value.split(/[\s,]+/).filter(Boolean),address])].join("\n");
    reset();
  };
  guarded("distribute",async()=>{
    const id=++generation;
    out.textContent="Reading finalized balances…";
    try {
      const plan=await api("holders",{wallets:owners.value.split(/[\s,]+/).filter(Boolean),tasks:Number(jobs.value)});
      if(id!==generation||!out.isConnected)return;
      out.innerHTML=`<h3>${fmt(plan.assigned)} of ${fmt(plan.tasks)} tasks assigned</h3>
        <p>Finalized slot ${plan.slot} · ${plan.rows.length} wallets</p>
        <button id="exportPlan">Export JSON</button><p>Balance root</p><code class="hash">${plan.root}</code>
        <button id="copyBalanceRoot">Copy root</button>
        <p>Use this root in <a href="#audit">Verify proof</a> to check a balance. Task ranges are computed separately.</p>`;
      $("exportPlan").onclick=()=>download(plan,"allocation-"+plan.slot);
      $("copyBalanceRoot").onclick=async e=>{await navigator.clipboard.writeText(plan.root);e.target.textContent="Copied";};
      for(const row of plan.rows){
        const card=document.createElement("div");
        card.style="padding:16px 0;border-top:1px solid #ddd;overflow-wrap:anywhere";
        const amount=BigInt(row.amount);
        card.innerHTML=`<code class="hash">${row.wallet}</code><p>${(amount/1000000n).toLocaleString()}.${String(amount%1000000n).padStart(6,"0")} Node²</p>
          <strong>${row.count?"Tasks "+row.start+"–"+(row.start+row.count-1):"No assigned tasks"}</strong>
          <div><button>Download proof</button></div>`;
        card.querySelector("button").onclick=()=>download(row.proof,"balance-"+row.wallet);
        out.append(card);
      }
    } catch(e){if(generation===id)out.textContent=e.message;}
  });
}
