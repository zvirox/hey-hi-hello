import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppConfig, DEFAULT_CONFIG } from "../src/config.js";
import {
  type CachedDirectory,
  type CachedRoot,
  INDEX_VERSION,
  type IndexDocument,
  canReuseRoot,
  computeScanSignature,
  directoryStamp,
  loadIndex,
  resolveIndexPath,
  resolveStateDir,
  saveIndex,
} from "../src/index.js";
import { getDefaultDiscoveryRoots } from "../src/scanner.js";
import { scanSkills } from "../src/scanner.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let root: string;
let home: string;
let project: string;
const originalEnv = { ...process.env };

beforeEach(() => {
  root = makeTempDir("hhh-index-");
  home = path.join(root, "home");
  project = path.join(root, "project");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
});

afterEach(() => {
  process.env = { ...originalEnv };
  cleanup(root);
});

function indexPath(): string {
  return path.join(home, ".hey-hi-hello", "index.json");
}

function stateDir(): string {
  return path.join(home, ".hey-hi-hello");
}

describe("state and index paths", () => {
  it("resolves the state directory and index under the home directory", () => {
    expect(resolveStateDir(home)).toBe(stateDir());
    expect(resolveIndexPath(home)).toBe(indexPath());
  });
});

describe("index document", () => {
  it("returns null for a missing, unparsable, or oversized cache", () => {
    expect(loadIndex(path.join(root, "missing.json"))).toBeNull();

    const broken = path.join(root, "broken.json");
    fs.writeFileSync(broken, "{not json");
    expect(loadIndex(broken)).toBeNull();

    const wrongVersion = path.join(root, "v9.json");
    fs.writeFileSync(
      wrongVersion,
      JSON.stringify({ version: 9, scanSignature: "x", roots: [], entries: [] }),
    );
    expect(loadIndex(wrongVersion)).toBeNull();
  });

  it("round-trips a written document", () => {
    const document: IndexDocument = {
      version: INDEX_VERSION,
      updatedAt: new Date().toISOString(),
      scanSignature: "sha256:test",
      roots: [],
      entries: [],
    };

    saveIndex(indexPath(), document);
    const loaded = loadIndex(indexPath());

    expect(loaded?.scanSignature).toBe("sha256:test");
  });

  it("rejects a directory mtime/size change when reusing a root", () => {
    const dir = path.join(home, ".agents/skills");
    fs.mkdirSync(path.join(dir, "foo"), { recursive: true });

    const stamp = directoryStamp(dir);
    expect(stamp).not.toBeNull();
    const cached = {
      rootPath: dir,
      scope: "shared" as const,
      dirs: [{ ...(stamp as CachedDirectory), mtimeMs: 1, size: 2 }],
      hits: [],
    } satisfies CachedRoot;

    expect(canReuseRoot(cached)).toBe(false);
  });

  it("does not reuse a root after a file is added", () => {
    const dir = path.join(home, ".agents/skills");
    fs.mkdirSync(dir, { recursive: true });
    const cached = {
      rootPath: dir,
      scope: "shared" as const,
      dirs: [directoryStamp(dir) as CachedDirectory],
      hits: [],
    } satisfies CachedRoot;

    expect(canReuseRoot(cached)).toBe(true);

    fs.mkdirSync(path.join(dir, "late"), { recursive: true });

    expect(canReuseRoot(cached)).toBe(false);
  });

  it("catches a new child even when the directory mtime did not move", () => {
    // Windows does not bump a directory's mtime when a child *directory* is
    // created. Model that exactly: the cached stamp keeps its mtime and size
    // while the directory's contents have changed underneath it.
    const dir = path.join(home, ".agents/skills");
    fs.mkdirSync(dir, { recursive: true });
    const before = directoryStamp(dir) as CachedDirectory;

    fs.mkdirSync(path.join(dir, "late"), { recursive: true });
    const after = directoryStamp(dir) as CachedDirectory;

    const cached = {
      rootPath: dir,
      scope: "shared" as const,
      dirs: [{ ...before, mtimeMs: after.mtimeMs, size: after.size }],
      hits: [],
    } satisfies CachedRoot;

    expect(canReuseRoot(cached)).toBe(false);
  });

  it("catches a rename that keeps the entry count", () => {
    const dir = path.join(home, ".agents/skills");
    fs.mkdirSync(path.join(dir, "before"), { recursive: true });
    const cached = {
      rootPath: dir,
      scope: "shared" as const,
      dirs: [directoryStamp(dir) as CachedDirectory],
      hits: [],
    } satisfies CachedRoot;

    fs.renameSync(path.join(dir, "before"), path.join(dir, "after"));

    expect(canReuseRoot(cached)).toBe(false);
  });
});

