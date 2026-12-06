import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveInvocationCommand } from "../src/init.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

const CLI = path.resolve("dist/cli.js");

let root: string;
let home: string;
let project: string;

beforeEach(() => {
  root = makeTempDir("hhh-cli-");
  home = path.join(root, "home");
  project = path.join(root, "project");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
});

afterEach(() => {
  cleanup(root);
});

function run(
  args: string[],
  options: { cwd?: string; home?: string; env?: Record<string, string> } = {},
) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    cwd: options.cwd ?? project,
    env: {
      ...process.env,
      HOME: options.home ?? home,
      CI: "",
      NO_COLOR: "1",
      VITEST: "",
      ...options.env,
    },
    timeout: 30_000,
  });

  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function parseJson(result: { stdout: string }) {
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

describe("scan command", () => {
  it("returns JSON and survives a recursive YAML alias", () => {
    writeSkill(
      home,
      ".agents/skills/circular",
      "name: circular\ndescription: circular alias\nloop: &a\n  self: *a",
    );

    const result = run(["scan", "--json"]);

    expect(result.status).toBe(0);
    const output = parseJson(result);
    expect(output.ok).toBe(true);
    expect((output.skills as unknown[]).length).toBe(1);
  });

  it("discovers BOM-prefixed skills with scalar tags", () => {
    writeSkill(
      home,
      ".agents/skills/bom",
      "name: bom\ndescription: bom\ntags: rust, cli",
      "body",
      true,
    );

    const result = run(["scan", "--json"]);
    const output = parseJson(result);
    const skills = output.skills as Array<{ id: string; tags: string[] }>;

    expect(result.status).toBe(0);
    expect(skills.map((skill) => skill.id)).toEqual(["bom"]);
    expect(skills[0]?.tags).toEqual(["rust", "cli"]);
  });
});

describe("rank command", () => {
  it("validates --min-score and returns a structured usage error", () => {
    for (const value of ["abc", "55abc", "1e2", "-5", "0x10"]) {
      const result = run(["rank", "security audit", "--min-score", value, "--json"]);
      expect(result.status).toBe(2);
      const output = parseJson(result) as { ok: boolean; error: { code: string } };
      expect(output.ok).toBe(false);
      expect(output.error.code).toBe("USAGE");
    }
  });

  it("rejects negative --top values", () => {
    const result = run(["rank", "security audit", "--top", "-1", "--json"]);
    expect(result.status).toBe(2);
    expect((parseJson(result) as { error: { code: string } }).error.code).toBe("USAGE");
  });

  it("accepts a prompt beginning with a dash", () => {
    const result = run(["rank", "-debug the failing test", "--json"]);
    expect(result.status).toBe(0);
    const output = parseJson(result) as { ok: boolean; query: string };
    expect(output.ok).toBe(true);
    expect(output.query).toBe("-debug the failing test");
  });

  it("resolves a relative custom path against --cwd", () => {
    writeSkill(project, "custom-skills/custom-a", "name: custom-a\ndescription: custom skill");

    const result = run([
      "rank",
      "custom",
      "--custom",
      "./custom-skills",
      "--cwd",
      project,
      "--json",
    ]);
    const output = parseJson(result) as {
      discoveredCount: number;
      selected: Array<{ skill: { id: string } }>;
    };

    expect(result.status).toBe(0);
    expect(output.discoveredCount).toBe(1);
    expect(output.selected[0]?.skill.id).toBe("custom-a");
  });

  it("surfaces scan collisions in rank output", () => {
    writeSkill(home, ".agents/skills/one", "name: duplicate\ndescription: security audit one");
    writeSkill(home, ".agents/skills/two", "name: duplicate\ndescription: security audit two");

    const result = run(["rank", "security audit", "--json"]);
    const output = parseJson(result) as {
      scan: { collisionsCount: number; collisionSamples: unknown[] };
    };

    expect(result.status).toBe(0);
    expect(output.scan.collisionsCount).toBe(1);
    expect(output.scan.collisionSamples).toHaveLength(1);
  });

  it("returns a structured usage error when the prompt is missing", () => {
    const result = run(["rank", "--json"]);
    expect(result.status).toBe(2);
    expect((parseJson(result) as { error: { code: string } }).error.code).toBe("USAGE");
  });
});

describe("config", () => {
  it("reports a CONFIG error for invalid YAML", () => {
    fs.writeFileSync(path.join(root, "config.yaml"), "ranking: [unclosed\n");

    const result = run(["scan", "--json", "--config", path.join(root, "config.yaml")]);
    const output = parseJson(result) as { ok: boolean; error: { code: string; message: string } };

    expect(result.status).toBe(2);
    expect(output.ok).toBe(false);
    expect(output.error.code).toBe("CONFIG");
    expect(output.error.message).toContain("Invalid YAML");
  });

  it("reports a CONFIG error for a schema violation", () => {
    fs.writeFileSync(path.join(root, "config.yaml"), "ranking:\n  minimum_score: 150\n");

    const result = run(["scan", "--json", "--config", path.join(root, "config.yaml")]);
    const output = parseJson(result) as { error: { code: string; message: string } };

    expect(result.status).toBe(2);
    expect(output.error.code).toBe("CONFIG");
    expect(output.error.message).toContain("ranking.minimum_score");
  });

  it("resolves trust from the config file", () => {
    writeSkill(home, ".agents/skills/trusted-a", "name: trusted-a\ndescription: trusted");
    writeSkill(home, ".agents/skills/plain-a", "name: plain-a\ndescription: plain");
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      `safety:\n  trusted_directories:\n    - "${path.join(home, ".agents/skills/trusted-a")}"\n`,
    );

    const result = run(["scan", "--json", "--config", path.join(root, "config.yaml")]);
    const output = parseJson(result) as {
      skills: Array<{ id: string; trust: string }>;
    };

    expect(result.status).toBe(0);
    const byId = new Map(output.skills.map((item) => [item.id, item.trust]));
    expect(byId.get("trusted-a")).toBe("trusted");
    expect(byId.get("plain-a")).toBe("unknown");
  });

  it("applies ranking.minimum_score from config", () => {
    writeSkill(home, ".agents/skills/tool-a", "name: tool-a\ndescription: a handy tool");
    fs.writeFileSync(path.join(root, "config.yaml"), "ranking:\n  minimum_score: 100\n");

    const result = run([
      "rank",
      "tool",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
    ]);
    const output = parseJson(result) as { selected: unknown[] };

    expect(result.status).toBe(0);
    expect(output.selected).toHaveLength(0);
  });

  it("lets an explicit --min-score beat the config value", () => {
    writeSkill(home, ".agents/skills/tool-a", "name: tool-a\ndescription: a handy tool");
    fs.writeFileSync(path.join(root, "config.yaml"), "ranking:\n  minimum_score: 100\n");

    const result = run([
      "rank",
      "tool",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
      "--min-score",
      "0",
    ]);
    const output = parseJson(result) as { selected: Array<{ skill: { id: string } }> };

    expect(result.status).toBe(0);
    expect(output.selected.map((item) => item.skill.id)).toEqual(["tool-a"]);
  });

  it("applies safety.strict_trust from config", () => {
    writeSkill(home, ".agents/skills/tool-a", "name: tool-a\ndescription: a handy tool");
    writeSkill(home, ".agents/skills/tool-b", "name: tool-b\ndescription: another tool");
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      [
        "safety:",
        "  strict_trust: true",
        "  trusted_directories:",
        `    - "${path.join(home, ".agents/skills/tool-a")}"`,
        "",
      ].join("\n"),
    );

    const result = run([
      "rank",
      "tool",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
      "--min-score",
      "0",
    ]);
    const output = parseJson(result) as {
      eligibleCount: number;
      selected: Array<{ skill: { id: string } }>;
    };

    expect(result.status).toBe(0);
    expect(output.eligibleCount).toBe(1);
    expect(output.selected.map((item) => item.skill.id)).toEqual(["tool-a"]);
  });

  it("honors HEY_HI_HELLO_CONFIG", () => {
    writeSkill(home, ".agents/skills/env-a", "name: env-a\ndescription: from env config");
    fs.writeFileSync(
      path.join(root, "env-config.yaml"),
      `safety:\n  trusted_directories:\n    - "${path.join(home, ".agents/skills/env-a")}"\n`,
    );

    const result = run(["scan", "--json"], {
      home,
      env: { HEY_HI_HELLO_CONFIG: path.join(root, "env-config.yaml") },
    });
    const output = parseJson(result) as { skills: Array<{ id: string; trust: string }> };

    expect(result.status).toBe(0);
    expect(output.skills.find((item) => item.id === "env-a")?.trust).toBe("trusted");
  });
});

