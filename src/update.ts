import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  bundledCliPath,
  currentNodePath,
  formatLocalInvocation,
  resolvePackageBin,
  resolvePackageScript,
} from "./executable.js";
import {
  type InitRefreshResult,
  agentSkillRoots,
  packageVersion,
  parseEntryStamp,
} from "./init.js";

/**
 * The update mechanism. This module is lazy-loaded by the `update` command
 * only: no other command imports it, and nothing here touches the network
 * directly — the only external process is `npm`, spawned with a fixed
 * argument list. Only the optional model installer may use fetch.
 */

export type InstallMethod =
  | "npm-global"
  | "npx-cache"
  | "git-checkout"
  | "pnpm-global"
  | "yarn-global"
  | "bun-global"
  | "unknown";

export class UpdateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpdateError";
  }
}

export interface CommandRunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

export interface CommandRunner {
  run(
    file: string,
    args: string[],
    options?: { timeoutMs?: number; inherit?: boolean },
  ): CommandRunResult;
}

export function createCommandRunner(): CommandRunner {
  const node = currentNodePath();
  let npmCli: string | undefined;
  return {
    run(file, args, options = {}) {
      let script: string | undefined;
      let scriptArgs: string[];
      if (file === "npm") {
        npmCli ??= resolvePackageBin("npm");
        script = npmCli === undefined ? undefined : resolvePackageScript(npmCli, "npm");
        scriptArgs = args;
      } else if (file === process.execPath) {
        script = resolvePackageScript(args[0] ?? "", "hey-hi-hello");
        scriptArgs = args.slice(1);
      } else {
        return { status: null, stdout: "", stderr: "", error: "Unsupported update executable" };
      }
      if (script === undefined) {
        return {
          status: null,
          stdout: "",
          stderr: "",
          error:
            file === "npm"
              ? "Could not resolve the npm package entry on PATH"
              : "Could not verify the installed hey-hi-hello entry point",
        };
      }
      const result = spawnSync(node, [script, ...scriptArgs], {
        encoding: "utf8",
        timeout: options.timeoutMs ?? 30_000,
        stdio: options.inherit ? "inherit" : "pipe",
      });
      return {
        status: result.status,
        stdout: result.stdout ?? "",
        stderr: result.stderr ?? "",
        ...(result.error ? { error: result.error.message } : {}),
      };
    },
  };
}

function describeFailure(result: CommandRunResult): string {
  if (result.error !== undefined) return result.error;
  const tail = (result.stderr || result.stdout || "").trim().split("\n").slice(-3).join(" ");
  return `exit ${result.status ?? "signal"}${tail ? `: ${tail}` : ""}`;
}

/**
 * How this copy was installed, from the real path of the running CLI.
 * Segment-based (separator-agnostic) so tests can pass synthetic paths;
 * the git-checkout probe is the only filesystem touch.
 */
export function detectInstallMethod(cliPath: string): InstallMethod {
  const segments = cliPath.replace(/\\/g, "/").split("/").filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[segments.length - 2] === "dist" || segments[segments.length - 2] === "src")
  ) {
    segments.length -= 2;
  }

  if (segments.includes("_npx")) return "npx-cache";
  if (segments.includes(".pnpm")) return "pnpm-global";
  if (segments.includes(".bun")) return "bun-global";
  const yarnIndex = segments.findIndex((segment) => segment === "yarn" || segment === ".yarn");
  if (yarnIndex >= 0 && segments.includes("global")) return "yarn-global";

  const nodeModulesIndex = segments.lastIndexOf("node_modules");
  if (nodeModulesIndex >= 0 && segments[segments.length - 2] === "node_modules") {
    const before = segments[nodeModulesIndex - 1];
    if (before === "lib" || before === "npm") return "npm-global";
  }

  let dir = path.resolve(cliPath);
  if (path.basename(dir) === "dist" || path.basename(dir) === "src") dir = path.dirname(dir);
  dir = path.dirname(dir);
  for (;;) {
    if (fs.existsSync(path.join(dir, ".git"))) return "git-checkout";
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return "unknown";
}

