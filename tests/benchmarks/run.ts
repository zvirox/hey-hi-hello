/**
 * Benchmark evaluation on synthetic skills (no private data).
 *
 *   npm run benchmark   (builds dist first, for the cold-start spawns)
 *
 * Runs the real pipeline (scan + rank) against tests/eval/skills, the
 * same fixture corpus as `npm run eval`, with the 50-prompt human-curated
 * benchmark set in this directory across 11 domains (rust,
 * typescript-apis, kotlin-android, ui-ux, security, debugging,
 * performance, databases, linux-packaging, ci-cd, architecture).
 *
 * Metrics, per prompt:
 * - Precision@5 / Recall@5 against the expected skill set, from the raw
 *   top-5 ranking (score floor removed so ranking quality is measured,
 *   not the floor's mercy).
 * - Hit@1 / Hit@3 for comparability with the eval sets.
 * - False activation: the production rank (floor 55) returns at least
 *   one skill, none of them expected. Empty rate is reported separately.
 * - In-process latency: mean + p95 of rankSkills' own timing.
 * - Cold-start latency: median wall clock of spawned CLI `rank` runs
 *   with the index cache deleted (3 runs, dist/cli.js).
 *
 * The held-out set (tests/eval/heldout) is the guardrail: tuning changes
 * justified by this benchmark must not be derived from held-out misses.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rankSkills } from "../../src/ranker.js";
import { scanSkills } from "../../src/scanner.js";

interface BenchmarkCase {
  prompt: string;
  expected: string[];
  domain: string;
}

const TOP_K = 5;
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const skillsDir = path.join(repoRoot, "tests/eval/skills");
const cases = JSON.parse(
  fs.readFileSync(path.join(here, "prompts.json"), "utf8"),
) as BenchmarkCase[];

const home = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-bench-home-"));
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-bench-cwd-"));

function pct(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function coldStartMs(): number | null {
  const cli = path.join(repoRoot, "dist/cli.js");
  if (!fs.existsSync(cli)) return null;
  const coldHome = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-bench-cold-"));
  try {
    fs.mkdirSync(path.join(coldHome, ".agents/skills"), { recursive: true });
    fs.cpSync(skillsDir, path.join(coldHome, ".agents/skills"), { recursive: true });
    const env = {
      ...process.env,
      HOME: coldHome,
      USERPROFILE: coldHome,
      XDG_CONFIG_HOME: path.join(coldHome, ".config"),
      CODEX_HOME: "",
    };
    Reflect.deleteProperty(env, "HEY_HI_HELLO_CONFIG");
    const walls: number[] = [];
    for (let run = 0; run < 3; run++) {
      fs.rmSync(path.join(coldHome, ".hey-hi-hello/index.json"), { force: true });
      const started = performance.now();
      const result = spawnSync(
        process.execPath,
        [cli, "rank", "design an accessible settings dashboard", "--json", "--top", "1"],
        { cwd: coldHome, env, encoding: "utf8", timeout: 30_000 },
      );
      walls.push(performance.now() - started);
      if (result.status !== 0) return null;
    }
    return median(walls);
  } finally {
    fs.rmSync(coldHome, { recursive: true, force: true });
  }
}

try {
  const scan = scanSkills({ cwd, homeDir: home, customPaths: [skillsDir], useCache: false });
  const known = new Set(scan.skills.map((skill) => skill.id));

  const unknown = cases.flatMap((entry) =>
    entry.expected.filter((id) => !known.has(id)).map((id) => `${id} (for "${entry.prompt}")`),
  );
  if (unknown.length > 0) {
    console.error(`Unknown expected skill(s):\n  ${unknown.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    let precisionSum = 0;
    let recallSum = 0;
    let hit1 = 0;
    let hit3 = 0;
    let falseActivations = 0;
    let empties = 0;
    const latencies: number[] = [];
    const misses: string[] = [];
    const byDomain = new Map<
      string,
      { n: number; precision: number; recall: number; hits: number }
    >();

    for (const entry of cases) {
      const raw = rankSkills(entry.prompt, scan.skills, { topK: TOP_K, minScore: 0, cwd });
      const production = rankSkills(entry.prompt, scan.skills, { topK: TOP_K, cwd });
      latencies.push(raw.inProcessRankMs);

      const rawIds = raw.selected.map((item) => item.skill.id);
      const hits = rawIds.filter((id) => entry.expected.includes(id)).length;
      const precision = hits / TOP_K;
      const recall = hits / entry.expected.length;
      precisionSum += precision;
      recallSum += recall;
      if (rawIds[0] !== undefined && entry.expected.includes(rawIds[0])) hit1++;
      if (rawIds.slice(0, 3).some((id) => entry.expected.includes(id))) hit3++;

      const productionIds = production.selected.map((item) => item.skill.id);
      if (productionIds.length === 0) {
        empties++;
      } else if (!productionIds.some((id) => entry.expected.includes(id))) {
        falseActivations++;
      }

      const domain = byDomain.get(entry.domain) ?? { n: 0, precision: 0, recall: 0, hits: 0 };
      domain.n++;
      domain.precision += precision;
      domain.recall += recall;
      if (rawIds.slice(0, 3).some((id) => entry.expected.includes(id))) domain.hits++;
      byDomain.set(entry.domain, domain);

      if (hits === 0) {
        misses.push(
          `- [${entry.domain}] "${entry.prompt}"\n    expected: ${entry.expected.join(", ")}\n    got:      ${rawIds.slice(0, 3).join(", ") || "(nothing)"}`,
        );
      }
    }

    const total = cases.length;
    latencies.sort((a, b) => a - b);
    const meanLatency = latencies.reduce((sum, value) => sum + value, 0) / latencies.length;
    const p95Latency = latencies[Math.ceil(latencies.length * 0.95) - 1] ?? 0;
    const cold = coldStartMs();

    if (process.argv.includes("--record")) {
      if (cold === null) throw new Error("A complete CLI measurement is required");
      const record = {
        schema: 1,
        measuredAt: new Date().toISOString(),
        packageVersion: JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"))
          .version,
        host: {
          os: os.platform(),
          release: os.release(),
          arch: os.arch(),
          cpu: os.cpus()[0]?.model,
          logicalCpus: os.cpus().length,
          ramMiB: Math.round(os.totalmem() / 1048576),
          node: process.version,
        },
        promptsSha256: createHash("sha256")
          .update(fs.readFileSync(path.join(here, "prompts.json")))
          .digest("hex"),
        skillsSha256: fs
          .readFileSync(path.join(repoRoot, "tests/eval/FIXTURES.sha256"), "utf8")
          .match(/^[a-f0-9]{64}/m)?.[0],
        method: {
          topK: TOP_K,
          rawMinimumScore: 0,
          latency: "raw rank, nearest-rank p95",
          cold: "median of three fresh CLI rank processes without an index",
        },
        skills: scan.skills.length,
        total,
        hit1,
        hit3,
        empties,
        falseActivations,
        meanMs: Number(meanLatency.toFixed(2)),
        p95Ms: Number(p95Latency.toFixed(2)),
        coldMedianMs: Number(cold.toFixed(1)),
      };
      fs.writeFileSync(
        path.join(here, "results/curated-v1.json"),
        `${JSON.stringify(record, null, 2)}\n`,
      );
    }
    console.log(`Benchmark: ${total} prompts, ${scan.skills.length} synthetic skills`);
    console.log(
      `Precision@5: ${pct(precisionSum / total)}  Recall@5: ${pct(recallSum / total)}  ` +
        `Hit@1: ${pct(hit1 / total)}  Hit@3: ${pct(hit3 / total)}`,
    );
    console.log(
      `False-activation rate: ${pct(falseActivations / total)} (${falseActivations}/${total})  Empty: ${pct(empties / total)} (${empties}/${total})`,
    );
    console.log(
      `In-process rank latency: mean ${meanLatency.toFixed(2)} ms, p95 ${p95Latency.toFixed(2)} ms`,
    );
    console.log(
      cold === null
        ? "Cold-start latency: skipped (dist/cli.js missing; run npm run build)"
        : `Cold-start latency (cache-miss CLI rank, median of 3): ${cold.toFixed(1)} ms`,
    );
    console.log("\nPer-domain (Recall@5 / Hit@3):");
    for (const [domain, stats] of [...byDomain.entries()].sort()) {
      console.log(
        `  ${domain.padEnd(18)} n=${stats.n}  R@5 ${pct(stats.recall / stats.n)}  Hit@3 ${pct(stats.hits / stats.n)}`,
      );
    }
    if (misses.length > 0) {
      console.log(`\nMisses (no expected skill in raw top-${TOP_K}):\n${misses.join("\n")}`);
    }
  }
} finally {
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(cwd, { recursive: true, force: true });
}
