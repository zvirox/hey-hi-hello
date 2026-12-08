import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { type AppConfig, DEFAULT_CONFIG, createTrustResolver, resolveVaultPath } from "./config.js";
import {
  type CachedDirectory,
  type CachedEntry,
  type CachedRoot,
  INDEX_FILE_NAME,
  INDEX_VERSION,
  canReuseRoot,
  computeScanSignature,
  directoryStamp,
  findCachedEntry,
  findCachedRoot,
  loadIndex,
  resolveStateDir,
  saveIndex,
} from "./index.js";
import { MAX_SKILL_BYTES, parseSkillContent } from "./parser.js";
import {
  type AgentType,
  type DiscoveryRoot,
  SCOPE_PRECEDENCE,
  type ScanCollision,
  type ScanIssue,
  type ScanResult,
  type SkillRecord,
  type SkillScope,
  type TrustState,
} from "./types.js";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "target",
  ".next",
  "__pycache__",
]);

const MAX_SCAN_DEPTH = 4;

const TRUST_PRECEDENCE: Record<TrustState, number> = {
  trusted: 1,
  unknown: 2,
  disabled: 3,
};

interface ResolvedRoot {
  root: DiscoveryRoot;
  realPath: string;
  isSymlink: boolean;
}

interface SkillHit {
  filePath: string;
  root: DiscoveryRoot;
  viaSymlink: boolean;
}

function expandHome(value: string, home: string): string {
  return value.replace(/^~(?=$|[\\/])/, home);
}

function samePath(left: string, right: string): boolean {
  try {
    return fs.realpathSync(left) === fs.realpathSync(right);
  } catch {
    return path.resolve(left) === path.resolve(right);
  }
}

export interface DiscoveryVaultOptions {
  enabled: boolean;
  path: string;
}

export function getDefaultDiscoveryRoots(
  cwd: string,
  customGlobalPaths: string[] = [],
  home: string = os.homedir(),
  vault?: DiscoveryVaultOptions,
): DiscoveryRoot[] {
  const resolvedCwd = path.resolve(cwd);
  const resolvedHome = path.resolve(home);
  const roots: DiscoveryRoot[] = [];

  // When the project directory *is* the home directory, project roots and
  // global roots are the same physical directories. Keeping both would label
  // shared skills as project-scoped, so only the global set is registered.
  if (!samePath(resolvedCwd, resolvedHome)) {
    roots.push(
      { path: path.resolve(resolvedCwd, ".claude/skills"), scope: "project", agent: "claude" },
      { path: path.resolve(resolvedCwd, ".opencode/skills"), scope: "project", agent: "opencode" },
      { path: path.resolve(resolvedCwd, ".cursor/skills"), scope: "project", agent: "cursor" },
      { path: path.resolve(resolvedCwd, ".agents/skills"), scope: "project" },
    );
  }

  roots.push(
    // Agent-specific global directories
    { path: path.resolve(resolvedHome, ".claude/skills"), scope: "agent", agent: "claude" },
    {
      path: path.resolve(resolvedHome, ".config/opencode/skills"),
      scope: "agent",
      agent: "opencode",
    },
    { path: path.resolve(resolvedHome, ".cursor/skills"), scope: "agent", agent: "cursor" },
    {
      path: path.resolve(resolvedHome, ".gemini/config/skills"),
      scope: "agent",
      agent: "antigravity",
    },

    // User-configured custom global directories (relative paths follow --cwd)
    ...customGlobalPaths.map((entry) => {
      const expanded = expandHome(entry, resolvedHome);
      return {
        path: path.isAbsolute(expanded)
          ? path.resolve(expanded)
          : path.resolve(resolvedCwd, expanded),
        scope: "global" as const,
      };
    }),

    // Shared Agent Skills directory
    { path: path.resolve(resolvedHome, ".agents/skills"), scope: "shared" },

    // Hey-Hi-Hello Vault. Direct callers that omit the vault options keep the
    // historical default root; scanSkills always passes the resolved config.
    ...(vault === undefined
      ? [{ path: path.resolve(resolvedHome, ".hey-hi-hello/vault"), scope: "vault" as const }]
      : vault.enabled
        ? [{ path: path.resolve(vault.path), scope: "vault" as const }]
        : []),
  );

  // Drop textual duplicates before touching the filesystem.
  const seen = new Set<string>();
  return roots.filter((root) => {
    if (seen.has(root.path)) return false;
    seen.add(root.path);
    return true;
  });
}

