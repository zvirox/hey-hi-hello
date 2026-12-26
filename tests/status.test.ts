import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAgentAdapter } from "../src/adapters/index.js";
import { DEFAULT_CONFIG, resolveConfigPath } from "../src/config.js";
import { collectStatus, estimateSkillTokens, formatTokens } from "../src/status.js";
import { vaultMove } from "../src/vault.js";
import { cleanup, makeTempDir, withoutConfigEnv, writeSkill } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-status-");
  vi.stubEnv("CODEX_HOME", undefined);
  vi.stubEnv("XDG_CONFIG_HOME", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  cleanup(home);
});

describe("collectStatus", () => {
  it("reports nothing for an empty home", () => {
    const report = collectStatus(home);
    expect(report.agents).toEqual([]);
    expect(report.totals).toMatchObject({
      nativeSkills: 0,
      vaultSkills: 0,
      beforeTokens: 0,
      afterTokens: 0,
      savedTokens: 0,
    });
  });

  it("counts native and vaulted skills per agent and estimates the saving", () => {
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
    writeSkill(home, ".claude/skills/beta", "name: beta\ndescription: beta skill");
    writeSkill(home, ".agents/skills/gamma", "name: gamma\ndescription: gamma skill");

    const before = collectStatus(home);
    expect(before.totals.nativeSkills).toBe(3);
    expect(before.totals.vaultSkills).toBe(0);
    expect(before.totals.savedTokens).toBe(0);

    vaultMove({ homeDir: home, skillIds: ["beta"], yes: true });
    const after = collectStatus(home);

    expect(after.totals.nativeSkills).toBe(2);
    expect(after.totals.vaultSkills).toBe(1);
    expect(after.totals.afterTokens).toBeLessThan(after.totals.beforeTokens);
    expect(after.totals.savedTokens).toBe(after.totals.beforeTokens - after.totals.afterTokens);
    expect(after.totals.savedTokens).toBeGreaterThan(0);

    const claude = after.agents.find((agent) => agent.agent === "claude");
    expect(claude).toMatchObject({ nativeSkills: 1, vaultSkills: 1 });
  });

  it("counts a vaulted symlink whose shared target is vaulted too", () => {
    writeSkill(home, ".agents/skills/shared", "name: shared\ndescription: shared skill");
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    fs.symlinkSync("../../.agents/skills/shared", path.join(home, ".claude/skills/shared-link"));

    const before = collectStatus(home);
    expect(before.totals.nativeSkills).toBe(2);

    vaultMove({ homeDir: home, all: true, yes: true });
    const after = collectStatus(home);

    expect(after.totals.nativeSkills).toBe(0);
    expect(after.totals.vaultSkills).toBe(2);
    // Both agents inject the same content, so their estimates must agree.
    const claude = after.agents.find((agent) => agent.agent === "claude");
    const codex = after.agents.find((agent) => agent.agent === "codex");
    expect(claude?.vaultTokens).toBeGreaterThan(0);
    expect(claude?.vaultTokens).toBe(codex?.vaultTokens);
    expect(after.totals.beforeTokens).toBe(before.totals.beforeTokens);
    expect(after.totals.savedTokens).toBe(after.totals.vaultTokens);
  });

  it("resolves nested targets across multiple links in the same manifest", () => {
    writeSkill(home, ".agents/skills/parent", "name: parent\ndescription: parent skill");
    writeSkill(
      home,
      ".agents/skills/parent/child",
      "name: child\ndescription: a nested child with a longer description",
    );
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    const target = path.join(home, ".agents/skills/parent/child");
    for (const id of ["alias-a", "alias-b"])
      fs.symlinkSync(target, path.join(home, ".claude/skills", id), "junction");
    const before = collectStatus(home);
    expect(vaultMove({ homeDir: home, all: true, yes: true }).changed).toBe(3);
    expect(collectStatus(home).totals.vaultTokens).toBe(before.totals.nativeTokens);
  });

  it("labels the estimate and never claims it is a measurement", () => {
    expect(collectStatus(home).estimate).toContain("estimate");
  });

  it("reports configured hooks and manual routing without claiming activation", () => {
    const codexHome = path.join(home, "custom-codex");
    getAgentAdapter("codex").install(home, "hey-hi-hello", ["hey-hi-hello"], { codexHome });
    fs.mkdirSync(path.join(home, ".claude"));
    fs.mkdirSync(path.join(home, ".cursor"));

    expect(collectStatus(home, { codexHome }).agents).toMatchObject([
      { agent: "claude", routing: { automatic: "command-stdout", hook: "not_configured" } },
      {
        agent: "codex",
        routing: { automatic: "command-stdout", hook: "configured", requiresTrustStep: true },
      },
      {
        agent: "cursor",
        routing: { automatic: null, hook: "unsupported", manualFallback: "cli_directive" },
      },
    ]);
  });

  it("reports malformed hook settings without failing the status report", () => {
    fs.mkdirSync(path.join(home, ".claude"));
    fs.writeFileSync(path.join(home, ".claude/settings.json"), "{");

    expect(collectStatus(home).agents).toMatchObject([
      { agent: "claude", routing: { hook: "config_error" } },
    ]);
  });

  it("reports an incomplete OpenCode plugin as a configuration error", () => {
    const adapter = getAgentAdapter("opencode");
    adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]);
    fs.rmSync(path.join(adapter.hookPath(home), "package.json"));

    expect(collectStatus(home).agents).toMatchObject([
      { agent: "opencode", routing: { hook: "config_error" } },
    ]);
  });
});

