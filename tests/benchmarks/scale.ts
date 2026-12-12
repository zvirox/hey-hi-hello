#!/usr/bin/env -S node --import=tsx
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { HOOK_MARKER } from "../../src/hook.js";
import { loadIndex, resolveIndexPath, resolveStateDir } from "../../src/index.js";
import { rankSkills } from "../../src/ranker.js";
import { scanSkills } from "../../src/scanner.js";
import type { SkillRecord } from "../../src/types.js";

const script = fileURLToPath(import.meta.url);
const here = path.dirname(script);
const cli = path.resolve(here, "../../dist/cli.js");
const sizes = [134, 442, 1000];
const prompts: string[] = JSON.parse(fs.readFileSync(path.join(here, "prompts.json"), "utf8")).map(
  (entry: { prompt: string }) => entry.prompt,
);
const hookPrompt = "Audit and fix WCAG accessibility issues, keyboard focus and ARIA roles";

function seed(homeDir: string, size: number) {
  const root = path.resolve(here, "../eval/skills");
  const templates = fs
    .readdirSync(root)
    .sort()
    .map((name) => ({
      name,
      text: fs.readFileSync(path.join(root, name, "SKILL.md"), "utf8"),
    }));
  const inventory = path.join(homeDir, ".agents/skills");
  for (let i = 0; i < size; i++) {
    const template = templates[i % templates.length];
    assert(template);
    const id = `${template.name}-${i + 1}`;
    const dir = path.join(inventory, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "SKILL.md"),
      template.text.replace(/^name: .+$/m, `name: ${id}`),
    );
  }
  return inventory;
}

function bytes(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) total += bytes(file);
    if (entry.isFile()) total += fs.statSync(file).size;
  }
  return total;
}

interface Sample {
  ms: number;
  empty?: boolean;
}

function summary(samples: Sample[]) {
  const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
  function percentile(p: number) {
    const value = sorted[Math.ceil(p * sorted.length) - 1];
    assert(value !== undefined && Number.isFinite(value));
    return Number(value.toFixed(2));
  }
  return {
    n: sorted.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    ...(samples[0]?.empty !== undefined && { empty: samples.filter((s) => s.empty).length }),
  };
}

async function measure(queries: string[], run: (prompt: string) => Promise<Sample> | Sample) {
  const samples: Sample[] = [];
  for (const query of queries) samples.push(await run(query));
  return summary(samples);
}

function peakRssMiB() {
  return Number((process.resourceUsage().maxRSS / 1024).toFixed(1));
}

function invoke(
  args: string[],
  input?: string,
  timeout = 30_000,
): Promise<{ ms: number; stdout: string }> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = execFile(process.execPath, [cli, ...args], { timeout }, (error, stdout) => {
      if (error) reject(error);
      else resolve({ ms: performance.now() - start, stdout });
    });
    child.stdin?.on("error", reject);
    child.stdin?.end(input);
  });
}

async function concurrentHooks(cwd: string) {
  const samples: Sample[] = [];
  for (let batch = 0; batch < 5; batch++) {
    const results = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        invoke(
          ["hook", "--agent", "claude"],
          JSON.stringify({
            hook_event_name: "UserPromptSubmit",
            prompt: hookPrompt,
            cwd,
            session_id: `scale-${batch}-${i}`,
          }),
        ),
      ),
    );
    for (const { ms, stdout } of results) {
      // Hooks deliberately exit zero even when routing fails.
      assert(stdout.startsWith(HOOK_MARKER) && stdout.includes("accessibility-audit-"));
      samples.push({ ms, empty: !stdout.trim() });
    }
  }
  return summary(samples);
}

