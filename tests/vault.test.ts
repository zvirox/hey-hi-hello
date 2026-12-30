import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentSkillRoots } from "../src/init.js";
import { scanSkills } from "../src/scanner.js";
import { collectStatus } from "../src/status.js";
import { withVaultLock } from "../src/vault-transaction.js";
import {
  VAULT_MANIFEST_VERSION,
  discoverNativeSkills,
  hashPath,
  loadManifest,
  migrateManifest,
  movePath,
  resolveManifestPath,
  resolveVaultDir,
  vaultMove,
  vaultRecover,
  vaultRestore,
  vaultVerify,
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
    expect(result.warnings.join(" ")).toContain("not visible to the agent");
    expect(result.warnings.join(" ")).toContain("--keep");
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

  it("protects a pinned link's native target even across agent filters", () => {
    setup();
    const link = path.join(home, ".claude/skills/alias");
    fs.symlinkSync(path.join(home, ".agents/skills/beta"), link, "junction");
    const result = vaultMove({
      homeDir: home,
      all: true,
      yes: true,
      agents: ["codex"],
      pinned: ["alias"],
    });
    expect(result.changed).toBe(0);
    expect(readSkill(link)).toContain("beta skill");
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
    vi.spyOn(fs, "cpSync");
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((source, destination) => {
      if (source !== path.join(home, ".claude/skills/alpha")) return rename(source, destination);
      throw Object.assign(new Error("EXDEV: cross-device link"), { code: "EXDEV" });
    });

    const result = vaultMove({ homeDir: home, all: true, yes: true });

    expect(result.items.find((item) => item.skillId === "alpha")?.status).toBe("moved");
    expect(readSkill(path.join(resolveVaultDir(home), "claude", "alpha"))).toBe(original);
    expect(exists(path.join(home, ".claude/skills/alpha"))).toBe(false);
    // The manifest is still written (its own rename is the real one).
    expect(loadManifest(resolveManifestPath(home)).entries).toHaveLength(2);
    expect(fs.cpSync).toHaveBeenCalled();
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

describe("antigravity symlink farm", () => {
  function setupFarm(): void {
    writeSkill(home, ".agents/skills/alpha", "name: alpha\ndescription: alpha skill");
    writeSkill(home, ".agents/skills/beta", "name: beta\ndescription: beta skill");
    writeSkill(
      home,
      ".gemini/config/skills/hey-hi-hello",
      "name: hey-hi-hello\ndescription: entry",
    );
    fs.mkdirSync(path.join(home, ".gemini/config/skills"), { recursive: true });
    for (const id of ["alpha", "beta"]) {
      fs.symlinkSync(
        path.join(home, ".agents/skills", id),
        path.join(home, ".gemini/config/skills", id),
        "junction",
      );
    }
  }

  it("vaults antigravity links and shared targets together; restore recreates resolving links", () => {
    setupFarm();

    vaultMove({ homeDir: home, all: true, yes: true });

    expect(fs.readdirSync(path.join(home, ".gemini/config/skills"))).toEqual(["hey-hi-hello"]);
    expect(exists(path.join(home, ".agents/skills/alpha"))).toBe(false);

    vaultRestore({ homeDir: home, all: true, yes: true });

    expect(fs.lstatSync(path.join(home, ".gemini/config/skills/alpha")).isSymbolicLink()).toBe(
      true,
    );
    expect(
      fs.readFileSync(path.join(home, ".gemini/config/skills/alpha/SKILL.md"), "utf8"),
    ).toBeDefined();
  });

  it("keeps a symlinked entry skill in place during move and restore", () => {
    // Antigravity's entry can be a symlink into the shared store rather
    // than a real directory; it must survive vaulting both agents.
    const sharedEntry = path.join(home, ".agents/skills/hey-hi-hello");
    fs.mkdirSync(sharedEntry, { recursive: true });
    fs.writeFileSync(
      path.join(sharedEntry, "SKILL.md"),
      "---\nname: hey-hi-hello\ndescription: entry\n---\nbody\n",
    );
    fs.mkdirSync(path.join(home, ".gemini/config/skills"), { recursive: true });
    fs.symlinkSync(sharedEntry, path.join(home, ".gemini/config/skills/hey-hi-hello"), "junction");

    vaultMove({ homeDir: home, all: true, yes: true, agents: ["antigravity"] });

    expect(
      fs.lstatSync(path.join(home, ".gemini/config/skills/hey-hi-hello")).isSymbolicLink(),
    ).toBe(true);
    expect(fs.readdirSync(path.join(home, ".gemini/config/skills"))).toEqual(["hey-hi-hello"]);
  });

  it("vaults dangling antigravity links after the shared targets are already vaulted", () => {
    setupFarm();
    vaultMove({ homeDir: home, all: true, yes: true, agents: ["codex"] });
    expect(fs.existsSync(path.join(home, ".gemini/config/skills/alpha/SKILL.md"))).toBe(false);

    const moved = vaultMove({ homeDir: home, all: true, yes: true, agents: ["antigravity"] });
    expect(
      moved.items.some(
        (item) =>
          item.agent === "antigravity" && item.skillId === "alpha" && item.status === "moved",
      ),
    ).toBe(true);
    expect(fs.readdirSync(path.join(home, ".gemini/config/skills"))).toEqual(["hey-hi-hello"]);

    const partial = vaultRestore({ homeDir: home, all: true, yes: true, agents: ["antigravity"] });
    expect(partial).toMatchObject({ ok: false, changed: 0 });
    expect(partial.items[0]?.reason).toContain("vault restore --all");
    expect(exists(path.join(home, ".gemini/config/skills/alpha"))).toBe(false);
    expect(vaultVerify({ homeDir: home }).checked).toBe(4);
    expect(vaultRestore({ homeDir: home, all: true, yes: true }).changed).toBe(4);
    expect(
      fs.readFileSync(path.join(home, ".gemini/config/skills/alpha/SKILL.md"), "utf8"),
    ).toContain("name: alpha");
  });
});

describe("manifest migration", () => {
  const manifestPath = (): string => resolveManifestPath(home, resolveVaultDir(home));

  function downgradeManifestToV0(): string {
    const parsed = JSON.parse(fs.readFileSync(manifestPath(), "utf8")) as {
      version: number;
      entries: unknown[];
    };
    const v0 = `${JSON.stringify({ ...parsed, version: 0 }, null, 2)}\n`;
    fs.writeFileSync(manifestPath(), v0);
    return v0;
  }

  function manifestBackups(): string[] {
    try {
      return fs
        .readdirSync(path.dirname(manifestPath()))
        .filter((file) => file.startsWith("manifest.json.bak-"))
        .sort();
    } catch {
      return [];
    }
  }

  it("migrates a v0 manifest on applied restore and restores byte-identically", () => {
    setup();
    const originalAlpha = readSkill(path.join(home, ".claude/skills/alpha"));
    vaultMove({ homeDir: home, all: true, yes: true });
    downgradeManifestToV0();

    const result = vaultRestore({ homeDir: home, all: true, yes: true });

    expect(result.mode).toBe("applied");
    expect(readSkill(path.join(home, ".claude/skills/alpha"))).toBe(originalAlpha);
    const migrated = JSON.parse(fs.readFileSync(manifestPath(), "utf8")) as { version: number };
    expect(migrated.version).toBe(VAULT_MANIFEST_VERSION);
  });

  it.skipIf(process.platform === "win32")(
    "backs up the v0 manifest (0600) before migrating",
    () => {
      setup();
      vaultMove({ homeDir: home, all: true, yes: true });
      const v0 = downgradeManifestToV0();

      vaultRestore({ homeDir: home, all: true, yes: true });

      expect(manifestBackups()).toHaveLength(1);
      const backup = path.join(path.dirname(manifestPath()), manifestBackups()[0] ?? "");
      expect(fs.readFileSync(backup, "utf8")).toBe(v0);
      expect(fs.statSync(backup).mode & 0o777).toBe(0o600);
    },
  );

  it("loads and dry-runs a v0 manifest in memory only, writing nothing", () => {
    setup();
    vaultMove({ homeDir: home, all: true, yes: true });
    const v0 = downgradeManifestToV0();

    const loaded = loadManifest(manifestPath());
    expect(loaded.version).toBe(VAULT_MANIFEST_VERSION);
    expect(loaded.entries.length).toBeGreaterThan(0);

    const dry = vaultRestore({ homeDir: home, all: true });
    expect(dry.mode).toBe("dry-run");
    expect(fs.readFileSync(manifestPath(), "utf8")).toBe(v0);
    expect(manifestBackups()).toHaveLength(0);
  });

  it("refuses a newer manifest with an update hint", () => {
    setup();
    vaultMove({ homeDir: home, all: true, yes: true });
    const parsed = JSON.parse(fs.readFileSync(manifestPath(), "utf8")) as object;
    fs.writeFileSync(manifestPath(), JSON.stringify({ ...parsed, version: 99 }));

    expect(() => loadManifest(manifestPath())).toThrow(/newer hey-hi-hello/);
    expect(() => vaultRestore({ homeDir: home, all: true, yes: true })).toThrow(
      /hey-hi-hello update/,
    );
  });

  it("migrateManifest treats a missing version as v0 and validates entries", () => {
    expect(migrateManifest({ entries: [] }, "/tmp/manifest.json")).toEqual({
      version: VAULT_MANIFEST_VERSION,
      entries: [],
    });
    expect(() =>
      migrateManifest({ version: 1, entries: [{ skillId: 1 }] }, "/tmp/manifest.json"),
    ).toThrow(/malformed entry/);
    expect(() => migrateManifest([], "/tmp/manifest.json")).toThrow(/JSON object/);
  });
});

describe("vault transactions", () => {
  const options = () => ({ homeDir: home, all: true, yes: true });
  const native = () => path.join(home, ".claude/skills/alpha");
  const vaulted = () => path.join(resolveVaultDir(home), "claude/alpha");
  function interruptManifest() {
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (to === resolveManifestPath(home))
        throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
      return rename(from, to);
    });
  }
  it.each(["move", "restore"])(
    "reconciles a %s interrupted before publishing the manifest",
    (action) => {
      setup();
      if (action === "restore") vaultMove(options());
      interruptManifest();
      const result = action === "move" ? vaultMove(options()) : vaultRestore(options());
      vi.restoreAllMocks();
      expect(result.ok).toBe(false);
      expect(result.items[0]?.status).toBe("failed");
      expect(result.items[1]?.status).toBe("skipped");
      expect(result.items[0]?.operationId).toBeTruthy();
      expect(vaultVerify({ homeDir: home })).toMatchObject({
        ok: false,
        operationId: result.items[0]?.operationId,
      });
      expect(() => vaultMove(options())).toThrow(/recover/);
      expect(vaultRecover({ homeDir: home })).toMatchObject({
        decision: "commit",
        mode: "dry-run",
      });
      expect(vaultRecover(options())).toMatchObject({ ok: true, decision: "commit" });
      expect(vaultRecover(options()).decision).toBe("none");
      expect(vaultVerify({ homeDir: home }).ok).toBe(true);
      vaultRestore(options());
      expect(readSkill(native())).toContain("alpha skill");
    },
  );
  it("leaves both copies intact if a path reappears before recovery", () => {
    setup();
    interruptManifest();
    vaultMove(options());
    vi.restoreAllMocks();
    writeSkill(home, ".claude/skills/alpha", "name: alpha\ndescription: replacement");
    expect(vaultRecover(options())).toMatchObject({ ok: false, decision: "conflict" });
    expect(readSkill(native())).toContain("replacement");
    expect(readSkill(vaulted())).toContain("alpha skill");
  });
  it("cancels a denied transfer only while the original still matches", () => {
    setup();
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (from === native()) throw Object.assign(new Error("denied"), { code: "EACCES" });
      return rename(from, to);
    });
    expect(vaultMove(options()).ok).toBe(false);
    expect(vaultRecover({ homeDir: home }).decision).toBe("cancel");
    fs.appendFileSync(path.join(native(), "SKILL.md"), "edited");
    expect(vaultRecover(options()).decision).toBe("conflict");
    expect(readSkill(native())).toContain("edited");
  });
  it("refuses a second writer while the first owns the vault", () => {
    setup();
    const rename = fs.renameSync;
    let attempted = false;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (from === native()) {
        attempted = true;
        const writer = spawnSync(
          process.execPath,
          [
            "--import",
            "tsx",
            "--input-type=module",
            "-e",
            `
          import {vaultMove} from "./src/vault.ts";
          try{vaultMove({homeDir:process.argv[1],all:true,yes:true});}
          catch(error){if(/locked by an active operation/.test(error.message))process.exit(73);throw error;}
        `,
            home,
          ],
          { encoding: "utf8", timeout: 10000 },
        );
        expect(writer.status, writer.stderr).toBe(73);
        expect(() => vaultRestore(options())).toThrow(/lock/i);
        expect(() => vaultRecover(options())).toThrow(/lock/i);
      }
      return rename(from, to);
    });
    const first = vaultMove(options());
    expect(first.changed, first.items[0]?.reason).toBe(2);
    expect(attempted).toBe(true);
  });
  it("rejects redirected parents and manifest paths outside agent roots", () => {
    setup();
    vaultMove(options());
    fs.renameSync(path.join(home, ".claude/skills"), path.join(home, "other"));
    fs.symlinkSync(path.join(home, "other"), path.join(home, ".claude/skills"), "junction");
    expect(() => vaultRestore(options())).toThrow(/unsafe|link/i);
    const manifest = loadManifest(resolveManifestPath(home));
    const first = manifest.entries[0];
    if (!first) throw new Error("Expected a manifest entry");
    first.originalPath = path.join(home, "other", "alpha");
    fs.writeFileSync(resolveManifestPath(home), JSON.stringify(manifest));
    expect(() => vaultRestore(options())).toThrow(/path/i);
    expect(exists(path.join(home, "other", "alpha"))).toBe(false);
  });
});

