import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderEntrySkill, resolveInvocationArgv, resolveInvocationCommand } from "../src/init.js";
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
  options: { cwd?: string; home?: string; env?: Record<string, string>; input?: string } = {},
) {
  const homeDir = options.home ?? home;
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    cwd: options.cwd ?? project,
    input: options.input,
    env: {
      ...process.env,
      HOME: homeDir,
      // On Windows os.homedir() reads USERPROFILE, not HOME, so both go with
      // the throwaway home or every CLI test would write into the real profile.
      USERPROFILE: homeDir,
      // Hook config locations must resolve inside the throwaway home too.
      CODEX_HOME: "",
      XDG_CONFIG_HOME: "",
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

/** Assert exit 0, showing the CLI's own error if it bailed. */
function expectOk(result: { status: number | null; stdout: string; stderr: string }): void {
  expect(result.status, `${result.stderr}${result.stdout}`).toBe(0);
}

/**
 * A path as a YAML scalar. Single quotes keep backslashes literal, which is
 * what Windows paths need: in double quotes `"C:\Users\..."` YAML reads `\U` as
 * an escape and the whole file fails to parse.
 */
function yamlPath(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * The throwaway home, with symlinks resolved. The CLI canonicalizes discovery
 * roots, and macOS temp directories live behind `/var` -> `/private/var`, so
 * expectations must compare against the real path.
 */
function realHome(): string {
  return fs.realpathSync(home);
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

describe("config command", () => {
  it("reports defaults when the file is absent", () => {
    const result = run(["config", "--json", "--config", path.join(root, "missing.yaml")]);

    expect(result.status).toBe(0);
    const output = parseJson(result) as {
      ok: boolean;
      path: string;
      exists: boolean;
      config: { ranking: { minimum_score: number }; vault: { enabled: boolean } };
      derived: { vaultPath: string };
    };
    expect(output.ok).toBe(true);
    expect(output.exists).toBe(false);
    expect(output.config.ranking.minimum_score).toBe(55);
    expect(output.config.vault.enabled).toBe(true);
    expect(output.derived.vaultPath).toBe(path.join(home, ".hey-hi-hello/vault"));
  });

  it("reports values from the file and expands the vault path", () => {
    const file = path.join(root, "config.yaml");
    fs.writeFileSync(
      file,
      'vault:\n  enabled: true\n  path: "~/custom-vault"\nranking:\n  primary_limit: 2\n',
    );

    const result = run(["config", "--json", "--config", file]);
    const output = parseJson(result) as {
      exists: boolean;
      config: { vault: { enabled: boolean }; ranking: { primary_limit: number } };
      derived: { vaultPath: string };
    };

    expect(result.status).toBe(0);
    expect(output.exists).toBe(true);
    expect(output.config.vault.enabled).toBe(true);
    expect(output.config.ranking.primary_limit).toBe(2);
    expect(output.derived.vaultPath).toBe(path.join(home, "custom-vault"));
  });

  it("rejects an invalid file with a CONFIG error", () => {
    const file = path.join(root, "config.yaml");
    fs.writeFileSync(file, "ranking:\n  minimum_score: 150\n");

    const result = run(["config", "--json", "--config", file]);

    expect(result.status).toBe(2);
    expect((parseJson(result) as { error: { code: string } }).error.code).toBe("CONFIG");
  });

  it("prints a readable summary", () => {
    const result = run(["config", "--config", path.join(root, "missing.yaml")]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Hey-Hi-Hello — Config");
    expect(result.stdout).toContain("ranking");
    expect(result.stdout).toContain("privacy");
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

  it("rank --stdin delivers adversarial text byte-identical and executes nothing", () => {
    const marker = path.join(root, "pwned-marker");
    const adversarial = `fix $(touch ${marker}) and \`touch ${marker}\`; echo "dq" 'sq' $HOME && second line`;
    for (const input of [adversarial, `${adversarial}\n`]) {
      const result = run(["rank", "--stdin", "--json"], { input });
      expectOk(result);
      // One trailing line terminator (the heredoc's) is stripped; the rest
      // is byte-identical, newlines and metacharacters included.
      expect((parseJson(result) as { query: string }).query).toBe(adversarial);
      expect(fs.existsSync(marker), "stdin text must never reach a shell").toBe(false);
    }
  });

  it("rejects --stdin together with a positional prompt and empty stdin", () => {
    const both = run(["rank", "some task", "--stdin", "--json"], { input: "other task" });
    expect(both.status).toBe(2);
    expect((parseJson(both) as { error: { code: string } }).error.code).toBe("USAGE");

    const empty = run(["rank", "--stdin", "--json"], { input: "  \n" });
    expect(empty.status).toBe(2);
    expect((parseJson(empty) as { error: { code: string } }).error.code).toBe("USAGE");

    const missing = run(["rank", "--json"]);
    expect(missing.status).toBe(2);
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

  it("reports near misses in JSON but never in the human report", () => {
    writeSkill(home, ".agents/skills/thin-match", "name: thin-match\ndescription: dashboards");
    const prompt = "design an accessible settings dashboard with keyboard navigation please";

    const json = run(["rank", prompt, "--json"]);
    expectOk(json);
    const output = parseJson(json) as {
      selected: unknown[];
      nearMisses: Array<{ skill: { id: string }; score: number }>;
    };
    expect(output.selected).toHaveLength(0);
    expect(output.nearMisses[0]?.skill.id).toBe("thin-match");
    expect(output.nearMisses[0]?.score).toBeLessThan(55);

    const human = run(["rank", prompt]);
    expectOk(human);
    expect(human.stdout).not.toContain("thin-match");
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
      `safety:\n  trusted_directories:\n    - ${yamlPath(path.join(home, ".agents/skills/trusted-a"))}\n`,
    );

    const result = run(["scan", "--json", "--config", path.join(root, "config.yaml")]);
    const output = parseJson(result) as {
      skills: Array<{ id: string; trust: string }>;
    };

    expectOk(result);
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

  it("applies ranking primary_limit and reports deferred skills", () => {
    for (const name of ["security-audit", "security-review", "audit-tools"]) {
      writeSkill(
        home,
        `.agents/skills/${name}`,
        `name: ${name}\ndescription: security audit tooling`,
      );
    }
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      "ranking:\n  primary_limit: 1\n  minimum_score: 0\n",
    );

    const result = run([
      "rank",
      "security audit",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
    ]);
    const output = parseJson(result) as {
      selected: Array<{ skill: { id: string } }>;
      deferred: Array<{ skill: { id: string }; reason: string }>;
    };

    expect(result.status).toBe(0);
    expect(output.selected).toHaveLength(1);
    expect(output.deferred).toHaveLength(2);
    expect(output.deferred.every((item) => item.reason === "primary_limit")).toBe(true);
  });

  it("applies ranking.max_context_tokens and reports token deferrals", () => {
    writeSkill(home, ".agents/skills/tool-a", "name: tool-a\ndescription: security audit tool");
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      "ranking:\n  max_context_tokens: 0\n  minimum_score: 0\n",
    );

    const result = run([
      "rank",
      "security audit",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
    ]);
    const output = parseJson(result) as {
      selected: unknown[];
      deferred: Array<{ skill: { id: string }; reason: string }>;
    };

    expect(result.status).toBe(0);
    expect(output.selected).toHaveLength(0);
    expect(output.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["tool-a", "token_budget"],
    ]);
  });

  it("lets an explicit --top raise the count caps without raising the token cap", () => {
    for (const name of ["security-audit", "security-review", "audit-tools"]) {
      writeSkill(
        home,
        `.agents/skills/${name}`,
        `name: ${name}\ndescription: security audit tooling`,
      );
    }
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      "ranking:\n  primary_limit: 1\n  minimum_score: 0\n",
    );

    const result = run([
      "rank",
      "security audit",
      "--top",
      "3",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
    ]);
    const output = parseJson(result) as {
      selected: unknown[];
      deferred: unknown[];
    };

    expect(result.status).toBe(0);
    expect(output.selected).toHaveLength(3);
    expect(output.deferred).toHaveLength(0);
  });

  it("activates declared dependencies from config", () => {
    writeSkill(home, ".agents/skills/base-skill", "name: base-skill\ndescription: security audit");
    writeSkill(home, ".agents/skills/helper", "name: helper\ndescription: unrelated helper");
    fs.writeFileSync(
      path.join(root, "config.yaml"),
      "dependencies:\n  base-skill:\n    - helper\n",
    );

    const result = run([
      "rank",
      "security audit",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
      "--min-score",
      "0",
    ]);
    const output = parseJson(result) as {
      selected: Array<{ skill: { id: string }; requiredBy?: string }>;
      dependencyIssues: unknown[];
    };

    expect(result.status).toBe(0);
    expect(output.selected.map((item) => item.skill.id)).toEqual(["base-skill", "helper"]);
    expect(output.selected[1]?.requiredBy).toBe("base-skill");
    expect(output.dependencyIssues).toEqual([]);
  });

  it("reports a missing dependency and defers the skill", () => {
    writeSkill(home, ".agents/skills/base-skill", "name: base-skill\ndescription: security audit");
    fs.writeFileSync(path.join(root, "config.yaml"), "dependencies:\n  base-skill:\n    - ghost\n");

    const result = run([
      "rank",
      "security audit",
      "--json",
      "--config",
      path.join(root, "config.yaml"),
      "--cwd",
      project,
    ]);
    const output = parseJson(result) as {
      selected: unknown[];
      deferred: Array<{ reason: string }>;
      dependencyIssues: Array<{ kind: string; skillId: string }>;
    };

    expect(result.status).toBe(0);
    expect(output.selected).toEqual([]);
    expect(output.deferred[0]?.reason).toBe("dependency_unavailable");
    expect(output.dependencyIssues).toEqual([
      expect.objectContaining({ kind: "missing", skillId: "ghost" }),
    ]);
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
        `    - ${yamlPath(path.join(home, ".agents/skills/tool-a"))}`,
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
      `safety:\n  trusted_directories:\n    - ${yamlPath(path.join(home, ".agents/skills/env-a"))}\n`,
    );

    const result = run(["scan", "--json"], {
      home,
      env: { HEY_HI_HELLO_CONFIG: path.join(root, "env-config.yaml") },
    });
    const output = parseJson(result) as { skills: Array<{ id: string; trust: string }> };

    expectOk(result);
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

  it("fails closed in text mode without flags too", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

    const result = run(["init"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Non-interactive shell detected");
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
    const bashBlock = installed.match(/```bash\n([\s\S]*?)```/);
    expect(bashBlock).not.toBeNull();
    const command = bashBlock?.[1]?.trim() ?? "";
    expect(command).toMatch(/^".+" ".+" rank /);
    expect(command).toMatch(
      /rank --stdin --json --top 3 <<'HEYHIHELLO_TASK'\n\s*<the user's task in their own words>\n\s*HEYHIHELLO_TASK$/,
    );

    // cmd.exe has no heredocs; the bash block targets POSIX shells (and
    // Git Bash on Windows). Execute it where the shell supports it.
    if (process.platform !== "win32") {
      const executed = spawnSync(command, { encoding: "utf8", shell: true, timeout: 30_000 });
      expect(executed.status, executed.stderr).toBe(0);
    }
  });

  it("the packaged SKILL.md works verbatim: runnable npx default, no placeholders in the command", () => {
    const template = fs.readFileSync(path.resolve("SKILL.md"), "utf8");
    const bashBlock = template.match(/```bash\n([\s\S]*?)```/);
    expect(bashBlock).not.toBeNull();
    const command = bashBlock?.[1]?.trim() ?? "";
    expect(command).not.toContain("{{");
    expect(command).toMatch(/npx -y hey-hi-hello@\d+\.\d+\.\d+ rank --stdin/);
    expect(command).toContain("<<'HEYHIHELLO_TASK'");
    expect(command).toContain("HEYHIHELLO_TASK");
  });

  it("keeps the installed entry skill small because it costs tokens every turn", () => {
    const template = fs.readFileSync(path.resolve("SKILL.md"), "utf8");

    // 23 = 20 original + 1 stamp line (fix3 §1) + 2 heredoc lines (V2-P0
    // hotfix: quoted heredoc so task text cannot execute shell syntax).
    expect(template.split("\n").length).toBeLessThanOrEqual(23);
    const stampLine = template.split("\n").find((line) => line.includes("<!-- hey-hi-hello v"));
    expect(stampLine).toBeDefined();
    expect(stampLine?.length).toBeLessThanOrEqual(48);
    expect(template).toMatch(
      /^description: Use at the start of any coding, design, writing or analysis task/m,
    );
    expect(template).toContain("Only on an empty result for an explicitly named vault skill");
    expect(template).toContain("inventory --vault-id <id> --json");
    expect(template).toContain("Otherwise continue normally.");
    expect(template).toContain("Run this once per task, not once per step.");
  });

  it("binds the invocation to this Node runtime and CLI", () => {
    expect(resolveInvocationArgv()).toEqual([
      fs.realpathSync.native(process.execPath),
      fs.realpathSync.native(CLI),
    ]);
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

describe("vault command", () => {
  it("applies configured pins and explicit groups to native folder names", () => {
    for (const id of ["alpha", "beta", "other"])
      writeSkill(home, `.claude/skills/${id}`, `name: ${id}\ndescription: test`);
    const config = path.join(root, "config.yaml");
    fs.writeFileSync(config, "vault:\n  pinned: [beta]\n  groups:\n    pair: [alpha, beta]\n");
    const group = ["--config", config, "--group", "pair", "--json"];
    const plan = run(["vault", "plan", ...group]);
    expectOk(plan);
    expect(parseJson(plan)).toMatchObject({
      items: [
        { skillId: "alpha", status: "planned" },
        { skillId: "beta", status: "skipped", reason: "pinned" },
      ],
    });
    expect(parseJson(run(["vault", "move", ...group, "--yes"]))).toMatchObject({ changed: 1 });
    expect(
      parseJson(run(["vault", "move", "beta", "--config", config, "--yes", "--json"])),
    ).toMatchObject({ changed: 0 });
    expect(parseJson(run(["vault", "restore", ...group, "--yes"]))).toMatchObject({ changed: 1 });
    expect(run(["vault", "move", "--all", ...group]).status).toBe(2);
    expect(run(["vault", "plan", "--group", "unknown"]).status).toBe(2);
    fs.writeFileSync(config, "vault:\n  pinned: [../alpha]\n");
    expect(run(["vault", "move", "--all", "--config", config, "--yes"]).status).toBe(2);
  });
  it("reports duplicate IDs without removing either copy and filters inventory by profile", () => {
    // An ancestor of the temporary directory may itself be a checkout.
    fs.mkdirSync(path.join(project, ".git"));
    const first = writeSkill(home, ".claude/skills/one", "name: alpha\ndescription: one");
    const second = writeSkill(home, ".agents/skills/two", "name: alpha\ndescription: two");
    fs.writeFileSync(
      path.join(project, ".hey-hi-hello.json"),
      JSON.stringify({ exclude: ["alpha"] }),
    );
    expectOk(run(["profile", "trust"]));
    expect(parseJson(run(["inventory", "--profile", "--json"]))).toMatchObject({ skills: [] });
    const duplicates = run(["inventory", "--duplicates", "--json"]);
    expectOk(duplicates);
    expect(parseJson(duplicates)).toMatchObject({
      skills: [{ id: "alpha" }],
      duplicates: [{ skillId: "alpha" }],
    });
    expect(fs.existsSync(first) && fs.existsSync(second)).toBe(true);
    expect(run(["inventory", "--duplicates", "--profile"]).status).toBe(2);
  });

  it("previews without side effects, verifies contents and exposes recovery status", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha");
    const plan = run(["vault", "plan", "--json"]);
    expectOk(plan);
    expect(parseJson(plan)).toMatchObject({
      mode: "dry-run",
      items: [{ skillId: "alpha", status: "planned" }],
    });
    for (const action of ["verify", "recover"]) {
      const result = run(["vault", action, "--json"]);
      expectOk(result);
      expect(parseJson(result)).toMatchObject({ ok: true, action, operationId: null });
    }
    expect(fs.existsSync(path.join(home, ".hey-hi-hello/vault"))).toBe(false);
    expectOk(run(["vault", "move", "--all", "--yes"]));
    fs.appendFileSync(path.join(home, ".hey-hi-hello/vault/claude/alpha/SKILL.md"), "different");
    const verify = run(["vault", "verify", "--json"]);
    expect(verify.status).toBe(3);
    expect(parseJson(verify)).toMatchObject({
      ok: false,
      checked: 1,
      issues: [expect.stringContaining("Content changed")],
    });
  });

  it("dry-runs by default, then moves and restores through the CLI", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    writeSkill(home, ".claude/skills/hey-hi-hello", "name: hey-hi-hello\ndescription: entry");

    const dry = run(["vault", "move", "--all", "--json"]);
    expect(dry.status).toBe(0);
    const dryOutput = parseJson(dry) as {
      mode: string;
      items: Array<{ skillId: string; status: string }>;
    };
    expect(dryOutput.mode).toBe("dry-run");
    expect(dryOutput.items).toEqual([
      expect.objectContaining({ skillId: "alpha", status: "planned" }),
    ]);
    expect(fs.existsSync(path.join(home, ".claude/skills/alpha"))).toBe(true);

    const moved = run(["vault", "move", "--all", "--yes", "--json"]);
    expect(moved.status).toBe(0);
    expect((parseJson(moved) as { changed: number }).changed).toBe(1);
    expect(fs.existsSync(path.join(home, ".claude/skills/alpha"))).toBe(false);
    expect(fs.existsSync(path.join(home, ".claude/skills/hey-hi-hello"))).toBe(true);

    // The router still finds vaulted skills; the agent just does not inject them.
    const ranked = run(["rank", "alpha skill", "--json"]);
    const rankedOutput = parseJson(ranked) as {
      selected: Array<{ skill: { id: string; scope: string } }>;
    };
    expect(rankedOutput.selected[0]?.skill).toMatchObject({ id: "alpha", scope: "vault" });

    const restored = run(["vault", "restore", "--all", "--yes", "--json"]);
    expect(restored.status).toBe(0);
    expect((parseJson(restored) as { changed: number }).changed).toBe(1);
    expect(fs.existsSync(path.join(home, ".claude/skills/alpha"))).toBe(true);
  });

  it("prints a readable plan in text mode", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");

    const result = run(["vault", "move", "--all"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Vault Move (dry run)");
    expect(result.stdout).toContain("would move");
    expect(result.stdout).toContain("Run again with --yes to apply.");
  });

  it("rejects bad combinations", () => {
    for (const args of [
      ["vault", "fly", "--all", "--json"],
      ["vault", "plan", "--yes", "--json"],
      ["vault", "verify", "--yes", "--json"],
      ["vault", "recover", "--agent", "claude", "--json"],
      ["vault", "restore", "--all", "--keep", "beta", "--json"],
      ["vault", "move", "--json"],
      ["vault", "move", "alpha", "--all", "--json"],
      ["vault", "move", "alpha", "--keep", "beta", "--json"],
      ["vault", "move", "hey-hi-hello", "--json"],
      ["vault", "restore", "--all", "--agent", "nope", "--json"],
    ]) {
      const result = run(args);
      expect(result.status, args.join(" ")).toBe(2);
      expect((parseJson(result) as { error: { code: string } }).error.code).toBe("USAGE");
    }
  });
});

describe("status command", () => {
  it("reports the estimated saving after a vault move", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    writeSkill(home, ".claude/skills/beta", "name: beta\ndescription: beta skill");

    const before = run(["status", "--json"]);
    expect(before.status).toBe(0);
    const beforeOutput = parseJson(before) as {
      totals: { beforeTokens: number; afterTokens: number; savedTokens: number };
    };
    expect(beforeOutput.totals.beforeTokens).toBe(beforeOutput.totals.afterTokens);
    expect(beforeOutput.totals.savedTokens).toBe(0);

    run(["vault", "move", "beta", "--yes", "--json"]);
    const after = run(["status", "--json"]);
    const afterOutput = parseJson(after) as {
      totals: { beforeTokens: number; afterTokens: number; savedTokens: number };
    };

    expect(after.status).toBe(0);
    expect(afterOutput.totals.savedTokens).toBeGreaterThan(0);
    expect(afterOutput.totals.afterTokens).toBeLessThan(afterOutput.totals.beforeTokens);
  });

  it("prints a readable estimate in text mode", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");

    const result = run(["status"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Hey-Hi-Hello — Status");
    expect(result.stdout).toContain("native");
    expect(result.stdout).toContain("Routing: automatic available (command-stdout), unconfigured");
    expect(result.stdout).toContain("Estimate =");
  });

  it("exits cleanly when the consumer closes the pipe", async () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    const child = spawn(process.execPath, [CLI, "status"], {
      cwd: project,
      env: { ...process.env, HOME: home, USERPROFILE: home, CI: "", NO_COLOR: "1", VITEST: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.once("data", () => child.stdout.destroy());
    const code = await new Promise<number | null>((resolve) => child.on("close", resolve));

    expect(code).toBe(0);
  });
});

describe("optional semantic routing", () => {
  it("previews the installer and refuses an offline download", () => {
    const preview = run(["model", "install", "--json"]);
    expectOk(preview);
    expect(parseJson(preview)).toMatchObject({ action: "preview", installed: false });
    const offline = run(["model", "install", "--offline", "--yes", "--json"]);
    expect(offline.status).toBe(2);
    expect(offline.stdout).toMatch(/offline/i);
    const status = run(["model", "status", "--json"]);
    expectOk(status);
    expect(parseJson(status).installed).toBe(false);
    expect(fs.existsSync(path.join(home, ".hey-hi-hello"))).toBe(false);
  });

  it("omits quoted operands in offline hybrid fallback without changing the displayed prompt", () => {
    writeSkill(home, ".agents/skills/docs", "name: docs\ndescription: documentation");
    const prompt = 'Please count the letters in "documentation"';
    const result = run(["explain", "docs", prompt, "--strategy", "hybrid", "--json"]);
    expectOk(result);
    expect(parseJson(result)).toMatchObject({
      query: prompt,
      selected: false,
      matchedTerms: [],
      retrieval: { used: "lexical", fallback: "model_unavailable", quotedTextMasked: true },
    });
    const plain = run(["explain", "docs", prompt, "--strategy", "lexical", "--json"]);
    expectOk(plain);
    expect(parseJson(plain).matchedTerms).toContain("documentation");
  });

  it("reports writing context in hybrid fallback and preserves the lexical override", () => {
    writeSkill(home, ".agents/skills/latency", "name: latency\ndescription: latency");
    const prompt = "Write a limerick about latency";
    const result = run(["explain", "latency", prompt, "--strategy", "hybrid", "--json"]);
    expectOk(result);
    expect(parseJson(result)).toMatchObject({
      query: prompt,
      selected: false,
      matchedTerms: [],
      retrieval: { used: "lexical", fallback: "model_unavailable", writingContextMasked: true },
    });
    const plain = run(["explain", "latency", prompt, "--strategy", "lexical", "--json"]);
    expectOk(plain);
    expect(parseJson(plain).matchedTerms).toContain("latency");
  });

  it("falls back offline for manual hybrid requests and accepts a lexical override", () => {
    writeSkill(home, ".agents/skills/docs", "name: docs\ndescription: documentation");
    const config = path.join(home, "config.yaml");
    fs.writeFileSync(config, "ranking:\n  strategy: hybrid\n");
    const result = run(["rank", "--strategy", "hybrid", "--stdin", "--no-cache", "--json"], {
      input: "documentation",
    });
    expectOk(result);
    expect(parseJson(result)).toMatchObject({
      retrieval: { used: "lexical", fallback: "model_unavailable", threshold: 55 },
      selected: [{ skill: { id: "docs" } }],
    });
    const explain = run(["explain", "docs", "documentation", "--config", config, "--json"]);
    expectOk(explain);
    expect(parseJson(explain)).toMatchObject({
      selected: true,
      retrieval: { fallback: "model_unavailable" },
    });
    const lexical = run([
      "rank",
      "documentation",
      "--strategy",
      "lexical",
      "--config",
      config,
      "--json",
    ]);
    expectOk(lexical);
    expect(parseJson(lexical).retrieval).toBeUndefined();
    const control = run(["rank", "use skill docs", "--config", config, "--json"]);
    expectOk(control);
    expect(parseJson(control)).toMatchObject({
      retrieval: { requested: "hybrid", used: "lexical" },
      selected: [{ skill: { id: "docs" }, score: 100 }],
    });
    expect(parseJson(control).retrieval).not.toHaveProperty("fallback");
    expect(run(["rank", "documentation", "--strategy", "invalid", "--json"]).status).toBe(2);
  });
});

describe("inventory and explain commands", () => {
  it("uses the configured lexical mode for both rank and explain", () => {
    writeSkill(project, ".agents/skills/docker", "name: docker\ndescription: Docker containers");
    const config = path.join(project, "routing.yaml");
    fs.writeFileSync(config, "ranking:\n  strategy: bm25\n  lexical_mode: enhanced\n");
    const defaultRank = run(["rank", "use skill docker", "--json"]);
    expectOk(defaultRank);
    expect(parseJson(defaultRank).selected).toEqual([
      expect.objectContaining({ reason: "Explicit skill request" }),
    ]);
    const rank = run(["rank", "use skill docker", "--config", config, "--json"]);
    expectOk(rank);
    expect(parseJson(rank).selected).toEqual([expect.objectContaining({ score: 100 })]);
    const explanation = run([
      "explain",
      "docker",
      "use skill docker",
      "--config",
      config,
      "--json",
    ]);
    expectOk(explanation);
    expect(parseJson(explanation).reason).toBe("Explicit skill request");
  });

  it("lists skills with scope, trust, and location, and marks vaulted ones", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: build accessible dashboards",
    );

    const native = run(["inventory", "--json"]);
    expect(native.status).toBe(0);
    const nativeOutput = parseJson(native) as {
      skills: Array<{ id: string; scope: string; trust: string; location: string; path: string }>;
    };
    expect(nativeOutput.skills.find((skill) => skill.id === "frontend-ui")).toMatchObject({
      scope: "shared",
      trust: "unknown",
      location: "native",
      path: path.join(realHome(), ".agents/skills/frontend-ui/SKILL.md"),
    });

    run(["vault", "move", "frontend-ui", "--yes", "--json"]);
    const vaulted = run(["inventory", "--json"]);
    const vaultedOutput = parseJson(vaulted) as { skills: Array<{ id: string; location: string }> };
    expect(vaultedOutput.skills.find((skill) => skill.id === "frontend-ui")?.location).toBe(
      "vault",
    );
  });

  it("explains a selected skill and rejects an unknown one", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: build accessible settings dashboards",
    );

    const result = run([
      "explain",
      "frontend-ui",
      "design an accessible settings dashboard",
      "--json",
    ]);
    expect(result.status).toBe(0);
    const output = parseJson(result) as {
      eligible: boolean;
      selected: boolean;
      matchedTerms: string[];
    };
    expect(output).toMatchObject({ eligible: true, selected: true });
    expect(output.matchedTerms).toContain("dashboard");

    const text = run(["explain", "frontend-ui", "design an accessible settings dashboard"]);
    expect(text.stdout).toContain("Hey-Hi-Hello — Explain");
    expect(text.stdout).toContain("decision: selected");

    const missing = run(["explain", "no-such-skill", "design a dashboard", "--json"]);
    expect(missing.status).toBe(2);
    expect((parseJson(missing) as { error: { code: string } }).error.code).toBe("USAGE");
  });
});

describe("doctor command", () => {
  it("reports a healthy install", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    run(["init", "--yes", "--hook", "claude", "--json"]);

    const result = run(["doctor", "--json"]);
    expect(result.status).toBe(0);
    const output = parseJson(result) as {
      ok: boolean;
      checks: Array<{ name: string; status: string; detail: string }>;
    };

    expect(output.ok).toBe(true);
    expect(output.checks.find((check) => check.name === "config")?.status).toBe("ok");
    expect(output.checks.find((check) => check.name === "entry skill")?.status).toBe("ok");
    expect(output.checks.find((check) => check.name === "hook")?.status).toBe("ok");
    // The other adapters are optional; absent means warn, never fail.
    expect(output.checks.find((check) => check.name === "hook (codex)")?.status).toBe("warn");
    expect(output.checks.find((check) => check.name === "hook (opencode)")?.status).toBe("warn");
    expect(output.checks.find((check) => check.name === "hook (antigravity)")?.status).toBe("warn");
    expect(output.checks.find((check) => check.name === "vault manifest")?.status).toBe("ok");
    expect(output.checks.find((check) => check.name === "index cache")?.status).toBe("ok");
  });

  it("reports a broken config and a tampered vault honestly", () => {
    fs.writeFileSync(path.join(root, "bad.yaml"), "ranking: [\n");
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    run(["vault", "move", "alpha", "--yes", "--json"]);
    fs.rmSync(path.join(home, ".hey-hi-hello/vault/claude/alpha"), { recursive: true });

    const result = run(["doctor", "--json"], {
      env: { HEY_HI_HELLO_CONFIG: path.join(root, "bad.yaml") },
    });
    const output = parseJson(result) as {
      ok: boolean;
      checks: Array<{ name: string; status: string; detail: string }>;
    };

    expect(result.status).toBe(0);
    expect(output.ok).toBe(false);
    expect(output.checks.find((check) => check.name === "config")?.status).toBe("fail");
    const vault = output.checks.find((check) => check.name === "vault manifest");
    expect(vault?.status).toBe("warn");
    expect(vault?.detail).toContain("missing from vault: alpha");
  });

  it("preserves the latest opt-in hook diagnostics when probing the hook", () => {
    writeSkill(
      home,
      ".claude/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );
    const config = path.join(root, "diagnostics.yaml");
    fs.writeFileSync(config, "hooks:\n  diagnostics: true\n");
    const env = { HEY_HI_HELLO_CONFIG: config };
    expectOk(run(["init", "--hook", "claude", "--json"], { env }));
    expectOk(
      run(["hook", "--agent", "claude"], {
        env,
        input: JSON.stringify({
          hook_event_name: "UserPromptSubmit",
          cwd: project,
          prompt: "hello",
        }),
      }),
    );
    const diagnostic = path.join(home, ".hey-hi-hello", "hook-diagnostics.json");
    const recorded = fs.readFileSync(diagnostic, "utf8");

    const report = run(["doctor", "--json"], { env });
    expectOk(report);
    expect(parseJson(report).ok).toBe(true);
    expect(fs.readFileSync(diagnostic, "utf8")).toBe(recorded);
  });

  it("prints a readable report in text mode", () => {
    const result = run(["doctor"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Hey-Hi-Hello — Doctor");
    expect(result.stdout).toContain("config");
    expect(result.stdout).toContain("index cache");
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
    const template = fs.readFileSync(path.join(pkgRoot, "SKILL.md"), "utf8");
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8")) as {
      version: string;
    };
    // Verbatim-safe pinned npx default (V2-P0 hotfix b): the pin and the
    // stamp must equal the package version, with no unresolved tokens.
    expect(template).toContain(`npx -y hey-hi-hello@${pkg.version} rank --stdin`);
    expect(template).toContain(`<!-- hey-hi-hello v${pkg.version} -->`);
    expect(template).not.toContain("{{");
  });
});

describe("hook command", () => {
  const event = (prompt: string): string =>
    JSON.stringify({
      hook_event_name: "UserPromptSubmit",
      session_id: "ses-test",
      cwd: project,
      prompt,
    });

  it("keeps hooks on the configured lexical mode when manual strategy is hybrid", () => {
    writeSkill(
      home,
      ".agents/skills/documentation-writing",
      "name: documentation-writing\ndescription: documentation writing",
    );
    const config = path.join(home, "config.yaml");
    fs.writeFileSync(config, "ranking:\n  strategy: hybrid\n  lexical_mode: baseline\n");
    const result = run(["hook"], {
      env: { HEY_HI_HELLO_CONFIG: config },
      input: event("documentationWriting tutorial"),
    });
    expectOk(result);
    expect(result.stdout).toBe("");
    fs.writeFileSync(config, "ranking:\n  strategy: hybrid\n  lexical_mode: enhanced\n");
    const enhanced = run(["hook"], {
      env: { HEY_HI_HELLO_CONFIG: config },
      input: event("documentationWriting tutorial"),
    });
    expectOk(enhanced);
    expect(enhanced.stdout).toContain("- documentation-writing");
  });

  it("prints a short hint block with the matching skill files", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    const result = run(["hook"], { input: event("design an accessible settings dashboard") });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Relevant skills for this task (read before starting):");
    expect(result.stdout).toContain("- frontend-ui — ");
    expect(result.stdout).toContain(path.join(realHome(), ".agents/skills/frontend-ui/SKILL.md"));
    expect(result.stdout.trim().split("\n")).toHaveLength(2);
  });

  it("never executes shell syntax in a hook prompt; it only ranks it", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );
    const marker = path.join(root, "hook-pwned-marker");

    const result = run(["hook"], {
      input: event(`design an accessible settings dashboard $(touch ${marker})`),
    });

    expect(result.status).toBe(0);
    expect(fs.existsSync(marker)).toBe(false);
    expect(result.stdout).toContain("frontend-ui");
  });

  it("stays silent for greetings, unmatched prompts, foreign events, bad JSON and its own output", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    const inputs = [
      event("hi"),
      event("quantum chromodynamics lattice"),
      event("Relevant skills for this task (read before starting):\n- frontend-ui"),
      JSON.stringify({ hook_event_name: "PreToolUse", prompt: "design a settings dashboard" }),
      "{not json",
      "",
    ];

    for (const input of inputs) {
      const result = run(["hook"], { input });
      expect(result.status, input).toBe(0);
      expect(result.stdout, input).toBe("");
      expect(result.stderr, input).toBe("");
    }
  });

  it("fails silent when the config is invalid", () => {
    fs.writeFileSync(path.join(root, "bad.yaml"), "ranking: [\n");

    const result = run(["hook"], {
      input: event("design an accessible settings dashboard"),
      env: { HEY_HI_HELLO_CONFIG: path.join(root, "bad.yaml") },
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
  });
});

describe("init hook wiring", () => {
  interface TestHookGroup {
    hooks?: Array<{ command?: string }>;
    [key: string]: unknown;
  }
  interface TestSettings {
    hooks?: Record<string, TestHookGroup[]>;
    [key: string]: unknown;
  }

  const settingsPath = (): string => path.join(home, ".claude/settings.json");
  const readSettings = (): TestSettings =>
    JSON.parse(fs.readFileSync(settingsPath(), "utf8")) as TestSettings;

  const hookCommands = (): string[] =>
    (readSettings().hooks?.UserPromptSubmit ?? []).flatMap((group) =>
      (group.hooks ?? []).map((hook) => hook.command ?? ""),
    );

  it("wires a runnable hook non-interactively, is idempotent, and removes it", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    const first = run(["init", "--hook", "claude", "--json"]);
    expectOk(first);
    const firstOutput = parseJson(first) as {
      hooks: Array<{ status: string; agent: string }>;
      installed: Array<{ agent: string }>;
    };
    expect(firstOutput.hooks).toEqual([
      expect.objectContaining({ status: "installed", agent: "claude" }),
    ]);
    expect(firstOutput.installed).toEqual([expect.objectContaining({ agent: "claude" })]);

    const commands = hookCommands();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatch(/ hook --agent claude$/);

    // The command Claude Code would run must produce the hint block.
    const executed = spawnSync(commands[0] ?? "", {
      encoding: "utf8",
      shell: true,
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        prompt: "design an accessible settings dashboard",
        cwd: project,
      }),
      // Windows needs USERPROFILE alongside HOME for the child to see the home.
      env: { ...process.env, HOME: home, USERPROFILE: home, VITEST: "" },
      timeout: 30_000,
    });
    expect(executed.status, executed.stderr).toBe(0);
    expect(executed.stdout, executed.stderr).toContain(
      "Relevant skills for this task (read before starting):",
    );

    const second = run(["init", "--hook", "claude", "--json"]);
    expect((parseJson(second) as { hooks: Array<{ status: string }> }).hooks[0]?.status).toBe(
      "unchanged",
    );

    const removed = run(["init", "--hook", "claude", "--remove", "--json"]);
    expectOk(removed);
    const removedOutput = parseJson(removed) as {
      hooks: Array<{ status: string }>;
      installed: unknown[];
    };
    expect(removedOutput.hooks[0]?.status).toBe("removed");
    expect(removedOutput.installed).toEqual([]);
    expect(readSettings().hooks?.UserPromptSubmit).toBeUndefined();

    const again = run(["init", "--hook", "claude", "--remove", "--json"]);
    expect((parseJson(again) as { hooks: Array<{ status: string }> }).hooks[0]?.status).toBe(
      "absent",
    );
  });

  it("wires the Codex UserPromptSubmit hook, proves it via doctor, and removes it", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    const first = run(["init", "--hook", "codex", "--json"]);
    expectOk(first);
    const firstOutput = parseJson(first) as {
      hooks: Array<{ status: string; agent: string }>;
    };
    expect(firstOutput.hooks).toEqual([
      expect.objectContaining({ status: "installed", agent: "codex" }),
    ]);

    const codexPath = path.join(home, ".codex/hooks.json");
    const parsed = JSON.parse(fs.readFileSync(codexPath, "utf8")) as TestSettings;
    const commands = (parsed.hooks?.UserPromptSubmit ?? []).flatMap((group) =>
      (group.hooks ?? []).map((hook) => hook.command ?? ""),
    );
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatch(/ hook --agent codex$/);

    // Codex sends the same event JSON shape as Claude Code, plus its own
    // session/turn fields; the wired command must produce the hint block.
    const executed = spawnSync(commands[0] ?? "", {
      encoding: "utf8",
      shell: true,
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        session_id: "ses-test",
        turn_id: "turn-1",
        cwd: project,
        prompt: "design an accessible settings dashboard",
      }),
      env: { ...process.env, HOME: home, USERPROFILE: home, VITEST: "" },
      timeout: 30_000,
    });
    expect(executed.status, executed.stderr).toBe(0);
    expect(executed.stdout).toContain("Relevant skills for this task (read before starting):");

    const doctor = run(["doctor", "--json"]);
    const doctorOutput = parseJson(doctor) as {
      checks: Array<{ name: string; status: string }>;
    };
    expect(doctorOutput.checks.find((check) => check.name === "hook (codex)")?.status).toBe("ok");

    const removed = run(["init", "--hook", "codex", "--remove", "--json"]);
    expectOk(removed);
    expect((parseJson(removed) as { hooks: Array<{ status: string }> }).hooks[0]?.status).toBe(
      "removed",
    );
    const after = JSON.parse(fs.readFileSync(codexPath, "utf8")) as TestSettings;
    expect(after.hooks?.UserPromptSubmit).toBeUndefined();
  });

  it("installs the OpenCode plugin and removes it by renaming aside", () => {
    const first = run(["init", "--hook", "opencode", "--json"]);
    expectOk(first);
    const firstOutput = parseJson(first) as {
      hooks: Array<{ status: string; agent: string }>;
    };
    expect(firstOutput.hooks).toEqual([
      expect.objectContaining({ status: "installed", agent: "opencode" }),
    ]);

    const dir = path.join(home, ".config/opencode/plugins/hey-hi-hello");
    const index = fs.readFileSync(path.join(dir, "index.ts"), "utf8");
    expect(index).toContain('id: "hey-hi-hello"');
    expect(index).toContain('ctx.session.hook("prompt"');
    expect(index).toContain(
      `const COMMAND: string[] = ${JSON.stringify(resolveInvocationArgv())};`,
    );
    expect(index).toContain('"hook", "--agent", "opencode"');
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(true);

    const removed = run(["init", "--hook", "opencode", "--remove", "--json"]);
    expectOk(removed);
    expect((parseJson(removed) as { hooks: Array<{ status: string }> }).hooks[0]?.status).toBe(
      "removed",
    );
    expect(fs.existsSync(dir)).toBe(false);
    // Backups live outside plugins/ so OpenCode cannot discover/load them.
    const backupsDir = path.join(home, ".config/opencode/hey-hi-hello-backups");
    expect(fs.readdirSync(backupsDir).some((file) => file.startsWith("hey-hi-hello.bak-"))).toBe(
      true,
    );
    expect(
      fs.readdirSync(path.dirname(dir)).some((file) => file.startsWith("hey-hi-hello.bak-")),
    ).toBe(false);
  });

  it("installs the Antigravity PreInvocation hook, executes it, and removes it", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    const first = run(["init", "--hook", "antigravity", "--json"], { env: { PATH: "" } });
    expectOk(first);
    const firstOutput = parseJson(first) as {
      hooks: Array<{ status: string; agent: string }>;
      installed: unknown[];
    };
    expect(firstOutput.hooks).toEqual([
      expect.objectContaining({ status: "installed", agent: "antigravity" }),
    ]);
    // Entry-skill install is supported for antigravity like every agent.
    expect(firstOutput.installed).toEqual([expect.objectContaining({ agent: "antigravity" })]);
    expect(fs.existsSync(path.join(home, ".gemini/config/skills/hey-hi-hello/SKILL.md"))).toBe(
      true,
    );

    const hooksPath = path.join(home, ".gemini/config/hooks.json");
    const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as {
      "hey-hi-hello"?: {
        PreInvocation?: Array<{ type?: string; command?: string; timeout?: number }>;
      };
    };
    const handlers = parsed["hey-hi-hello"]?.PreInvocation ?? [];
    expect(handlers).toHaveLength(1);
    expect(handlers[0]?.command).toMatch(/ hook --agent antigravity$/);

    // The wired command speaks the Antigravity JSON contract end to end.
    const executed = spawnSync(handlers[0]?.command ?? "", {
      encoding: "utf8",
      shell: true,
      input: JSON.stringify({
        hookEventName: "PreInvocation",
        invocationNum: 0,
        conversationId: "conv-test",
        cwd: project,
        lastUserInput: "design an accessible settings dashboard",
      }),
      env: {
        ...process.env,
        PATH: "",
        HOME: home,
        USERPROFILE: home,
        VITEST: "",
      },
      timeout: 30_000,
    });
    expect(executed.status, executed.stderr).toBe(0);
    const output = JSON.parse(executed.stdout) as {
      injectSteps?: Array<{ systemMessage: { systemMessage: string } }>;
    };
    expect(output.injectSteps?.[0]?.systemMessage.systemMessage).toContain(
      "Relevant skills for this task (read before starting):",
    );
    expect(output.injectSteps?.[0]?.systemMessage.systemMessage).toContain("frontend-ui");

    const doctor = run(["doctor", "--json"], { env: { PATH: "" } });
    const doctorOutput = parseJson(doctor) as {
      checks: Array<{ name: string; status: string }>;
    };
    expect(doctorOutput.checks.find((check) => check.name === "hook (antigravity)")?.status).toBe(
      "ok",
    );

    const removed = run(["init", "--hook", "antigravity", "--remove", "--json"], {
      env: { PATH: "" },
    });
    expectOk(removed);
    expect((parseJson(removed) as { hooks: Array<{ status: string }> }).hooks[0]?.status).toBe(
      "removed",
    );
    const after = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Record<string, unknown>;
    expect(after["hey-hi-hello"]).toBeUndefined();
  });

  it("merges into existing settings and backs the file up first", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    const original = `${JSON.stringify(
      {
        model: "opus",
        hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "other-tool run" }] }] },
      },
      null,
      2,
    )}\n`;
    fs.writeFileSync(settingsPath(), original);

    const result = run(["init", "--hook", "claude", "--yes", "--json"]);

    expect(result.status).toBe(0);
    expect(readSettings().model).toBe("opus");
    expect(hookCommands()).toEqual([
      "other-tool run",
      expect.stringMatching(/ hook --agent claude$/),
    ]);

    const backups = fs
      .readdirSync(path.join(home, ".claude"))
      .filter((file) => file.startsWith("settings.json.bak-"));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(path.join(home, ".claude", backups[0] ?? ""), "utf8")).toBe(original);
  });

  const backupFiles = (): string[] =>
    fs
      .readdirSync(path.join(home, ".claude"))
      .filter((file) => file.startsWith("settings.json.bak-"));

  it("exits 2 with a CONFIG error on invalid settings JSON and leaves the file untouched", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(settingsPath(), "{oops");

    const result = run(["init", "--hook", "claude", "--yes", "--json"]);
    const output = parseJson(result) as {
      ok: boolean;
      error: { code: string; message: string };
    };

    expect(result.status).toBe(2);
    expect(output.ok).toBe(false);
    expect(output.error.code).toBe("CONFIG");
    expect(output.error.message).toContain(settingsPath());
    expect(output.error.message).toContain("not valid JSON");
    expect(fs.readFileSync(settingsPath(), "utf8")).toBe("{oops");
    expect(backupFiles()).toHaveLength(0);
    // The entry skill install still happened, even though the hook failed.
    expect(fs.existsSync(path.join(home, ".claude/skills/hey-hi-hello/SKILL.md"))).toBe(true);
  });

  it("exits 2 with a CONFIG error when settings.json is a JSON array", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(settingsPath(), "[]\n");

    const result = run(["init", "--hook", "claude", "--yes", "--json"]);
    const output = parseJson(result) as { error: { code: string; message: string } };

    expect(result.status).toBe(2);
    expect(output.error.code).toBe("CONFIG");
    expect(output.error.message).toContain("must contain a JSON object");
    expect(fs.readFileSync(settingsPath(), "utf8")).toBe("[]\n");
    expect(backupFiles()).toHaveLength(0);
  });

  it("reports what installed in human mode before failing on a bad settings file", () => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(settingsPath(), "{oops");

    const result = run(["init", "--hook", "claude", "--yes"]);

    expect(result.status).toBe(2);
    expect(result.stdout).toContain("claude:");
    expect(result.stdout).toContain("hook failed");
    expect(result.stderr).toContain("settings.json");
    expect(fs.readFileSync(settingsPath(), "utf8")).toBe("{oops");
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "exits 2 with a CONFIG error when the settings file cannot be written",
    () => {
      const claudeDir = path.join(home, ".claude");
      const readOnlyDir = path.join(root, "read-only");
      const target = path.join(readOnlyDir, "settings.json");
      fs.mkdirSync(claudeDir, { recursive: true });
      fs.mkdirSync(readOnlyDir, { recursive: true });
      fs.writeFileSync(target, "{}\n");
      // The settings file is a symlink into a read-only directory (the
      // dotfile-manager setup writeSettings writes through), so the backup
      // can be created but the update itself cannot.
      fs.symlinkSync(target, settingsPath());
      fs.chmodSync(readOnlyDir, 0o555);
      try {
        const result = run(["init", "--hook", "claude", "--yes", "--json"]);
        const output = parseJson(result) as { error: { code: string; message: string } };

        expect(result.status).toBe(2);
        expect(output.error.code).toBe("CONFIG");
        expect(output.error.message).toContain("settings.json");
      } finally {
        fs.chmodSync(readOnlyDir, 0o755);
      }
      expect(fs.readFileSync(target, "utf8")).toBe("{}\n");
      expect(backupFiles()).toHaveLength(0);
    },
  );

  it("rejects contradictory or unsupported hook flags", () => {
    for (const args of [
      ["init", "--remove", "--json"],
      ["init", "--hook", "cursor", "--json"],
      ["init", "--hook", "claude", "--no-hooks", "--json"],
    ]) {
      const result = run(args);
      expect(result.status, args.join(" ")).toBe(2);
      expect((parseJson(result) as { error: { code: string } }).error.code).toBe("USAGE");
    }
  });
});