async function lexical(homeDir: string, size: number) {
  const index = resolveIndexPath(homeDir);
  const options = { cwd: homeDir, budgets: {} };
  const scan = () => scanSkills({ homeDir, cwd: homeDir });
  function check(scanResult: ReturnType<typeof scanSkills>) {
    assert.deepEqual(scanResult.issues, []);
    assert.deepEqual(scanResult.collisions, []);
    assert.equal(new Set(scanResult.skills.map((s) => s.id)).size, size);
    assert.equal(loadIndex(index)?.entries.length, size);
  }
  async function cliRank(query: string) {
    const { ms, stdout } = await invoke(["rank", query, "--json"]);
    assert(stdout.trim(), "CLI rank returned no JSON");
    const result = JSON.parse(stdout);
    assert.equal(result.discoveredCount, size);
    assert(Array.isArray(result.selected));
    return { ms, empty: result.selected.length === 0 };
  }

  const subset = prompts.filter((_, i) => i % 5 === 0);
  const coldCli = await measure(subset, async (query) => {
    fs.rmSync(index, { force: true });
    const sample = await cliRank(query);
    assert.equal(loadIndex(index)?.entries.length, size);
    return sample;
  });
  const stamp = fs.statSync(index).mtimeMs;
  const warmCli = await measure(subset, cliRank);
  assert.equal(fs.statSync(index).mtimeMs, stamp, "CLI rebuilt the warm index");
  const rebuild = await measure(subset, () => {
    fs.rmSync(index, { force: true });
    const start = performance.now();
    const result = scan();
    const ms = performance.now() - start;
    check(result);
    return { ms };
  });
  const inventory = scan();
  check(inventory);
  const warmStamp = fs.statSync(index).mtimeMs;
  const rank = (prompt: string, skills: SkillRecord[]) => rankSkills(prompt, skills, options);
  rank(hookPrompt, inventory.skills);
  const warm = await measure(prompts, (prompt) => {
    const start = performance.now();
    const result = scan();
    const { selected } = rank(prompt, result.skills);
    const ms = performance.now() - start;
    assert.equal(result.skills.length, size);
    return { ms, empty: selected.length === 0 };
  });
  const rankOnly = await measure(prompts, (prompt) => {
    const start = performance.now();
    const { selected } = rank(prompt, inventory.skills);
    return { ms: performance.now() - start, empty: selected.length === 0 };
  });
  const hooks = await concurrentHooks(homeDir);
  assert.equal(fs.statSync(index).mtimeMs, warmStamp, "Warm scan or hook rebuilt the index");
  return {
    coldCli,
    warmCli,
    rebuild,
    warm,
    rankOnly,
    hooks,
    indexBytes: fs.statSync(index).size,
    peakRssMiB: peakRssMiB(),
  };
}

async function hybrid(cwd: string, modelHome: string, size: number) {
  const started = performance.now();
  const { loadProvider } = await import("../../src/model-runtime.js");
  const { rankHybrid } = await import("../../src/hybrid.js");
  const provider = await loadProvider(modelHome);
  const loadMs = Number((performance.now() - started).toFixed(2));
  const homeDir = fs.mkdtempSync(path.join(cwd, "vectors-"));
  async function query(prompt: string, state: "cold" | "warm" | "rebuild") {
    if (state === "cold") fs.rmSync(resolveStateDir(homeDir), { recursive: true, force: true });
    const start = performance.now();
    const { skills } = scanSkills({ cwd, homeDir: cwd });
    const { selected, retrieval } = await rankHybrid(
      prompt,
      skills,
      { cwd, budgets: {} },
      provider,
      { homeDir, rebuild: state === "rebuild" },
    );
    const ms = performance.now() - start;
    assert.equal(skills.length, size);
    assert.equal(retrieval.used, "hybrid", "Lexical fallback is not a hybrid measurement");
    assert.equal(retrieval.reused, state === "warm" ? size : 0);
    assert.equal(retrieval.embedded, state === "warm" ? 0 : size);
    return { ms, empty: selected.length === 0 };
  }
  const cold = await measure(prompts.slice(0, 3), (prompt) => query(prompt, "cold"));
  const warm = await measure(prompts, (prompt) => query(prompt, "warm"));
  const rebuild = await query(hookPrompt, "rebuild");
  const { model, revision, tokenizer, pooling, dimensions } = provider;
  return {
    model,
    revision,
    tokenizer,
    pooling,
    dimensions,
    loadMs,
    cold,
    warm,
    rebuildMs: Number(rebuild.ms.toFixed(2)),
    vectorBytes: bytes(homeDir),
    modelBytes: bytes(path.join(resolveStateDir(modelHome), "models")),
    peakRssMiB: peakRssMiB(),
  };
}