describe("vault lifecycle drills", () => {
  it("recovers after the writer exits between rename and manifest update", () => {
    setup();
    const child = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        `
      import fs from 'node:fs';
      import {vaultMove} from './src/vault.ts';
      const rename=fs.renameSync;
      fs.renameSync=(from,to)=>{
        rename(from,to);
        if(from===process.argv[2])process.exit(71);
      };
      vaultMove({homeDir:process.argv[1],all:true,yes:true});
    `,
        home,
        path.join(home, ".claude/skills/alpha"),
      ],
      { encoding: "utf8", timeout: 15000 },
    );
    expect(child.status, child.stderr).toBe(71);
    expect(vaultVerify({ homeDir: home })).toMatchObject({ ok: false, lock: "stale" });
    expect(() => vaultMove({ homeDir: home, all: true, yes: true })).toThrow(/stale/i);
    expect(vaultRecover({ homeDir: home })).toMatchObject({ lock: "stale", decision: "commit" });
    expect(vaultRecover({ homeDir: home, yes: true })).toMatchObject({
      ok: true,
      decision: "commit",
    });
    expect(vaultVerify({ homeDir: home })).toMatchObject({ ok: true, checked: 1, lock: "free" });
    expect(vaultRestore({ homeDir: home, all: true, yes: true }).changed).toBe(1);
  });

  it("reports partial staged copies after ENOSPC and keeps the native tree", () => {
    setup();
    const source = path.join(home, ".claude/skills/alpha");
    const before = hashPath(source);
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (from === source) throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
      return rename(from, to);
    });
    vi.spyOn(fs, "cpSync").mockImplementationOnce((_, stage) => {
      fs.mkdirSync(stage);
      throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
    });
    expect(vaultMove({ homeDir: home, all: true, yes: true }).ok).toBe(false);
    expect(hashPath(source)).toBe(before);
    expect(exists(path.join(resolveVaultDir(home), "claude/alpha"))).toBe(false);
    expect(vaultRecover({ homeDir: home, yes: true })).toMatchObject({
      decision: "conflict",
      reason: expect.stringContaining(".hhh-stage-"),
    });
  });

  it("refuses to follow a substituted source during cross-device copying", () => {
    setup();
    const source = path.join(home, ".claude/skills/alpha");
    const original = path.join(home, "original");
    const target = path.join(home, ".agents/skills/beta");
    const before = hashPath(target);
    const copy = fs.cpSync;
    vi.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
    });
    vi.spyOn(fs, "cpSync").mockImplementationOnce((from, to, opts) => {
      copy(from, to, opts);
      fs.renameSync(source, original);
      fs.symlinkSync(target, source, "junction");
    });
    expect(() => movePath(source, path.join(home, "dst"), hashPath(source))).toThrow(/identity/);
    expect(hashPath(target)).toBe(before);
    expect(readSkill(original)).toContain("alpha skill");
    expect(exists(path.join(home, "dst"))).toBe(false);
  });

  it("round trips 445 skill trees across five native roots with duplicate names", () => {
    const before = new Map<string, string>();
    for (const root of agentSkillRoots(home)) {
      for (let i = 0; i < 89; i++) {
        const dir = path.join(root.skillsDir, `skill-${i}`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
          path.join(dir, "SKILL.md"),
          `---\nname: skill-${i}\ndescription: ${root.agent}\n---\n`,
        );
        fs.writeFileSync(path.join(dir, "data.bin"), Buffer.from([0, 255, i]));
        before.set(dir, hashPath(dir));
      }
    }
    const options = { homeDir: home, all: true, yes: true };
    const result = vaultMove(options);
    expect(result.changed).toBe(445);
    expect(new Set(result.items.map((item) => item.operationId)).size).toBe(445);
    expect(discoverNativeSkills(home)).toHaveLength(0);
    expect(vaultVerify(options)).toMatchObject({ ok: true, checked: 445 });
    expect(vaultRestore(options).changed).toBe(445);
    expect(discoverNativeSkills(home)).toHaveLength(445);
    for (const [dir, hash] of before) expect(hashPath(dir)).toBe(hash);
    expect(vaultVerify(options)).toMatchObject({ ok: true, checked: 0 });
  }, 90000);
});

