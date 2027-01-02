import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppConfig, DEFAULT_CONFIG } from "../src/config.js";
import {
  INDEX_VERSION,
  type IndexDocument,
  MAX_INDEX_BYTES,
  computeScanSignature,
  loadIndex,
  resolveIndexPath,
  resolveStateDir,
  saveIndex,
} from "../src/index.js";
import { rankSkills } from "../src/ranker.js";
import { getDefaultDiscoveryRoots, scanSkills } from "../src/scanner.js";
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

    const oversized = path.join(root, "oversized.json");
    fs.writeFileSync(oversized, "{}");
    fs.truncateSync(oversized, MAX_INDEX_BYTES + 1);
    expect(loadIndex(oversized)).toBeNull();
  });

  it("treats a linked index as a cache miss", () => {
    const saved = path.join(root, "saved-index.json");
    saveIndex(saved, {
      version: INDEX_VERSION,
      updatedAt: new Date().toISOString(),
      scanSignature: "sha256:test",
      roots: [],
      entries: [],
    });
    fs.mkdirSync(stateDir(), { recursive: true });
    fs.symlinkSync(saved, indexPath(), "file");

    expect(loadIndex(indexPath())).toBeNull();
    expect(loadIndex(saved)?.scanSignature).toBe("sha256:test");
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

  it("discards a partially invalid cache", () => {
    fs.mkdirSync(stateDir(), { recursive: true });
    fs.writeFileSync(
      indexPath(),
      JSON.stringify({
        version: INDEX_VERSION,
        scanSignature: "sha256:test",
        roots: [],
        entries: [null],
      }),
    );
    expect(loadIndex(indexPath())).toBeNull();
  });
});

