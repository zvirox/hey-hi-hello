import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type HookChange,
  HookSettingsError,
  claudeSettingsPath,
  installClaudeHook,
  removeClaudeHook,
} from "./hook-settings.js";
import type { AgentType } from "./types.js";

export interface AgentTarget {
  agent: AgentType;
  skillsDir: string;
  detected: boolean;
}

const AGENT_DIRECTORIES: Array<{
  agent: Exclude<AgentType, "antigravity">;
  configDir: string;
  skillsDir: string;
}> = [
  { agent: "claude", configDir: ".claude", skillsDir: ".claude/skills" },
  { agent: "codex", configDir: ".agents", skillsDir: ".agents/skills" },
  { agent: "opencode", configDir: ".config/opencode", skillsDir: ".config/opencode/skills" },
  { agent: "cursor", configDir: ".cursor", skillsDir: ".cursor/skills" },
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
  const supported = new Set<string>(["claude", "codex", "opencode", "cursor"]);
  const agents = value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  for (const agent of agents) {
    if (agent === "antigravity") {
      throw new Error(
        "Antigravity install paths are not validated yet; use `npx skills add` or a supported --agents value.",
      );
    }
    if (!supported.has(agent)) {
      throw new Error(
        `Unknown agent "${agent}". Supported agents: claude, codex, opencode, cursor.`,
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
  /** Wire this agent's automatic hook. Only Claude Code is supported so far. */
  hook?: "claude";
  /** Remove our hook instead of installing it. */
  hookRemove?: boolean;
  /** Set false to only touch hooks, not the entry-point skill. */
  installSkills?: boolean;
  /** Override the command written into the hook (tests). */
  invocationCommand?: string;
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
  hook?: HookChange;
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
 * The command the entry skill should tell the agent to run. A globally
 * installed `hey-hi-hello` wins; otherwise the agent runs this package's own
 * CLI by absolute path (the from-a-checkout install). There is deliberately
 * no `npx` fallback: the entry skill and hook must run the already-installed
 * package offline, not fetch one per invocation. If the checkout moves, the
 * absolute path goes stale — `hey-hi-hello doctor` reports that.
 */
export function resolveInvocationCommand(options: InvocationOptions = {}): string {
  const pathEnv = options.pathEnv ?? process.env.PATH ?? "";
  const cliPath = options.cliPath ?? fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  if (executableOnPath("hey-hi-hello", pathEnv)) return "hey-hi-hello";
  // JSON.stringify quotes the path, which matters when the checkout path has spaces.
  return `node ${JSON.stringify(cliPath)}`;
}

export function renderEntrySkill(template: string, command: string): string {
  return template.split(INVOCATION_PLACEHOLDER).join(command);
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
  const invocation = options.invocationCommand ?? resolveInvocationCommand();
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

  let hook: HookChange | undefined;
  let hookError: string | undefined;
  if (options.hook === "claude") {
    const settingsPath = claudeSettingsPath(homeDir);
    try {
      hook = options.hookRemove
        ? removeClaudeHook(settingsPath)
        : installClaudeHook(settingsPath, `${invocation} hook`);
    } catch (err) {
      // The settings file is untouched and the skill install still
      // succeeded, but the user explicitly asked for the hook, so surface
      // the failure instead of downgrading it to a note. The CLI reports
      // what did install and exits 2 with a CONFIG error.
      hookError = hookFailureMessage(err, settingsPath);
      if (hookError === undefined) throw err;
    }
  }

  return {
    ok: true,
    mode: options.installSkills === false || options.agents?.length ? "explicit" : "detected",
    installed,
    ...(vaultPath !== undefined ? { vaultPath } : {}),
    ...(vaultStatus !== undefined ? { vaultStatus } : {}),
    ...(hook !== undefined ? { hook } : {}),
    ...(hookError !== undefined ? { hookError } : {}),
    warnings,
  };
}
