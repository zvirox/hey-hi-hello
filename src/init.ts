import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type AgentAdapter, getAgentAdapter } from "./adapters/index.js";
import { ENTRY_PROTOCOL } from "./adapters/opencode-policy.js";
import { bundledCliPath, currentNodePath, formatLocalInvocation, realFile } from "./executable.js";
import { type HookChange, HookSettingsError } from "./hook-settings.js";
import { MAX_SKILL_BYTES } from "./parser.js";
import { backupPathWithStamp } from "./private-state.js";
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
  /** Wire several agents' automatic hooks (the wizard path). */
  hooks?: HookAgent[];
  /** Remove the requested hooks instead of installing them. */
  hookRemove?: boolean;
  /** Set false to only touch hooks, not the entry-point skill. */
  installSkills?: boolean;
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
    backupPath?: string;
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
const DEFAULT_INVOCATION_PATTERN =
  /\bnpx(?:\.cmd)?[ \t]+(?:(?:-y|--yes)[ \t]+)?hey-hi-hello(?:@[^\s]+)?(?=\s|$)/g;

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

/**
 * Bind generated installs to this Node runtime and this package. The host
 * may run a command hook with a different working directory and PATH.
 */
export function resolveInvocationArgv(): string[] {
  const cli = realFile(bundledCliPath());
  if (cli === undefined)
    throw new Error("The local CLI is missing. Build or reinstall hey-hi-hello.");
  return [currentNodePath(), cli];
}

export function resolveInvocationCommand(): string {
  return formatLocalInvocation(resolveInvocationArgv());
}

function agentEntry(agent: AgentType, content: string, command: string) {
  if (agent !== "opencode" || !content.includes("rank --stdin")) return content;
  return content.replace(
    "1. Run:",
    `${ENTRY_PROTOCOL}
For OpenCode, first check \`${command} catalog status --agent opencode --cwd . --json\`.
If enabled, the host plugin owns this turn. Use only permitted native attachments.
Never rerank, retry a denial or read a file as fallback in this mode.
If status is unavailable, ask for a native selection. Only when disabled follow these steps.
1. Run:`,
  );
}

