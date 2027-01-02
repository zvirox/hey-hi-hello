import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { groupedCases } from "../../eval/intelligence.js";
import prompts from "../prompts.json" with { type: "json" };

// Assemble only the aggregate files emitted by the four experiment commands.
const dir = process.argv[2];
assert(dir);
const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const [machine, ...runs] = read("timings.jsonl")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const controls = JSON.parse(read("controls.json"));
const parity = JSON.parse(read("parity.json"));
const model = JSON.parse(read("profile.json"));
const stages = runs.filter((r) => r.stages);
const rounds = runs.filter((r) => r.metrics);
assert.equal(model.length, 10);
assert.equal(stages.length, 4);
assert.equal(rounds.length, 12);
assert.equal(controls.reports.length, 3);
assert.equal(parity.decisions, 4);
assert(parity.maxError <= 1e-6);
for (const size of [442, 1000])
  for (const varied of [false, true]) {
    const matches = rounds.filter((r) => r.size === size && r.varied === varied);
    assert.deepEqual(
      matches.map((r) => r.round),
      [1, 2, 3],
    );
    assert.equal(stages.filter((r) => r.size === size && r.varied === varied).length, 1);
    for (const r of matches) {
      assert.equal(r.pairs, prompts.length);
      for (const mode of ["control", "ts", "blood"]) {
        const [p50, p95, p99] = r.metrics[mode].wall;
        assert(p50 > 0 && p50 <= p95 && p95 <= p99);
      }
    }
  }

function fingerprint(root: string, suffix: string) {
  const hash = createHash("sha256");
  for (const file of fs
    .readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(suffix))
    .sort()) {
    hash
      .update(file.split(path.sep).join("/"))
      .update("\0")
      .update(fs.readFileSync(path.join(root, file)))
      .update("\0");
  }
  return hash.digest("hex");
}
assert.equal(
  machine.cli,
  createHash("sha256").update(fs.readFileSync("dist/cli.js")).digest("hex"),
);
const result = JSON.stringify(
  {
    schema: 1,
    machine,
    source: fingerprint("src", ".ts"),
    build: fingerprint("dist", ".js"),
    bloodSource: fingerprint("tests/benchmarks/intelligence/blood", ".blood"),
    fixtures: createHash("sha256")
      .update(fs.readFileSync("tests/benchmarks/intelligence/fixtures.json"))
      .digest("hex"),
    controls,
    parity,
    model,
    units: "ms except peakKiB (Node process only). Arrays in stages and rounds give p50, p95, p99.",
    probeSamplesPerMode: 10,
    stages,
    rounds,
  },
  null,
  2,
);
for (const p of [...prompts, ...groupedCases()])
  assert(!result.includes(p.prompt), "prompt in report");
assert(
  !/[/\\]|"(prompt|query|skillFile|sourcePath|description)"\s*:/.test(result),
  "path or text field in report",
);
console.log(result);