describe("scanSkills cache behaviour", () => {
  it("leaves the target of a linked state directory untouched", () => {
    const archive = path.join(root, "archived-state");
    fs.mkdirSync(archive);
    const archivedIndex = path.join(archive, "index.json");
    fs.writeFileSync(archivedIndex, "{}\n");
    fs.symlinkSync(archive, stateDir(), "dir");
    writeSkill(home, ".agents/skills/notes", "name: notes\ndescription: Notes");

    const options = { cwd: project, homeDir: home };
    for (const override of [undefined, path.join(stateDir(), "alternate", "index.json")]) {
      const result = scanSkills(override ? { ...options, indexPath: override } : options);
      expect(result.skills.map((skill) => skill.id)).toEqual(["notes"]);
    }
    expect(fs.readFileSync(archivedIndex, "utf8")).toBe("{}\n");
    expect(fs.readdirSync(archive)).toEqual(["index.json"]);
    expect(fs.lstatSync(stateDir()).isSymbolicLink()).toBe(true);
  });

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

  it("matches fresh scores across cached modes and rechecks current eligibility and fields", () => {
    writeSkill(
      home,
      ".agents/skills/build-tools",
      "name: buildTools\ndescription: C++ compiler compiler flags for .NET APIs and café\ntags: compiler, C#, camelCase\ncategory: tooling",
    );
    const options = { cwd: project, homeDir: home };
    const cold = scanSkills(options).skills;
    const warm = scanSkills(options).skills;
    const fresh = scanSkills({ ...options, useCache: false }).skills;
    expect(fresh).toHaveLength(1);
    expect(JSON.stringify(warm)).not.toContain('"lexical"');
    for (const mode of ["baseline", "enhanced"] as const) {
      for (const query of [
        "C++ compiler flags",
        "buildTools camelCase .NET",
        "C# compiler café APIs",
        "tooling",
      ]) {
        const expected = rankSkills(query, fresh, { mode });
        for (const inventory of [cold, warm]) {
          expect(rankSkills(query, inventory, { mode })).toEqual({
            ...expected,
            inProcessRankMs: expect.any(Number),
          });
        }
      }
    }
    const [record] = warm;
    if (!record) throw new Error("Missing scan result");
    expect(rankSkills("compiler flags", warm, { excludeIds: [record.id] }).candidates).toEqual([]);
    record.description = "Maintain database migrations";
    record.tags.push("postgres");
    expect(rankSkills("postgres database migrations", warm)).toEqual({
      ...rankSkills("postgres database migrations", [{ ...record }]),
      inProcessRankMs: expect.any(Number),
    });
  });

  it("uses the current collision winner's tokens when trust changes", () => {
    writeSkill(home, ".agents/skills/alpha", "name: helper\ndescription: database migrations");
    writeSkill(home, ".agents/skills/beta", "name: helper\ndescription: compiler flags");
    const options = { cwd: project, homeDir: home };
    expect(scanSkills(options).skills[0]?.description).toBe("database migrations");
    const index = loadIndex(indexPath());
    expect(index?.entries).toHaveLength(2);
    const config: AppConfig = {
      ...DEFAULT_CONFIG,
      safety: {
        ...DEFAULT_CONFIG.safety,
        trusted_directories: [path.join(home, ".agents/skills/beta")],
      },
    };
    const warm = scanSkills({ ...options, config });
    expect(warm.collisions).toHaveLength(1);
    const rank = (prompt: string) =>
      rankSkills(prompt, warm.skills, { strictTrust: true }).selected;
    expect(rank("compiler flags")[0]?.skill.description).toBe("compiler flags");
    expect(rank("database migrations")).toEqual([]);
    expect(loadIndex(indexPath())).toEqual(index);
  });

  it("repairs missing, stale and corrupt token data without changing the other entries", () => {
    for (const id of ["a1", "b2"])
      writeSkill(home, `.agents/skills/${id}`, `name: ${id}\ndescription: manage test fixtures`);
    const options = { cwd: project, homeDir: home };
    const cold = scanSkills(options);
    const saved = loadIndex(indexPath());
    const entry = saved?.entries[0];
    if (!saved || !entry) throw new Error("Missing cache");
    expect(entry.lexical).toMatchObject({ version: 2, basic: expect.stringContaining("fixture") });
    const packed = entry.lexical as object;
    for (const lexical of [
      undefined,
      { ...packed, version: 1 },
      { ...packed, basic: "bogus" },
      { ...packed, enhanced: [] },
    ]) {
      saveIndex(indexPath(), {
        ...saved,
        entries: [{ ...entry, lexical }, ...saved.entries.slice(1)],
      });
      expect(scanSkills(options).skills).toEqual(cold.skills);
      expect(loadIndex(indexPath())?.entries).toEqual(saved.entries);
    }
    saveIndex(indexPath(), {
      ...saved,
      entries: [{ ...entry, lexical: "x".repeat(MAX_INDEX_BYTES) }, ...saved.entries.slice(1)],
    });
    const compact = loadIndex(indexPath());
    expect(compact?.entries[0]?.lexical).toBeNull();
    expect(scanSkills(options).skills).toEqual(cold.skills);
    expect(loadIndex(indexPath())).toEqual(compact);
  });

  it("reparses unchanged files when the index contains invalid skill metadata", () => {
    writeSkill(home, ".agents/skills/notes", "name: Notes\ndescription: Notes");
    const options = { cwd: project, homeDir: home };
    const cold = scanSkills(options);
    const saved = loadIndex(indexPath());
    if (!saved) throw new Error("Expected a populated index");
    for (const invalidMetadata of [{ id: "Notes Folder" }, { estimatedTokens: -1 }]) {
      saveIndex(indexPath(), {
        ...saved,
        entries: saved.entries.map((entry) => ({ ...entry, ...invalidMetadata })),
      });
      expect(scanSkills(options).skills).toEqual(cold.skills);
    }
  });

  it("recognizes a version 2 index for diagnostics and reparses its unstamped metadata", () => {
    const shared = path.join(home, ".agents/skills");
    const file = fs.realpathSync(
      writeSkill(shared, "alpha", "name: alpha\ndescription: current description"),
    );
    const { size, mtimeMs } = fs.statSync(file);
    const fresh = scanSkills({ cwd: project, homeDir: home });
    const index = loadIndex(indexPath());
    expect(index).not.toBeNull();
    fs.writeFileSync(
      indexPath(),
      JSON.stringify({
        version: 2,
        updatedAt: "2026-12-08T00:00:00.000Z",
        scanSignature: index?.scanSignature,
        roots: [],
        entries: [
          {
            file,
            sourcePath: path.dirname(file),
            rootPath: fs.realpathSync(shared),
            size,
            mtimeMs,
            contentHash: "sha256:legacy",
            id: "alpha",
            name: "alpha",
            description: "stale description",
            tags: [],
            estimatedTokens: 1,
            extraFrontmatter: {},
          },
        ],
      }),
    );

    expect(loadIndex(indexPath())?.version).toBe(2);
    expect(scanSkills({ cwd: project, homeDir: home }).skills).toEqual(fresh.skills);
    expect(loadIndex(indexPath())?.entries[0]).toMatchObject({
      description: "current description",
      ctimeMs: expect.any(Number),
      dev: expect.any(Number),
      ino: expect.any(Number),
    });
  });

  it("re-reads a file whose content changed even when size and mtime match", () => {
    const file = writeSkill(home, ".agents/skills/edited", "name: edited\ndescription: before");
    const originalTime = new Date("2020-01-01T00:00:00.000Z");
    fs.utimesSync(file, originalTime, originalTime);
    scanSkills({ cwd: project, homeDir: home, useCache: true, indexPath: indexPath() });

    // Replace the inode while preserving both file size and modification time.
    const replacement = writeSkill(root, "replacement", "name: edited\ndescription: AFTER!");
    fs.utimesSync(replacement, originalTime, originalTime);
    fs.renameSync(replacement, file);

    const after = scanSkills({
      cwd: project,
      homeDir: home,
      useCache: true,
      indexPath: indexPath(),
    });

    expect(after.skills[0]?.description).toBe("AFTER!");
  });

  it("rediscovers a symlink when an intermediate target is retargeted or disappears", () => {
    const shared = path.join(home, ".agents/skills");
    const first = writeSkill(shared, "one/a/b/c/d", "name: first\ndescription: first");
    const second = writeSkill(shared, "two/a/b/c/d", "name: second\ndescription: second");
    const outside = writeSkill(root, "outside", "name: outside\ndescription: outside");
    const intermediate = path.join(root, "target");
    fs.symlinkSync(path.dirname(first), intermediate, "dir");
    fs.mkdirSync(path.join(project, "extra"));
    fs.symlinkSync(intermediate, path.join(project, "extra", "link"), "dir");

    const opts = { cwd: project, homeDir: home, customPaths: ["extra"] };
    expect(scanSkills(opts).skills.map((skill) => skill.id)).toEqual(["first"]);
    for (const target of [second, outside, undefined]) {
      fs.unlinkSync(intermediate);
      fs.symlinkSync(
        target ? path.dirname(target) : path.join(root, "missing"),
        intermediate,
        "dir",
      );
      const warm = scanSkills(opts);
      const cold = scanSkills({ ...opts, useCache: false });
      expect(warm.skills).toEqual(cold.skills);
      expect(warm.issues).toEqual(cold.issues);
      expect(warm.skills.map((skill) => skill.id)).toEqual(target === second ? ["second"] : []);
      expect(warm.issues).toHaveLength(target === second ? 0 : 1);
    }
  });

  it("rejects a previously cached skill after it gains another hard link", () => {
    const file = writeSkill(home, ".agents/skills/native", "name: native\ndescription: native");
    const opts = { cwd: project, homeDir: home };
    expect(scanSkills(opts).skills).toHaveLength(1);
    fs.linkSync(file, path.join(root, "alias"));
    const after = scanSkills(opts);
    expect(after.skills).toEqual([]);
    expect(after.issues[0]?.reason).toContain("Hard-linked skill file rejected");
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

it("preserves exact scores, misses, ties and explicit requests on large cached catalogs", () => {
  for (let i = 0; i < 80; i++) {
    const id = `tool-${i}`;
    writeSkill(
      home,
      `.agents/skills/${id}`,
      `name: ${id}\ndescription: ${i % 2 ? "Publish strong results with GitHub" : "Explain cargo units"}`,
    );
  }
  const opts = { cwd: project, homeDir: home };
  scanSkills(opts);
  const cached = scanSkills(opts).skills;
  const fresh = scanSkills({ ...opts, useCache: false }).skills;
  expect(cached).toHaveLength(80);
  for (const query of [
    "go",
    "git",
    "nonexistent",
    "publish results",
    "use skill tool-3",
    "explain cargo; skip skill tool-2",
    Array.from({ length: 40 }, (_, i) => `term${i}`).join(" "),
  ]) {
    const run = (skills: typeof cached) => {
      const { inProcessRankMs, ...result } = rankSkills(query, skills, {
        cwd: project,
        budgets: {},
        explainId: "tool-2",
      });
      return result;
    };
    expect(run(cached)).toEqual(run(fresh));
  }
  const skill = cached[1];
  if (!skill) throw new Error("Expected cached skill");
  skill.description = "zephyr";
  expect(rankSkills("zephyr", cached, { cwd: project }).selected[0]?.skill.id).toBe(skill.id);
});