describe("init --refresh", () => {
  const templateContent = (): string => fs.readFileSync(path.resolve("SKILL.md"), "utf8");
  const entryPath = (skillsDir: string): string =>
    path.join(home, skillsDir, "hey-hi-hello/SKILL.md");
  const pkgVersion = (): string =>
    (JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as { version: string })
      .version;

  function writeEntry(skillsDir: string, content: string): string {
    const file = entryPath(skillsDir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
  }

  type RefreshOutput = {
    agents: Array<{ agent: string; status: string; backupPath?: string }>;
    hooks: Array<{ status: string; agent?: string }>;
  };

  const installArgs = ["init", "--agents", "claude", "--json"];
  const refreshArgs = ["init", "--refresh", "--json"];

  it.each([installArgs, refreshArgs].map((args) => ({ args, command: args.join(" ") })))(
    "$command preserves a foreign entry skill even with the same name",
    ({ args }) => {
      const foreign = "---\nname: hey-hi-hello\ndescription: My own entry skill\n---\n";
      const file = writeEntry(".claude/skills", foreign);

      const result = run(args);
      expectOk(result);
      expect(parseJson(result).warnings).toEqual([
        expect.stringContaining("unrecognized entry skill"),
      ]);
      expect(fs.readFileSync(file, "utf8")).toBe(foreign);
      expect(fs.readdirSync(path.dirname(file))).toEqual(["SKILL.md"]);
    },
  );

  it.skipIf(process.platform === "win32")("leaves a file symlink and its target untouched", () => {
    const file = entryPath(".claude/skills");
    const external = path.join(root, "outside.md");
    const stale = renderEntrySkill(templateContent(), "old-command", "0.0.0");
    fs.writeFileSync(external, stale);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.symlinkSync(external, file);

    for (const args of [installArgs, refreshArgs]) {
      const result = run(args);
      expectOk(result);
      expect(parseJson(result).warnings).toEqual([expect.stringContaining("symbolic link")]);
      expect(fs.lstatSync(file).isSymbolicLink()).toBe(true);
      expect(fs.readFileSync(external, "utf8")).toBe(stale);
      expect(fs.readdirSync(path.dirname(file))).toEqual(["SKILL.md"]);
    }
  });

  it("leaves a linked parent directory and an absent external file untouched", () => {
    const external = path.join(root, "outside");
    fs.mkdirSync(external);
    fs.symlinkSync(external, path.join(home, ".claude"), "junction");

    for (const args of [installArgs, refreshArgs]) {
      const result = run(args);
      expectOk(result);
      expect(parseJson(result).warnings).toEqual([expect.stringContaining("symbolic link")]);
      expect(fs.readdirSync(external)).toEqual([]);
    }
  });

  it("leaves a hard-linked entry and its other name untouched", () => {
    const stale = renderEntrySkill(templateContent(), "old-command", "0.0.0");
    const external = path.join(root, "outside.md");
    const file = entryPath(".claude/skills");
    fs.writeFileSync(external, stale);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.linkSync(external, file);

    for (const args of [installArgs, refreshArgs]) {
      const result = run(args);
      expectOk(result);
      expect(parseJson(result).warnings).toEqual([expect.stringContaining("unlinked file")]);
      expect(fs.lstatSync(file).nlink).toBe(2);
      expect(fs.readFileSync(external, "utf8")).toBe(stale);
      expect(fs.readdirSync(path.dirname(file))).toEqual(["SKILL.md"]);
    }
  });

  it("backs up a recognized entry when explicitly installing over it", () => {
    const stale = renderEntrySkill(templateContent(), "old-command", "0.0.0");
    const file = writeEntry(".claude/skills", stale);
    const result = run(installArgs);
    expectOk(result);
    const data = parseJson(result) as { installed: Array<{ status: string; backupPath: string }> };
    expect(data.installed[0]?.status).toBe("updated");
    expect(fs.readFileSync(data.installed[0]?.backupPath ?? "", "utf8")).toBe(stale);
    expect(fs.readFileSync(file, "utf8")).toContain(`v${pkgVersion()}`);
  });

  it("updates a stale stamped copy and backs the previous content up first", () => {
    const stale = renderEntrySkill(templateContent(), "old-command", "0.0.0");
    const file = writeEntry(".claude/skills", stale);

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);
    const output = parseJson(result) as RefreshOutput;
    const claude = output.agents.find((entry) => entry.agent === "claude");

    expect(claude?.status).toBe("updated");
    expect(claude?.backupPath).toBeDefined();
    expect(fs.readFileSync(claude?.backupPath ?? "", "utf8")).toBe(stale);
    const refreshed = fs.readFileSync(file, "utf8");
    expect(refreshed).toContain(`v${pkgVersion()}`);
    expect(refreshed).not.toContain("{{");
    expect(refreshed).not.toContain("old-command");
  });

  it.skipIf(process.platform === "win32")(
    "preserves a hand edit appended to a stamped copy in the backup",
    () => {
      const edited = `${renderEntrySkill(templateContent(), "old-command", "0.0.0")}\nUSER EDIT: always rank security tasks first.\n`;
      const file = writeEntry(".claude/skills", edited);

      const result = run(["init", "--refresh", "--json"]);
      expectOk(result);
      const output = parseJson(result) as RefreshOutput;
      const claude = output.agents.find((entry) => entry.agent === "claude");

      expect(claude?.status).toBe("updated");
      expect(fs.readFileSync(claude?.backupPath ?? "", "utf8")).toBe(edited);
      expect(fs.readFileSync(file, "utf8")).not.toContain("USER EDIT");
    },
  );

  it("caps entry-skill backups at the three most recent", () => {
    const file = writeEntry(
      ".claude/skills",
      renderEntrySkill(templateContent(), "old-command", "0.0.0"),
    );
    const dir = path.dirname(file);
    for (let i = 0; i < 5; i++) {
      fs.writeFileSync(path.join(dir, `SKILL.md.bak-2020-01-0${i + 1}T00-00-00-000Z`), `old ${i}`);
    }

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);

    const backups = fs
      .readdirSync(dir)
      .filter((f) => f.includes(".bak-"))
      .sort();
    expect(backups).toHaveLength(3);
    expect(backups[0]).toContain("2020-01-04");
    expect(backups[2]).not.toContain("2020-");
  });

  it("reports unchanged for a same-version copy", () => {
    const file = writeEntry(
      ".claude/skills",
      renderEntrySkill(templateContent(), resolveInvocationCommand()),
    );
    const before = fs.readFileSync(file, "utf8");

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);
    const output = parseJson(result) as RefreshOutput;

    expect(output.agents.find((entry) => entry.agent === "claude")?.status).toBe("unchanged");
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });

  it("skips agents without the entry skill and creates nothing", () => {
    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);
    const output = parseJson(result) as RefreshOutput;

    expect(output.agents).toHaveLength(5);
    expect(output.agents.every((entry) => entry.status === "skipped")).toBe(true);
    expect(fs.existsSync(path.join(home, ".cursor"))).toBe(false);
    expect(fs.existsSync(path.join(home, ".claude"))).toBe(false);
  });

  it.skipIf(process.platform === "win32")(
    "backs up an unstamped legacy entry skill before updating it",
    () => {
      const legacy = templateContent().replace(/^<!-- hey-hi-hello v[^\n]+\n/m, "");
      const file = writeEntry(".claude/skills", legacy);

      const result = run(["init", "--refresh", "--json"]);
      expectOk(result);
      const output = parseJson(result) as RefreshOutput;
      const claude = output.agents.find((entry) => entry.agent === "claude");

      expect(claude?.status).toBe("updated");
      expect(claude?.backupPath).toBeDefined();
      expect(fs.readFileSync(claude?.backupPath ?? "", "utf8")).toBe(legacy);
      expect(fs.statSync(claude?.backupPath ?? "").mode & 0o777).toBe(0o600);
      expect(fs.readFileSync(file, "utf8")).toContain(`v${pkgVersion()}`);
    },
  );

  it("updates a stale Claude hook command in place without duplicating it", () => {
    const settings = path.join(home, ".claude/settings.json");
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    fs.writeFileSync(
      settings,
      JSON.stringify(
        {
          hooks: {
            UserPromptSubmit: [
              { hooks: [{ type: "command", command: "other-tool run" }] },
              { hooks: [{ type: "command", command: "npx -y hey-hi-hello hook" }] },
            ],
          },
        },
        null,
        2,
      ),
    );
    writeEntry(".claude/skills", renderEntrySkill(templateContent(), "old-command", "0.0.0"));

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);

    const parsed = JSON.parse(fs.readFileSync(settings, "utf8")) as {
      hooks: Record<string, Array<{ hooks: Array<{ command?: string }> }>>;
    };
    const commands = (parsed.hooks.UserPromptSubmit ?? []).flatMap((group) =>
      (group.hooks ?? []).map((hook) => hook.command ?? ""),
    );
    expect(commands).toEqual([
      "other-tool run",
      `${resolveInvocationCommand()} hook --agent claude`,
    ]);
  });

  it("updates a stale Codex hook command in place too", () => {
    const hooksFile = path.join(home, ".codex/hooks.json");
    fs.mkdirSync(path.dirname(hooksFile), { recursive: true });
    fs.writeFileSync(
      hooksFile,
      JSON.stringify(
        {
          hooks: {
            UserPromptSubmit: [{ hooks: [{ type: "command", command: "old/hey-hi-hello hook" }] }],
          },
        },
        null,
        2,
      ),
    );

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);

    const parsed = JSON.parse(fs.readFileSync(hooksFile, "utf8")) as {
      hooks: Record<string, Array<{ hooks: Array<{ command?: string }> }>>;
    };
    const commands = (parsed.hooks.UserPromptSubmit ?? []).flatMap((group) =>
      (group.hooks ?? []).map((hook) => hook.command ?? ""),
    );
    expect(commands).toHaveLength(1);
    expect(commands[0]).not.toBe("old/hey-hi-hello hook");
    expect(commands[0]).toMatch(/ hook --agent codex$/);
  });

  it("adds no hook when none was installed", () => {
    const settings = path.join(home, ".claude/settings.json");
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    const original = `${JSON.stringify({ model: "opus" }, null, 2)}\n`;
    fs.writeFileSync(settings, original);

    const result = run(["init", "--refresh", "--json"]);
    expectOk(result);
    const output = parseJson(result) as RefreshOutput;

    expect(output.hooks.find((hook) => hook.agent === "claude")).toBeUndefined();
    expect(fs.readFileSync(settings, "utf8")).toBe(original);
  });

  it("leaves a corrupt settings file byte-identical and exits 2 (entry skill still refreshed)", () => {
    const settings = path.join(home, ".claude/settings.json");
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    fs.writeFileSync(settings, "{oops");
    const file = writeEntry(
      ".claude/skills",
      renderEntrySkill(templateContent(), "old-command", "0.0.0"),
    );

    const result = run(["init", "--refresh", "--json"]);
    const output = parseJson(result) as { error: { code: string; message: string } };

    expect(result.status).toBe(2);
    expect(output.error.code).toBe("CONFIG");
    expect(fs.readFileSync(settings, "utf8")).toBe("{oops");
    expect(fs.readFileSync(file, "utf8")).toContain(`v${pkgVersion()}`);
  });

  it("rejects combinations with install flags", () => {
    for (const args of [
      ["init", "--refresh", "--yes"],
      ["init", "--refresh", "--agents", "claude"],
      ["init", "--refresh", "--vault"],
      ["init", "--refresh", "--hook", "claude"],
    ]) {
      const result = run([...args, "--json"]);
      expect(result.status, args.join(" ")).toBe(2);
      expect((parseJson(result) as { error: { code: string } }).error.code).toBe("USAGE");
    }
  });

  it("reports per-agent results in human mode", () => {
    writeEntry(".claude/skills", renderEntrySkill(templateContent(), "old-command", "0.0.0"));

    const result = run(["init", "--refresh"]);
    expectOk(result);
    expect(result.stdout).toContain("updated");
    expect(result.stdout).toContain("claude:");
    expect(result.stdout).toContain("skipped");
  });
});