describe("vault recovery boundaries", () => {
  it("declines to invent missing manifest history after an interruption", () => {
    setup();
    const opts = { homeDir: home, yes: true };
    expect(vaultMove({ ...opts, skillIds: ["alpha"] }).changed).toBe(1);
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (to === resolveManifestPath(home)) throw new Error("interrupted");
      return rename(from, to);
    });
    expect(vaultMove({ ...opts, skillIds: ["beta"] }).ok).toBe(false);
    vi.restoreAllMocks();
    fs.unlinkSync(resolveManifestPath(home));
    expect(vaultRecover(opts)).toMatchObject({ ok: false, decision: "conflict" });
    expect(vaultVerify(opts).operationId).toBeTruthy();
  });
  it("recovers a completed commit even when journal retirement failed", () => {
    setup();
    const opts = { homeDir: home, all: true, yes: true };
    const unlink = fs.unlinkSync;
    vi.spyOn(fs, "unlinkSync").mockImplementation((file) => {
      if (String(file).endsWith(".transaction.json")) throw new Error("interrupted");
      return unlink(file);
    });
    expect(vaultMove(opts).ok).toBe(false);
    vi.restoreAllMocks();
    expect(vaultRecover(opts)).toMatchObject({ ok: true, decision: "commit" });
    expect(loadManifest(resolveManifestPath(home)).entries).toHaveLength(1);
    expect(vaultRestore(opts).changed).toBe(1);
  });
  it("recovers an empty lock left after release without touching skill files", () => {
    const lock = path.join(resolveVaultDir(home), ".vault-lock");
    fs.mkdirSync(lock, { recursive: true });
    expect(vaultRecover({ homeDir: home })).toMatchObject({ lock: "stale", decision: "none" });
    expect(vaultRecover({ homeDir: home, yes: true }).ok).toBe(true);
    expect(exists(lock)).toBe(false);
  });
  it("reports lock contention when another process clears the stale lock first", () => {
    const lock = path.join(resolveVaultDir(home), ".vault-lock");
    fs.mkdirSync(lock, { recursive: true });
    const rmdir = fs.rmdirSync;
    vi.spyOn(fs, "rmdirSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    });
    expect(() => withVaultLock(resolveVaultDir(home), true, () => true)).toThrow(/contention/i);
    vi.restoreAllMocks();
    rmdir(lock);
  });

  it("uses dir symlink type for relative links on win32 instead of junction", () => {
    setup();
    const link = path.join(home, ".claude/skills/rel-link");
    fs.symlinkSync("../../.agents/skills/beta", link);
    const original = Object.getOwnPropertyDescriptor(process, "platform");
    const calls: Array<string | undefined> = [];
    const symlink = fs.symlinkSync;
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    vi.spyOn(fs, "symlinkSync").mockImplementationOnce((target, dest, type) => {
      calls.push(typeof type === "string" ? type : undefined);
      return symlink(target, dest, "dir");
    });
    try {
      movePath(link, path.join(home, "dst-link"), hashPath(link), undefined, home);
      expect(calls).toEqual(["dir"]);
    } finally {
      if (original) Object.defineProperty(process, "platform", original);
      vi.restoreAllMocks();
    }
  });

  it("restores from the exact v0 backup after reverting an in-place migration", () => {
    setup();
    const opts = { homeDir: home, all: true, yes: true };
    vaultMove(opts);
    const file = resolveManifestPath(home);
    const v0 = JSON.stringify({ ...loadManifest(file), version: 0 });
    fs.writeFileSync(file, v0);
    expect(vaultMove(opts).changed).toBe(0);
    const backup = fs
      .readdirSync(resolveVaultDir(home))
      .find((name) => name.startsWith("manifest.json.bak-"));
    if (!backup) throw new Error("Missing backup");
    const bytes = fs.readFileSync(path.join(resolveVaultDir(home), backup));
    expect(bytes.toString()).toBe(v0);
    fs.writeFileSync(file, bytes);
    expect(vaultVerify(opts)).toMatchObject({ ok: true, checked: 2 });
    expect(vaultRestore(opts).changed).toBe(2);
  });
});