/** The manual upgrade instruction for a copy we never auto-upgrade. */
export function manualInstruction(method: InstallMethod): string {
  switch (method) {
    case "git-checkout":
      return [
        "This copy is a git checkout. Update it with:",
        "  git pull && npm ci && npm run build && npm install -g .",
        "Then run `hey-hi-hello init --refresh`.",
      ].join("\n");
    case "pnpm-global":
      return [
        "This copy was installed with pnpm. Update it with:",
        "  pnpm add -g hey-hi-hello@latest",
        "Then run `hey-hi-hello init --refresh`.",
      ].join("\n");
    case "yarn-global":
      return [
        "This copy was installed with yarn. Update it with:",
        "  yarn global add hey-hi-hello@latest",
        "Then run `hey-hi-hello init --refresh`.",
      ].join("\n");
    case "bun-global":
      return [
        "This copy was installed with bun. Update it with:",
        "  bun install -g hey-hi-hello@latest",
        "Then run `hey-hi-hello init --refresh`.",
      ].join("\n");
    case "npx-cache":
      return "`npx hey-hi-hello@latest` always fetches the newest version; run `hey-hi-hello init --refresh` to refresh your installed entry skills.";
    case "npm-global":
      return "Run `hey-hi-hello update` to upgrade.";
    case "unknown":
      return [
        "Could not tell how this copy was installed. Upgrade manually with:",
        "  npm install -g hey-hi-hello@latest",
        "Then run `hey-hi-hello init --refresh`.",
      ].join("\n");
  }
}

interface SemVer {
  major: number;
  minor: number;
  patch: number;
  pre: string[];
}

export function parseVersion(version: string): SemVer {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (match === null) {
    throw new UpdateError(`Unrecognized version "${version}".`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split(".") : [],
  };
}

/** -1 when a < b, 0 when equal, 1 when a > b. Semver ordering incl. prereleases. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (const key of ["major", "minor", "patch"] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;
  const length = Math.max(left.pre.length, right.pre.length);
  for (let index = 0; index < length; index++) {
    const l = left.pre[index];
    const r = right.pre[index];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    if (l === r) continue;
    const lNumeric = /^\d+$/.test(l);
    const rNumeric = /^\d+$/.test(r);
    if (lNumeric && rNumeric) return Number(l) < Number(r) ? -1 : 1;
    if (lNumeric) return -1;
    if (rNumeric) return 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

export function fetchLatestVersion(runner: CommandRunner, tag: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(tag)) {
    throw new UpdateError("Invalid npm dist-tag or version.");
  }
  const spec = tag === "latest" ? "hey-hi-hello" : `hey-hi-hello@${tag}`;
  const result = runner.run("npm", ["view", spec, "version", "--json"], { timeoutMs: 15_000 });
  if (result.error !== undefined || result.status !== 0) {
    throw new UpdateError(
      `Could not check npm for the latest hey-hi-hello version: ${describeFailure(result)}`,
    );
  }
  let text = (result.stdout ?? "").trim();
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed === "string") {
      text = parsed;
    } else if (Array.isArray(parsed)) {
      // `npm view <pkg> version --json` prints a JSON array of versions.
      const last = parsed[parsed.length - 1];
      if (typeof last === "string") text = last;
    }
  } catch {
    // Plain-text output: the trimmed stdout is the version.
  }
  const version = text.trim();
  parseVersion(version);
  return version;
}

function isEntrySkillStale(homeDir: string, current: string): boolean {
  for (const root of agentSkillRoots(homeDir)) {
    const file = path.join(root.skillsDir, "hey-hi-hello", "SKILL.md");
    if (!fs.existsSync(file)) continue;
    let stamp: string | null = null;
    try {
      stamp = parseEntryStamp(fs.readFileSync(file, "utf8"));
    } catch {
      stamp = null;
    }
    if (stamp !== current) return true;
  }
  return false;
}

async function confirmWithClack(message: string): Promise<boolean> {
  const { confirm, isCancel } = await import("@clack/prompts");
  const answer = await confirm({ message, initialValue: false });
  return answer === true && !isCancel(answer);
}

export interface UpdateOptions {
  /** Report current vs latest only; change nothing (still spawns npm view). */
  checkOnly?: boolean;
  /** Reserve stdout for the single structured CLI response. */
  json?: boolean;
  /** Skip confirmation. Required for major upgrades and non-interactive runs. */
  yes?: boolean;
  /** Show what would run; run nothing beyond the version lookup. */
  dryRun?: boolean;
  /** npm dist-tag (or exact version) to resolve; defaults to "latest". */
  tag?: string;
  /** Whether a human can answer the confirmation prompt (TTY, not CI/JSON). */
  interactive?: boolean;
  confirm?: (message: string) => Promise<boolean>;
  runner?: CommandRunner;
  /** Running CLI version; defaults to this package's version. */
  currentVersion?: string;
  /** Running CLI file path, for install-method detection. */
  cliPath?: string;
  homeDir?: string;
}

