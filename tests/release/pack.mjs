// Build twice from a clean dist. Only the verified second archive can advance.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { dir, integrity, npm, pkg, readJson, save, tarball } from "./common.mjs";

fs.mkdirSync(dir, { recursive: true });
const lock = readJson("package-lock.json").packages;
assert.equal(lock[""].version, pkg.version);
assert.deepEqual(lock[""].engines, pkg.engines);
const template = fs.readFileSync("SKILL.md", "utf8");
assert(template.includes(`hey-hi-hello@${pkg.version} rank`));
assert(template.includes(`<!-- hey-hi-hello v${pkg.version} -->`));
const dependencies = Object.entries(lock)
  .filter(([key, value]) => key && !value.dev)
  .map(([key, value]) => {
    assert(
      value.version && value.license && value.integrity,
      `Missing release metadata for ${key}`,
    );
    return {
      path: key,
      version: value.version,
      license: value.license,
      integrity: value.integrity,
    };
  });
const required = [
  "LICENSE",
  "README.md",
  "SKILL.md",
  "package.json",
  "dist/cli.js",
  "dist/hybrid-worker.js",
  "dist/opencode-runtime.js",
];
function build() {
  npm(["run", "build"]);
  const result = JSON.parse(npm(["pack", "--ignore-scripts", "--json", "--pack-destination", dir]));
  const meta = Array.isArray(result) ? result[0] : result[pkg.name];
  assert.equal(meta.filename, path.basename(tarball));
  const files = meta.files.map((entry) => entry.path).sort();
  for (const file of required) assert(files.includes(file), `Missing ${file}`);
  for (const file of files)
    assert(
      required.includes(file) || /^dist\/[\w-]+\.js(?:\.map)?$/.test(file),
      `Unexpected file ${file}`,
    );
  assert.equal(integrity(tarball), meta.integrity);
  return { integrity: meta.integrity, files, bytes: meta.size };
}
const first = build();
const second = build();
assert.deepEqual(second, first, "Clean builds produced different tarballs");
save("package-report.json", {
  name: pkg.name,
  version: pkg.version,
  node: process.version,
  npm: npm(["--version"]),
  ...second,
  dependencies,
});
console.log(
  `Two identical builds · ${second.files.length} files · ${dependencies.length} runtime dependencies\n${second.integrity}`,
);