describe("audit regression cases", () => {
  it("retains the owner of a pinned nested target", () => {
    setup();
    writeSkill(home, ".agents/skills/beta/nested", "name: nested\ndescription: nested");
    const alias = path.join(home, ".claude/skills/alias");
    fs.symlinkSync(path.join(home, ".agents/skills/beta/nested"), alias, "junction");
    const result = vaultMove({ homeDir: home, all: true, yes: true, pinned: ["alias"] });
    expect(result.changed).toBe(1);
    expect(readSkill(alias)).toContain("nested");
  });

  it("orders link chains and refuses a restore without the shared directory", () => {
    setup();
    const first = path.join(home, ".claude/skills/alias");
    const second = path.join(home, ".claude/skills/target");
    fs.symlinkSync(path.join(home, ".agents/skills/beta"), second, "junction");
    fs.symlinkSync(second, first, "junction");
    const options = { homeDir: home, all: true, yes: true };
    expect(vaultMove(options).changed).toBe(4);
    expect(vaultRestore({ homeDir: home, skillIds: ["alias"] }).ok).toBe(false);
    expect(vaultRestore(options).changed).toBe(4);
    expect(readSkill(first)).toContain("beta skill");
  });

  it("hides interrupted staging trees in native and vault discovery", () => {
    const dir = ".hhh-stage-98ae9897-50fc-4c99-818c-0ae8954319d0";
    writeSkill(home, `.agents/skills/${dir}`, "name: native\ndescription: native");
    writeSkill(home, `.hey-hi-hello/vault/claude/${dir}`, "name: pending\ndescription: pending");
    expect(discoverNativeSkills(home)).toEqual([]);
    for (const vaultOnly of [false, true])
      expect(scanSkills({ cwd: home, homeDir: home, vaultOnly, useCache: false }).skills).toEqual(
        [],
      );
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "reports unreadable roots before moving any skills",
    () => {
      setup();
      const folder = path.join(home, ".agents/skills");
      fs.chmodSync(folder, 0);
      try {
        expect(() => vaultMove({ homeDir: home, all: true, yes: true })).toThrow(/EACCES/);
        expect(() => collectStatus(home)).toThrow(/EACCES/);
        expect(readSkill(path.join(home, ".claude/skills/alpha"))).toContain("alpha skill");
      } finally {
        fs.chmodSync(folder, 0o700);
      }
    },
  );
});

describe("bulk journal checkpoints", () => {
  const all = () => ({ homeDir: home, yes: true, all: true });
  function seed(count: number) {
    for (let i = 0; i < count; i++)
      writeSkill(home, `.agents/skills/s${i}`, `name: s${i}\ndescription: test`);
  }

  it.each(["move", "restore"])(
    "recovers only the verified prefix after a mid-batch %s failure",
    (action) => {
      seed(6);
      if (action === "restore") vaultMove(all());
      const root =
        action === "restore"
          ? path.join(resolveVaultDir(home), "codex")
          : path.join(home, ".agents/skills");
      const rename = fs.renameSync;
      vi.spyOn(fs, "renameSync").mockImplementation((src, dst) => {
        if (src === path.join(root, "s3")) throw new Error("interrupted");
        rename(src, dst);
      });
      const transfer = action === "move" ? vaultMove : vaultRestore;
      expect(transfer(all()).ok).toBe(false);
      vi.restoreAllMocks();
      expect(vaultRecover({ homeDir: home }).decision).toBe("commit");
      expect(vaultRecover(all()).decision).toBe("commit");
      expect(vaultVerify(all())).toMatchObject({ ok: true, checked: 3 });
      expect(transfer(all()).changed).toBe(3);
      expect(vaultVerify(all()).ok).toBe(true);
    },
  );

  it("keeps the journal when an untouched row changed and accepts a clean retry", () => {
    seed(4);
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((src, dst) => {
      if (src === path.join(home, ".agents/skills/s2")) throw new Error("interrupted");
      rename(src, dst);
    });
    vaultMove(all());
    vi.restoreAllMocks();
    const file = path.join(home, ".agents/skills/s3/SKILL.md");
    const original = fs.readFileSync(file);
    fs.appendFileSync(file, "changed");
    expect(vaultRecover(all()).decision).toBe("conflict");
    fs.writeFileSync(file, original);
    expect(vaultRecover(all()).decision).toBe("commit");
    expect(vaultVerify(all()).checked).toBe(2);
  });

  it("can reconcile a pending v1 journal", () => {
    seed(1);
    const unlink = fs.unlinkSync;
    vi.spyOn(fs, "unlinkSync").mockImplementation((file) => {
      if (String(file).endsWith(".transaction.json")) throw new Error("interrupted");
      unlink(file);
    });
    vaultMove(all());
    vi.restoreAllMocks();
    const file = path.join(resolveVaultDir(home), ".transaction.json");
    const { transfers, action, otherEntriesHash } = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(
      file,
      JSON.stringify({ version: 1, action, otherEntriesHash, ...transfers[0] }),
    );
    expect(vaultRecover(all()).decision).toBe("commit");
    expect(vaultVerify(all())).toMatchObject({ ok: true, checked: 1 });
  });

  it("publishes one initial manifest and two checkpoints for 65 items each way", () => {
    seed(65);
    const spy = vi.spyOn(fs, "renameSync");
    const publications = () =>
      spy.mock.calls.filter(([, to]) => to === resolveManifestPath(home)).length;
    expect(vaultMove(all()).changed).toBe(65);
    expect(publications()).toBe(3);
    expect(vaultRestore(all()).changed).toBe(65);
    expect(publications()).toBe(6);
  });
});

describe("idle archive", () => {
  it("protects unobserved directories, links and their retained targets across agents", async () => {
    const { recordUsage } = await import("../src/usage.js");
    const { rankSkills } = await import("../src/ranker.js");
    setup();
    const scan = scanSkills({ homeDir: home, cwd: home, useCache: false });
    const selected = rankSkills("use skill alpha", scan.skills).selected;
    expect(selected.map((r) => r.skill.id)).toEqual(["alpha"]);
    const target = path.join(home, ".claude/skills/alpha");
    const link = path.join(home, ".agents/skills/alias");
    fs.symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");
    recordUsage(selected, home);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 92 * 86400000);
    const opts = { homeDir: home, archiveAfterDays: 90, all: true };
    const plan = vaultMove(opts);
    expect(plan.items).toMatchObject([
      { skillId: "alpha", status: "skipped", reason: "target of a protected link" },
    ]);
    expect(vaultMove({ ...opts, yes: true }).changed).toBe(0);
    expect(fs.existsSync(link)).toBe(true);
    fs.unlinkSync(link);
    const moved = vaultMove({ ...opts, yes: true });
    expect(moved.changed).toBe(1);
    expect(vaultVerify({ homeDir: home }).ok).toBe(true);
    const item = moved.items[0];
    if (!item || !moved.archiveId) throw new Error("Expected archived fixture");
    fs.appendFileSync(path.join(item.to, "SKILL.md"), "edited");
    expect(
      vaultRestore({ homeDir: home, all: true, yes: true, archiveId: moved.archiveId }).changed,
    ).toBe(0);
    expect(fs.existsSync(target)).toBe(false);
  });
});