export function renderEntrySkill(
  template: string,
  command: string,
  version: string = packageVersion(),
): string {
  return template
    .replace(DEFAULT_INVOCATION_PATTERN, () => command)
    .split(INVOCATION_PLACEHOLDER)
    .join(command)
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
  const invocationArgv =
    options.hookRemove && options.installSkills === false ? [] : resolveInvocationArgv();
  const invocation = formatLocalInvocation(invocationArgv);
  const entryContent = renderEntrySkill(sourceContent, invocation);

  const targets: AgentTarget[] =
    options.installSkills === false
      ? []
      : options.agents?.length
        ? options.agents.map((agent) => {
            const entry = AGENT_DIRECTORIES.find((candidate) => candidate.agent === agent);
            if (!entry) {
              throw new Error(`Agent "${agent}" has no installer path.`);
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
    const file = path.join(target.skillsDir, "hey-hi-hello", "SKILL.md");
    const outcome = applyEntrySkill(
      homeDir,
      file,
      agentEntry(target.agent, entryContent, invocation),
      true,
      warnings,
    );
    if (outcome.status !== "skipped") {
      installed.push({ agent: target.agent, path: file, ...outcome });
    }
  }

  let vaultPath: string | undefined;
  let vaultStatus: "created" | "exists" | undefined;
  if (options.vault) {
    vaultPath = options.vaultDir ?? path.join(homeDir, ".hey-hi-hello/vault");
    const existed = fs.existsSync(vaultPath);
    fs.mkdirSync(vaultPath, { recursive: true });
    vaultStatus = existed ? "exists" : "created";
  }

  const hookAgents = options.hooks ?? [];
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

/** Keep only the newest MAX_ENTRY_SKILL_BACKUPS backups next to the entry file. */
function pruneEntrySkillBackups(file: string): void {
  try {
    const dir = path.dirname(file);
    const backups = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() &&
          /^SKILL\.md\.bak-\d{4}(?:-\d{2}){2}T\d{2}(?:-\d{2}){2}-\d{3}Z(?:-\d+)?$/.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort()
      .reverse();
    for (const name of backups.slice(MAX_ENTRY_SKILL_BACKUPS)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  } catch {
    // Best-effort cleanup; a racing delete is not a refresh failure.
  }
}

class EntrySkillRefused extends Error {}

/** Treat the home directory as the boundary and refuse links below it. */
function checkEntrySkillPath(homeDir: string, file: string): fs.Stats | undefined {
  const resolvedFile = path.resolve(file);
  const relative = path.relative(homeDir, resolvedFile);
  if (
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new EntrySkillRefused("entry skill is outside the home directory");
  }
  let component = path.resolve(homeDir);
  for (const part of relative.split(path.sep)) {
    component = path.join(component, part);
    const stat = fs.lstatSync(component, { throwIfNoEntry: false });
    if (!stat) return undefined;
    if (stat.isSymbolicLink()) throw new EntrySkillRefused(`symbolic link at ${component}`);
    if (component === resolvedFile) {
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_SKILL_BYTES) {
        throw new EntrySkillRefused(
          "entry skill must be a regular, unlinked file within the size limit",
        );
      }
      const uid = process.getuid?.();
      if (uid !== undefined && stat.uid !== uid) {
        throw new EntrySkillRefused("entry skill is owned by another user");
      }
      return stat;
    }
    if (!stat.isDirectory()) throw new EntrySkillRefused(`${component} is not a directory`);
  }
  return undefined;
}

function sameEntryFile(left: fs.Stats, right: fs.Stats): boolean {
  return (
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.size === right.size &&
    left.mtimeMs === right.mtimeMs &&
    left.ctimeMs === right.ctimeMs
  );
}

function readEntrySkill(file: string, stat: fs.Stats): Buffer {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const current = fs.fstatSync(fd);
    if (!current.isFile() || !sameEntryFile(stat, current)) {
      throw new EntrySkillRefused("entry skill changed during inspection");
    }
    const bytes = Buffer.alloc(stat.size);
    let read = 0;
    while (read < bytes.length) {
      const count = fs.readSync(fd, bytes, read, bytes.length - read, null);
      if (count === 0) throw new EntrySkillRefused("entry skill changed during inspection");
      read += count;
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

function isRecognizedEntrySkill(content: string): boolean {
  const frontmatter = content.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (!frontmatter?.match(/^name: hey-hi-hello\s*$/m)) return false;
  return (
    parseEntryStamp(content) !== null ||
    (/^# Hey-Hi-Hello\s*$/m.test(content) &&
      /Never invent skills that are not in the\s+output\./.test(content))
  );
}

type EntryOutcome =
  | { status: "installed" }
  | { status: "unchanged" }
  | { status: "skipped" }
  | { status: "updated"; backupPath: string };

function applyEntrySkill(
  homeDir: string,
  file: string,
  content: string,
  installMissing: false,
  warnings: string[],
): Exclude<EntryOutcome, { status: "installed" }>;
function applyEntrySkill(
  homeDir: string,
  file: string,
  content: string,
  installMissing: true,
  warnings: string[],
): EntryOutcome;
function applyEntrySkill(
  homeDir: string,
  file: string,
  content: string,
  installMissing: boolean,
  warnings: string[],
): EntryOutcome {
  try {
    const stat = checkEntrySkillPath(homeDir, file);
    if (!stat) {
      if (!installMissing) return { status: "skipped" };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      checkEntrySkillPath(homeDir, file);
      // Publish a complete file exclusively. A rename could replace a racing install.
      const temporary = `${file}.${randomUUID()}.tmp`;
      const fd = fs.openSync(temporary, "wx", 0o644);
      try {
        try {
          fs.writeFileSync(fd, content);
        } finally {
          fs.closeSync(fd);
        }
        checkEntrySkillPath(homeDir, file);
        fs.linkSync(temporary, file);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
      return { status: "installed" };
    }

    const existing = readEntrySkill(file, stat);
    const existingText = existing.toString("utf8");
    if (existingText === content) return { status: "unchanged" };
    if (!isRecognizedEntrySkill(existingText))
      throw new EntrySkillRefused("unrecognized entry skill");

    const temporary = `${file}.${randomUUID()}.tmp`;
    const backupPath = backupPathWithStamp(file);
    const current = checkEntrySkillPath(homeDir, file);
    if (!current || !sameEntryFile(stat, current)) {
      throw new EntrySkillRefused("entry skill changed during inspection");
    }
    const fd = fs.openSync(temporary, "wx", stat.mode & 0o777);
    try {
      try {
        fs.writeFileSync(fd, content);
      } finally {
        fs.closeSync(fd);
      }
      fs.writeFileSync(backupPath, existing, { flag: "wx", mode: 0o600 });
      const beforeReplace = checkEntrySkillPath(homeDir, file);
      if (!beforeReplace || !sameEntryFile(stat, beforeReplace)) {
        throw new EntrySkillRefused("entry skill changed before replacement");
      }
      fs.renameSync(temporary, file);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    pruneEntrySkillBackups(file);
    return { status: "updated", backupPath };
  } catch (err) {
    if (!(err instanceof EntrySkillRefused)) throw err;
    warnings.push(`Skipped ${file}: ${err.message}`);
    return { status: "skipped" };
  }
}

/**
 * Offline refresh of what an upgrade left stale: re-render the entry skill
 * into every agent directory where ours is already installed, and update
 * the command of hooks that are already wired. Never installs into a new
 * agent and never adds a hook. Recognized entries are backed up before
 * replacement, including legacy unstamped copies and user edits.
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
  const invocationArgv = resolveInvocationArgv();
  const invocation = formatLocalInvocation(invocationArgv);
  const entryContent = renderEntrySkill(sourceContent, invocation);

  const agents: RefreshAgentResult[] = [];
  for (const root of agentSkillRoots(homeDir)) {
    const file = path.join(root.skillsDir, "hey-hi-hello", "SKILL.md");
    agents.push({
      agent: root.agent,
      path: file,
      ...applyEntrySkill(
        homeDir,
        file,
        agentEntry(root.agent, entryContent, invocation),
        false,
        warnings,
      ),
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
