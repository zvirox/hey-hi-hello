import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type AgentAdapter, getAgentAdapter } from "./adapters/index.js";
import { type HookChange, HookSettingsError } from "./hook-settings.js";
import type { AgentType } from "./types.js";

import type { HookAgent } from "./adapters/types.js";

/**
 * Agents with an automatic prompt-hook adapter. Cursor is deliberately
 * absent: its `beforeSubmitPrompt` hook can block a prompt but cannot
 * inject context, so it stays on the manual entry-skill path.
 */
export type { HookAgent } from "./adapters/types.js";

export interface AgentTarget {
  agent: AgentType;
  skillsDir: string;
  detected: boolean;
}

const AGENT_DIRECTORIES: Array<{
  agent: AgentType;
  configDir: string;
  skillsDir: string;
}> = [
  { agent: "claude", configDir: ".claude", skillsDir: ".claude/skills" },
  { agent: "codex", configDir: ".agents", skillsDir: ".agents/skills" },
  { agent: "opencode", configDir: ".config/opencode", skillsDir: ".config/opencode/skills" },
  { agent: "cursor", configDir: ".cursor", skillsDir: ".cursor/skills" },
  { agent: "antigravity", configDir: ".gemini/config", skillsDir: ".gemini/config/skills" },
];

export interface AgentSkillRoot {
  agent: AgentType;
  configDir: string;
  skillsDir: string;
}

/** Every agent root hey-hi-hello knows about, whether or not it exists. */
export function agentSkillRoots(homeDir: string = os.homedir()): AgentSkillRoot[] {
  return AGENT_DIRECTORIES.map((entry) => ({
    agent: entry.agent,
    configDir: path.join(homeDir, entry.configDir),
    skillsDir: path.join(homeDir, entry.skillsDir),
  }));
}

export function detectAgents(homeDir: string = os.homedir()): AgentTarget[] {
  return agentSkillRoots(homeDir)
    .filter((entry) => fs.existsSync(entry.configDir))
    .map((entry) => ({
      agent: entry.agent,
      skillsDir: entry.skillsDir,
      detected: true,
    }));
}

export function parseAgentList(value: string): AgentType[] {
  const supported = new Set<string>(["claude", "codex", "opencode", "cursor", "antigravity"]);
  const agents = value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  for (const agent of agents) {
    if (!supported.has(agent)) {
      throw new Error(
        `Unknown agent "${agent}". Supported agents: claude, codex, opencode, cursor, antigravity.`,
      );
    }
  }

  return Array.from(new Set(agents)) as AgentType[];
}

export interface InitOptions {
  homeDir?: string;
  yes?: boolean;
  agents?: AgentType[];
  vault?: boolean;
  /** Vault directory; defaults to `<home>/.hey-hi-hello/vault`. */
  vaultDir?: string;
  sourceSkillFile?: string;
  /** Wire this agent's automatic hook. */
  hook?: HookAgent;
  /** Wire several agents' automatic hooks (the wizard path). */
  hooks?: HookAgent[];
  /** Remove the requested hooks instead of installing them. */
  hookRemove?: boolean;
  /** Set false to only touch hooks, not the entry-point skill. */
  installSkills?: boolean;
  /** Override the command written into the hook (tests). */
  invocationCommand?: string;
  /** Override argv form of the invocation, for the OpenCode plugin (tests). */
  invocationArgv?: string[];
  /** Codex home override; defaults to $CODEX_HOME or ~/.codex (tests). */
  codexHome?: string;
  /** XDG config home override for the OpenCode plugin path (tests). */
  opencodeConfigHome?: string;
}

export interface InitResult {
  ok: true;
  mode: "explicit" | "detected";
  installed: Array<{
    agent: AgentType;
    path: string;
    status: "installed" | "updated" | "unchanged";
  }>;
  vaultPath?: string;
  vaultStatus?: "created" | "exists";
  /** One entry per requested hook agent, in request order. */
  hooks: HookChange[];
  /**
   * Set when a hook was requested but could not be wired (the settings file
   * was left untouched). The CLI turns this into a CONFIG error and exit 2 —
   * a user who explicitly asked for the hook must not be told it succeeded.
   */
  hookError?: string;
  warnings: string[];
}

function defaultSourceSkillFile(): string {
  return fileURLToPath(new URL("../SKILL.md", import.meta.url));
}

const INVOCATION_PLACEHOLDER = "{{HEY_HI_HELLO_COMMAND}}";
const VERSION_PLACEHOLDER = "{{HEY_HI_HELLO_VERSION}}";
/**
 * The verbatim-safe default invocation in the packaged template: an
 * exact-version `npx -y hey-hi-hello@<version>` (pinned at release time,
 * CI-checked against package.json). `init` replaces the whole pinned
 * form with the local command so installed copies run offline.
 */