describe("scanSkills cache behaviour", () => {
  it("produces identical records on a cold and a warm run", () => {
    writeSkill(home, ".agents/skills/alpha", "name: alpha\ndescription: alpha skill");
    writeSkill(home, ".agents/skills/beta", "name: beta\ndescription: beta skill\ntags: one, two");

    const cold = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });
    expect(fs.existsSync(indexPath())).toBe(true);

    const warm = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });

    expect(warm.issues).toEqual(cold.issues);
    expect(warm.collisions).toEqual(cold.collisions);
    expect(warm.skills.map((skill) => skill.id)).toEqual(cold.skills.map((skill) => skill.id));
    expect(warm.skills.map((skill) => skill.contentHash)).toEqual(
      cold.skills.map((skill) => skill.contentHash),
    );
    expect(warm.skills.map((skill) => skill.estimatedTokens)).toEqual(
      cold.skills.map((skill) => skill.estimatedTokens),
    );
    expect(warm.skills.map((skill) => skill.extraFrontmatter)).toEqual(
      cold.skills.map((skill) => skill.extraFrontmatter),
    );
  });

  it("re-reads a file whose content changed even when size and mtime match", () => {
    const file = writeSkill(home, ".agents/skills/edited", "name: edited\ndescription: before");
    scanSkills({ cwd: project, homeDir: home, useCache: true, indexPath: indexPath() });

    // Same length, different content: only a content hash can catch this.
    fs.writeFileSync(file, "---\nname: edited\ndescription: AFTER!\n---\n");
    const stat = fs.statSync(file);
    fs.utimesSync(file, new Date(stat.atimeMs), new Date(stat.mtimeMs));

    const after = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });

    expect(after.skills[0]?.description).toBe("AFTER!");
  });

  it("drops a deleted skill from the results", () => {
    writeSkill(home, ".agents/skills/gone", "name: gone\ndescription: will be deleted");
    writeSkill(home, ".agents/skills/stays", "name: stays\ndescription: stays");
    scanSkills({ cwd: project, homeDir: home, useCache: true, indexPath: indexPath() });

    fs.rmSync(path.join(home, ".agents/skills/gone"), { recursive: true, force: true });

    const after = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });

    expect(after.skills.map((skill) => skill.id)).toEqual(["stays"]);
  });

  it("does not cache trust, so a config change takes effect immediately", () => {
    writeSkill(home, ".agents/skills/trusted-a", "name: trusted-a\ndescription: trusted");
    scanSkills({ cwd: project, homeDir: home, useCache: true, indexPath: indexPath() });

    const trusted: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: [path.join(home, ".agents/skills")],
      },
    };

    const after = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
      config: trusted,
    });

    expect(after.skills[0]?.trust).toBe("trusted");
  });

  it("rebuilds when the configured roots change", () => {
    writeSkill(home, ".agents/skills/only-shared", "name: only-shared\ndescription: shared");
    const shared = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });
    expect(shared.skills.map((skill) => skill.id)).toEqual(["only-shared"]);

    const customDir = path.join(project, "extra");
    writeSkill(project, "extra/custom-a", "name: custom-a\ndescription: custom");

    const withCustom = scanSkills({
      cwd: project,
      homeDir: home,
      customPaths: ["./extra"],
      useCache: true,
      indexPath: indexPath(),
    });

    expect(withCustom.skills.map((skill) => skill.id).sort()).toEqual(["custom-a", "only-shared"]);
    expect(withCustom.skills.find((skill) => skill.id === "custom-a")?.scope).toBe("global");

    const backToShared = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });
    expect(backToShared.skills.map((skill) => skill.id)).toEqual(["only-shared"]);
  });

  it("bypasses the cache entirely when useCache is false", () => {
    writeSkill(home, ".agents/skills/plain", "name: plain\ndescription: plain");

    const first = scanSkills({ cwd: project, homeDir: home, useCache: false });
    const second = scanSkills({ cwd: project, homeDir: home, useCache: false });

    expect(fs.existsSync(indexPath())).toBe(false);
    expect(second.skills.map((skill) => skill.id)).toEqual(first.skills.map((skill) => skill.id));
  });
});

describe("computeScanSignature", () => {
  it("changes when a root is added and not when the order changes", () => {
    const roots = getDefaultDiscoveryRoots(project, [], home);
    const baseline = computeScanSignature(roots);
    expect(computeScanSignature([...roots].reverse())).toBe(baseline);

    const withCustom = computeScanSignature(getDefaultDiscoveryRoots(project, ["./extra"], home));
    expect(withCustom).not.toBe(baseline);
  });
});
