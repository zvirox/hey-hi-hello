import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppConfig, DEFAULT_CONFIG } from "../src/config.js";
import { scanSkills } from "../src/scanner.js";
import type { SkillRecord } from "../src/types.js";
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
  it("discovers every expected valid path across the configured roots with or without the index", () => {
    const fixtures = [
      [project, ".claude/skills/direct", "project-claude", "project"],
      [project, ".opencode/skills/direct", "project-opencode", "project"],
      [project, ".cursor/skills/direct", "project-cursor", "project"],
      [project, ".agents/skills/direct", "project-shared", "project"],
      [home, ".claude/skills/direct", "agent-claude", "agent"],
      [home, ".config/opencode/skills/direct", "agent-opencode", "agent"],
      [home, ".cursor/skills/direct", "agent-cursor", "agent"],
      [home, ".gemini/config/skills/direct", "agent-antigravity", "agent"],
      [project, "extra/one/two/three/four", "custom-relative", "global"],
      [home, "extra/direct", "custom-home", "global"],
      [root, "absolute/direct", "custom-absolute", "global"],
      [home, ".agents/skills/direct", "shared", "shared"],
      [home, "parked/direct", "vault", "vault"],
    ] as const;
    const expected: Pick<SkillRecord, "id" | "scope" | "skillFile">[] = fixtures.map(
      ([base, directory, id, scope]) => {
        const file = writeSkill(base, directory, `name: ${id}\ndescription: valid fixture`);
        return { id, scope, skillFile: fs.realpathSync(file) };
      },
    );

    const physical = path.join(home, ".agents/skills");
    fs.symlinkSync(path.join(physical, "direct"), path.join(physical, "aaa-alias"), "dir");
    const linkedTarget = writeSkill(physical, "a/b/c/d/e", "name: linked\ndescription: linked");
    fs.symlinkSync(path.dirname(linkedTarget), path.join(project, "extra", "linked"), "dir");
    expected.push({
      id: "linked",
      scope: "global",
      skillFile: fs.realpathSync(linkedTarget),
    });
    const extra = path.join(project, "extra");
    const deepTarget = writeSkill(extra, "aaa/b/c/d/e", "name: shallow\ndescription: alias");
    fs.symlinkSync(path.join(extra, "aaa/b/c/d"), path.join(extra, "zzz-alias"), "dir");
    fs.symlinkSync(extra, path.join(extra, "zzz-cycle"), "dir");
    const directFileAliasTarget = path.join(physical, "alias-target.md");
    fs.writeFileSync(directFileAliasTarget, "---\nname: file-alias\ndescription: valid\n---\n");
    fs.mkdirSync(path.join(extra, "linked-file"));
    fs.symlinkSync(directFileAliasTarget, path.join(extra, "linked-file/skill.MD"), "file");
    expected.push(
      { id: "file-alias", scope: "global", skillFile: fs.realpathSync(directFileAliasTarget) },
      { id: "shallow", scope: "global", skillFile: fs.realpathSync(deepTarget) },
    );
    writeSkill(project, "extra/node_modules/ignored", "name: ignored\ndescription: ignored");
    writeSkill(project, "extra/a/b/c/d/e", "name: too-deep\ndescription: beyond depth limit");

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      vault: { enabled: true, path: path.join(home, "parked") },
    };
    const options = {
      cwd: project,
      homeDir: home,
      customPaths: ["./extra", "~/extra", path.join(root, "absolute")],
      config,
    };
    expected.sort((left, right) => left.id.localeCompare(right.id));
    const before = expected.map(({ skillFile }) => fs.readFileSync(skillFile));
    for (const useCache of [false, true, true]) {
      const result = scanSkills({ ...options, useCache });
      expect(result.skills.map(({ id, scope, skillFile }) => ({ id, scope, skillFile }))).toEqual(
        expected,
      );
      expect(result.issues).toEqual([]);
    }
    expect(expected.map(({ skillFile }) => fs.readFileSync(skillFile))).toEqual(before);
  });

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

  it("keeps an independently stored skill collection outside project discovery", () => {
    const library = path.join(root, "skill-library");
    writeSkill(library, "skills/notes", "name: notes\ndescription: notes");
    // The fixed project root sits below the linked .agents directory.
    fs.symlinkSync(library, path.join(project, ".agents"), "dir");

    const options = { cwd: project, homeDir: home, useCache: false };
    const implicit = scanSkills(options);
    expect(implicit.skills).toEqual([]);
    expect(implicit.issues).toContainEqual({
      path: path.join(project, ".agents/skills"),
      reason: expect.stringContaining("Project root escapes"),
    });
    expect(
      scanSkills({ ...options, customPaths: [path.join(library, "skills")] }).skills,
    ).toMatchObject([{ id: "notes", scope: "global" }]);
  });

  it("discovers project skills through an alias of the working directory", () => {
    writeSkill(project, ".agents/skills/notes", "name: notes\ndescription: notes");
    const alias = path.join(root, "checkout");
    fs.symlinkSync(project, alias, "dir");

    const result = scanSkills({ cwd: alias, homeDir: home, useCache: false });
    expect(result.skills).toMatchObject([{ id: "notes", scope: "project" }]);
    expect(result.issues).toEqual([]);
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

  it("resolves trust from directory provenance", () => {
    writeSkill(home, ".agents/skills/trusted-a", "name: trusted-a\ndescription: trusted");
    writeSkill(home, ".agents/skills/blocked-a", "name: blocked-a\ndescription: blocked");
    const skillsRoot = path.join(home, ".agents/skills");

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: [skillsRoot],
        disabled_directories: [path.join(skillsRoot, "blocked-a")],
      },
    };

    const result = scanSkills({ cwd: project, homeDir: home, config });
    const byId = new Map(result.skills.map((skill) => [skill.id, skill]));

    expect(result.issues).toEqual([]);
    expect(byId.get("trusted-a")?.trust).toBe("trusted");
    expect(byId.get("blocked-a")?.trust).toBe("disabled");
  });

  it("expands ~ in configured trust directories", () => {
    writeSkill(home, ".agents/skills/tilde-a", "name: tilde-a\ndescription: tilde");

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: ["~/.agents/skills"],
      },
    };

    const result = scanSkills({ cwd: project, homeDir: home, config });

    expect(result.skills[0]?.trust).toBe("trusted");
  });

  it("defaults every skill to unknown without config", () => {
    writeSkill(home, ".agents/skills/plain-a", "name: plain-a\ndescription: plain");

    const result = scanSkills({ cwd: project, homeDir: home });

    expect(result.skills[0]?.trust).toBe("unknown");
  });

  it("uses trust only to break ties inside the same scope", () => {
    // Scope precedence is total and comes first (project > agent > global >
    // shared > vault); trust only decides between same-scope duplicates.
    writeSkill(home, ".agents/skills/alpha", "name: dup\ndescription: from alpha");
    writeSkill(home, ".agents/skills/beta", "name: dup\ndescription: from beta");
    fs.mkdirSync(path.join(project, ".claude/skills/gamma"), { recursive: true });
    fs.writeFileSync(
      path.join(project, ".claude/skills/gamma/SKILL.md"),
      "---\nname: dup\ndescription: from gamma\n---\n",
    );

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: [path.join(home, ".agents/skills/beta")],
      },
    };

    const result = scanSkills({ cwd: project, homeDir: home, config });

    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]?.scope).toBe("project");
    expect(result.skills[0]?.description).toBe("from gamma");
    expect(result.collisions).toHaveLength(2);
  });

  it("keeps the trusted copy when duplicates share a scope", () => {
    writeSkill(home, ".agents/skills/alpha", "name: dup\ndescription: from alpha");
    writeSkill(home, ".agents/skills/beta", "name: dup\ndescription: from beta");
    const gamma = fs.realpathSync(
      writeSkill(home, ".agents/skills/gamma", "name: dup\ndescription: from gamma"),
    );

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: [path.join(home, ".agents/skills/gamma")],
      },
    };

    const result = scanSkills({ cwd: project, homeDir: home, config });

    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]?.trust).toBe("trusted");
    expect(result.skills[0]?.description).toBe("from gamma");
    expect(result.collisions.map((collision) => collision.keptPath)).toEqual([gamma, gamma]);
  });

  it("takes project and trust provenance from discovery and user config", () => {
    const skill = writeSkill(
      project,
      ".agents/skills/notes",
      [
        "name: Notes",
        "description: Brief notes",
        "id: custom-name",
        "scope: shared",
        "trust: trusted",
        "sourcePath: /notes",
        "allowed-tools: [Read]",
      ].join("\n"),
      "This is the body of the notes skill",
    );
    const options = { cwd: project, homeDir: home };

    for (const useCache of [false, true, true]) {
      expect(scanSkills({ ...options, useCache }).skills).toEqual([
        expect.objectContaining({
          id: "notes",
          scope: "project",
          trust: "unknown",
          sourcePath: path.dirname(fs.realpathSync(skill)),
          skillFile: fs.realpathSync(skill),
          extraFrontmatter: {
            id: "custom-name",
            scope: "shared",
            trust: "trusted",
            sourcePath: "/notes",
            "allowed-tools": ["Read"],
          },
        }),
      ]);
    }
  });
});