// Measure the actual process boundary, including a fresh model verification
// and session per query. Write only to the benchmark's disposable HOME.
async function hybridCli(home: string, modelHome: string, size: number) {
  const { verifiedModel, modelStatus } = await import("../../src/model-installer.js");
  const { files } = verifiedModel(modelHome);
  const { directory, revision } = modelStatus(home);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  for (const [name, data] of Object.entries(files)) {
    fs.writeFileSync(path.join(directory, name), data, { flag: "wx", mode: 0o600 });
  }
  const rebuild = await invoke(["index", "rebuild", "--json"], undefined, 600_000);
  assert.equal(JSON.parse(rebuild.stdout).embedded, size);
  const warm = await measure(prompts.slice(0, 20), async (query) => {
    const { ms, stdout } = await invoke(["rank", query, "--strategy", "hybrid", "--json"]);
    const result = JSON.parse(stdout);
    assert.equal(result.discoveredCount, size);
    assert.equal(result.retrieval.used, "hybrid");
    assert.equal(result.retrieval.revision, revision);
    assert.equal(result.retrieval.reused, size);
    assert.equal(result.retrieval.embedded, 0);
    return { ms, empty: result.selected.length === 0 };
  });
  return { revision, rebuildMs: Number(rebuild.ms.toFixed(2)), warm };
}

async function benchmark(size: number, modelHome?: string) {
  const previous = process.cwd();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-scale-"));
  try {
    process.chdir(home);
    for (const key of Object.keys(process.env)) {
      if (!["path", "systemroot"].includes(key.toLowerCase())) delete process.env[key];
    }
    Object.assign(process.env, {
      HOME: home,
      USERPROFILE: home,
      XDG_CONFIG_HOME: path.join(home, ".config"),
      XDG_CACHE_HOME: path.join(home, ".cache"),
      APPDATA: path.join(home, "AppData"),
      CODEX_HOME: path.join(home, ".codex"),
      TMPDIR: home,
      TEMP: home,
      TMP: home,
    });
    assert.equal(os.homedir(), home);
    const inventory = seed(home, size);
    const row = {
      node: process.version,
      os: `${os.platform()} ${os.release()} ${os.arch()}`,
      cpu: os.cpus()[0]?.model,
      parallelism: os.availableParallelism(),
      memoryMiB: Math.round(os.totalmem() / 1024 ** 2),
      skills: size,
      fixtureBytes: bytes(inventory),
      ...(values["hybrid-cli"] && modelHome
        ? { hybridCli: await hybridCli(home, modelHome, size) }
        : {
            lexical: await lexical(home, size),
            ...(modelHome && { hybrid: await hybrid(home, modelHome, size) }),
          }),
    };
    console.log(JSON.stringify(row));
  } finally {
    process.chdir(previous);
    fs.rmSync(home, { recursive: true, force: true });
  }
}

const { values } = parseArgs({
  options: {
    size: { type: "string" },
    "model-home": { type: "string" },
    "hybrid-cli": { type: "boolean" },
  },
});
assert(fs.existsSync(cli), "Build dist/cli.js before benchmarking");
const modelHome =
  values["model-home"] === undefined ? undefined : fs.realpathSync(values["model-home"]);
assert(!values["hybrid-cli"] || modelHome, "--hybrid-cli requires --model-home");
if (modelHome !== undefined) {
  const relative = path.relative(fs.realpathSync(os.tmpdir()), modelHome);
  assert(
    relative &&
      !relative.startsWith("..") &&
      !path.isAbsolute(relative) &&
      fs.statSync(modelHome).isDirectory(),
    "Use a dedicated temporary model home under the system temp directory",
  );
}
if (values.size !== undefined) {
  const size = Number(values.size);
  assert(sizes.includes(size), "Expected --size 134, 442 or 1000");
  await benchmark(size, modelHome);
} else {
  // A fresh process for each inventory keeps RSS high-water marks independent.
  for (const size of sizes) {
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", script, ...process.argv.slice(2), "--size", String(size)],
      { stdio: "inherit" },
    );
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `Benchmark failed at ${size} skills`);
  }
}