describe("lazy-loaded wizard", () => {
  it("hook and rank run when @clack/prompts is not installed", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    // An isolated copy of the bundle whose node_modules links everything
    // except @clack. If any non-interactive path statically imported the
    // wizard, it would die with ERR_MODULE_NOT_FOUND here.
    const isolated = path.join(root, "isolated");
    fs.mkdirSync(isolated, { recursive: true });
    for (const file of fs.readdirSync("dist")) {
      if (file.endsWith(".js")) {
        fs.copyFileSync(path.join("dist", file), path.join(isolated, file));
      }
    }
    const isolatedModules = path.join(isolated, "node_modules");
    fs.mkdirSync(isolatedModules);
    for (const entry of fs.readdirSync("node_modules")) {
      if (entry === "@clack") continue;
      const target = path.resolve("node_modules", entry);
      const type = fs.statSync(target).isDirectory() ? "junction" : "file";
      fs.symlinkSync(target, path.join(isolatedModules, entry), type);
    }

    const cli = path.join(isolated, "cli.js");
    const env = {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      CI: "",
      NO_COLOR: "1",
      VITEST: "",
    };
    const hook = spawnSync(process.execPath, [cli, "hook"], {
      encoding: "utf8",
      cwd: project,
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        prompt: "design an accessible settings dashboard",
        cwd: project,
      }),
      env,
      timeout: 30_000,
    });
    expect(hook.status, hook.stderr).toBe(0);
    expect(hook.stdout).toContain("Relevant skills for this task (read before starting):");

    const rank = spawnSync(
      process.execPath,
      [cli, "rank", "design an accessible settings dashboard", "--json", "--top", "1"],
      { encoding: "utf8", cwd: project, env, timeout: 30_000 },
    );
    expect(rank.status, rank.stderr).toBe(0);
    expect((JSON.parse(rank.stdout) as { selected: unknown[] }).selected).toHaveLength(1);
  });
});