describe("init command", () => {
  it("fails closed in a non-TTY shell without flags and mutates nothing", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    const result = run(["init", "--json"]);
    const output = parseJson(result) as { ok: boolean; error: { code: string; message: string } };

    expect(result.status).toBe(2);
    expect(output.ok).toBe(false);
    expect(output.error.code).toBe("USAGE");
    expect(output.error.message).toContain("Non-interactive shell detected");
    expect(fs.existsSync(path.join(home, ".claude/skills"))).toBe(false);
  });

  it("installs the entry-point skill into detected agents with --yes", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    const result = run(["init", "--yes", "--json"]);
    const output = parseJson(result) as {
      ok: boolean;
      installed: Array<{ agent: string; status: string }>;
    };

    expect(result.status).toBe(0);
    expect(output.ok).toBe(true);
    expect(output.installed).toEqual([
      expect.objectContaining({ agent: "claude", status: "installed" }),
    ]);
    expect(fs.existsSync(path.join(home, ".claude/skills/hey-hi-hello/SKILL.md"))).toBe(true);
  });

  it("writes a runnable invocation into the installed SKILL.md", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    const result = run(["init", "--yes", "--json"]);
    expect(result.status).toBe(0);

    const installed = fs.readFileSync(
      path.join(home, ".claude/skills/hey-hi-hello/SKILL.md"),
      "utf8",
    );
    expect(installed).not.toContain("{{HEY_HI_HELLO_COMMAND}}");
    // The package is unpublished, so an npx fallback would 404.
    expect(installed).not.toContain("npx");

    const bashBlock = installed.match(/```bash\n([\s\S]*?)```/);
    expect(bashBlock).not.toBeNull();
    const command = bashBlock?.[1]?.trim() ?? "";
    expect(command).toMatch(/rank "<the user's task in their own words>" --json --top 3$/);

    const executed = spawnSync(command, { encoding: "utf8", shell: true, timeout: 30_000 });
    expect(executed.status).toBe(0);
  });

  it("keeps the installed entry skill small because it costs tokens every turn", () => {
    const template = fs.readFileSync(path.resolve("SKILL.md"), "utf8");

    expect(template.split("\n").length).toBeLessThanOrEqual(20);
    expect(template).toMatch(
      /^description: Use at the start of any coding, design, writing or analysis task/m,
    );
    expect(template).toContain("If `selected` is empty, continue normally. Do not retry.");
    expect(template).toContain("Run this once per task, not once per step.");
  });

  it("resolves the invocation to hey-hi-hello when it is on PATH", () => {
    const binDir = makeTempDir("hhh-bin-");
    const fake = path.join(binDir, "hey-hi-hello");
    fs.writeFileSync(fake, "#!/bin/sh\n");
    fs.chmodSync(fake, 0o755);

    try {
      expect(resolveInvocationCommand({ pathEnv: binDir })).toBe("hey-hi-hello");
    } finally {
      cleanup(binDir);
    }
  });

  it("falls back to node with an absolute path when hey-hi-hello is not on PATH", () => {
    const command = resolveInvocationCommand({ pathEnv: "" });

    expect(command).toMatch(/^node ".+"$/);
    const cliPath = command.slice(6, -1);
    expect(fs.existsSync(cliPath)).toBe(true);
  });

  it("marks a second init as unchanged when the entry skill is current", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    run(["init", "--yes", "--json"]);
    const second = run(["init", "--yes", "--json"]);
    const output = parseJson(second) as {
      installed: Array<{ agent: string; status: string }>;
    };

    expect(second.status).toBe(0);
    expect(output.installed).toEqual([
      expect.objectContaining({ agent: "claude", status: "unchanged" }),
    ]);
  });

  it("creates the vault only when --vault is passed", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    const withoutVault = run(["init", "--yes", "--json"]);
    expect(withoutVault.status).toBe(0);
    expect(fs.existsSync(path.join(home, ".hey-hi-hello/vault"))).toBe(false);

    const withVault = run(["init", "--yes", "--vault", "--json"]);
    const output = parseJson(withVault) as { vaultStatus: string };
    expect(withVault.status).toBe(0);
    expect(output.vaultStatus).toBe("created");
    expect(fs.existsSync(path.join(home, ".hey-hi-hello/vault"))).toBe(true);
  });
});

describe("packaging", () => {
  it("ships an executable dist/cli.js with a node shebang and a matching bin field", () => {
    const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as {
      bin?: Record<string, string>;
    };
    const binPath = pkg.bin?.["hey-hi-hello"];
    expect(binPath).toBeDefined();

    const cliPath = path.resolve(binPath ?? "");
    expect(fs.existsSync(cliPath)).toBe(true);
    expect(fs.readFileSync(cliPath, "utf8").split("\n")[0]).toBe("#!/usr/bin/env node");
  });

  it("ships the SKILL.md template next to dist so init can read it from the package", () => {
    const pkgRoot = path.resolve();
    expect(fs.existsSync(path.join(pkgRoot, "SKILL.md"))).toBe(true);
    expect(fs.readFileSync(path.join(pkgRoot, "SKILL.md"), "utf8")).toContain(
      "{{HEY_HI_HELLO_COMMAND}}",
    );
  });
});
