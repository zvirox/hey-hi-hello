import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type AppConfig, ConfigError, loadConfig, resolveVaultPath } from "./config.js";
import { claudeSettingsPath, codexHooksPath, listOurHookCommands } from "./hook-settings.js";
import { HOOK_MARKER } from "./hook.js";
import { INDEX_FILE_NAME, loadIndex, resolveStateDir } from "./index.js";
import { agentSkillRoots, executableOnPath, packageVersion, parseEntryStamp } from "./init.js";
import { OPENCODE_PLUGIN_ID, opencodePluginDir } from "./opencode-hook.js";
import type { AgentType } from "./types.js";
import { hashPath, loadManifest, pathExists, resolveManifestPath } from "./vault.js";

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
  const block = entrySkillContent.match(/```bash\n([\s\S]*?)```/);
  return block?.[1]?.trim().split("\n")[0]?.trim();
}

/** Whether the executable part of a recorded command can actually run. */
export function checkRunnable(
  command: string,
  pathEnv: string = process.env.PATH ?? "",
): { ok: boolean; detail: string } {
  const executable = command.trim().split(/\s+/)[0] ?? "";
  if (executable === "node") {
    const match = command.match(/^node\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
    const cliPath = match?.[1] ?? match?.[2] ?? match?.[3];
    if (cliPath === undefined) return { ok: false, detail: "cannot parse the node script path" };
    return fs.existsSync(cliPath)
      ? { ok: true, detail: cliPath }
      : { ok: false, detail: `missing ${cliPath}` };
  }
  if (executable.length === 0) return { ok: false, detail: "empty command" };
  return executableOnPath(executable, pathEnv)
    ? { ok: true, detail: executable }
    : { ok: false, detail: `${executable} is not on PATH` };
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

function checkEntrySkills(homeDir: string, pathEnv: string): DoctorCheck {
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
    const content = fs.readFileSync(file, "utf8");
    if (content.includes("{{HEY_HI_HELLO_COMMAND}}")) {
      problems.push(`${root.agent}: unrendered command placeholder`);
      continue;
    }
    const invocation = extractInvocation(content);
    if (invocation === undefined) {
      problems.push(`${root.agent}: no runnable command block`);
      continue;
    }
    const runnable = checkRunnable(invocation, pathEnv);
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
  name: string,
  settingsPath: string,
  homeDir: string,
  cwd: string,
  pathEnv: string,
  notInstalledDetail: string,
): DoctorCheck {
  let commands: string[];
  try {
    commands = listOurHookCommands(settingsPath);
  } catch (err) {
    return { name, status: "fail", detail: errorMessage(err) };
  }

  if (commands.length === 0) {
    return { name, status: "warn", detail: notInstalledDetail };
  }

  const command = commands[0] ?? "";
  const runnable = checkRunnable(command, pathEnv);
  if (!runnable.ok) {
    return { name, status: "fail", detail: `${command}: ${runnable.detail}` };
  }

  // It is our own command, so running it with a synthetic event is safe and is
  // the only way to prove the hook actually works end to end.
  const executed = spawnSync(command, {
    shell: true,
    encoding: "utf8",
    timeout: 15_000,
    // Diagnose the home we were asked about, not the caller's real one.
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir },
    input: JSON.stringify({
      hook_event_name: "UserPromptSubmit",
      session_id: "ses-doctor",
      cwd,
      prompt: "design an accessible settings dashboard",
    }),
  });
  if (executed.status !== 0) {
    return {
      name,
      status: "fail",
      detail: `exit ${executed.status ?? "signal"}${executed.stderr ? `: ${executed.stderr.trim()}` : ""}`,
    };
  }
  const produced = (executed.stdout ?? "").includes(HOOK_MARKER);
  return {
    name,
    status: "ok",
    detail: `${command} (exit 0${produced ? ", produced the hint block" : ", no matching skills"})`,
  };
}

function checkHook(homeDir: string, cwd: string, pathEnv: string): DoctorCheck {
  return checkCommandHook(
    "hook",
    claudeSettingsPath(homeDir),
    homeDir,
    cwd,
    pathEnv,
    "not installed (optional; run `hey-hi-hello init --hook claude`)",
  );
}

function checkCodexHook(homeDir: string, cwd: string, pathEnv: string): DoctorCheck {
  return checkCommandHook(
    "hook (codex)",
    codexHooksPath(homeDir),
    homeDir,
    cwd,
    pathEnv,
    "not installed (optional; run `hey-hi-hello init --hook codex`, then trust it in Codex via `/hooks`)",
  );
}

function checkOpenCodeHook(homeDir: string): DoctorCheck {
  const name = "hook (opencode)";
  const dir = opencodePluginDir(homeDir);
  if (!fs.existsSync(dir)) {
    return {
      name,
      status: "warn",
      detail: "not installed (optional; run `hey-hi-hello init --hook opencode`)",
    };
  }
  let content: string;
  try {
    content = fs.readFileSync(path.join(dir, "index.ts"), "utf8");
  } catch {
    return { name, status: "fail", detail: `${dir}: cannot read the plugin entry (index.ts)` };
  }
  if (!content.includes(`id: "${OPENCODE_PLUGIN_ID}"`)) {
    return {
      name,
      status: "fail",
      detail: `${dir}: plugin entry is not ours or is incomplete`,
    };
  }
  return {
    name,
    status: "ok",
    detail: `${dir} (plugin present; OpenCode loads it at startup)`,
  };
}

function checkVault(homeDir: string, config?: AppConfig): DoctorCheck {
  try {
    const vaultPath = config !== undefined ? resolveVaultPath(config, homeDir) : undefined;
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
      detail: "local-only; prompts are not stored; no network use except the opt-in update command",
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
    checkEntrySkills(homeDir, pathEnv),
    checkEntryVersion(homeDir),
    checkHook(homeDir, cwd, pathEnv),
    checkCodexHook(homeDir, cwd, pathEnv),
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
