import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type CommandRunResult,
  type CommandRunner,
  UpdateError,
  compareVersions,
  detectInstallMethod,
  fetchLatestVersion,
  parseVersion,
  runUpdate,
} from "../src/update.js";
import { cleanup, makeTempDir } from "./helpers.js";

function ok(stdout = ""): CommandRunResult {
  return { status: 0, stdout, stderr: "" };
}

class FakeRunner implements CommandRunner {
  readonly calls: Array<{
    file: string;
    args: string[];
    options: { timeoutMs?: number; inherit?: boolean } | undefined;
  }> = [];
  private readonly handlers = new Map<string, CommandRunResult>();

  on(file: string, args: string[], result: CommandRunResult): this {
    this.handlers.set(JSON.stringify([file, ...args]), result);
    return this;
  }

  run(
    file: string,
    args: string[],
    options?: { timeoutMs?: number; inherit?: boolean },
  ): CommandRunResult {
    this.calls.push({ file, args, options });
    const handler = this.handlers.get(JSON.stringify([file, ...args]));
    if (handler === undefined) {
      return { status: 1, stdout: "", stderr: `unexpected call: ${file} ${args.join(" ")}` };
    }
    return handler;
  }

  calledWith(file: string, args: string[]): boolean {
    return this.calls.some(
      (call) => call.file === file && JSON.stringify(call.args) === JSON.stringify(args),
    );
  }
}

const NPM_GLOBAL_CLI = "/usr/local/lib/node_modules/hey-hi-hello/dist/cli.js";
const refreshJson = JSON.stringify({ ok: true, agents: [], hooks: [], warnings: [] });

function npmView(runner: FakeRunner, version: string): FakeRunner {
  // Real `npm view <pkg> version --json` prints a JSON array.
  return runner.on(
    "npm",
    ["view", "hey-hi-hello", "version", "--json"],
    ok(`[\n  "${version}"\n]`),
  );
}

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-update-");
});

afterEach(() => {
  cleanup(home);
});

function baseOptions(runner: FakeRunner, over: object = {}) {
  return {
    currentVersion: "0.1.1",
    cliPath: NPM_GLOBAL_CLI,
    homeDir: home,
    runner,
    yes: true,
    ...over,
  };
}

