import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discoverNativeSkills,
  hashPath,
  loadManifest,
  movePath,
  resolveManifestPath,
  resolveVaultDir,
  vaultMove,
  vaultRestore,
} from "../src/vault.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-vault-");
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup(home);
});

function exists(candidate: string): boolean {
  try {
    fs.lstatSync(candidate);
    return true;
  } catch {
    return false;
  }
}

function readSkill(skillDir: string): string {
  return fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
}

function setup(): void {
  writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: alpha skill");
  writeSkill(home, ".agents/skills/beta", "name: beta\ndescription: beta skill");
  writeSkill(home, ".claude/skills/hey-hi-hello", "name: hey-hi-hello\ndescription: entry");
}

describe("hashPath", () => {
  it("is stable for identical trees and changes when content changes", () => {
    const dir = path.join(home, "h");
    writeSkill(home, "h", "name: h\ndescription: one");
    const first = hashPath(dir);
    expect(hashPath(dir)).toBe(first);

    fs.writeFileSync(path.join(dir, "extra.txt"), "more");
    expect(hashPath(dir)).not.toBe(first);
  });

  it("hashes a symlink by its target text and never follows it", () => {
    const target = path.join(home, "target");
    writeSkill(home, "target", "name: t\ndescription: t");
    const link = path.join(home, "link");
    fs.symlinkSync(target, link);

    const linkHash = hashPath(link);
    expect(linkHash).toBe(hashPath(link));
    fs.writeFileSync(path.join(target, "SKILL.md"), "changed");
    // The target changed, but the link is the same link.
    expect(hashPath(link)).toBe(linkHash);
  });
});

describe("discoverNativeSkills", () => {
  it("finds real and symlinked skill folders and skips non-skills", () => {
    setup();
    fs.mkdirSync(path.join(home, ".claude/skills/not-a-skill"), { recursive: true });
    fs.symlinkSync(
      path.join(home, ".agents/skills/beta"),
      path.join(home, ".claude/skills/beta-link"),
    );

    const found = discoverNativeSkills(home);
    const byId = new Map(found.map((skill) => [skill.skillId, skill]));

    expect(byId.get("alpha")?.kind).toBe("directory");
    expect(byId.get("beta")?.agent).toBe("codex");
    expect(byId.get("beta-link")?.kind).toBe("symlink");
    expect(byId.get("beta-link")?.linkTarget).toBe(path.join(home, ".agents/skills/beta"));
    expect(byId.has("not-a-skill")).toBe(false);
  });
});

