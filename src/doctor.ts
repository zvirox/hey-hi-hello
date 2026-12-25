import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type AgentAdapter, HOOK_ADAPTER_LIST, getAgentAdapter } from "./adapters/index.js";
import { type AppConfig, ConfigError, loadConfig, resolveVaultPath } from "./config.js";
import {
  bundledCliPath,
  currentNodePath,
  isLegacyNpx,
  isNodeLauncher,
  isPinnedNpx,
  parseInvocation,
  realFile,
  resolveNodeOnPath,
  resolvePackageBin,
} from "./executable.js";
import { HOOK_MARKER } from "./hook.js";
import { INDEX_FILE_NAME, loadIndex, resolveStateDir } from "./index.js";
import { agentSkillRoots, packageVersion, parseEntryStamp } from "./init.js";
import type { AgentType } from "./types.js";
import { vaultLock } from "./vault-transaction.js";
import {
  hashPath,
  loadManifest,
  pathExists,
  resolveManifestPath,
  resolveVaultDir,
} from "./vault.js";

export type DoctorStatus = "ok" | "warn" | "fail";

export interface DoctorCheck {
  name: string;
  status: DoctorStatus;
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  config?: {
    path: string;
    exists: boolean;
  };
  checks: DoctorCheck[];
}

export interface DoctorOptions {
  homeDir?: string;
  cwd?: string;
  pathEnv?: string;
  /** Config file; defaults to the platform config path. */
  configPath?: string;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** First line of the entry skill's bash block. */
export function extractInvocation(entrySkillContent: string): string | undefined {
  const block = entrySkillContent.match(/```bash\r?\n([\s\S]*?)```/);
  return block?.[1]?.trim().split("\n")[0]?.trim();
}

type LaunchArgv = [executable: string, ...args: string[]];
type Runnable = { ok: true; detail: string; argv?: LaunchArgv } | { ok: false; detail: string };

/** Resolve a known entry or hook command without executing any recorded shell text. */
export function checkRunnable(
  command: string,
  pathEnv: string = process.env.PATH ?? "",
  cwd: string = process.cwd(),
  expectedAction?: "rank" | "hook",
): Runnable {
  const invocation = parseInvocation(command);
  if (
    invocation === undefined ||
    (expectedAction !== undefined && invocation.action !== expectedAction)
  ) {
    return { ok: false, detail: "unrecognized hey-hi-hello launch command" };
  }
  const { launcher, operand, action, agent } = invocation;
  if (isLegacyNpx(launcher)) {
    if (action === "hook" || !isPinnedNpx(invocation)) {
      return {
        ok: false,
        detail: "npx is only supported in the version-pinned manual entry skill",
      };
    }
    return resolvePackageBin("npx", pathEnv, cwd) !== undefined
      ? { ok: true, detail: "version-pinned npx entry skill" }
      : { ok: false, detail: "could not resolve the npx package entry on PATH" };
  }

  const node = currentNodePath();
  let cli: string | undefined;
  if (isNodeLauncher(launcher)) {
    const recordedNode = /^(?:node|node\.exe)$/.test(launcher)
      ? resolveNodeOnPath(pathEnv, cwd)
      : realFile(launcher, fs.constants.X_OK);
    if (recordedNode !== node) {
      return { ok: false, detail: "the recorded Node launcher does not match this Node runtime" };
    }
    cli = realFile(operand ?? "");
    if (
      cli !== realFile(bundledCliPath()) &&
      cli !== resolvePackageBin("hey-hi-hello", pathEnv, cwd)
    ) {
      cli = undefined;
    }
  } else {
    const legacy = resolvePackageBin("hey-hi-hello", pathEnv, cwd);
    if (
      launcher === "hey-hi-hello" ||
      (process.platform === "win32" && launcher === "hey-hi-hello.cmd")
    ) {
      cli = legacy;
    } else {
      const absoluteBin = realFile(launcher, fs.constants.X_OK);
      if (
        absoluteBin !== undefined &&
        (absoluteBin === legacy || absoluteBin === realFile(bundledCliPath()))
      ) {
        cli = absoluteBin;
      }
    }
  }
  if (cli === undefined)
    return { ok: false, detail: "could not verify the hey-hi-hello entry point" };
  return {
    ok: true,
    detail: cli,
    argv: [node, cli, action, ...(agent === undefined ? [] : ["--agent", agent])],
  };
}

function checkConfig(homeDir: string, configPath?: string): DoctorCheck {
  try {
    const loaded = loadConfig({
      homeDir,
      ...(configPath !== undefined ? { path: configPath } : {}),
    });
    return {
      name: "config",
      status: "ok",
      detail: loaded.exists
        ? `${loaded.path} (valid)`
        : `${loaded.path} (not found; defaults are valid)`,
    };
  } catch (err) {
    return {
      name: "config",
      status: "fail",
      detail: err instanceof ConfigError ? err.message : errorMessage(err),
    };
  }
}

function checkEntrySkills(homeDir: string, cwd: string, pathEnv: string): DoctorCheck {
  const roots = agentSkillRoots(homeDir).filter((root) => fs.existsSync(root.configDir));
  if (roots.length === 0) {
    return { name: "entry skill", status: "warn", detail: "no agent directories detected" };
  }

  const problems: string[] = [];
  const installed: AgentType[] = [];
  for (const root of roots) {
    const file = path.join(root.skillsDir, "hey-hi-hello", "SKILL.md");
    if (!fs.existsSync(file)) {
      problems.push(`${root.agent}: not installed`);
      continue;
    }
    installed.push(root.agent);
    let content: string;
    try {
      content = fs.readFileSync(file, "utf8");
    } catch (err) {
      problems.push(`${root.agent}: unreadable entry skill (${errorMessage(err)})`);
      continue;
    }
    if (content.includes("{{HEY_HI_HELLO_COMMAND}}")) {
      problems.push(`${root.agent}: unrendered command placeholder`);
      continue;
    }
    const invocation = extractInvocation(content);
    if (invocation === undefined) {
      problems.push(`${root.agent}: no runnable command block`);
      continue;
    }
    const runnable = checkRunnable(invocation, pathEnv, cwd, "rank");
    if (!runnable.ok) problems.push(`${root.agent}: ${runnable.detail}`);
  }

  if (problems.length === 0) {
    return {
      name: "entry skill",
      status: "ok",
      detail: `${installed.join(", ")} (${roots.length} agent director${roots.length === 1 ? "y" : "ies"}, command runnable)`,
    };
  }
  return {
    name: "entry skill",
    status: installed.length === 0 ? "warn" : "fail",
    detail: `${problems.join("; ")} (run \`hey-hi-hello init --yes\`)`,
  };
}

function checkEntryVersion(homeDir: string): DoctorCheck {
  const name = "entry skill version";
  const current = packageVersion();
  const stale: string[] = [];
  let installedCount = 0;
  for (const root of agentSkillRoots(homeDir)) {
    const file = path.join(root.skillsDir, "hey-hi-hello", "SKILL.md");
    if (!fs.existsSync(file)) continue;
    installedCount++;
    let stamp: string | null = null;
    try {
      stamp = parseEntryStamp(fs.readFileSync(file, "utf8"));
    } catch {
      stamp = null;
    }
    if (stamp !== current) {
      stale.push(`${root.agent} stamp ${stamp ?? "missing"} (expected v${current})`);
    }
  }

  if (installedCount === 0) {
    return {
      name,
      status: "warn",
      detail: "no entry skill installed (run `hey-hi-hello init --yes`)",
    };
  }
  if (stale.length === 0) {
    return {
      name,
      status: "ok",
      detail: `all ${installedCount} installed ${installedCount === 1 ? "copy" : "copies"} at v${current}`,
    };
  }
  const [first, ...rest] = stale;
  return {
    name,
    status: "warn",
    detail: `${first}${rest.length > 0 ? ` (+${rest.length} more)` : ""} — run \`hey-hi-hello init --refresh\``,
  };
}

function checkCommandHook(
  adapter: AgentAdapter,
  homeDir: string,
  cwd: string,
  pathEnv: string,
): DoctorCheck {
  const name = adapter.doctorCheckName;
  let commands: string[];
  try {
    commands = adapter.listCommands(homeDir);
  } catch (err) {
    return { name, status: "fail", detail: errorMessage(err) };
  }

  if (commands.length === 0) {
    return { name, status: "warn", detail: adapter.installHint };
  }

  let launch: { argv: LaunchArgv; command: string } | undefined;
  for (const command of commands) {
    const runnable = checkRunnable(command, pathEnv, cwd, "hook");
    if (!runnable.ok || runnable.argv === undefined) {
      return {
        name,
        status: "fail",
        detail: `${runnable.detail} (run \`hey-hi-hello init --refresh\`)`,
      };
    }
    launch ??= { argv: runnable.argv, command };
  }

  if (launch === undefined) return { name, status: "fail", detail: "no runnable hook command" };
  const [node, ...args] = launch.argv;
  const prompt = "design an accessible settings dashboard";
  const event =
    adapter.id === "antigravity"
      ? { hookEventName: "PreInvocation", invocationNum: 0, cwd, lastUserInput: prompt }
      : { hook_event_name: "UserPromptSubmit", cwd, prompt };
  const executed = spawnSync(node, args, {
    encoding: "utf8",
    timeout: 15_000,
    // Diagnose the home we were asked about, not the caller's real one.
    env: {
      ...process.env,
      HOME: homeDir,
      USERPROFILE: homeDir,
      HEY_HI_HELLO_HOOK_PROBE: "1",
    },
    input: JSON.stringify(event),
  });
  if (executed.error !== undefined || executed.status !== 0) {
    return {
      name,
      status: "fail",
      detail:
        executed.error?.message ??
        `exit ${executed.status ?? "signal"}${executed.stderr ? `: ${executed.stderr.trim()}` : ""}`,
    };
  }
  const produced = (executed.stdout ?? "").includes(HOOK_MARKER);
  return {
    name,
    status: "ok",
    detail: `${launch.command} (exit 0${produced ? ", produced the hint block" : ", no matching skills"})`,
  };
}

function checkOpenCodeHook(homeDir: string): DoctorCheck {
  const adapter = getAgentAdapter("opencode");
  const name = adapter.doctorCheckName;
  try {
    if (!adapter.isInstalled(homeDir)) return { name, status: "warn", detail: adapter.installHint };
  } catch (err) {
    return { name, status: "fail", detail: errorMessage(err) };
  }
  return {
    name,
    status: "ok",
    detail: `${adapter.hookPath(homeDir)} (plugin present; OpenCode loads it at startup)`,
  };
}

function checkVault(homeDir: string, config?: AppConfig): DoctorCheck {
  try {
    const vaultPath =
      config !== undefined ? resolveVaultPath(config, homeDir) : resolveVaultDir(homeDir);
    const lock = vaultLock(vaultPath);
    const hasJournal = pathExists(path.join(vaultPath, ".transaction.json"));
    if (lock === "stale" || hasJournal) {
      const notes = [
        ...(lock === "stale" ? ["stale vault lock"] : []),
        ...(hasJournal ? ["unfinished transaction"] : []),
      ];
      return {
        name: "vault manifest",
        status: "fail",
        detail: `${notes.join("; ")} — run \`hey-hi-hello vault recover\``,
      };
    }
    const manifest = loadManifest(resolveManifestPath(homeDir, vaultPath));
    const missing: string[] = [];
    const changed: string[] = [];
    const reappeared: string[] = [];

    for (const entry of manifest.entries) {
      if (!pathExists(entry.vaultPath)) {
        missing.push(entry.skillId);
        continue;
      }
      if (hashPath(entry.vaultPath) !== entry.contentHash) changed.push(entry.skillId);
      if (pathExists(entry.originalPath)) reappeared.push(entry.skillId);
    }

    const parts: string[] = [];
    if (lock === "busy") parts.push("vault lock is busy (an operation is running)");
    if (missing.length > 0) parts.push(`missing from vault: ${missing.join(", ")}`);
    if (changed.length > 0) parts.push(`content changed: ${changed.join(", ")}`);
    if (reappeared.length > 0) parts.push(`original path exists again: ${reappeared.join(", ")}`);
    if (config !== undefined && !config.vault.enabled && manifest.entries.length > 0) {
      parts.push(
        `vault.enabled is false; ${manifest.entries.length} vaulted skill${
          manifest.entries.length === 1 ? " will" : "s will"
        } not be discovered`,
      );
    }

    if (parts.length > 0) {
      return { name: "vault manifest", status: "warn", detail: parts.join("; ") };
    }

    return {
      name: "vault manifest",
      status: "ok",
      detail: `${manifest.entries.length} entr${manifest.entries.length === 1 ? "y" : "ies"}, all present and matching`,
    };
  } catch (err) {
    return { name: "vault manifest", status: "fail", detail: errorMessage(err) };
  }
}

function checkPrivacy(config?: AppConfig): DoctorCheck {
  const external = config?.privacy.external_embedding_api === true;
  const stored = config?.privacy.store_prompt_content === true;
  if (!external && !stored) {
    return {
      name: "privacy",
      status: "ok",
      detail:
        "Ranking runs offline and prompts are not stored. Only update and model install --yes use the network.",
    };
  }

  const requested: string[] = [];
  if (external) requested.push("external_embedding_api");
  if (stored) requested.push("store_prompt_content");
  return {
    name: "privacy",
    status: "warn",
    detail: `${requested.join(", ")} requested but not implemented; ranking stays local and prompts are not stored`,
  };
}

function checkCache(homeDir: string): DoctorCheck {
  const indexPath = path.join(resolveStateDir(homeDir), INDEX_FILE_NAME);
  if (!fs.existsSync(indexPath)) {
    return { name: "index cache", status: "ok", detail: "not built yet (the next run creates it)" };
  }
  const index = loadIndex(indexPath);
  if (index === null) {
    return {
      name: "index cache",
      status: "warn",
      detail: `${indexPath} is unreadable or stale; it will be rebuilt`,
    };
  }
  return {
    name: "index cache",
    status: "ok",
    detail: `${index.entries.length} entries, updated ${index.updatedAt || "unknown"}`,
  };
}

/** Read-only health check of everything hey-hi-hello relies on. */
export function runDoctor(options: DoctorOptions = {}): DoctorReport {
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();
  const pathEnv = options.pathEnv ?? process.env.PATH ?? "";

  let loaded: ReturnType<typeof loadConfig> | undefined;
  try {
    loaded = loadConfig({
      homeDir,
      ...(options.configPath !== undefined ? { path: options.configPath } : {}),
    });
  } catch {
    // `checkConfig` reports the failure; vault and privacy checks use defaults.
    loaded = undefined;
  }

  const checks = [
    checkConfig(homeDir, options.configPath),
    checkEntrySkills(homeDir, cwd, pathEnv),
    checkEntryVersion(homeDir),
    ...HOOK_ADAPTER_LIST.filter((adapter) => adapter.id !== "opencode").map((adapter) =>
      checkCommandHook(adapter, homeDir, cwd, pathEnv),
    ),
    checkOpenCodeHook(homeDir),
    checkVault(homeDir, loaded?.config),
    checkPrivacy(loaded?.config),
    checkCache(homeDir),
  ];
  return {
    ok: checks.every((check) => check.status !== "fail"),
    ...(loaded !== undefined ? { config: { path: loaded.path, exists: loaded.exists } } : {}),
    checks,
  };
}
