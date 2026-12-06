import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scanSkills } from "../src/scanner.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let root: string;
let home: string;
let project: string;

beforeEach(() => {
  root = makeTempDir();
  home = path.join(root, "home");
  project = path.join(root, "project");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
});

afterEach(() => {
  cleanup(root);
});

describe("scanSkills discovery", () => {
  it("accepts a symlink into another configured root", () => {
    writeSkill(home, ".agents/skills/shared-a", "name: shared-a\ndescription: shared skill");
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    fs.symlinkSync(
      path.join(home, ".agents/skills/shared-a"),
      path.join(home, ".claude/skills/linked"),
      "dir",
    );

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.issues).toEqual([]);
    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]?.id).toBe("shared-a");
    expect(result.skills[0]?.scope).toBe("shared");
  });

  it("rejects a symlink that leaves every configured root", () => {
    const outside = path.join(root, "outside");
    writeSkill(outside, "evil", "name: evil\ndescription: outside");
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    fs.symlinkSync(path.join(outside, "evil"), path.join(home, ".claude/skills/evil"), "dir");

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills).toHaveLength(0);
    expect(result.issues.some((issue) => issue.reason.includes("escapes configured roots"))).toBe(
      true,
    );
  });

  it("prefers the canonical shared root over a symlink alias", () => {
    writeSkill(home, ".agents/skills/shared-b", "name: shared-b\ndescription: shared");
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.symlinkSync(path.join(home, ".agents/skills"), path.join(home, ".claude/skills"), "dir");

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]?.scope).toBe("shared");
    expect(result.collisions).toEqual([]);
  });

  it("accepts scalar tags", () => {
    writeSkill(
      home,
      ".agents/skills/scalar",
      "name: scalar\ndescription: scalar tags\ntags: computer-use, desktop-automation",
    );

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills[0]?.tags).toEqual(["computer-use", "desktop-automation"]);
    expect(result.issues).toEqual([]);
  });

  it("accepts a BOM-prefixed skill", () => {
    writeSkill(home, ".agents/skills/bom", "name: bom\ndescription: bom", "body", true);

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills.map((skill) => skill.id)).toEqual(["bom"]);
    expect(result.issues).toEqual([]);
  });

  it("resolves a relative custom path against --cwd", () => {
    writeSkill(project, "custom-skills/custom-a", "name: custom-a\ndescription: custom");

    const result = scanSkills({
      cwd: project,
      homeDir: home,
      customPaths: ["./custom-skills"],
    });

    expect(result.skills.map((skill) => skill.id)).toEqual(["custom-a"]);
    expect(result.skills[0]?.scope).toBe("global");
  });

  it("does not label shared skills as project skills when cwd is HOME", () => {
    writeSkill(home, ".agents/skills/shared-c", "name: shared-c\ndescription: shared");

    const result = scanSkills({ cwd: home, homeDir: home });

    expect(result.skills[0]?.scope).toBe("shared");
  });

  it("survives a recursive YAML alias and keeps JSON serializable", () => {
    writeSkill(
      home,
      ".agents/skills/circular",
      "name: circular\ndescription: circular alias\nloop: &a\n  self: *a",
    );

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills).toHaveLength(1);
    expect(() => JSON.stringify(result)).not.toThrow();
    expect(JSON.stringify(result)).toContain("[circular]");
  });

  it("rejects hard-linked skill files", () => {
    const first = writeSkill(home, ".agents/skills/first", "name: first\ndescription: first");
    const secondDir = path.join(home, ".agents/skills/second");
    fs.mkdirSync(secondDir, { recursive: true });
    fs.linkSync(first, path.join(secondDir, "SKILL.md"));

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills).toHaveLength(0);
    expect(result.issues.some((issue) => issue.reason.includes("Hard-linked"))).toBe(true);
  });

  it("rejects oversized skill files before reading them", () => {
    const directory = path.join(home, ".agents/skills/huge");
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, "SKILL.md"),
      `---\nname: huge\ndescription: huge\n---\n${"x".repeat(300 * 1024)}`,
    );

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills).toHaveLength(0);
    expect(result.issues.some((issue) => issue.reason.includes("exceeds"))).toBe(true);
  });
});