export interface UpdateOutcome {
  action: "check" | "current" | "updated" | "refused" | "cancelled" | "dry-run" | "instructions";
  current: string;
  latest?: string;
  tag: string;
  installMethod: InstallMethod;
  updateAvailable: boolean;
  entrySkillStale?: boolean;
  plannedCommands?: string[];
  refresh?: InitRefreshResult;
  rollbackCommands?: string[];
  message: string;
}

function parseRefreshOutput(stdout: string, context: string): InitRefreshResult {
  try {
    return JSON.parse(stdout) as InitRefreshResult;
  } catch {
    throw new UpdateError(`${context}: the new binary's refresh output could not be read.`);
  }
}

export async function runUpdate(options: UpdateOptions = {}): Promise<UpdateOutcome> {
  const runner = options.runner ?? createCommandRunner();
  const current = options.currentVersion ?? packageVersion();
  const tag = options.tag ?? "latest";
  const cliPath = options.cliPath ?? bundledCliPath();
  const homeDir = options.homeDir ?? os.homedir();
  const installMethod = detectInstallMethod(cliPath);
  const entrySkillStale = isEntrySkillStale(homeDir, current);
  const confirm = options.confirm ?? (options.interactive ? confirmWithClack : undefined);

  const base = { current, tag, installMethod, entrySkillStale };

  if (!options.checkOnly && installMethod !== "npm-global") {
    if (installMethod === "npx-cache") {
      return refreshNpxCopy({ runner, cliPath, current, tag, base, options, confirm });
    }
    return {
      ...base,
      action: "instructions",
      updateAvailable: false,
      message: manualInstruction(installMethod),
    };
  }

  const latest = fetchLatestVersion(runner, tag);
  const comparison = compareVersions(latest, current);

  if (options.checkOnly) {
    return {
      ...base,
      action: "check",
      latest,
      updateAvailable: comparison > 0,
      message:
        comparison > 0 ? `${current} → ${latest} is available.` : `${current} is up to date.`,
    };
  }

  if (comparison <= 0) {
    return {
      ...base,
      action: "current",
      latest,
      updateAvailable: false,
      message: entrySkillStale
        ? `${current} is up to date. Your installed entry skill is stale; run \`hey-hi-hello init --refresh\`.`
        : `${current} is up to date.`,
    };
  }

  const installCommand = `npm install -g hey-hi-hello@${latest}`;
  const invocation = formatLocalInvocation([currentNodePath(), cliPath]);
  const verifyCommand = `${invocation} --version`;
  const refreshCommand = `${invocation} init --refresh --json`;
  const plannedCommands = [installCommand, verifyCommand, refreshCommand];

  if (options.dryRun) {
    return {
      ...base,
      action: "dry-run",
      latest,
      updateAvailable: true,
      plannedCommands,
      message: `Would upgrade hey-hi-hello ${current} → ${latest}:`,
    };
  }

  const major = parseVersion(latest).major > parseVersion(current).major;
  if (major && !options.yes) {
    return {
      ...base,
      action: "refused",
      latest,
      updateAvailable: true,
      message: `hey-hi-hello ${latest} is a major upgrade from ${current} and may contain breaking changes. Re-run with --yes to upgrade:\n  hey-hi-hello update --yes`,
    };
  }
  if (!options.yes) {
    if (!options.interactive || confirm === undefined) {
      return {
        ...base,
        action: "refused",
        latest,
        updateAvailable: true,
        message: `hey-hi-hello ${latest} is available (${current} → ${latest}). Re-run with --yes to upgrade non-interactively.`,
      };
    }
    const approved = await confirm(`Upgrade hey-hi-hello ${current} → ${latest}?`);
    if (!approved) {
      return {
        ...base,
        action: "cancelled",
        latest,
        updateAvailable: true,
        message: "Update cancelled.",
      };
    }
  }

  const install = runner.run("npm", ["install", "-g", `hey-hi-hello@${latest}`], {
    timeoutMs: 180_000,
    inherit: !options.json,
  });
  if (install.error !== undefined || install.status !== 0) {
    throw new UpdateError(
      `npm failed to install hey-hi-hello@${latest}: ${describeFailure(install)}\nNothing was changed. Upgrade manually with:\n  ${installCommand}\nIf this is a permissions error, see https://docs.npmjs.com/resolving-eacces-permissions-errors`,
    );
  }

  const verify = runner.run(process.execPath, [cliPath, "--version"], { timeoutMs: 30_000 });
  const reported = (verify.stdout ?? "").trim().split("\n")[0]?.trim();
  if (verify.error !== undefined || verify.status !== 0 || reported !== latest) {
    throw new UpdateError(
      `npm reported success but the installed hey-hi-hello reports "${reported ?? "nothing"}" (expected ${latest}); not refreshing.\nRollback: npm install -g hey-hi-hello@${current} && hey-hi-hello init --refresh`,
    );
  }

  const refreshRun = runner.run(process.execPath, [cliPath, "init", "--refresh", "--json"], {
    timeoutMs: 60_000,
  });
  if (refreshRun.error !== undefined || refreshRun.status !== 0) {
    throw new UpdateError(
      `Upgraded to ${latest} but refresh with the new binary failed: ${describeFailure(refreshRun)}\nRun \`hey-hi-hello init --refresh\` manually, or roll back: npm install -g hey-hi-hello@${current} && hey-hi-hello init --refresh`,
    );
  }
  const refresh = parseRefreshOutput(refreshRun.stdout, "Refresh after upgrade");

  return {
    ...base,
    action: "updated",
    latest,
    updateAvailable: true,
    refresh,
    rollbackCommands: [`npm install -g hey-hi-hello@${current}`, "hey-hi-hello init --refresh"],
    message: `Updated hey-hi-hello ${current} → ${latest}.`,
  };
}