describe("lazy update module", () => {
  it("hook, rank and scan run without the update chunk; update itself needs it", () => {
    const cliText = fs.readFileSync(path.resolve("dist/cli.js"), "utf8");
    expect(cliText).toContain('import("./update-');
    expect(cliText).not.toContain('from "./update-');

    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
    );

    // Isolated bundle copy with the update chunk deleted (node_modules linked).
    const isolated = path.join(root, "isolated-update");
    fs.mkdirSync(isolated, { recursive: true });
    const updateChunks = fs.readdirSync("dist").filter((file) => /^update-.*\.js$/.test(file));
    expect(updateChunks.length).toBeGreaterThan(0);
    for (const file of fs.readdirSync("dist")) {
      if (file.endsWith(".js") && !updateChunks.includes(file)) {
        fs.copyFileSync(path.join("dist", file), path.join(isolated, file));
      }
    }
    const isolatedModules = path.join(isolated, "node_modules");
    fs.mkdirSync(isolatedModules);
    for (const entry of fs.readdirSync("node_modules")) {
      const target = path.resolve("node_modules", entry);
      const type = fs.statSync(target).isDirectory() ? "junction" : "file";
      fs.symlinkSync(target, path.join(isolatedModules, entry), type);
    }

    const cli = path.join(isolated, "cli.js");
    const env = {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      CI: "",
      NO_COLOR: "1",
      VITEST: "",
    };
    const hook = spawnSync(process.execPath, [cli, "hook"], {
      encoding: "utf8",
      cwd: project,
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        prompt: "design an accessible settings dashboard",
        cwd: project,
      }),
      env,
      timeout: 30_000,
    });
    expect(hook.status, hook.stderr).toBe(0);
    expect(hook.stdout).toContain("Relevant skills for this task (read before starting):");

    const scan = spawnSync(process.execPath, [cli, "scan", "--json"], {
      encoding: "utf8",
      cwd: project,
      env,
      timeout: 30_000,
    });
    expect(scan.status, scan.stderr).toBe(0);

    const update = spawnSync(process.execPath, [cli, "update", "--check", "--json"], {
      encoding: "utf8",
      cwd: project,
      env,
      timeout: 30_000,
    });
    expect(update.status).not.toBe(0);
    expect(`${update.stdout}${update.stderr}`).toContain("update-");
  });
});

