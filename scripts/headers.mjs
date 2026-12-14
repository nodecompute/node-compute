import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, existsSync, rmSync, renameSync, mkdtempSync } from "node:fs";

const dependencies = [
  ["cmuparlay/PAM", "3574543ad84c34acb22edbeecb9d11a97a5eb87d", "088861d3a3cd0acaa828d115d718993cef3861fb56a4f7be6f97a736eeabff93"],
  ["ParAlg/CPAM", "049ad573ef5844a7f4e59c92111749df1da7b6ba", "6a478cf39932addfbd986f4ff8a944563ec42507f31a1b86f4fbfe9674608612"],
  ["cmuparlay/parlaylib", "51017699dcc421f80479cdb238d3092233ad0d26", "4f2fc759c1ca474db2f45585ee2300997a128d48fba79bf47aaa579aa8858ee8"],
];

mkdirSync(".native", { recursive: true });
for (const [repo, revision, digest] of dependencies) {
  const name = repo.split("/")[1];
  const archive = `.native/${digest}.tgz`;
  const tmp = mkdtempSync(".native/build-");
  try {
    const cached = existsSync(archive);
    const file = cached ? archive : tmp + "/source.tgz";
    if (!cached) execFileSync("curl", [
      "-fsS", "--retry", "3", "--max-time", "90", "-o", file,
      `https://codeload.github.com/${repo}/tar.gz/${revision}`,
    ], { stdio: "inherit" });
    if (createHash("sha256").update(readFileSync(file)).digest("hex") !== digest)
      throw Error("Archive digest mismatch for " + repo);
    if (!cached) renameSync(file, archive);
    execFileSync("tar", ["-xzf", archive, "-C", tmp, name + "-" + revision + "/include"]);
    rmSync(".native/" + name, { recursive: true, force: true });
    renameSync(tmp + "/" + name + "-" + revision, ".native/" + name);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
