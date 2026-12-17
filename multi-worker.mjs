import { paths, compare, verifyMulti } from "./multiproof.mjs";
self.onmessage = async ({ data: d }) => {
  try {
    const value = await (d.type === "paths"
      ? paths(d.args)
      : d.type === "compare"
        ? compare(d.items, d.root)
        : verifyMulti(d.proof, d.root));
    self.postMessage({ value });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