describe("vaultMove", () => {
  it("is a dry run by default: plans, prints, and changes nothing", () => {
    setup();
    const result = vaultMove({ homeDir: home, all: true });

    expect(result.mode).toBe("dry-run");
    expect(result.action).toBe("move");
    expect(result.items.filter((item) => item.status === "planned")).toHaveLength(2);
    expect(exists(resolveVaultDir(home))).toBe(false);
    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(true);
  });

  it("moves every skill except the entry skill, writes the manifest, and restores losslessly", () => {
    setup();
    const alphaContent = readSkill(path.join(home, ".claude/skills/alpha"));

    const moved = vaultMove({ homeDir: home, all: true, yes: true });
    expect(moved.ok).toBe(true);
    expect(moved.changed).toBe(2);

    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(false);
    expect(exists(path.join(home, ".agents/skills/beta"))).toBe(false);
    expect(exists(path.join(home, ".claude/skills/hey-hi-hello"))).toBe(true);
    expect(exists(path.join(resolveVaultDir(home), "claude", "alpha"))).toBe(true);

    const manifest = loadManifest(resolveManifestPath(home));
    expect(manifest.entries).toHaveLength(2);
    expect(manifest.entries[0]).toMatchObject({
      skillId: "alpha",
      agent: "claude",
      originalPath: path.join(home, ".claude/skills/alpha"),
      kind: "directory",
    });
    expect(manifest.entries[0]?.contentHash).toMatch(/^sha256:/);

    const restored = vaultRestore({ homeDir: home, all: true, yes: true });
    expect(restored.ok).toBe(true);
    expect(restored.changed).toBe(2);
    expect(readSkill(path.join(home, ".claude/skills/alpha"))).toBe(alphaContent);
    expect(exists(path.join(home, ".agents/skills/beta"))).toBe(true);
    expect(loadManifest(resolveManifestPath(home)).entries).toEqual([]);
  });

  it("respects --keep and refuses a second move into an existing destination", () => {
    setup();
    const kept = vaultMove({ homeDir: home, all: true, keep: ["beta"], yes: true });
    expect(kept.items.find((item) => item.skillId === "beta")?.status).toBe("skipped");
    expect(exists(path.join(home, ".agents/skills/beta"))).toBe(true);

    // alpha is now in the vault; a copy reappears in the agent folder.
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: new copy");
    const second = vaultMove({ homeDir: home, skillIds: ["alpha"], yes: true });
    expect(second.items[0]?.status).toBe("skipped");
    expect(second.items[0]?.reason).toBe("destination exists");
  });

  it("never moves the entry skill", () => {
    setup();
    expect(() => vaultMove({ homeDir: home, skillIds: ["hey-hi-hello"] })).toThrow(/never moved/);
    const result = vaultMove({ homeDir: home, all: true, yes: true });
    expect(result.items.some((item) => item.skillId === "hey-hi-hello")).toBe(false);
  });

  it("moves a symlinked skill as a link and restores the link", () => {
    writeSkill(home, ".agents/skills/shared", "name: shared\ndescription: shared skill");
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    const link = path.join(home, ".claude/skills/shared-link");
    fs.symlinkSync(path.join(home, ".agents/skills/shared"), link);

    const moved = vaultMove({ homeDir: home, all: true, yes: true });
    expect(moved.changed).toBe(2);

    const entry = loadManifest(resolveManifestPath(home)).entries.find(
      (item) => item.kind === "symlink",
    );
    expect(entry?.linkTarget).toBe(path.join(home, ".agents/skills/shared"));

    vaultRestore({ homeDir: home, all: true, yes: true });
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(link)).toBe(path.join(home, ".agents/skills/shared"));
  });

  it("falls back to copy + verify + delete when rename crosses devices", () => {
    setup();
    const original = readSkill(path.join(home, ".claude/skills/alpha"));
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementationOnce((source, destination) => {
      const error = Object.assign(new Error("EXDEV: cross-device link"), { code: "EXDEV" });
      void source;
      void destination;
      throw error;
    });

    const result = vaultMove({ homeDir: home, all: true, yes: true });

    expect(result.items.find((item) => item.skillId === "alpha")?.status).toBe("moved");
    expect(readSkill(path.join(resolveVaultDir(home), "claude", "alpha"))).toBe(original);
    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(false);
    // The manifest is still written (its own rename is the real one).
    expect(loadManifest(resolveManifestPath(home)).entries).toHaveLength(2);
    expect(rename).toBeDefined();
  });
});

describe("vaultRestore", () => {
  it("refuses to restore content that changed in the vault", () => {
    setup();
    vaultMove({ homeDir: home, all: true, yes: true });
    const vaulted = path.join(resolveVaultDir(home), "claude", "alpha", "SKILL.md");
    fs.appendFileSync(vaulted, "\ntampered");

    const result = vaultRestore({ homeDir: home, all: true, yes: true });
    const item = result.items.find((entry) => entry.skillId === "alpha");
    expect(item?.status).toBe("skipped");
    expect(item?.reason).toContain("content changed");
    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(false);
    // beta restored successfully and left the manifest; alpha is still recorded.
    expect(loadManifest(resolveManifestPath(home)).entries).toHaveLength(1);
  });

  it("refuses to overwrite a path that exists again", () => {
    setup();
    vaultMove({ homeDir: home, all: true, yes: true });
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: recreated");

    const result = vaultRestore({ homeDir: home, skillIds: ["alpha"], yes: true });
    expect(result.items[0]?.status).toBe("skipped");
    expect(result.items[0]?.reason).toBe("original path already exists");
  });

  it("is a dry run by default", () => {
    setup();
    vaultMove({ homeDir: home, all: true, yes: true });
    const result = vaultRestore({ homeDir: home, all: true });
    expect(result.mode).toBe("dry-run");
    expect(result.items.every((item) => item.status === "planned")).toBe(true);
    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(false);
  });
});

describe("movePath", () => {
  it("does not remove the source when a cross-device copy fails verification", () => {
    const source = path.join(home, "src");
    writeSkill(home, "src", "name: src\ndescription: src");
    const destination = path.join(home, "dst");
    vi.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
    });

    expect(() => movePath(source, destination, "sha256:wrong")).toThrow(/did not match/);
    expect(exists(source)).toBe(true);
    expect(exists(destination)).toBe(false);
  });
});
