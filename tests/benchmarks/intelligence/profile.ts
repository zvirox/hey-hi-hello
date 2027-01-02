// Independent stage probe. Inject timing marks only into a private copy.
import assert from "node:assert/strict";
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "tsup";

const home = process.argv[2];
assert(home && path.isAbsolute(home), "Supply a previously verified model home");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-c0-profile-"));
try {
  const src = path.join(tmp, "src");
  fs.cpSync("src", src, { recursive: true });
  fs.symlinkSync(path.resolve("node_modules"), path.join(tmp, "node_modules"), "junction");
  fs.copyFileSync("package.json", path.join(tmp, "package.json"));
  const entry = path.join(src, "model-runtime.ts");
  let source = fs.readFileSync(entry, "utf8");
  for (const [marker, stage] of [
    ["const { directory, files } = verifiedModel", "setup"],
    ["const local = (name:", "verification"],
    ["const session = await ort.", "runtimeAndTokenizer"],
    ["return {\n    ...miniLMIdentity", "session"],
  ] as const) {
    assert.equal(source.split(marker).length, 2);
    source = source.replace(marker, `mark("${stage}");${marker}`);
  }
  fs.writeFileSync(
    entry,
    `${source}
 let last=performance.now();
 const timings={};
 function mark(name){const now=performance.now();timings[name]=Number((now-last).toFixed(3));last=now;}
 const provider=await loadProvider(process.argv[2]);
 for(const stage of ["firstEncode","repeatEncode"]){
 const [v]=await provider.embed(["Improve the settings panel keyboard navigation"]);
 if(!v?.length)throw Error("Missing vector");
 mark(stage);
 }
 console.log(JSON.stringify(timings));
 `,
  );
  const outDir = path.join(tmp, "dist");
  await build({
    config: false,
    entry: [entry],
    format: ["esm"],
    target: "node20",
    silent: true,
    outDir,
  });
  const samples = [];
  for (let i = 0; i < 10; i++) {
    const result: SpawnSyncReturns<string> = spawnSync(
      process.execPath,
      [path.join(outDir, "model-runtime.js"), home],
      {
        cwd: tmp,
        env: { HOME: tmp },
        timeout: 10000,
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    samples.push(JSON.parse(result.stdout));
  }
  console.log(JSON.stringify(samples));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
