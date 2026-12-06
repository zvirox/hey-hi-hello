import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

export function detectAgents(homeDir: string = os.homedir()): AgentTarget[] {
  return AGENT_DIRECTORIES.filter((entry) =>
    fs.existsSync(path.join(homeDir, entry.configDir)),
  ).map((entry) => ({
    agent: entry.agent,
    skillsDir: path.join(homeDir, entry.skillsDir),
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
  sourceSkillFile?: string;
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
  warnings: string[];
}

function defaultSourceSkillFile(): string {
  return fileURLToPath(new URL("../SKILL.md", import.meta.url));
}

const INVOCATION_PLACEHOLDER = "{{HEY_HI_HELLO_COMMAND}}";

function executableOnPath(name: string, pathEnv: string): boolean {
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
 * CLI by absolute path. There is no `npx` fallback: the package is not
 * published yet, so it would 404.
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

export function runInit(options: InitOptions = {}): InitResult {
  const homeDir = options.homeDir ?? os.homedir();
  const sourceFile = options.sourceSkillFile ?? defaultSourceSkillFile();
  const warnings: string[] = ["Hook wiring is deferred to Phase 1; no agent hooks were changed."];

  let sourceContent: string;
  try {
    sourceContent = fs.readFileSync(sourceFile, "utf8");
  } catch (err) {
    throw new Error(
      `Cannot read the packaged SKILL.md at ${sourceFile}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const entryContent = renderEntrySkill(sourceContent, resolveInvocationCommand());

  const targets: AgentTarget[] = options.agents?.length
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

  if (targets.length === 0) {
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
    vaultPath = path.join(homeDir, ".hey-hi-hello/vault");
    const existed = fs.existsSync(vaultPath);
    fs.mkdirSync(vaultPath, { recursive: true });
    vaultStatus = existed ? "exists" : "created";
  }

  return {
    ok: true,
    mode: options.agents?.length ? "explicit" : "detected",
    installed,
    ...(vaultPath !== undefined ? { vaultPath } : {}),
    ...(vaultStatus !== undefined ? { vaultStatus } : {}),
    warnings,
  };
}