describe("lazy zod/yaml loading", () => {
  it("version, scan and hook work with zod and yaml uninstalled (default path)", () => {
    // No static zod/yaml imports left in the bundle entry.
    const cliText = fs.readFileSync(path.resolve("dist/cli.js"), "utf8");
    expect(cliText).not.toContain('from "zod"');
    expect(cliText).not.toContain('from "yaml"');

    // Isolated bundle copy whose node_modules links everything except zod/yaml.
    const isolated = path.join(root, "isolated-lazy");
    fs.mkdirSync(isolated, { recursive: true });
    for (const file of fs.readdirSync("dist")) {
      if (file.endsWith(".js")) {
        fs.copyFileSync(path.join("dist", file), path.join(isolated, file));
      }
    }
    const isolatedModules = path.join(isolated, "node_modules");
    fs.mkdirSync(isolatedModules);
    for (const entry of fs.readdirSync("node_modules")) {
      if (entry === "zod" || entry === "yaml") continue;
      const target = path.resolve("node_modules", entry);
      const type = fs.statSync(target).isDirectory() ? "junction" : "file";
      fs.symlinkSync(target, path.join(isolatedModules, entry), type);
    }

    const cli = path.join(isolated, "cli.js");
    const env = {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      CI: "",
      NO_COLOR: "1",
      VITEST: "",
    };

    const version = spawnSync(process.execPath, [cli, "--version"], {
      encoding: "utf8",
      cwd: project,
      env,
      timeout: 30_000,
    });
    expect(version.status, version.stderr).toBe(0);
    expect(version.stdout).toMatch(/^\d+\.\d+\.\d+/);

    const scan = spawnSync(process.execPath, [cli, "scan", "--json"], {
      encoding: "utf8",
      cwd: project,
      env,
      timeout: 30_000,
    });
    expect(scan.status, scan.stderr).toBe(0);

    const hook = spawnSync(process.execPath, [cli, "hook"], {
      encoding: "utf8",
      cwd: project,
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        prompt: "design an accessible settings dashboard",
        cwd: project,
      }),
      env,
      timeout: 30_000,
    });
    expect(hook.status, hook.stderr).toBe(0);
  });
});

