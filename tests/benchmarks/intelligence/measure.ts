// Build one disposable CLI with a guarded test seam. Never edit src or dist.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "tsup";
import { resolveIndexPath } from "../../../src/index.js";
import { seed } from "../inventory.js";
import prompts from "../prompts.json" with { type: "json" };

const binary = process.argv[2];
assert(binary && path.isAbsolute(binary));
assert.equal(prompts.length, 50);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-c1-"));
const hash = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
type Sample = Record<string, number>;
function summary(samples: Sample[]) {
  return Object.fromEntries(
    Object.keys(samples[0] ?? {}).map((key) => {
      const values = samples.map((s) => Number(s[key])).sort((a, b) => a - b);
      assert(values.every(Number.isFinite));
      return [
        key,
        [50, 95, 99].map((p) =>
          Number(values[Math.ceil((values.length * p) / 100) - 1]?.toFixed(3)),
        ),
      ];
    }),
  );
}
function patch(file: string, from: string, to: string) {
  const f = path.join(tmp, "src", file);
  const data = fs.readFileSync(f, "utf8");
  assert.equal(data.split(from).length, 2, "Expected a unique test seam");
  fs.writeFileSync(f, data.replace(from, to));
}
try {
  fs.cpSync("src", path.join(tmp, "src"), { recursive: true });
  fs.symlinkSync(path.resolve("node_modules"), path.join(tmp, "node_modules"), "junction");
  fs.copyFileSync("package.json", path.join(tmp, "package.json"));
  for (const name of ["reference", "protocol", "trial"])
    fs.copyFileSync(
      `tests/benchmarks/intelligence/${name}.ts`,
      path.join(tmp, "src", `${name}.ts`),
    );
  patch("trial.ts", "../../../src/lexical-tokenizer.js", "./lexical-tokenizer.js");
  patch(
    "ranker.ts",
    "return selectRanking(prepared, scored);",
    `const probe=trial(query,scored);
 const result=selectRanking(prepared,probe.rows);if(process.env.C1_PROFILE)probe.report();return result;`,
  );
  fs.appendFileSync(path.join(tmp, "src/ranker.ts"), '\nimport {trial} from "./trial.js";\n');
  patch(
    "cli.ts",
    "if (opts.stdin && prompt !== undefined)",
    "if(process.env.C1_PROFILE)console.error(JSON.stringify([globalThis.start,performance.now()])); if (opts.stdin && prompt !== undefined)",
  );
  const outDir = path.join(tmp, "dist");
  await build({
    config: false,
    entry: [path.join(tmp, "src/cli.ts")],
    outDir,
    format: ["esm"],
    target: "node20",
    silent: true,
  });
  const cli = path.join(outDir, "cli.js");
  const control = path.resolve("dist/cli.js");
  const launcher = path.join(tmp, "start.mjs");
  fs.writeFileSync(launcher, "globalThis.start=performance.now();");
  console.log(
    JSON.stringify({
      schema: 1,
      platform: os.platform(),
      arch: os.arch(),
      kernel: os.release(),
      cpu: os.cpus()[0]?.model,
      ram: os.totalmem(),
      node: process.version,
      cli: hash(control),
      helper: hash(binary),
      helperBytes: fs.statSync(binary).size,
      prompts: hash("tests/benchmarks/prompts.json"),
    }),
  );
  for (const size of [442, 1000])
    for (const varied of [false, true]) {
      const home = fs.mkdtempSync(path.join(tmp, "catalog-"));
      seed(home, size, varied);
      const env = {
        HOME: home,
        USERPROFILE: home,
        XDG_CONFIG_HOME: path.join(home, ".config"),
        TMPDIR: tmp,
      };
      function run(mode: string, prompt: string, profile = false) {
        const start = performance.now();
        const child = spawnSync(
          process.execPath,
          [
            ...(mode === "control" ? [control] : profile ? ["--import", launcher, cli] : [cli]),
            "rank",
            prompt,
            "--json",
          ],
          {
            cwd: home,
            env: {
              ...env,
              ...(mode === "blood" && { C1_BINARY: binary }),
              ...(profile && { C1_PROFILE: "1" }),
            },
            encoding: "utf8",
            timeout: 3000,
            killSignal: "SIGKILL",
            maxBuffer: 4194304,
          },
        );
        const wall = performance.now() - start;
        assert.equal(child.status, 0, child.stderr || String(child.error));
        const output = JSON.parse(child.stdout);
        assert.equal(output.discoveredCount, size);
        const timing = output.timing;
        const sample: Sample = {
          wall,
          scan: timing.scanMs,
          ranking: timing.inProcessRankMs,
          outer: wall - timing.totalWallClockMs,
        };
        if (!profile) assert.equal(child.stderr, "");
        if (profile) {
          const [startup, stages] = child.stderr.trim().split("\n");
          assert(stages && startup);
          const [boot, entry] = JSON.parse(startup);
          Object.assign(sample, { boot, importsAndInit: entry - boot }, JSON.parse(stages));
        }
        return {
          sample,
          decisions: [
            output.selected,
            output.nearMisses,
            output.deferred,
            output.eligibleCount,
            output.activation.map(
              ({ timestamp: _timestamp, ...event }: Record<string, unknown>) => event,
            ),
            output.context,
            output.dependencyIssues,
          ],
        };
      }
      run("control", "warm index");
      const index = resolveIndexPath(home);
      const stamp = fs.statSync(index).mtimeMs;
      const stages = Object.fromEntries(
        ["ts", "blood"].map((mode) => [
          mode,
          summary(
            prompts
              .filter((_, i) => i % 5 === 0)
              .map(({ prompt }) => run(mode, prompt, true).sample),
          ),
        ]),
      );
      console.log(JSON.stringify({ size, varied, stages }));
      for (let round = 0; round < 3; round++) {
        const runs: Record<string, Sample[]> = { control: [], ts: [], blood: [] };
        for (const [i, { prompt }] of prompts.entries()) {
          const modes = (i + round) % 2 ? ["ts", "blood"] : ["blood", "ts"];
          modes.splice((i + round) % 3, 0, "control");
          let decisions: unknown;
          for (const mode of modes) {
            const result = run(mode, prompt);
            runs[mode]?.push(result.sample);
            if (mode === "control") continue;
            if (decisions) assert.deepEqual(result.decisions, decisions);
            decisions = result.decisions;
          }
        }
        assert.equal(fs.statSync(index).mtimeMs, stamp);
        console.log(
          JSON.stringify({
            size,
            varied,
            round: round + 1,
            pairs: prompts.length,
            metrics: Object.fromEntries(
              Object.entries(runs).map(([mode, data]) => [mode, summary(data)]),
            ),
          }),
        );
      }
    }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
