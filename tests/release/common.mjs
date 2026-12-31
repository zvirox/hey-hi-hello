// Invoke npm's JS entry point to avoid shell quoting and Windows .cmd differences.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
export const pkg = readJson("package.json");
export const dir = path.resolve("release-evidence");
export const tarball = path.join(dir, `${pkg.name}-${pkg.version}.tgz`);
export const integrity = (file) =>
  `sha512-${createHash("sha512").update(fs.readFileSync(file)).digest("base64")}`;
export function npm(args, cwd = process.cwd()) {
  const cli = process.env.npm_execpath;
  assert(cli && path.isAbsolute(cli), "Run via npm run release:verify");
  return execFileSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 4194304,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}
export function save(file, value) {
  fs.writeFileSync(path.join(dir, file), `${JSON.stringify(value, null, 2)}\n`);
}