const DEFAULT_INVOCATION_PATTERN = /npx -y hey-hi-hello(?:@[^\s]+)?/g;

let cachedPackageVersion: string | undefined;

/** This package's own version, from its package.json (works from src/ and dist/). */
export function packageVersion(): string {
  if (cachedPackageVersion !== undefined) return cachedPackageVersion;
  try {
    const raw = fs.readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    cachedPackageVersion = typeof parsed.version === "string" ? parsed.version : "0.0.0";
  } catch {
    cachedPackageVersion = "0.0.0";
  }
  return cachedPackageVersion;
}

export function executableOnPath(name: string, pathEnv: string): boolean {
  for (const dir of pathEnv.split(path.delimiter)) {
    if (dir.length === 0) continue;
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return true;
    } catch {
      // Not here; keep looking.
    }
  }
  return false;
}

export interface InvocationOptions {
  /** PATH to search; defaults to process.env.PATH. Empty disables the PATH branch. */
  pathEnv?: string;
  /** Absolute path to this package's CLI; defaults to the compiled dist/cli.js. */
  cliPath?: string;
}

/**
 * The command an installed entry skill should run. A globally installed
 * `hey-hi-hello` wins; otherwise this package's own CLI by absolute path
 * (the from-a-checkout install). The packaged template defaults to a
 * pinned `npx -y hey-hi-hello@<version>` so a verbatim copy works on a
 * clean machine (downloading that exact version on first use);
 * `init`/`init --refresh` replace that default with this local command so
 * installed copies run the already-installed package offline instead of
 * fetching per invocation. If the checkout moves, the absolute path goes
 * stale — `hey-hi-hello doctor` reports that.
 */
export function resolveInvocationArgv(options: InvocationOptions = {}): string[] {
  const pathEnv = options.pathEnv ?? process.env.PATH ?? "";
  const cliPath = options.cliPath ?? fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  if (executableOnPath("hey-hi-hello", pathEnv)) return ["hey-hi-hello"];
  return ["node", cliPath];
}

/** Shell-string form of an invocation argv (entry skill and hook commands). */
function formatInvocationCommand(argv: readonly string[]): string {
  if (argv.length === 1 && argv[0] === "hey-hi-hello") return "hey-hi-hello";
  // JSON.stringify quotes the path, which matters when the checkout path has spaces.
  return `node ${JSON.stringify(argv[1] ?? "")}`;
}

export function resolveInvocationCommand(options: InvocationOptions = {}): string {
  return formatInvocationCommand(resolveInvocationArgv(options));
}

export function renderEntrySkill(
  template: string,
  command: string,
  version: string = packageVersion(),
): string {
  return template
    .split(INVOCATION_PLACEHOLDER)
    .join(command)
    .replace(DEFAULT_INVOCATION_PATTERN, command)
    .split(VERSION_PLACEHOLDER)
    .join(version);
}

/**
 * The version stamped into an installed entry skill, or `null` when the
 * copy predates stamps (or still carries the unresolved placeholder).
 */
export function parseEntryStamp(content: string): string | null {
  const match = content.match(/<!--\s*hey-hi-hello\s+v([0-9A-Za-z][0-9A-Za-z.+_-]*)\s*-->/);
  const stamp = match?.[1];
  if (stamp === undefined || stamp.includes("{{")) return null;
  return stamp;
}

/**
 * The user-facing reason a requested hook was not wired, or `undefined` for
 * errors that are not the settings file's fault (those keep propagating).
 * Settings problems already name the file; raw fs errors (unwritable file or
 * directory) get the path added here.
 */
function hookFailureMessage(err: unknown, settingsPath: string): string | undefined {
  if (err instanceof HookSettingsError) return err.message;
  if (err instanceof Error && typeof (err as NodeJS.ErrnoException).code === "string") {
    return `Cannot update ${settingsPath}: ${err.message}`;
  }
  return undefined;
}