describe("vault config in discovery", () => {
  it("discovers a vault at the configured path", () => {
    const vaultPath = path.join(home, "parked-skills");
    fs.mkdirSync(path.join(vaultPath, "alpha"), { recursive: true });
    fs.writeFileSync(
      path.join(vaultPath, "alpha/SKILL.md"),
      "---\nname: alpha\ndescription: alpha skill\n---\n",
    );

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      vault: { enabled: true, path: vaultPath },
    };
    const result = scanSkills({ cwd: project, homeDir: home, config, useCache: false });

    // Discovery canonicalizes roots, and macOS temp dirs sit behind a symlink.
    const realVaultPath = fs.realpathSync(vaultPath);
    expect(result.skills.find((skill) => skill.id === "alpha")).toMatchObject({
      scope: "vault",
      skillFile: path.join(realVaultPath, "alpha/SKILL.md"),
    });
  });

  it("skips the vault entirely when vault.enabled is false", () => {
    writeSkill(home, ".agents/skills/native", "name: native\ndescription: native skill");
    const vaultPath = path.join(home, "parked-skills");
    fs.mkdirSync(path.join(vaultPath, "parked"), { recursive: true });
    fs.writeFileSync(
      path.join(vaultPath, "parked/SKILL.md"),
      "---\nname: parked\ndescription: parked skill\n---\n",
    );

    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      vault: { enabled: false, path: vaultPath },
    };
    const result = scanSkills({ cwd: project, homeDir: home, config, useCache: false });

    expect(result.skills.map((skill) => skill.id)).toEqual(["native"]);
  });

  it("does not treat the configured vault as a custom global path", () => {
    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      vault: { enabled: false, path: path.join(home, "parked-skills") },
    };
    const result = scanSkills({ cwd: project, homeDir: home, config, useCache: false });

    expect(result.issues.some((issue) => issue.path.includes("parked-skills"))).toBe(false);
  });
});