describe("estimateSkillTokens", () => {
  it("uses (name + description) characters / 4", () => {
    const dir = writeSkill(
      home,
      ".claude/skills/alpha",
      "name: alpha\ndescription: abcdefghijklmnopqrstuvwxyz012345",
    );
    // "alpha" (5) + 32 characters = 37 -> ceil(37 / 4) = 10.
    expect(estimateSkillTokens(path.dirname(dir))).toBe(10);
  });

  it("reuses a matching index cache entry without reading SKILL.md", () => {
    const file = writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha");
    const stat = fs.lstatSync(file);
    const cache = new Map([
      [
        file,
        {
          file,
          sourcePath: path.dirname(file),
          rootPath: path.dirname(path.dirname(file)),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          ctimeMs: stat.ctimeMs,
          dev: stat.dev,
          ino: stat.ino,
          contentHash: `sha256:${"0".repeat(64)}`,
          id: "alpha",
          name: "alpha",
          description: "cached description value!",
          tags: [],
          estimatedTokens: 8,
          extraFrontmatter: {},
        },
      ],
    ]);
    const spy = vi.spyOn(fs, "readFileSync");
    try {
      expect(estimateSkillTokens(path.dirname(file), cache)).toBe(8);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("formatTokens", () => {
  it("groups thousands without depending on the locale", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1234)).toBe("1,234");
    expect(formatTokens(1234567)).toBe("1,234,567");
  });
});

describe("collectStatus config reporting", () => {
  it("reports the resolved config, vault, visibility, and privacy", () => {
    const configPath = path.join(home, "config.yaml");
    const config = {
      ...DEFAULT_CONFIG,
      vault: { enabled: false, path: "~/custom-vault" },
      visibility: { ...DEFAULT_CONFIG.visibility, level: "minimal" as const },
      privacy: { external_embedding_api: false, store_prompt_content: true },
    };

    const report = collectStatus(home, {
      config,
      configPath,
      configExists: true,
      vaultDir: path.join(home, "custom-vault"),
    });

    expect(report.config).toEqual({
      path: configPath,
      exists: true,
      vaultEnabled: false,
      vaultPath: path.join(home, "custom-vault"),
      visibility: config.visibility,
      privacy: config.privacy,
    });
  });

  it("defaults to the platform config path and resolved vault directory", () => {
    withoutConfigEnv(() => {
      const report = collectStatus(home);
      const configPath = resolveConfigPath(home);

      expect(report.config.path).toBe(configPath);
      expect(fs.existsSync(configPath)).toBe(false);
      expect(report.config.exists).toBe(false);
      expect(report.config.vaultPath).toBe(path.join(home, ".hey-hi-hello/vault"));
      expect(report.config.vaultEnabled).toBe(true);
    });
  });
});