async function refreshNpxCopy(args: {
  runner: CommandRunner;
  cliPath: string;
  current: string;
  tag: string;
  base: { entrySkillStale: boolean };
  options: UpdateOptions;
  confirm: ((message: string) => Promise<boolean>) | undefined;
}): Promise<UpdateOutcome> {
  const { runner, cliPath, current, tag, base, options, confirm } = args;
  const latest = fetchLatestVersion(runner, tag);
  const refreshCommand = `${formatLocalInvocation([currentNodePath(), cliPath])} init --refresh --json`;
  const note =
    "npx always fetches the newest hey-hi-hello, so there is nothing to upgrade in place.";

  if (options.dryRun) {
    return {
      ...base,
      current,
      tag,
      installMethod: "npx-cache",
      action: "dry-run",
      latest,
      updateAvailable: compareVersions(latest, current) > 0,
      plannedCommands: [refreshCommand],
      message: `${note} Would refresh your installed entry skills with:`,
    };
  }

  if (!options.yes) {
    if (!options.interactive || confirm === undefined) {
      return {
        ...base,
        current,
        tag,
        installMethod: "npx-cache",
        action: "refused",
        latest,
        updateAvailable: compareVersions(latest, current) > 0,
        message: `${note}\nRe-run with --yes to refresh entry skills now, or run \`hey-hi-hello init --refresh\` yourself.`,
      };
    }
    const approved = await confirm(`${note} Refresh your installed entry skills now?`);
    if (!approved) {
      return {
        ...base,
        current,
        tag,
        installMethod: "npx-cache",
        action: "cancelled",
        latest,
        updateAvailable: compareVersions(latest, current) > 0,
        message: "Update cancelled.",
      };
    }
  }

  const refreshRun = runner.run(process.execPath, [cliPath, "init", "--refresh", "--json"], {
    timeoutMs: 60_000,
  });
  if (refreshRun.error !== undefined || refreshRun.status !== 0) {
    throw new UpdateError(
      `Refresh with the npx copy failed: ${describeFailure(refreshRun)}\nRun \`hey-hi-hello init --refresh\` manually.`,
    );
  }
  const refresh = parseRefreshOutput(refreshRun.stdout, "Refresh (npx copy)");

  return {
    ...base,
    current,
    tag,
    installMethod: "npx-cache",
    action: "updated",
    latest,
    updateAvailable: compareVersions(latest, current) > 0,
    refresh,
    message: `${note} Entry skills refreshed.`,
  };
}