it.each(["indirect link", "new selection", "edited skill"])(
  "refuses idle transfer after %s",
  async (reason) => {
    const { recordUsage } = await import("../src/usage.js");
    const { rankSkills } = await import("../src/ranker.js");
    setup();
    const selected = rankSkills(
      "use skill alpha",
      scanSkills({ homeDir: home, cwd: home, useCache: false }).skills,
    ).selected;
    const target = path.join(home, ".claude/skills/alpha");
    const file = path.join(target, "SKILL.md");
    recordUsage(selected, home);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 91 * 86400000);
    if (reason === "indirect link") {
      const type = process.platform === "win32" ? "junction" : "dir";
      const alias = path.join(home, "alias");
      fs.symlinkSync(target, alias, type);
      fs.symlinkSync(alias, path.join(home, ".agents/skills/alias"), type);
    } else {
      // Simulate a change between initial discovery and the transfer.
      const rename = fs.renameSync;
      vi.spyOn(fs, "renameSync").mockImplementation((src, dest) => {
        rename(src, dest);
        if (String(dest).endsWith(".transaction.json")) {
          if (reason === "new selection") recordUsage(selected, home);
          else fs.appendFileSync(file, "updated");
        }
      });
    }
    const result = vaultMove({ homeDir: home, all: true, archiveAfterDays: 90, yes: true });
    expect(result.changed).toBe(0);
    expect(fs.existsSync(file)).toBe(true);
  },
);