/**
 * Resolve roots to canonical paths and collapse aliases.
 *
 * A canonical directory wins over a symlink alias. When both candidates are
 * canonical, the higher-precedence scope wins, then the lexicographically
 * smaller path makes the result deterministic.
 */
function resolveRoots(roots: DiscoveryRoot[]): ResolvedRoot[] {
  const byRealPath = new Map<string, ResolvedRoot>();

  for (const root of roots) {
    let realPath: string;
    try {
      realPath = fs.realpathSync(root.path);
    } catch {
      continue;
    }

    let isSymlink = false;
    try {
      isSymlink = fs.lstatSync(root.path).isSymbolicLink();
    } catch {
      // The path exists (realpath succeeded), so this is only a transient race.
    }

    const candidate: ResolvedRoot = { root, realPath, isSymlink };
    const existing = byRealPath.get(realPath);
    if (!existing) {
      byRealPath.set(realPath, candidate);
      continue;
    }

    if (existing.isSymlink && !candidate.isSymlink) {
      byRealPath.set(realPath, candidate);
      continue;
    }
    if (existing.isSymlink === candidate.isSymlink) {
      const existingRank = SCOPE_PRECEDENCE[existing.root.scope];
      const candidateRank = SCOPE_PRECEDENCE[candidate.root.scope];
      if (
        candidateRank < existingRank ||
        (candidateRank === existingRank &&
          candidate.root.path.localeCompare(existing.root.path) < 0)
      ) {
        byRealPath.set(realPath, candidate);
      }
    }
  }

  return Array.from(byRealPath.values()).sort(
    (left, right) =>
      SCOPE_PRECEDENCE[left.root.scope] - SCOPE_PRECEDENCE[right.root.scope] ||
      left.root.path.localeCompare(right.root.path),
  );
}

export function isPathInsideAnyRoot(allowedRoots: string[], candidateRealPath: string): boolean {
  const normalize = (value: string): string =>
    process.platform === "win32" ? value.toLowerCase() : value;

  // Both sides are canonical absolute paths, so a separator-aware prefix
  // test is equivalent to the path.relative check (and far cheaper: this
  // runs per file per root on the cold path).
  const candidate = normalize(candidateRealPath);
  return allowedRoots.some((root) => {
    const base = normalize(root);
    if (candidate === base) return true;
    const prefix = base.endsWith(path.sep) ? base : base + path.sep;
    return candidate.startsWith(prefix);
  });
}