describe("compareVersions", () => {
  it("orders releases and prereleases by semver rules", () => {
    expect(compareVersions("0.1.1", "0.1.1")).toBe(0);
    expect(compareVersions("0.1.2", "0.1.1")).toBe(1);
    expect(compareVersions("0.2.0", "0.1.9")).toBe(1);
    expect(compareVersions("1.0.0", "0.9.9")).toBe(1);
    expect(compareVersions("0.1.1", "0.1.2")).toBe(-1);
    expect(compareVersions("1.0.0-alpha", "1.0.0")).toBe(-1);
    expect(compareVersions("1.0.0", "1.0.0-alpha")).toBe(1);
    expect(compareVersions("1.0.0-alpha.1", "1.0.0-alpha.beta")).toBe(-1);
    expect(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.10")).toBe(-1);
    expect(compareVersions("1.0.0-rc.1", "1.0.0-alpha")).toBe(1);
  });

  it("rejects malformed versions", () => {
    expect(() => parseVersion("1.2")).toThrow(UpdateError);
    expect(() => parseVersion("v1.2.3")).toThrow(UpdateError);
    expect(() => compareVersions("latest", "0.1.1")).toThrow(UpdateError);
  });
});

describe("detectInstallMethod", () => {
  it("classifies npm global layouts (unix and windows)", () => {
    expect(detectInstallMethod(NPM_GLOBAL_CLI)).toBe("npm-global");
    expect(
      detectInstallMethod(
        "C:\\Users\\x\\AppData\\Roaming\\npm\\node_modules\\hey-hi-hello\\dist\\cli.js",
      ),
    ).toBe("npm-global");
  });

  it("classifies the other managers and the npx cache by path segments", () => {
    expect(
      detectInstallMethod("/home/x/.npm/_npx/deadbeef/node_modules/hey-hi-hello/dist/cli.js"),
    ).toBe("npx-cache");
    expect(
      detectInstallMethod(
        "/home/x/.local/share/pnpm/global/5/node_modules/.pnpm/hey-hi-hello@0.1.1/node_modules/hey-hi-hello/dist/cli.js",
      ),
    ).toBe("pnpm-global");
    expect(
      detectInstallMethod("/home/x/.bun/install/global/node_modules/hey-hi-hello/dist/cli.js"),
    ).toBe("bun-global");
    expect(detectInstallMethod("/home/x/.yarn/global/node_modules/hey-hi-hello/dist/cli.js")).toBe(
      "yarn-global",
    );
  });

  it("detects a git checkout by walking up to .git", () => {
    const root = makeTempDir("hhh-git-checkout-");
    try {
      fs.mkdirSync(path.join(root, ".git"), { recursive: true });
      expect(detectInstallMethod(path.join(root, "dist/cli.js"))).toBe("git-checkout");
    } finally {
      cleanup(root);
    }
  });

  it("falls back to unknown", () => {
    expect(detectInstallMethod("/opt/custom/hey-hi-hello/dist/cli.js")).toBe("unknown");
  });
});

describe("fetchLatestVersion", () => {
  it("parses npm's array-shaped JSON output with the fixed 15s timeout", () => {
    const runner = npmView(new FakeRunner(), "0.2.0");
    expect(fetchLatestVersion(runner, "latest")).toBe("0.2.0");
    expect(runner.calls[0]?.options?.timeoutMs).toBe(15_000);
  });

  it("passes an explicit tag through as a fixed package spec", () => {
    const runner = new FakeRunner().on(
      "npm",
      ["view", "hey-hi-hello@beta", "version", "--json"],
      ok('"1.0.0-beta.1"'),
    );
    expect(fetchLatestVersion(runner, "beta")).toBe("1.0.0-beta.1");
  });

  it("reports registry failure plainly", () => {
    const runner = new FakeRunner().on("npm", ["view", "hey-hi-hello", "version", "--json"], {
      status: 1,
      stdout: "",
      stderr: "npm error ENOTFOUND registry.npmjs.org",
    });
    expect(() => fetchLatestVersion(runner, "latest")).toThrow(/Could not check npm/);
  });
});

describe("runUpdate", () => {
  it("check-only reports current vs latest and runs nothing else", async () => {
    const runner = npmView(new FakeRunner(), "0.1.1");
    const outcome = await runUpdate(baseOptions(runner, { checkOnly: true, yes: false }));

    expect(outcome.action).toBe("check");
    expect(outcome.updateAvailable).toBe(false);
    expect(outcome.installMethod).toBe("npm-global");
    expect(runner.calls).toHaveLength(1);
  });

  it("upgrades a patch release: install exact, verify with new binary, refresh from it", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2")
      .on("npm", ["install", "-g", "hey-hi-hello@0.1.2"], ok("added 1 package"))
      .on("hey-hi-hello", ["--version"], ok("0.1.2\n"))
      .on("hey-hi-hello", ["init", "--refresh", "--json"], ok(refreshJson));

    const outcome = await runUpdate(baseOptions(runner));

    expect(outcome.action).toBe("updated");
    expect(outcome.rollbackCommands?.[0]).toContain("hey-hi-hello@0.1.1");
    expect(runner.calls.map((call) => call.file)).toEqual([
      "npm",
      "npm",
      "hey-hi-hello",
      "hey-hi-hello",
    ]);
    expect(runner.calls[1]?.options?.inherit).toBe(true);
  });

  it("refuses a major upgrade without --yes", async () => {
    const runner = npmView(new FakeRunner(), "1.0.0");
    const outcome = await runUpdate(baseOptions(runner, { yes: false }));

    expect(outcome.action).toBe("refused");
    expect(outcome.message).toContain("--yes");
    expect(runner.calledWith("npm", ["install", "-g", "hey-hi-hello@1.0.0"])).toBe(false);
  });

  it("refuses a patch upgrade non-interactively without --yes", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2");
    const outcome = await runUpdate(baseOptions(runner, { yes: false, interactive: false }));

    expect(outcome.action).toBe("refused");
    expect(runner.calls).toHaveLength(1);
  });

  it("reports cancelled when the user declines the prompt", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2");
    const outcome = await runUpdate(
      baseOptions(runner, { yes: false, interactive: true, confirm: async () => false }),
    );

    expect(outcome.action).toBe("cancelled");
    expect(runner.calls).toHaveLength(1);
  });

  it("dry-run shows the plan and installs nothing", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2");
    const outcome = await runUpdate(baseOptions(runner, { dryRun: true, yes: false }));

    expect(outcome.action).toBe("dry-run");
    expect(outcome.plannedCommands?.[0]).toBe("npm install -g hey-hi-hello@0.1.2");
    expect(runner.calls).toHaveLength(1);
  });

  it("install failure (EACCES) changes nothing else and points at the manual fix", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2").on(
      "npm",
      ["install", "-g", "hey-hi-hello@0.1.2"],
      { status: 1, stdout: "", stderr: "npm error code EACCES" },
    );

    await expect(runUpdate(baseOptions(runner))).rejects.toThrow(/docs\.npmjs\.com/);
    await expect(runUpdate(baseOptions(runner))).rejects.toThrow(
      /npm install -g hey-hi-hello@0\.1\.2/,
    );
    expect(runner.calledWith("hey-hi-hello", ["init", "--refresh", "--json"])).toBe(false);
  });

  it("stops before refresh when the installed binary reports the wrong version", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2")
      .on("npm", ["install", "-g", "hey-hi-hello@0.1.2"], ok(""))
      .on("hey-hi-hello", ["--version"], ok("0.1.1\n"));

    await expect(runUpdate(baseOptions(runner))).rejects.toThrow(/expected 0\.1\.2/);
    expect(runner.calledWith("hey-hi-hello", ["init", "--refresh", "--json"])).toBe(false);
  });

  it("git checkout gets instructions and no commands run at all", async () => {
    const root = makeTempDir("hhh-update-git-");
    try {
      fs.mkdirSync(path.join(root, ".git"), { recursive: true });
      const runner = new FakeRunner();
      const outcome = await runUpdate(
        baseOptions(runner, { cliPath: path.join(root, "dist/cli.js") }),
      );

      expect(outcome.action).toBe("instructions");
      expect(outcome.installMethod).toBe("git-checkout");
      expect(outcome.message).toContain("git pull && npm ci && npm run build && npm install -g .");
      expect(runner.calls).toHaveLength(0);
    } finally {
      cleanup(root);
    }
  });

  it("npx cache refreshes entry skills with the current binary and installs nothing", async () => {
    const cliPath = "/home/x/.npm/_npx/deadbeef/node_modules/hey-hi-hello/dist/cli.js";
    const runner = npmView(new FakeRunner(), "0.1.1").on(
      process.execPath,
      [cliPath, "init", "--refresh", "--json"],
      ok(refreshJson),
    );

    const outcome = await runUpdate(baseOptions(runner, { cliPath }));

    expect(outcome.action).toBe("updated");
    expect(outcome.installMethod).toBe("npx-cache");
    expect(runner.calledWith("npm", ["install", "-g", "hey-hi-hello@0.1.1"])).toBe(false);
  });

  it("flags a stale entry skill stamp when already up to date", async () => {
    const entryDir = path.join(home, ".claude/skills/hey-hi-hello");
    fs.mkdirSync(entryDir, { recursive: true });
    fs.writeFileSync(
      path.join(entryDir, "SKILL.md"),
      "<!-- hey-hi-hello v0.0.0 -->\n# Hey-Hi-Hello\n",
    );
    const runner = npmView(new FakeRunner(), "0.1.1");

    const outcome = await runUpdate(baseOptions(runner, { checkOnly: true }));

    expect(outcome.entrySkillStale).toBe(true);
  });
});

describe("network guard", () => {
  it("no src file uses network APIs (update only spawns npm)", () => {
    const srcDir = path.resolve("src");
    const offenders: string[] = [];
    for (const file of fs.readdirSync(srcDir).filter((name) => name.endsWith(".ts"))) {
      const content = fs.readFileSync(path.join(srcDir, file), "utf8");
      if (
        /\bfetch\s*\(|from\s+"node:https?"|from\s+"node:net"|https?\.request\s*\(/.test(content)
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