describe("configured vault path", () => {
  it("moves and discovers skills through vault.path from --config", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    const vaultPath = path.join(root, "custom-vault");
    const configPath = path.join(root, "vault-config.yaml");
    fs.writeFileSync(configPath, `vault:\n  path: ${yamlPath(vaultPath)}\n`);

    const moved = run(["vault", "move", "alpha", "--yes", "--json", "--config", configPath]);
    expect(moved.status).toBe(0);
    expect(fs.existsSync(path.join(vaultPath, "claude/alpha/SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(home, ".claude/skills/alpha"))).toBe(false);

    const inventory = run(["inventory", "--json", "--config", configPath]);
    const output = parseJson(inventory) as {
      skills: Array<{ id: string; location: string; path: string }>;
    };
    expect(output.skills.find((skill) => skill.id === "alpha")).toMatchObject({
      location: "vault",
      // Discovery canonicalizes roots, so macOS temp dirs need their real path.
      path: path.join(fs.realpathSync(vaultPath), "claude/alpha/SKILL.md"),
    });

    const restored = run(["vault", "restore", "alpha", "--yes", "--json", "--config", configPath]);
    expect(restored.status).toBe(0);
    expect(fs.existsSync(path.join(home, ".claude/skills/alpha"))).toBe(true);
  });

  it("warns when moving with vault.enabled=false", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    const configPath = path.join(root, "off-config.yaml");
    fs.writeFileSync(configPath, "vault:\n  enabled: false\n");

    const moved = run(["vault", "move", "alpha", "--yes", "--json", "--config", configPath]);
    const output = parseJson(moved) as { warnings: string[] };

    expect(moved.status).toBe(0);
    expect(output.warnings[0]).toContain("vault.enabled is false");
  });
});

describe("visibility config", () => {
  it("hides scores, reasons, and activation status at minimal", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: build accessible dashboards",
    );
    const configPath = path.join(root, "minimal.yaml");
    fs.writeFileSync(configPath, "visibility:\n  level: minimal\n");

    const result = run(["rank", "build accessible dashboard", "--config", configPath]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("frontend-ui");
    expect(result.stdout).not.toContain("score=");
    expect(result.stdout).not.toContain("Matched");
    expect(result.stdout).not.toContain("Discovered:");
    expect(result.stdout).not.toContain("[unknown]");
  });

  it("shows every detail at verbose", () => {
    writeSkill(
      home,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: build accessible dashboards",
    );
    const configPath = path.join(root, "verbose.yaml");
    fs.writeFileSync(configPath, "visibility:\n  level: verbose\n");

    const result = run(["rank", "build accessible dashboard", "--config", configPath]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("score=");
    expect(result.stdout).toContain("Matched");
    expect(result.stdout).toContain("[unknown]");
    expect(result.stdout).toContain("Discovered:");
  });
});

describe("activation contracts", () => {
  it("separates documented host support from local registration and trust", () => {
    const hooks = path.join(home, ".codex");
    fs.mkdirSync(hooks);
    fs.writeFileSync(path.join(hooks, "hooks.json"), "{");
    const result = run(["agents", "--json", "--pretty"]);
    expectOk(result);
    const { agents } = JSON.parse(result.stdout);
    expect(agents).toHaveLength(5);
    const indexed = Object.fromEntries(agents.map((a: { agent: string }) => [a.agent, a]));
    expect(indexed.codex.routing).toMatchObject({ hook: "config_error", requiresTrustStep: true });
    expect(indexed.cursor.routing).toMatchObject({ hook: "unsupported", automatic: null });
    expect(indexed.cursor.capabilities).toMatchObject({
      checkedVersion: "3.35.11",
      checkedEvidence: "file_discovery",
      nativeDiscovery: "SKILL.md",
      nativeInvocation: "/skill-name",
      promptInterception: "beforeSubmitPrompt",
      contextInjection: null,
      activationVerification: "not_verifiable",
    });
    expect(indexed.antigravity.capabilities).toMatchObject({
      checkedVersion: "1.6.1",
      checkedEvidence: "model_request",
      promptInterception: "PreInvocation",
      contextInjection: "injectSteps",
      activationVerification: "not_verifiable",
    });
    expect(indexed.opencode.capabilities.activationVerification).toBe("skill_tool_result");
    for (const agent of agents) {
      expect(Object.keys(agent.capabilities)).toEqual(
        expect.arrayContaining([
          "nativeDiscovery",
          "nativeInvocation",
          "promptInterception",
          "contextInjection",
          "toolEventObservation",
          "activationVerification",
          "checkedVersion",
        ]),
      );
      if (agent.agent !== "opencode")
        expect(agent.capabilities.activationVerification).toBe("not_verifiable");
    }
    expect(run(["agents"]).stdout).toContain("cursor");
    expect(run(["status"]).stdout).toContain("$hey-hi-hello");
  });

  it("keeps Cursor manual across refresh and ignores unsupported prompt hooks", () => {
    const options = { env: { PATH: "" } };
    const entry = path.join(home, ".cursor/skills/hey-hi-hello/SKILL.md");
    const hookFile = path.join(home, ".cursor/hooks.json");
    const file = writeSkill(
      home,
      ".cursor/skills/quasar-photometry",
      "name: quasar-photometry\ndescription: calibrate quasar photometry for observatories",
    );
    const prompt = "calibrate quasar photometry for observatories";
    expectOk(run(["init", "--agents", "cursor", "--json"], options));
    const source = fs.readFileSync(entry, "utf8");
    expect(source).toContain("rank --stdin --json --top 3");
    expect(source).toContain("inventory --vault-id");
    fs.writeFileSync(entry, source.replace("rank --stdin", "rank --legacy"));
    expectOk(run(["init", "--refresh", "--json"], options));
    expect(fs.readFileSync(entry, "utf8")).toBe(source);
    expect(fs.existsSync(hookFile)).toBe(false);
    const rank = run(["rank", "--stdin", "--json", "--top", "3"], { input: prompt });
    expectOk(rank);
    const report = JSON.parse(rank.stdout);
    expect(report.selected[0].skill.skillFile).toBe(fs.realpathSync(file));
    expect(report.activation.at(-1).state).toBe("not_verifiable");
    const input = JSON.stringify({ prompt, cwd: project });
    const unsupported = run(["hook", "--agent", "cursor"], { input });
    expectOk(unsupported);
    expect(unsupported.stdout).toBe("");
    expect(run(["hook"], { input }).stdout).toContain("quasar-photometry");
  });

  it.each(["/hey-hi-hello", "/quasar-photometry"])(
    "leaves native Antigravity command %s to the host",
    (command) => {
      writeSkill(
        home,
        ".gemini/config/skills/quasar-photometry",
        "name: quasar-photometry\ndescription: calibrate quasar photometry for observatories",
      );
      const invoke = (lastUserInput: string) =>
        run(["hook", "--agent", "antigravity"], {
          input: JSON.stringify({
            hookEventName: "PreInvocation",
            conversationId: "fixture",
            cwd: project,
            lastUserInput,
          }),
        });
      const task = "calibrate quasar photometry for observatories";
      expect(parseJson(invoke(`${command} ${task}`))).toEqual({});
      const response = parseJson(invoke(task));
      expect(response).toMatchObject({
        injectSteps: [
          { systemMessage: { systemMessage: expect.stringContaining("quasar-photometry") } },
        ],
      });
      expect(parseJson(invoke(task))).toEqual({});
    },
  );

  it("reports selection without claiming a host load", () => {
    writeSkill(home, ".agents/skills/guide", "name: guide\ndescription: write user guides");
    const rank = run(["rank", "guide", "--json"]);
    expectOk(rank);
    const { activation } = JSON.parse(rank.stdout);
    expect(activation.map((event: { state: string }) => event.state)).toEqual([
      "discovered",
      "selected",
      "not_verifiable",
    ]);
    for (const item of activation) {
      expect(item.evidence).toBeTruthy();
      expect(new Date(item.timestamp).toISOString()).toBe(item.timestamp);
    }
    expect(
      JSON.parse(run(["rank", "zznonexistent", "--json"]).stdout).activation.at(-1).state,
    ).toBe("skipped");
  });

  it("finds only the explicitly named vault skill, despite native shadowing, without mutating files", () => {
    const file = writeSkill(
      home,
      ".hey-hi-hello/vault/codex/paper",
      "name: paper\ndescription: academic papers",
    );
    writeSkill(project, ".agents/skills/paper", "name: paper\ndescription: project papers");
    const before = fs.readFileSync(file);
    const result = run(["inventory", "--vault-id", "paper", "--json"]);
    expectOk(result);
    expect(parseJson(result)).toMatchObject({
      skills: [{ id: "paper", location: "vault", path: fs.realpathSync(file) }],
    });
    expect(fs.readFileSync(file)).toEqual(before);
    expect(fs.existsSync(path.join(home, ".hey-hi-hello/index.json"))).toBe(false);
    expect(parseJson(run(["inventory", "--vault-id", "pap", "--json"]))).toMatchObject({
      skills: [],
    });
    expect(run(["inventory", "--vault-id", "../paper", "--json"]).status).toBe(2);
    writeSkill(home, ".hey-hi-hello/vault/claude/paper", "name: paper\ndescription: duplicates");
    expect(parseJson(run(["inventory", "--vault-id", "paper", "--json"]))).toMatchObject({
      skills: [],
    });
  });

  it.each([
    "vault:\n  enabled: false",
    "safety:\n  strict_trust: true",
    "safety:\n  default_trust: disabled",
  ])("honors lookup policy %s", (config) => {
    const file = path.join(home, "config.yaml");
    fs.writeFileSync(file, config);
    writeSkill(home, ".hey-hi-hello/vault/guide", "name: guide\ndescription: write guides");
    const result = run(["inventory", "--vault-id", "guide", "--config", file, "--json"]);
    expectOk(result);
    expect(parseJson(result)).toMatchObject({ skills: [] });
  });
});

it("uses direct read hints for vaulted OpenCode selections and never accepts host evidence on stdin", () => {
  const file = writeSkill(
    home,
    ".hey-hi-hello/vault/opencode/quasar-photometry",
    "name: quasar-photometry\ndescription: calibrate quasar photometry for observatories",
  );
  const input = JSON.stringify({
    prompt: "calibrate quasar photometry for observatories",
    session_id: "fixture",
    cwd: project,
    activation: [{ state: "loaded_verified" }],
  });
  const flags = ["hook", "--agent", "opencode", "--plugin-json"];
  const first = run(flags, { input });
  expectOk(first);
  expect(parseJson(first)).toMatchObject({
    text: expect.stringContaining("vault, read this file directly"),
    candidates: [],
  });
  expect(first.stdout).not.toContain("loaded_verified");
  expect(run(flags, { input }).stdout).toBe("");
  expect(fs.existsSync(file)).toBe(true);
});

it("excludes the entry skill and follows configured vault boundaries for named lookup", () => {
  const config = path.join(home, "config.yaml");
  fs.writeFileSync(config, "vault:\n  path: '~/custom-vault'\n");
  const lookup = (id: string) =>
    parseJson(run(["inventory", "--vault-id", id, "--config", config, "--json"]));
  writeSkill(home, "custom-vault/hey-hi-hello", "name: hey-hi-hello\ndescription: router");
  expect(lookup("hey-hi-hello")).toMatchObject({ skills: [] });
  const dir = path.join(home, ".agents/skills/external");
  writeSkill(home, ".agents/skills/external", "name: external\ndescription: native only");
  fs.symlinkSync(dir, path.join(home, "custom-vault/external"), "junction");
  expect(lookup("external")).toMatchObject({ skills: [] });
});

describe("project profiles", () => {
  const task = "calibrate quasar photometry for observatories";
  const rank = (...extra: string[]) => JSON.parse(run(["rank", task, "--json", ...extra]).stdout);
  const manage = (action: string, ...extra: string[]) =>
    JSON.parse(run(["profile", action, "--json", ...extra]).stdout);
  function setup(data: object) {
    for (const id of ["alpha", "beta"])
      writeSkill(home, `.agents/skills/${id}`, `name: ${id}\ndescription: ${task}`);
    fs.mkdirSync(path.join(project, ".git"));
    const file = path.join(project, ".hey-hi-hello.json");
    fs.writeFileSync(file, JSON.stringify(data));
    return file;
  }
  it("previews only bounded root manifest signals without writing approval state", () => {
    setup({ technologies: ["react"] });
    fs.writeFileSync(
      path.join(project, "package.json"),
      JSON.stringify({ privateKey: "never print this", dependencies: { react: "1" } }),
    );
    fs.mkdirSync(path.join(project, "nested"));
    fs.writeFileSync(path.join(project, "nested", "Cargo.toml"), "nested");
    fs.writeFileSync(path.join(project, "go.mod"), "x".repeat(65537));
    const info = manage("explain").profile;
    expect(info.detected).toEqual(["JavaScript", "Node.js", "react"]);
    expect(JSON.stringify(info)).not.toContain("never print this");
    expect(info.effective.technologies).toEqual([]);
    expect(fs.existsSync(path.join(home, ".hey-hi-hello"))).toBe(false);
  });

  it("respects pins, technology and restrictions on hybrid fallback without forcing an unrelated skill", () => {
    setup({ pinned: ["unrelated"], technologies: ["rust"], max_activated: 1 });
    writeSkill(home, ".agents/skills/beta", `name: beta\ndescription: ${task}\ntags: [rust]`);
    writeSkill(
      home,
      ".agents/skills/unrelated",
      "name: unrelated\ndescription: corporate budgeting",
    );
    manage("trust");
    expect(rank().selected[0]?.skill.id).toBe("beta");
    expect(rank("--strategy", "hybrid").selected[0]?.skill.id).toBe("beta");
    const file = path.join(root, "config.yaml");
    fs.writeFileSync(file, "safety:\n  disabled_directories: ['~/.agents/skills/beta']\n");
    expect(rank("--config", file).selected[0]?.skill.id).toBe("alpha");
    expect(rank("--config", file, "--strict-trust").profile.effective.strict_trust).toBe(true);
  });

  it("never treats an allowed root as permission to scan a new directory", () => {
    setup({ allowed_roots: ["./other"] });
    writeSkill(project, "other/hidden", `name: hidden\ndescription: ${task}`);
    manage("trust");
    expect(rank().selected).toEqual([]);
    expect(rank().discoveredCount).toBe(2);
    expect(run(["explain", "alpha", task]).stdout).toContain("allowed roots");
  });

  it("binds local approval to the exact project and bytes, including nested invocations", () => {
    const file = setup({ exclude: ["alpha"], pinned: ["beta"], max_activated: 1 });
    const sub = path.join(project, "sub");
    fs.mkdirSync(sub);
    expect(manage("preview").profile.status).toBe("untrusted");
    expect(rank().selected).toHaveLength(2);
    expect(manage("trust").profile.status).toBe("trusted");
    expect(rank("--cwd", sub).selected.map((x: { skill: { id: string } }) => x.skill.id)).toEqual([
      "beta",
    ]);
    expect(fs.readdirSync(project).sort()).toEqual([".git", ".hey-hi-hello.json", "sub"]);
    const copy = path.join(root, "copy");
    fs.mkdirSync(copy);
    fs.copyFileSync(file, path.join(copy, path.basename(file)));
    expect(manage("list", "--cwd", copy).profile.status).toBe("untrusted");
    fs.appendFileSync(file, " ");
    expect(manage("explain").profile.status).toBe("changed");
    expect(rank().selected).toHaveLength(2);
    expect(manage("revoke").profile.status).toBe("untrusted");
  });
  it("applies only narrower limits and preserves strict trust with pins and --top", () => {
    setup({
      pinned: ["beta"],
      max_activated: 1,
      max_context_tokens: 90000,
      technologies: ["rust"],
    });
    const config = path.join(root, "config.yaml");
    fs.writeFileSync(
      config,
      "ranking:\n  max_context_tokens: 2500\nsafety:\n  strict_trust: true\n",
    );
    expect(manage("trust", "--config", config).profile.effective.max_context_tokens).toBe(2500);
    expect(rank("--config", config).selected).toHaveLength(0);
    expect(rank().selected[0].skill.id).toBe("beta");
    expect(parseJson(run(["rank", `${task}; use skill alpha`, "--json"]))).toMatchObject({
      selected: [{ skill: { id: "alpha" } }],
    });
    expect(rank("--top", "2").selected).toHaveLength(2);
    expect(rank("--top", "2", "--strict-trust").selected).toHaveLength(0);
  });
  it("enforces include, exclude and root filters on dependencies, hooks and named vault reads", () => {
    setup({
      include: ["alpha", "beta", "vaulted"],
      exclude: ["beta"],
      allowed_roots: ["~/.agents/skills"],
    });
    writeSkill(home, ".hey-hi-hello/vault/vaulted", "name: vaulted\ndescription: test lookup");
    const config = path.join(root, "config.yaml");
    fs.writeFileSync(config, "dependencies:\n  alpha: [beta]\n");
    manage("trust");
    const result = rank("--config", config);
    expect(result.selected).toHaveLength(0);
    expect(result.deferred[0].reason).toBe("dependency_unavailable");
    expect(JSON.parse(run(["explain", "beta", task, "--json"]).stdout).excludedReason).toContain(
      "exclude",
    );
    expect(parseJson(run(["inventory", "--vault-id", "vaulted", "--json"]))).toMatchObject({
      skills: [],
    });
    const input = JSON.stringify({ prompt: task, cwd: project });
    expect(
      run(["hook", "--agent", "codex"], { input, env: { HEY_HI_HELLO_CONFIG: config } }).stdout,
    ).toBe("");
  });
  it.each([
    { safety: { strict_trust: false } },
    { strategy: "hybrid" },
    { max_activated: 1000 },
    { include: ["../alpha"] },
    { allowed_roots: [""] },
  ])("rejects invalid preferences %j", (bad) => {
    setup(bad);
    const r = run(["profile", "trust", "--json"]);
    expect(r.status).toBe(2);
    expect(parseJson(r)).toMatchObject({ ok: false, error: { code: "CONFIG" } });
  });
  it("rejects oversized input and still allows revocation", () => {
    const file = setup({});
    manage("trust");
    fs.writeFileSync(file, " ".repeat(65537));
    expect(run(["profile", "validate", "--json"]).status).toBe(2);
    expectOk(run(["profile", "revoke", "--json"]));
    fs.writeFileSync(file, "{}");
    expect(manage("preview").profile.status).toBe("untrusted");
  });
  it.skipIf(process.platform === "win32")(
    "refuses linked profiles and linked state directories",
    () => {
      const file = setup({});
      const other = path.join(project, "other");
      fs.renameSync(file, other);
      fs.symlinkSync(other, file);
      expect(run(["profile", "trust", "--json"]).status).toBe(2);
      fs.unlinkSync(file);
      fs.renameSync(other, file);
      fs.symlinkSync(project, path.join(home, ".hey-hi-hello"));
      expect(run(["profile", "trust", "--json"]).status).toBe(2);
      expect(fs.existsSync(path.join(project, "profile-trust"))).toBe(false);
    },
  );
});

describe("context accounting", () => {
  const task = "calibrate quasar photometry for observatories";
  it("defers references by default and never follows a path outside references", () => {
    const file = writeSkill(
      home,
      ".agents/skills/quasar",
      `name: quasar\ndescription: ${task}\nreferences: [references/guide.md, ../other.md]`,
    );
    const dir = path.join(path.dirname(file), "references");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "guide.md"), "a".repeat(800));
    const args = ["rank", task, "--json"];
    const initial = JSON.parse(run(args).stdout);
    expect(initial.context.references[0].decision).toBe("not_requested");
    expect(initial.context.referenceTokens).toBe(0);
    const result = JSON.parse(run([...args, "--with-references", "quasar"]).stdout);
    expect(result.context.references.map((r: { decision: string }) => r.decision)).toEqual([
      "included",
      "unavailable",
    ]);
    expect(result.context.referenceTokens).toBe(220);
    const config = path.join(root, "cap.yaml");
    fs.writeFileSync(config, `ranking:\n  max_context_tokens: ${initial.context.totalTokens}\n`);
    const capped = JSON.parse(
      run([...args, "--config", config, "--with-references", "quasar"]).stdout,
    );
    expect(capped.selected).toHaveLength(1);
    expect(capped.context.references[0].decision).toBe("token_budget");
    expect(capped.context.totalTokens).toBe(initial.context.totalTokens);
  });
  it("declines disabled references and reports requests for unselected skills", () => {
    const file = writeSkill(
      home,
      ".agents/skills/quasar",
      `name: quasar\ndescription: ${task}\nreferences: [references/guide.md]`,
    );
    const dir = path.join(path.dirname(file), "references");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "guide.md"), "confidential");
    const config = path.join(root, "user.yaml");
    fs.writeFileSync(
      config,
      "safety:\n  disabled_directories: ['~/.agents/skills/quasar/references']\n",
    );
    const result = JSON.parse(
      run(["rank", task, "--config", config, "--json", "--with-references=quasar"]).stdout,
    );
    expect(result.context.references[0].decision).toBe("unavailable");
    expect(result.context.referenceTokens).toBe(0);
    const missing = JSON.parse(run(["rank", task, "--with-references", "other", "--json"]).stdout);
    expect(missing.context.referenceRequest.status).toBe("not_selected");
  });

  it("counts entry, hints and full instructions with margin, never truncating a group", () => {
    writeSkill(
      home,
      ".agents/skills/hey-hi-hello",
      "name: hey-hi-hello\ndescription: router",
      "a".repeat(500),
    );
    writeSkill(
      home,
      ".agents/skills/quasar",
      `name: quasar\ndescription: ${task}`,
      "a".repeat(400),
    );
    writeSkill(home, ".agents/skills/helper", "name: helper\ndescription: helper", "a".repeat(600));
    const file = path.join(root, "config.yaml");
    const measure = (cap: number) => {
      fs.writeFileSync(
        file,
        `dependencies:\n  quasar: [helper]\nranking:\n  max_context_tokens: ${cap}\n`,
      );
      return JSON.parse(run(["rank", task, "--config", file, "--json"]).stdout);
    };
    const report = measure(5000).context;
    expect(report.entryTokens).toBeGreaterThan(125);
    expect(report.hintTokens).toBeGreaterThan(0);
    expect(report.bodyTokens).toBeGreaterThan(250);
    expect(report.totalTokens).toBe(report.entryTokens + report.bodyTokens + report.hintTokens);
    expect(measure(report.totalTokens).selected).toHaveLength(2);
    const over = measure(report.totalTokens - 1);
    expect(over.selected).toEqual([]);
    expect(over.deferred[0]).toMatchObject({
      reason: "token_budget",
      requiredTokens: report.totalTokens - report.entryTokens,
    });
    expect(measure(1).context.entryOverBudget).toBe(true);
  });

  it("preserves = forms for scalar rank flags and avoids JSON errors from prompt text", () => {
    writeSkill(home, ".agents/skills/alpha", "name: alpha\ndescription: alpha beta gamma");
    writeSkill(home, ".agents/skills/beta", "name: beta\ndescription: alpha beta gamma");
    const config = path.join(root, "rank.yaml");
    fs.writeFileSync(config, "ranking:\n  minimum_score: 50\n");

    const parsed = JSON.parse(
      run([
        "rank",
        "--top=1",
        "--min-score=50",
        `--cwd=${home}`,
        `--config=${config}`,
        "--json",
        "alpha beta gamma",
      ]).stdout,
    );
    expect(parsed.query).toBe("alpha beta gamma");
    expect(parsed.selected).toHaveLength(1);

    const errRun = run(["rank", "explain --json", "--bogus-flag"]);
    expect(errRun.status).toBe(2);
    expect(errRun.stdout).toBe("");
    expect(errRun.stderr).toContain("error:");
  });
});

