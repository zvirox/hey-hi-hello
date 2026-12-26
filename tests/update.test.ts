import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePackageBin } from "../src/executable.js";
import {
  type CommandRunResult,
  type CommandRunner,
  UpdateError,
  compareVersions,
  createCommandRunner,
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
  it("rejects a malformed tag before calling the runner", () => {
    const runner = new FakeRunner();
    expect(() => fetchLatestVersion(runner, "release candidate")).toThrow(/tag/i);
    expect(runner.calls).toEqual([]);
  });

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

describe("default command runner", () => {
  function makeNpmScript(directory: string): string {
    const packageDir = path.join(directory, "node_modules", "npm");
    const script = path.join(packageDir, "bin", "npm-cli.js");
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(
      path.join(packageDir, "package.json"),
      JSON.stringify({ name: "npm", bin: { npm: "bin/npm-cli.js" } }),
    );
    fs.writeFileSync(script, "console.log(JSON.stringify(process.argv.slice(2)));\n", {
      mode: 0o755,
    });
    return fs.realpathSync.native(script);
  }

  it("refuses an unrelated executable", () => {
    const other = createCommandRunner().run("other-tool", []);
    expect(other.error).toMatch(/unsupported/i);
  });

  it("launches a resolved npm JS entry with literal argv", () => {
    const bin = path.join(home, "package manager");
    const script = makeNpmScript(bin);
    if (process.platform === "win32") {
      fs.writeFileSync(path.join(bin, "npm.cmd"), "@echo off\r\n");
    } else {
      fs.symlinkSync(script, path.join(bin, "npm"));
    }
    vi.stubEnv("PATH", bin);
    try {
      const args = ["view", "hey-hi-hello@beta", "version", "--json"];
      const result = createCommandRunner().run("npm", args);
      expect(result).toMatchObject({ status: 0 });
      expect(result.error).toBeUndefined();
      expect(JSON.parse(result.stdout)).toEqual(args);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("resolves the supported adjacent Windows npm .cmd layout", () => {
    const bin = path.join(home, "node installation");
    const script = makeNpmScript(bin);
    fs.writeFileSync(path.join(bin, "npm.cmd"), "@echo off\r\n");
    expect(resolvePackageBin("npm", bin, path.join(home, "project"), "win32")).toBe(script);
  });

  it("rejects a shim whose adjacent package resolves into the project", () => {
    const cwd = path.join(home, "project");
    const bin = path.join(home, "external-bin");
    const modules = path.join(bin, "node_modules");
    const script = makeNpmScript(cwd);
    fs.mkdirSync(modules, { recursive: true });
    fs.writeFileSync(path.join(bin, "npm.cmd"), "@echo off\r\n");
    fs.symlinkSync(path.dirname(path.dirname(script)), path.join(modules, "npm"), "junction");

    expect(resolvePackageBin("npm", bin, cwd, "win32")).toBeUndefined();
  });

  it.skipIf(process.platform === "win32")(
    "rejects a PATH symlink into the project even when the package identity matches",
    () => {
      const project = path.join(home, "project");
      const cwd = path.join(project, "nested");
      const bin = path.join(home, "external-bin");
      fs.mkdirSync(bin);
      fs.mkdirSync(cwd, { recursive: true });
      fs.mkdirSync(path.join(project, ".git"));
      fs.symlinkSync(makeNpmScript(project), path.join(bin, "npm"));
      expect(resolvePackageBin("npm", bin, cwd)).toBeUndefined();
    },
  );

  it("rejects relative PATH entries and directories in place of executables", () => {
    const bin = path.join(home, "bin");
    fs.mkdirSync(path.join(bin, process.platform === "win32" ? "npm.cmd" : "npm"), {
      recursive: true,
    });
    expect(
      resolvePackageBin(
        "npm",
        `.${path.delimiter}bin${path.delimiter}${bin}`,
        path.join(home, "project"),
      ),
    ).toBeUndefined();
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

  it.each([false, true])(
    "installs, verifies and refreshes a patch release (JSON %s)",
    async (json) => {
      const runner = npmView(new FakeRunner(), "0.1.2")
        .on("npm", ["install", "-g", "hey-hi-hello@0.1.2"], ok("added 1 package"))
        .on(process.execPath, [NPM_GLOBAL_CLI, "--version"], ok("0.1.2\n"))
        .on(process.execPath, [NPM_GLOBAL_CLI, "init", "--refresh", "--json"], ok(refreshJson));

      const outcome = await runUpdate(baseOptions(runner, { json }));

      expect(outcome.action).toBe("updated");
      expect(outcome.rollbackCommands?.[0]).toContain("hey-hi-hello@0.1.1");
      expect(runner.calls.map((call) => call.file)).toEqual([
        "npm",
        "npm",
        process.execPath,
        process.execPath,
      ]);
      expect(runner.calls[1]?.options?.inherit).toBe(!json);
    },
  );

  it("refuses a major upgrade without --yes", async () => {
    const runner = npmView(new FakeRunner(), "1.0.0");
    const outcome = await runUpdate(baseOptions(runner, { yes: false }));

    expect(outcome.action).toBe("refused");
    expect(outcome.message).toContain("--yes");
    expect(outcome.message).not.toContain("\\n");
    expect(outcome.message).toContain("\n  hey-hi-hello update --yes");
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
    expect(
      runner.calledWith(process.execPath, [NPM_GLOBAL_CLI, "init", "--refresh", "--json"]),
    ).toBe(false);
  });

  it("stops before refresh when the installed binary reports the wrong version", async () => {
    const runner = npmView(new FakeRunner(), "0.1.2")
      .on("npm", ["install", "-g", "hey-hi-hello@0.1.2"], ok(""))
      .on(process.execPath, [NPM_GLOBAL_CLI, "--version"], ok("0.1.1\n"));

    await expect(runUpdate(baseOptions(runner))).rejects.toThrow(/expected 0\.1\.2/);
    expect(
      runner.calledWith(process.execPath, [NPM_GLOBAL_CLI, "init", "--refresh", "--json"]),
    ).toBe(false);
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
  it("restricts fetch to model installation and npm invocations to update", () => {
    const srcDir = path.resolve("src");
    const offenders: string[] = [];
    for (const file of fs
      .readdirSync(srcDir, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts"))) {
      const content = fs.readFileSync(path.join(srcDir, file), "utf8");
      if (
        /["'](?:node:)?(?:https?|http2|net|tls|dgram|undici|node-fetch|axios)["']|\b(?:https?\.(?:request|get)|WebSocket|EventSource)\s*\(/.test(
          content,
        ) ||
        (file !== "model-installer.ts" && /\bfetch\s*\(/.test(content)) ||
        (file !== "update.ts" &&
          /\b(?:run|spawnSync|spawn|execFileSync|execFile)\s*\(\s*["']npm["']/.test(content))
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
