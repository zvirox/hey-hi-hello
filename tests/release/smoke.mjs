// No shell, no global installs. npm may fetch packages. Only --model opts into
// the separate pinned model download. All other CLI calls preload offline.cjs.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dir, integrity, npm, pkg, readJson, save, tarball } from "./common.mjs";

const previous = "1.3.0";
const previousIntegrity =
  "sha512-Gtzso0nFl6nr+ZbEnbu42hUm89bYm+8IFnWphujOicOqyOUAKNKARwOSKy95412ODxqwPhhaDlU/WJLV1N7U8w==";
const report = readJson(path.join(dir, "package-report.json"));
assert.equal(report.integrity, integrity(tarball));
assert.equal(report.version, pkg.version);
if (process.env.HHH_EXPECTED_INTEGRITY !== undefined)
  assert.equal(report.integrity, process.env.HHH_EXPECTED_INTEGRITY);
const runtime = process.env.HHH_TEST_NODE || process.execPath;
const version = execFileSync(runtime, ["--version"], { encoding: "utf8", timeout: 10000 }).trim();
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hhh smoke ü-")));
const prefix = path.join(root, "consumer");
const home = path.join(root, "user home");
const cwd = path.join(root, "project");
const xdg = path.join(home, "XDG config");
const codex = path.join(home, "Codex data");
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  APPDATA: path.join(home, "AppData"),
  XDG_CONFIG_HOME: xdg,
  CODEX_HOME: codex,
  HEY_HI_HELLO_CONFIG: "",
  VITEST: "",
  PATH: path.dirname(runtime),
};
const installed = path.join(prefix, "node_modules", pkg.name);
const cli = path.join(installed, "dist/cli.js");
const guard = path.resolve("tests/release/offline.cjs");
const prompt = "Build responsive React frontend UI components with CSS";
const withModel = process.argv.includes("--model");
function run(args, input = "", online = false) {
  return execFileSync(runtime, [...(online ? [] : ["--require", guard]), cli, ...args], {
    cwd,
    env,
    input,
    encoding: "utf8",
    timeout: online ? 240000 : 30000,
    maxBuffer: 4194304,
  }).trim();
}
function json(...args) {
  return JSON.parse(run([...args, "--json"]));
}
function install(file, expected) {
  npm(
    [
      "install",
      "--prefix",
      prefix,
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      "--save-exact",
      file,
    ],
    prefix,
  );
  assert.equal(run(["--version"]), expected);
  const shim = path.join(
    prefix,
    "node_modules/.bin",
    pkg.name + (process.platform === "win32" ? ".cmd" : ""),
  );
  fs.accessSync(shim, fs.constants.X_OK);
  assert.equal(npm(["exec", "--offline", "--", pkg.name, "--version"], prefix), expected);
}
function rank(...flags) {
  const result = json("rank", prompt, ...flags);
  assert(
    result.ok && result.selected.some((item) => item.skill.id === "frontend-ui"),
    JSON.stringify({
      flags,
      discovered: result.discoveredCount,
      eligible: result.eligibleCount,
      selected: result.selected.map((item) => item.skill.id),
      nearMisses: result.nearMisses.map((item) => [item.skill?.id, item.score]),
      deferred: result.deferred.map((item) => [item.skill?.id, item.reason]),
      scan: result.scan,
      retrieval: result.retrieval,
    }),
  );
}
function refresh(expected) {
  assert.equal(json("init", "--refresh").ok, true);
  const entry = fs.readFileSync(path.join(home, ".agents/skills/hey-hi-hello/SKILL.md"), "utf8");
  assert(entry.includes(`<!-- hey-hi-hello v${expected} -->`));
  assert(entry.includes("cli.js"));
  rank();
}
const hooks = ["claude", "codex", "opencode", "antigravity"];
const hookFile = path.join(codex, "hooks.json");
const plugin = path.join(xdg, "opencode/plugins/hey-hi-hello/index.ts");
const other = { type: "command", command: "echo retained" };
function checkHosts(configured) {
  const { agents } = json("agents");
  assert.deepEqual(agents.map((a) => a.agent).sort(), [...hooks, "cursor"].sort());
  for (const { agent, routing, capabilities } of agents) {
    const manual = agent === "cursor";
    assert.equal(
      routing.hook,
      manual ? "unsupported" : configured ? "configured" : "not_configured",
    );
    assert.equal(routing.automatic === null, manual);
    assert.equal(routing.requiresTrustStep, agent === "codex");
    assert.equal(
      capabilities.activationVerification,
      agent === "opencode" ? "skill_tool_result" : "not_verifiable",
    );
  }
}

