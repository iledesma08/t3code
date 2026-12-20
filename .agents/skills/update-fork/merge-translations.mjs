// Union-merge conflicted translation catalogs as text, so upstream's lines stay byte-identical.
// Usage, mid-merge from the repo root: node merge-translations.mjs
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
const git = (...args) =>
  NodeChildProcess.execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const files = git("diff", "--name-only", "--diff-filter=U")
  .split("\n")
  .filter((file) => /\/i18n\/translations\/[^/]+\.json$/.test(file));
const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-i18n-"));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failed = false;
for (const file of files) {
  const text = [1, 2, 3].map((stage) => git("show", `:${stage}:${file}`));
  const paths = ["base", "ours", "theirs"].map((name, i) => {
    const path = NodePath.join(dir, name);
    NodeFS.writeFileSync(path, text[i]);
    return path;
  });
  const [base, ours, theirs] = text.map((value) => JSON.parse(value));
  // Theirs first keeps upstream's order; the seam between the two sides lacks a comma.
  const merged = git("merge-file", "-p", "--union", paths[2], paths[0], paths[1]).replace(
    /([^,{[\s])(\n  ")/g,
    "$1,$2",
  );
  let result;
  try {
    result = JSON.parse(merged);
  } catch (error) {
    console.error(`${file}: needs a manual merge (${error.message})`);
    failed = true;
    continue;
  }
  const wrong = [
    ...new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(result)]),
  ].filter((key) => {
    const expected = same(ours[key], base[key]) ? theirs[key] : ours[key];
    const bothChanged =
      !same(ours[key], base[key]) && !same(theirs[key], base[key]) && !same(ours[key], theirs[key]);
    return bothChanged || !same(result[key], expected);
  });
  if (wrong.length > 0) {
    console.error(`${file}: needs a manual merge of ${wrong.join(", ")}`);
    failed = true;
    continue;
  }
  NodeFS.writeFileSync(file, merged);
  git("add", file);
  console.log(`${file}: merged`);
}
NodeFS.rmSync(dir, { recursive: true });
process.exitCode = failed ? 1 : 0;