it("budgets named vault fallback with its complete dependency group", () => {
  const config = path.join(home, "config.yaml");
  writeSkill(home, ".hey-hi-hello/vault/codex/guide", "name: guide\ndescription: guide");
  const lookup = (settings: string) => {
    fs.writeFileSync(config, settings);
    return JSON.parse(
      run(["inventory", "--vault-id", "guide", "--json", "--config", config]).stdout,
    ).skills;
  };
  expect(lookup("ranking: {max_context_tokens: 0}")).toEqual([]);
  const dependencies = "dependencies: {guide: [helper]}";
  expect(lookup(dependencies)).toEqual([]);
  writeSkill(home, ".agents/skills/helper", "name: helper\ndescription: helper");
  expect(lookup(dependencies)).toMatchObject([{ id: "guide" }, { id: "helper" }]);
  expect(lookup(`${dependencies}\nranking: {max_activated: 1}`)).toEqual([]);
  writeSkill(
    home,
    ".agents/skills/hey-hi-hello",
    "name: hey-hi-hello\ndescription: router",
    "x".repeat(5000),
  );
  expect(lookup("ranking: {max_context_tokens: 1000}")).toEqual([]);
});

it("uses the package version and portable README links in the distributed CLI", () => {
  const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
  expect(run(["--version"]).stdout.trim()).toBe(version);
  const readme = fs.readFileSync("README.md", "utf8");
  for (const [, url] of readme.matchAll(/(?:src="|href="|\]\()([^" )]+)/g)) {
    expect(url).toMatch(/^(https:\/\/|mailto:|#)/);
    const local = url?.match(
      /^https:\/\/(?:raw\.githubusercontent\.com|github\.com)\/zvirox\/hey-hi-hello\/(?:blob\/)?main\/([^#]+)/,
    )?.[1];
    if (local) expect(fs.existsSync(local), local).toBe(true);
  }
});

describe("usage and idle archival", () => {
  it("requires separate opt-ins, previews exact copies, protects pins and undoes only its batch", () => {
    const file = path.join(root, "policy.yaml");
    const usage = path.join(home, ".hey-hi-hello", "usage.json");
    const source = writeSkill(
      home,
      ".claude/skills/quasar",
      "name: quasar\ndescription: calibrate quasars",
    );
    const other = writeSkill(
      home,
      ".agents/skills/quasar",
      "name: quasar\ndescription: calibrate quasars",
    );
    const prompt = "use skill quasar";
    const rank = () => run(["rank", prompt, "--json", "--config", file]);
    const action = (...args: string[]) => run(["vault", ...args, "--config", file, "--json"]);
    fs.writeFileSync(file, "vault: {}");
    expectOk(rank());
    expect(fs.existsSync(usage)).toBe(false);
    expect(action("archive", "--yes").status).toBe(2);
    fs.writeFileSync(file, "vault: { usage_counters: true }");
    expectOk(rank());
    expectOk(rank());
    const raw = fs.readFileSync(usage, "utf8");
    expect(raw).not.toContain(prompt);
    expect(raw).not.toContain(home);
    const state = JSON.parse(raw);
    expect(state.records).toHaveLength(1);
    expect(state.records[0].count).toBe(2);
    const selected = rank();
    expectOk(selected);
    const first = JSON.parse(selected.stdout).selected[0].skill.skillFile;
    const second = first === source ? other : source;
    expect(action("archive", "--yes").status).toBe(2);
    const policy =
      "vault: { usage_counters: true, automatic_archival: true, archive_after_days: 30";
    fs.writeFileSync(file, `${policy} }`);
    expect(parseJson(action("archive")).items).toEqual([]);
    state.records[0].lastSelected = Date.now() - 31 * 86400000;
    fs.writeFileSync(usage, JSON.stringify(state));
    fs.writeFileSync(file, `${policy}, pinned: [quasar] }`);
    expect(parseJson(action("archive", "--yes")).changed).toBe(0);
    fs.writeFileSync(file, `${policy} }`);
    expect(parseJson(action("archive")).items).toMatchObject([
      { from: path.dirname(first), status: "planned" },
    ]);
    expect(fs.existsSync(first)).toBe(true);
    const applied = parseJson(action("archive", "--yes"));
    expect(applied.changed).toBe(1);
    expect(fs.existsSync(first)).toBe(false);
    expect(fs.existsSync(second)).toBe(true);
    expectOk(action("move", "quasar", "--yes"));
    fs.writeFileSync(file, "vault: {}");
    const batch = String(applied.archiveId);
    expect(parseJson(action("undo", batch)).items).toHaveLength(1);
    expect(parseJson(action("undo", batch, "--yes")).changed).toBe(1);
    expect(fs.existsSync(first)).toBe(true);
    expect(fs.existsSync(second)).toBe(false);
    expect(action("undo", "--yes").status).toBe(2);
  });
});

it("catalog preview and status leave no state and expose no live enable action", () => {
  const args = ["--agent", "opencode", "--cwd", project, "--json"];
  for (const id of [
    "hey-hi-hello",
    "brainstorming",
    "systematic-debugging",
    "code-review-sensei",
    "frontend-design",
    "better-accessibility",
    "ui-ux-pro-max",
  ]) {
    writeSkill(project, `.opencode/skills/${id}`, `name: ${id}\ndescription: UI skills`);
  }
  const preview = run([
    "catalog",
    "preview",
    ...args,
    "--request",
    "@hey-hi-hello use ux ui pro max skill to polish UI",
  ]);
  expectOk(preview);
  expect(parseJson(preview)).toMatchObject({
    enabled: false,
    observed: null,
    plan: { projectedVisible: 6, hide: ["ui-ux-pro-max"] },
    request: { selectedIds: ["ui-ux-pro-max"] },
  });
  expectOk(run(["catalog", "status", ...args]));
  expect(run(["catalog", "enable", ...args]).status).toBe(2);
  expect(fs.existsSync(path.join(home, ".hey-hi-hello"))).toBe(false);
});

it("counts admitted hints once, rejects unsafe history and never archives while routing", () => {
  const config = path.join(root, "policy.yaml");
  const file = writeSkill(
    home,
    ".claude/skills/quasar",
    "name: quasar\ndescription: calibrate quasars",
  );
  const usage = path.join(home, ".hey-hi-hello", "usage.json");
  fs.writeFileSync(
    config,
    "vault: {usage_counters: true, automatic_archival: true, archive_after_days: 1}",
  );
  const env = { HEY_HI_HELLO_CONFIG: config };
  const input = JSON.stringify({
    hook_event_name: "UserPromptSubmit",
    prompt: "use skill quasar",
    cwd: project,
    session_id: "private-canary",
  });
  const hint = () => run(["hook", "--agent", "claude"], { env, input });
  expect(hint().stdout).toContain("quasar");
  expect(hint().stdout).toBe("");
  const report = run(["vault", "usage", "--json"], { env });
  expectOk(report);
  expect(parseJson(report)).toMatchObject({ enabled: true, records: [{ id: "quasar", count: 1 }] });
  expect(fs.readFileSync(usage, "utf8")).not.toContain("private-canary");
  const state = JSON.parse(fs.readFileSync(usage, "utf8"));
  state.records[0].lastSelected = 1;
  fs.writeFileSync(usage, JSON.stringify(state));
  fs.appendFileSync(file, "edited");
  const archive = () => run(["vault", "archive", "--yes", "--json"], { env });
  expect(parseJson(archive()).changed).toBe(0);
  fs.writeFileSync(usage, "invalid");
  expect(archive().status).toBe(2);
  expectOk(run(["rank", "use skill quasar", "--json"], { env }));
  expect(fs.readFileSync(usage, "utf8")).toBe("invalid");
  expect(fs.existsSync(file)).toBe(true);
});

it("persists only an explicit location-scoped OpenCode policy outside the project", () => {
  const pilot = path.join(home, "Projects", "Mother Ship", "Mothership Vibe");
  fs.mkdirSync(pilot, { recursive: true });
  const call = (cwd: string, action: string, ...extra: string[]) =>
    run(["catalog", action, "--agent", "opencode", "--cwd", cwd, "--json", ...extra]);
  expect(call(project, "enable", "--yes").status).toBe(2);
  expect(call(pilot, "enable").status).toBe(2);
  expectOk(call(pilot, "enable", "--yes"));
  expect(parseJson(call(pilot, "status"))).toMatchObject({ enabled: true, observed: null });
  expect(parseJson(call(project, "status"))).toMatchObject({ enabled: false });
  expect(fs.readdirSync(pilot)).toEqual([]);
  writeSkill(
    pilot,
    ".opencode/skills/ui-ux-pro-max",
    "name: ui-ux-pro-max\ndescription: user experience",
  );
  writeSkill(
    pilot,
    ".opencode/skills/other",
    "name: other\ndescription: use ux ui pro max skill to improve this app",
  );
  const text = "[$hey-hi-hello](/ignored/SKILL.md) use ux ui pro max skill to improve this app";
  expect(parseJson(run(["rank", text, "--cwd", pilot, "--json"]))).toMatchObject({
    selected: [{ skill: { id: "ui-ux-pro-max" } }],
  });
  expect(
    parseJson(run(["explain", "ui-ux-pro-max", text, "--cwd", pilot, "--json"])),
  ).toMatchObject({ selected: true, reason: "named request" });
  expect(call(pilot, "disable").status).toBe(2);
  expect(parseJson(call(pilot, "disable", "--yes"))).toMatchObject({
    enabled: false,
    observed: null,
  });
});

describe("versioned host contracts", () => {
  const events = JSON.parse(fs.readFileSync("tests/hosts/events.json", "utf8")) as {
    agent: string;
    version: string;
    input: Record<string, string>;
    channel: string;
  }[];
  for (const fixture of events)
    it(`${fixture.agent} ${fixture.version} accepts its event and ignores invalid input`, () => {
      writeSkill(
        project,
        ".agents/skills/frontend-ui",
        "name: frontend-ui\ndescription: Build responsive React frontend UI components with CSS",
      );
      const invoke = (input: string) =>
        run(
          [
            "hook",
            "--agent",
            fixture.agent,
            ...(fixture.channel === "plugin-json" ? ["--plugin-json"] : []),
          ],
          { input },
        );
      const event = { ...fixture.input, cwd: project };
      const response = invoke(JSON.stringify(event));
      expectOk(response);
      const empty = fixture.channel === "injectSteps" ? "{}" : "";
      if (fixture.channel === "manual") expect(response.stdout).toBe("");
      else if (fixture.channel === "plugin-json")
        expect(parseJson(response)).toMatchObject({
          text: expect.stringContaining("frontend-ui"),
          candidates: [{ id: "frontend-ui" }],
        });
      else if (fixture.channel === "injectSteps")
        expect(parseJson(response)).toMatchObject({
          injectSteps: [
            { systemMessage: { systemMessage: expect.stringContaining("frontend-ui") } },
          ],
        });
      else expect(response.stdout).toContain("frontend-ui");
      for (const input of [
        "{bad json",
        JSON.stringify({ ...event, hook_event_name: "PostToolUse", hookEventName: "PostToolUse" }),
        JSON.stringify(event),
      ]) {
        const ignored = invoke(input);
        expectOk(ignored);
        expect(ignored.stdout.trim()).toBe(empty);
      }
    });
  it("releases a host that never finishes a submit event without routing partial input", async () => {
    writeSkill(
      project,
      ".agents/skills/frontend-ui",
      "name: frontend-ui\ndescription: Build responsive React frontend UI components with CSS",
    );
    const child = spawn(process.execPath, [CLI, "hook", "--agent", "codex"], {
      cwd: project,
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        CODEX_HOME: "",
        XDG_CONFIG_HOME: "",
        VITEST: "",
      },
      timeout: 8000,
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stdin.write(
      JSON.stringify({ ...events.find((e) => e.agent === "codex")?.input, cwd: project }),
    );
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once("close", resolve);
      child.once("error", reject);
    });
    expect(code).toBe(0);
    expect(output).toBe("");
  });
});

describe("JSON rank invocation parity", () => {
  it.each([
    ["use skill helper", "", []],
    ["--stdin", "rank\nhelpers", ["--top", "3"]],
    ["--stdin", "  ", []],
    ["test", "", ["--top", "0"]],
    ["--stdin", "test", ["--top", "51"]],
  ] as const)("matches reordered options for %s %s %j", (operand, input, flags) => {
    writeSkill(home, ".agents/skills/helper", "name: helper\ndescription: rank helpers");
    const invoke = (args: string[]) => {
      const result = run(["rank", ...args, ...flags], { input });
      const { timing: _timing, ...json } = parseJson(result);
      // Fresh processes emit distinct timing and activation timestamps.
      if (Array.isArray(json.activation)) {
        for (const event of json.activation) {
          expect(new Date(event.timestamp).toISOString()).toBe(event.timestamp);
          event.timestamp = "<timestamp>";
        }
      }
      return { json, status: result.status, stderr: result.stderr };
    };
    expect(invoke([operand, "--json"])).toEqual(invoke(["--json", operand]));
  });
});
