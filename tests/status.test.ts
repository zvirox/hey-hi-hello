import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { collectStatus, estimateSkillTokens, formatTokens } from "../src/status.js";
import { vaultMove } from "../src/vault.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-status-");
});

afterEach(() => {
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

  it("labels the estimate and never claims it is a measurement", () => {
    expect(collectStatus(home).estimate).toContain("estimate");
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
});

describe("formatTokens", () => {
  it("groups thousands without depending on the locale", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1234)).toBe("1,234");
    expect(formatTokens(1234567)).toBe("1,234,567");
  });
});