function checkRecovery() {
  const id = "recovery-fixture";
  const source = path.join(home, ".claude/skills", id);
  const vault = path.join(home, ".hey-hi-hello/vault");
  const moved = path.join(vault, "claude", id);
  const journal = path.join(vault, ".transaction.json");
  const entry = "---\nname: recovery-fixture\ndescription: Temporary recovery test\n---\n";
  const bytes = Buffer.from([0, 255, 13, 10, 128]);
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, "SKILL.md"), entry);
  fs.writeFileSync(path.join(source, "data.bin"), bytes);
  const interrupted = spawnSync(
    runtime,
    [
      "--require",
      guard,
      "--require",
      path.resolve("tests/release/interrupt.cjs"),
      cli,
      "vault",
      "move",
      id,
      "--yes",
      "--json",
    ],
    { cwd, env, encoding: "utf8", timeout: 30000 },
  );
  assert.equal(interrupted.status, 71, interrupted.stderr || interrupted.stdout);
  assert(!fs.existsSync(source));
  const before = fs.readFileSync(journal);
  const preview = json("vault", "recover");
  assert.equal(preview.lock, "stale");
  assert.equal(preview.mode, "dry-run");
  assert.equal(preview.decision, "commit");
  assert(preview.operationId);
  assert.deepEqual(fs.readFileSync(journal), before);
  assert.deepEqual(fs.readFileSync(path.join(moved, "data.bin")), bytes);
  const applied = json("vault", "recover", "--yes");
  assert.equal(applied.operationId, preview.operationId);
  assert.equal(applied.decision, "commit");
  assert.equal(applied.mode, "applied");
  assert(!fs.existsSync(journal));
  assert.equal(json("vault", "verify").checked, 1);
  assert.equal(json("vault", "restore", id, "--yes").changed, 1);
  assert.equal(fs.readFileSync(path.join(source, "SKILL.md"), "utf8"), entry);
  assert.deepEqual(fs.readFileSync(path.join(source, "data.bin")), bytes);
  assert(!fs.existsSync(moved));
  const final = json("vault", "verify");
  assert(final.ok && final.checked === 0 && final.lock === "free");
  assert.equal(json("vault", "recover").decision, "none");
  console.log("Interrupted installed CLI, recovered, verified and restored original bytes");
}
function installHooks() {
  for (const agent of hooks) {
    const result = json("init", "--hook", agent);
    assert.equal(result.hooks[0].agent, agent);
    assert(["installed", "updated", "unchanged"].includes(result.hooks[0].status));
  }
  assert(fs.existsSync(plugin));
  assert(fs.readFileSync(hookFile, "utf8").includes("hook --agent codex"));
  assert(!fs.existsSync(path.join(home, ".codex/hooks.json")));
}
function uninstall(checkCandidate = false) {
  for (const agent of hooks)
    assert.equal(json("init", "--hook", agent, "--remove").hooks[0].status, "removed");
  assert(!fs.existsSync(plugin));
  if (checkCandidate) checkHosts(false);
  assert.deepEqual(
    readJson(hookFile).hooks.UserPromptSubmit.flatMap((group) => group.hooks),
    [other],
  );
  npm(
    ["uninstall", "--prefix", prefix, "--ignore-scripts", "--no-audit", "--no-fund", pkg.name],
    prefix,
  );
  assert(!fs.existsSync(installed));
  assert(fs.existsSync(path.join(cwd, ".agents/skills/frontend-ui/SKILL.md")));
}
try {
  fs.mkdirSync(codex, { recursive: true });
  fs.mkdirSync(prefix);
  fs.writeFileSync(path.join(prefix, "package.json"), '{"name":"hhh-consumer","private":true}');
  fs.writeFileSync(hookFile, JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [other] }] } }));
  fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
  const fixture = fs.readFileSync("tests/eval/skills/frontend-ui/SKILL.md");
  const target = path.join(cwd, ".agents/skills/frontend-ui/SKILL.md");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, fixture);
  assert.deepEqual(fs.readFileSync(target), fixture);
  const mixed = path.join(cwd, ".agents/skills/mixed-case");
  fs.mkdirSync(mixed, { recursive: true });
  fs.writeFileSync(
    path.join(mixed, "sKiLl.Md"),
    "---\nname: mixed-case\ndescription: Inspect letter casing\n---\nFixture\n",
  );
  install(tarball, pkg.version);
  checkHosts(false);
  rank("--no-cache");
  assert(
    json("rank", "use skill mixed-case").selected.some((item) => item.skill.id === "mixed-case"),
  );
  console.log(`Clean install on ${process.platform} ${version}`);
  rank();
  assert(json("init", "--agents", "codex").installed.some((item) => item.agent === "codex"));
  refresh(pkg.version);
  installHooks();
  checkHosts(true);
  assert(fs.readFileSync(plugin, "utf8").includes("opencode-admission-v2"));
  for (const { agent, input, channel } of readJson("tests/hosts/events.json")) {
    const output = run(
      ["hook", "--agent", agent, ...(channel === "plugin-json" ? ["--plugin-json"] : [])],
      JSON.stringify({ ...input, cwd }),
    );
    if (channel === "manual") assert.equal(output, "");
    else assert(output.includes("frontend-ui"), agent);
  }
  assert.equal(json("model", "install").action, "preview");
  assert.equal(json("model", "status").installed, false);
  assert.equal(
    json("rank", prompt, "--strategy", "hybrid").retrieval.fallback,
    "model_unavailable",
  );
  if (withModel) {
    assert(JSON.parse(run(["model", "install", "--yes", "--json"], "", true)).installed);
    assert(json("model", "status").installed);
    assert(json("index", "rebuild").embedded > 0);
    assert.equal(json("rank", prompt, "--strategy", "hybrid").retrieval.used, "hybrid");
    assert.equal(json("model", "remove", "--yes").installed, false);
    assert.equal(
      json("rank", prompt, "--strategy", "hybrid").retrieval.fallback,
      "model_unavailable",
    );
  }
  checkRecovery();
  uninstall(true);
  console.log("Clean install, offline routing, host events, hook removal and uninstall passed");
  npm(["pack", `${pkg.name}@${previous}`, "--ignore-scripts", "--pack-destination", root], root);
  const old = path.join(root, `${pkg.name}-${previous}.tgz`);
  assert.equal(integrity(old), previousIntegrity, "Unexpected prior package");
  install(old, previous);
  installHooks();
  refresh(previous);
  install(tarball, pkg.version);
  refresh(pkg.version);
  assert(fs.readFileSync(plugin, "utf8").includes("opencode-admission-v2"));
  install(old, previous);
  refresh(previous);
  assert(!fs.readFileSync(plugin, "utf8").includes("opencode-admission-v2"));
  uninstall();
  save(`smoke-${process.platform}-${version}${withModel ? "-model" : ""}.json`, {
    platform: process.platform,
    arch: process.arch,
    node: version,
    previous,
    version: pkg.version,
    integrity: report.integrity,
    recovery: "interrupted, reconciled and restored",
    hostRegistration: "five adapters checked before, during and after hook setup",
    model: withModel ? "installed, ranked and removed" : "preview and fallback",
    passed: true,
  });
  console.log(`Upgrade ${previous} → ${pkg.version}, rollback, refresh and uninstall passed`);
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