export function runInit(options: InitOptions = {}): InitResult {
  const homeDir = options.homeDir ?? os.homedir();
  const sourceFile = options.sourceSkillFile ?? defaultSourceSkillFile();
  const warnings: string[] = [];

  let sourceContent: string;
  try {
    sourceContent = fs.readFileSync(sourceFile, "utf8");
  } catch (err) {
    throw new Error(
      `Cannot read the packaged SKILL.md at ${sourceFile}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const invocationArgv = options.invocationArgv ?? resolveInvocationArgv();
  const invocation = options.invocationCommand ?? formatInvocationCommand(invocationArgv);
  const entryContent = renderEntrySkill(sourceContent, invocation);

  const targets: AgentTarget[] =
    options.installSkills === false
      ? []
      : options.agents?.length
        ? options.agents.map((agent) => {
            const entry = AGENT_DIRECTORIES.find((candidate) => candidate.agent === agent);
            if (!entry) {
              throw new Error(`Agent "${agent}" has no installer path in Phase 0.`);
            }
            return {
              agent,
              skillsDir: path.join(homeDir, entry.skillsDir),
              detected: fs.existsSync(path.join(homeDir, entry.configDir)),
            };
          })
        : detectAgents(homeDir);

  if (options.installSkills !== false && targets.length === 0) {
    warnings.push("No supported agent directories were detected; nothing was installed.");
  }

  const installed: InitResult["installed"] = [];
  for (const target of targets) {
    const targetDir = path.join(target.skillsDir, "hey-hi-hello");
    const targetFile = path.join(targetDir, "SKILL.md");
    let status: "installed" | "updated" | "unchanged" = "installed";

    if (fs.existsSync(targetFile)) {
      const existing = fs.readFileSync(targetFile, "utf8");
      if (existing === entryContent) {
        installed.push({ agent: target.agent, path: targetFile, status: "unchanged" });
        continue;
      }
      status = "updated";
    }

    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(targetFile, entryContent, "utf8");
    installed.push({ agent: target.agent, path: targetFile, status });
  }

  let vaultPath: string | undefined;
  let vaultStatus: "created" | "exists" | undefined;
  if (options.vault) {
    vaultPath = options.vaultDir ?? path.join(homeDir, ".hey-hi-hello/vault");
    const existed = fs.existsSync(vaultPath);
    fs.mkdirSync(vaultPath, { recursive: true });
    vaultStatus = existed ? "exists" : "created";
  }

  const hookAgents = options.hooks ?? (options.hook !== undefined ? [options.hook] : []);
  const hooks: HookChange[] = [];
  const hookErrors: string[] = [];
  for (const agent of hookAgents) {
    const adapter = getAgentAdapter(agent);
    const pathOptions = {
      codexHome: options.codexHome,
      xdgConfigHome: options.opencodeConfigHome,
    };
    const hookPath = adapter.hookPath(homeDir, pathOptions);
    try {
      hooks.push(
        options.hookRemove
          ? adapter.remove(homeDir, pathOptions)
          : adapter.install(homeDir, invocation, invocationArgv, pathOptions),
      );
    } catch (err) {
      // The settings file / plugin dir is untouched and the skill install
      // still succeeded, but the user explicitly asked for the hook, so
      // surface the failure instead of downgrading it to a note. The CLI
      // reports what did install and exits 2 with a CONFIG error.
      const message = hookFailureMessage(err, hookPath);
      if (message === undefined) throw err;
      hookErrors.push(message);
    }
  }
  const hookError = hookErrors.length > 0 ? hookErrors.join("; ") : undefined;

  return {
    ok: true,
    mode: options.installSkills === false || options.agents?.length ? "explicit" : "detected",
    installed,
    ...(vaultPath !== undefined ? { vaultPath } : {}),
    ...(vaultStatus !== undefined ? { vaultStatus } : {}),
    hooks,
    ...(hookError !== undefined ? { hookError } : {}),
    warnings,
  };
}

export interface InitRefreshOptions {
  homeDir?: string;
  sourceSkillFile?: string;
  /** Override the command rendered into refreshed entry skills (tests). */
  invocationCommand?: string;
  /** Override argv form of the invocation, for the OpenCode plugin (tests). */
  invocationArgv?: string[];
  /** Codex home override; defaults to $CODEX_HOME or ~/.codex (tests). */
  codexHome?: string;
  /** XDG config home override for the OpenCode plugin path (tests). */
  opencodeConfigHome?: string;
}

export interface RefreshAgentResult {
  agent: AgentType;
  path: string;
  status: "updated" | "unchanged" | "skipped";
  backupPath?: string;
}

export interface InitRefreshResult {
  ok: true;
  agents: RefreshAgentResult[];
  hooks: HookChange[];
  /**
   * Set when an already-installed hook could not be refreshed (its file was
   * left untouched). The CLI turns this into a CONFIG error and exit 2,
   * after reporting the entry-skill results — same contract as init --hook.
   */
  hookError?: string;
  warnings: string[];
}

/** Most entry-skill backups kept per installed copy; older ones are pruned. */
export const MAX_ENTRY_SKILL_BACKUPS = 3;

/** Timestamped sibling backup path for an entry skill we are about to replace. */
function backupEntrySkillPath(file: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let candidate = `${file}.bak-${stamp}`;
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = `${file}.bak-${stamp}-${counter}`;
    counter++;
  }
  return candidate;
}

/** Keep only the newest MAX_ENTRY_SKILL_BACKUPS backups next to the entry file. */
function pruneEntrySkillBackups(file: string): void {
  try {
    const dir = path.dirname(file);
    const prefix = `${path.basename(file)}.bak-`;
    const backups = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .sort()
      .reverse();
    for (const name of backups.slice(MAX_ENTRY_SKILL_BACKUPS)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  } catch {
    // Best-effort cleanup; a racing delete is not a refresh failure.
  }
}

/** Atomic replace that keeps the previous file's permissions. */
function writeEntrySkillAtomically(file: string, content: string): void {
  let mode = 0o644;
  try {
    mode = fs.statSync(file).mode & 0o777;
  } catch {
    // Keep the default.
  }
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, content, { encoding: "utf8", mode });
  fs.renameSync(temporary, file);
}

/**
 * Offline refresh of what an upgrade left stale: re-render the entry skill
 * into every agent directory where ours is already installed, and update
 * the command of hooks that are already wired. Never installs into a new
 * agent and never adds a hook. Any file whose content differs from the new
 * render is backed up first (stamped or not — a stamp proves provenance,
 * not that the user hasn't edited since) and replaced atomically, so
 * edits are never lost silently. Backups are capped per copy.
 */
export function runInitRefresh(options: InitRefreshOptions = {}): InitRefreshResult {
  const homeDir = options.homeDir ?? os.homedir();
  const sourceFile = options.sourceSkillFile ?? defaultSourceSkillFile();
  const warnings: string[] = [];

  let sourceContent: string;
  try {
    sourceContent = fs.readFileSync(sourceFile, "utf8");
  } catch (err) {
    throw new Error(
      `Cannot read the packaged SKILL.md at ${sourceFile}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const invocationArgv = options.invocationArgv ?? resolveInvocationArgv();
  const invocation = options.invocationCommand ?? formatInvocationCommand(invocationArgv);
  const entryContent = renderEntrySkill(sourceContent, invocation);

  const agents: RefreshAgentResult[] = [];
  for (const root of agentSkillRoots(homeDir)) {
    const file = path.join(root.skillsDir, "hey-hi-hello", "SKILL.md");
    if (!fs.existsSync(file)) {
      agents.push({ agent: root.agent, path: file, status: "skipped" });
      continue;
    }
    const existing = fs.readFileSync(file, "utf8");
    if (existing === entryContent) {
      agents.push({ agent: root.agent, path: file, status: "unchanged" });
      continue;
    }
    // Any differing file is backed up first — stamped or not. A stamp says
    // the copy came from us once; the user may have edited it since, and
    // refresh must never silently destroy those edits (V2-P0 hotfix c).
    const backupPath = backupEntrySkillPath(file);
    fs.writeFileSync(backupPath, existing, { encoding: "utf8", mode: 0o600 });
    writeEntrySkillAtomically(file, entryContent);
    pruneEntrySkillBackups(file);
    agents.push({
      agent: root.agent,
      path: file,
      status: "updated",
      backupPath,
    });
  }

  const hooks: HookChange[] = [];
  const hookErrors: string[] = [];
  const pathOptions = {
    codexHome: options.codexHome,
    xdgConfigHome: options.opencodeConfigHome,
  };
  const refreshCommandHook = (adapter: AgentAdapter): void => {
    const settingsPath = adapter.hookPath(homeDir, pathOptions);
    try {
      if (!adapter.hasExistingHook(homeDir, pathOptions)) return;
      hooks.push(adapter.install(homeDir, invocation, invocationArgv, pathOptions));
    } catch (err) {
      const message = hookFailureMessage(err, settingsPath);
      if (message === undefined) throw err;
      hookErrors.push(message);
    }
  };
  for (const agentId of ["claude", "codex", "antigravity"] as const) {
    refreshCommandHook(getAgentAdapter(agentId));
  }

  const opencodeAdapter = getAgentAdapter("opencode");
  const pluginDir = opencodeAdapter.hookPath(homeDir, pathOptions);
  if (fs.existsSync(pluginDir)) {
    if (opencodeAdapter.hasExistingHook(homeDir, pathOptions)) {
      try {
        hooks.push(opencodeAdapter.install(homeDir, invocation, invocationArgv, pathOptions));
      } catch (err) {
        const message = hookFailureMessage(err, pluginDir);
        if (message === undefined) throw err;
        hookErrors.push(message);
      }
    } else {
      warnings.push(`OpenCode plugin at ${pluginDir} is not ours; left untouched.`);
    }
  }

  const hookError = hookErrors.length > 0 ? hookErrors.join("; ") : undefined;
  return {
    ok: true,
    agents,
    hooks,
    ...(hookError !== undefined ? { hookError } : {}),
    warnings,
  };
}