function collectSkillFiles(
  allowedRoots: string[],
  currentDir: string,
  depth: number,
  results: SkillHit[],
  issues: ScanIssue[],
  visitedDirs: Set<string>,
  viaSymlink: boolean,
  root: DiscoveryRoot,
  dirs: CachedDirectory[],
  dirAlreadyReal: boolean,
): void {
  if (depth > MAX_SCAN_DEPTH) return;

  // Callers pass canonical paths (resolved root, realpath'd symlink target,
  // or a direct child of an already-canonical directory), so re-resolving
  // here would be pure overhead on the cold path.
  let realDir: string;
  if (dirAlreadyReal) {
    realDir = currentDir;
  } else {
    try {
      realDir = fs.realpathSync(currentDir);
    } catch {
      issues.push({ path: currentDir, reason: "Unreadable directory (realpath failed)" });
      return;
    }
  }
  if (visitedDirs.has(realDir)) return;
  visitedDirs.add(realDir);

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(realDir, { withFileTypes: true });
  } catch (err) {
    issues.push({
      path: realDir,
      reason: `Unreadable directory: ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  // Pass the names we already read: the stamp needs them, and a second readdir
  // per directory is pure overhead on the cold path.
  const stamp = directoryStamp(
    realDir,
    entries.map((entry) => entry.name),
  );
  if (stamp) dirs.push(stamp);

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(realDir, entry.name);

    if (entry.isSymbolicLink()) {
      let realTarget: string;
      try {
        realTarget = fs.realpathSync(fullPath);
      } catch (err) {
        issues.push({
          path: fullPath,
          reason: `Broken symlink: ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }

      if (!isPathInsideAnyRoot(allowedRoots, realTarget)) {
        issues.push({
          path: fullPath,
          reason: `Symlink escapes configured roots (${realTarget})`,
        });
        continue;
      }

      let targetStat: fs.Stats;
      try {
        targetStat = fs.statSync(realTarget);
      } catch (err) {
        issues.push({
          path: fullPath,
          reason: `Broken symlink target: ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }

      if (targetStat.isDirectory()) {
        collectSkillFiles(
          allowedRoots,
          realTarget,
          depth + 1,
          results,
          issues,
          visitedDirs,
          true,
          root,
          dirs,
          true,
        );
      } else if (targetStat.isFile() && entry.name.toLowerCase() === "skill.md") {
        results.push({ filePath: realTarget, root, viaSymlink: true });
      }
      continue;
    }

    if (entry.isDirectory()) {
      collectSkillFiles(
        allowedRoots,
        fullPath,
        depth + 1,
        results,
        issues,
        visitedDirs,
        viaSymlink,
        root,
        dirs,
        true,
      );
    } else if (entry.isFile() && entry.name.toLowerCase() === "skill.md") {
      results.push({ filePath: fullPath, root, viaSymlink });
    }
  }
}

function parseSkillFile(
  hit: SkillHit,
  allowedRoots: string[],
  issues: ScanIssue[],
  resolveTrust: (target: { sourcePath?: string; skillFile?: string }) => TrustState,
  cached: CachedEntry | undefined,
  freshEntries: Map<string, CachedEntry>,
): SkillRecord | null {
  const filePath = hit.filePath;

  // Discovery already canonicalized the containing directory (and, for
  // symlinked hits, the file itself), so a direct child needs no second
  // realpath here; symlinked hits keep the re-resolve before reading.
  let realFilePath: string;
  if (hit.viaSymlink) {
    try {
      realFilePath = fs.realpathSync(filePath);
    } catch (err) {
      issues.push({
        path: filePath,
        reason: `Failed to resolve file: ${err instanceof Error ? err.message : String(err)}`,
      });
      return null;
    }
  } else {
    realFilePath = filePath;
  }

  // Re-check immediately before reading; the discovery pass is not a trust boundary.
  if (!isPathInsideAnyRoot(allowedRoots, realFilePath)) {
    issues.push({
      path: filePath,
      reason: `Skill file escapes configured roots (${realFilePath})`,
    });
    return null;
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(realFilePath);
  } catch (err) {
    issues.push({
      path: filePath,
      reason: `Failed to stat file: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }

  if (stat.size > MAX_SKILL_BYTES) {
    issues.push({
      path: filePath,
      reason: `Skill file exceeds ${MAX_SKILL_BYTES} bytes (${stat.size})`,
    });
    return null;
  }

  if (stat.nlink > 1) {
    issues.push({
      path: filePath,
      reason: `Hard-linked skill file rejected (nlink=${stat.nlink})`,
    });
    return null;
  }

  // A cached entry is usable only when mtime and size still match. The content
  // hash is recomputed on a miss, so a same-size edit still invalidates.
  const sourcePath = cached?.sourcePath ?? path.dirname(realFilePath);
  const trust = resolveTrust({ sourcePath, skillFile: realFilePath });

  if (
    cached !== undefined &&
    cached.mtimeMs === stat.mtimeMs &&
    cached.size === stat.size &&
    cached.sourcePath === sourcePath
  ) {
    const record: SkillRecord = {
      id: cached.id,
      name: cached.name,
      description: cached.description,
      tags: cached.tags,
      sourcePath,
      skillFile: realFilePath,
      scope: hit.root.scope,
      trust,
      contentHash: cached.contentHash,
      estimatedTokens: cached.estimatedTokens,
      extraFrontmatter: cached.extraFrontmatter,
      ...(cached.category !== undefined ? { category: cached.category } : {}),
      ...(hit.root.agent !== undefined ? { agent: hit.root.agent } : {}),
    };
    freshEntries.set(realFilePath, cached);
    return record;
  }

  let content: string;
  try {
    content = fs.readFileSync(realFilePath, "utf8");
  } catch (err) {
    issues.push({
      path: filePath,
      reason: `Failed to read file: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }

  const parsed = parseSkillContent(content);
  if (!parsed.ok) {
    issues.push({ path: filePath, reason: parsed.reason });
    return null;
  }

  freshEntries.set(realFilePath, {
    file: realFilePath,
    sourcePath,
    rootPath: hit.root.path,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    contentHash: parsed.value.contentHash,
    id: parsed.value.id,
    name: parsed.value.name,
    description: parsed.value.description,
    ...(parsed.value.category !== undefined ? { category: parsed.value.category } : {}),
    tags: parsed.value.tags,
    estimatedTokens: parsed.value.estimatedTokens,
    extraFrontmatter: parsed.value.extraFrontmatter,
  });

  const { value } = parsed;
  const record: SkillRecord = {
    id: value.id,
    name: value.name,
    description: value.description,
    tags: value.tags,
    sourcePath,
    skillFile: realFilePath,
    scope: hit.root.scope,
    trust,
    contentHash: value.contentHash,
    estimatedTokens: value.estimatedTokens,
    extraFrontmatter: value.extraFrontmatter,
    ...(value.category !== undefined ? { category: value.category } : {}),
    ...(hit.root.agent !== undefined ? { agent: hit.root.agent } : {}),
  };

  return record;
}

function compareRecords(left: SkillRecord, right: SkillRecord): number {
  return (
    SCOPE_PRECEDENCE[left.scope] - SCOPE_PRECEDENCE[right.scope] ||
    TRUST_PRECEDENCE[left.trust] - TRUST_PRECEDENCE[right.trust] ||
    left.skillFile.localeCompare(right.skillFile)
  );
}

function preferHit(candidate: SkillHit, existing: SkillHit): boolean {
  if (candidate.viaSymlink !== existing.viaSymlink) return !candidate.viaSymlink;
  const scopeDiff = SCOPE_PRECEDENCE[candidate.root.scope] - SCOPE_PRECEDENCE[existing.root.scope];
  if (scopeDiff !== 0) return scopeDiff < 0;
  return candidate.filePath.localeCompare(existing.filePath) < 0;
}

export function scanSkills(
  options: {
    cwd?: string;
    customPaths?: string[];
    homeDir?: string;
    /** Loaded config; defaults to `DEFAULT_CONFIG` (everything `unknown`). */
    config?: AppConfig;
    /** Set false to force a full re-read (also `--no-cache` on the CLI). */
    useCache?: boolean;
    /** Override the cache location; defaults to `<homeDir>/.hey-hi-hello/index.json`. */
    indexPath?: string;
  } = {},
): ScanResult {
  const start = performance.now();
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? os.homedir();
  const config = options.config ?? DEFAULT_CONFIG;
  const roots = getDefaultDiscoveryRoots(cwd, options.customPaths ?? [], homeDir, {
    enabled: config.vault.enabled,
    path: resolveVaultPath(config, homeDir),
  });
  const issues: ScanIssue[] = [];

  for (const root of roots) {
    if (root.scope === "global" && !fs.existsSync(root.path)) {
      issues.push({
        path: root.path,
        reason: "Configured custom root does not exist",
      });
    }
  }

  const resolvedRoots = resolveRoots(roots);
  const allowedRoots = resolvedRoots.map((entry) => entry.realPath);

  const useCache = options.useCache ?? true;
  const indexPath = options.indexPath ?? path.join(resolveStateDir(homeDir), INDEX_FILE_NAME);
  const scanSignature = computeScanSignature(resolvedRoots.map((entry) => entry.root));
  const existing = useCache ? loadIndex(indexPath) : null;
  const reusable = existing !== null && existing.scanSignature === scanSignature ? existing : null;

  const byPhysicalFile = new Map<string, SkillHit>();
  const cachedRoots: CachedRoot[] = [];
  const freshEntries = new Map<string, CachedEntry>();

  for (const entry of resolvedRoots) {
    const cachedRoot = reusable ? findCachedRoot(reusable, entry.realPath) : undefined;
    // Discovery is reused only when every recorded directory still has the same
    // mtime and size. Any change to the subtree invalidates the whole root.
    if (cachedRoot !== undefined && canReuseRoot(cachedRoot)) {
      // Reconstruct each hit exactly as it was recorded: the same root object, and
      // the same viaSymlink flag the walk observed. Overwriting blindly would
      // let a later root steal a file the earlier one won on precedence.
      for (const cachedHit of cachedRoot.hits) {
        if (!isPathInsideAnyRoot(allowedRoots, cachedHit.filePath)) continue;
        const hit: SkillHit = {
          filePath: cachedHit.filePath,
          root: entry.root,
          viaSymlink: cachedHit.viaSymlink,
        };
        const existingHit = byPhysicalFile.get(hit.filePath);
        if (!existingHit || preferHit(hit, existingHit)) {
          byPhysicalFile.set(hit.filePath, hit);
        }
      }
      cachedRoots.push(cachedRoot);
      continue;
    }

    const hits: SkillHit[] = [];
    const dirs: CachedDirectory[] = [];
    collectSkillFiles(
      allowedRoots,
      entry.realPath,
      0,
      hits,
      issues,
      new Set<string>(),
      entry.isSymlink,
      entry.root,
      dirs,
      true,
    );

    // collectSkillFiles already returns canonical paths, so the dedupe key
    // needs no second realpath pass.
    for (const hit of hits) {
      const existingHit = byPhysicalFile.get(hit.filePath);
      if (!existingHit || preferHit(hit, existingHit)) {
        byPhysicalFile.set(hit.filePath, hit);
      }
    }

    // Record the hits this root actually produced, in discovery order, so a
    // warm run can rebuild the identical hit set without walking the tree.
    const uniqueHits: SkillHit[] = [];
    const seenHits = new Set<string>();
    for (const hit of hits) {
      if (seenHits.has(hit.filePath)) continue;
      seenHits.add(hit.filePath);
      uniqueHits.push(hit);
    }
    cachedRoots.push({
      rootPath: entry.realPath,
      scope: entry.root.scope,
      ...(entry.root.agent !== undefined ? { agent: entry.root.agent } : {}),
      dirs,
      hits: uniqueHits.map((hit) => ({
        filePath: hit.filePath,
        viaSymlink: hit.viaSymlink,
        rootPath: entry.realPath,
      })),
    });
  }

  const chosenHits = Array.from(byPhysicalFile.values()).sort(
    (left, right) =>
      SCOPE_PRECEDENCE[left.root.scope] - SCOPE_PRECEDENCE[right.root.scope] ||
      left.filePath.localeCompare(right.filePath),
  );

  const byId = new Map<string, SkillRecord>();
  const collisions: ScanCollision[] = [];
  const resolveTrust = createTrustResolver(config, { homeDir });

  for (const hit of chosenHits) {
    const record = parseSkillFile(
      hit,
      allowedRoots,
      issues,
      resolveTrust,
      reusable ? findCachedEntry(reusable, hit.filePath) : undefined,
      freshEntries,
    );
    if (!record) continue;

    const existing = byId.get(record.id);
    if (!existing) {
      byId.set(record.id, record);
      continue;
    }

    if (compareRecords(record, existing) < 0) {
      collisions.push({
        skillId: record.id,
        keptPath: record.skillFile,
        keptScope: record.scope,
        droppedPath: existing.skillFile,
        droppedScope: existing.scope,
      });
      byId.set(record.id, record);
    } else {
      collisions.push({
        skillId: record.id,
        keptPath: existing.skillFile,
        keptScope: existing.scope,
        droppedPath: record.skillFile,
        droppedScope: record.scope,
      });
    }
  }

  if (useCache) {
    try {
      saveIndex(indexPath, {
        version: INDEX_VERSION,
        updatedAt: new Date().toISOString(),
        scanSignature,
        roots: cachedRoots,
        entries: Array.from(freshEntries.values()),
      });
    } catch {
      // A cache that cannot be written is a performance problem, never a
      // correctness one: the next run rebuilds it.
    }
  }

  const skills = Array.from(byId.values()).sort((left, right) => left.id.localeCompare(right.id));

  return {
    ok: true,
    skills,
    checkedRoots: resolvedRoots.map((entry) => entry.root),
    collisions,
    issues,
    scanMs: Number((performance.now() - start).toFixed(2)),
  };
}
