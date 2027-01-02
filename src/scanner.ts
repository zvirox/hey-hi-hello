import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  type AppConfig,
  DEFAULT_CONFIG,
  createTrustResolver,
  expandHome,
  isInsideOrEqual,
  resolveVaultPath,
} from "./config.js";
import {
  type CachedEntry,
  INDEX_VERSION,
  computeScanSignature,
  loadIndex,
  resolveIndexPath,
  resolveStateDir,
  saveIndex,
} from "./index.js";
import { indexMetadata } from "./lexical-index.js";
import { fileOrder, idOrder } from "./ordering.js";
import { MAX_SKILL_BYTES, parseSkillContent } from "./parser.js";
import {
  type DiscoveryRoot,
  SCOPE_PRECEDENCE,
  type ScanCollision,
  type ScanIssue,
  type ScanResult,
  type SkillRecord,
  type TrustState,
} from "./types.js";

import { isVaultStage } from "./vault-transaction.js";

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

// Match the trust resolver's path form on Windows, where native realpath
// expands short directory names differently from fs.realpathSync.
const realpath = process.platform === "win32" ? fs.realpathSync : fs.realpathSync.native;

function tryRealpath(file: string): string | undefined {
  try {
    return realpath(file);
  } catch {
    return undefined;
  }
}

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

function samePath(left: string, right: string): boolean {
  try {
    return realpath(left) === realpath(right);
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
function resolveRoots(
  roots: DiscoveryRoot[],
  cwd: string,
  homeDir: string,
  issues: ScanIssue[],
): ResolvedRoot[] {
  const projectPath = path.resolve(cwd);
  const homePath = path.resolve(homeDir);
  const realProject = tryRealpath(projectPath);
  const realHome = tryRealpath(homePath);
  const candidates: ResolvedRoot[] = [];

  for (const root of roots) {
    const realPath = tryRealpath(root.path);
    if (!realPath || realPath.split(path.sep).some(isVaultStage)) continue;

    try {
      if (!fs.statSync(realPath).isDirectory()) {
        issues.push({ path: root.path, reason: "Discovery root is not a directory" });
        continue;
      }
      let isSymlink: boolean;
      if (root.scope === "project" && realProject) {
        isSymlink = path.resolve(realProject, path.relative(projectPath, root.path)) !== realPath;
      } else if ((root.scope === "agent" || root.scope === "shared") && realHome) {
        isSymlink = path.resolve(realHome, path.relative(homePath, root.path)) !== realPath;
      } else {
        isSymlink = fs.lstatSync(root.path).isSymbolicLink();
      }
      candidates.push({ root, realPath, isSymlink });
    } catch {
      // Skip a root that disappears during discovery.
    }
  }

  // Project-controlled directory entries cannot add an external scan root.
  // A link to an independently discovered root still works as an alias.
  const projectBoundaries = candidates
    .filter(({ root }) => root.scope !== "project")
    .map(({ realPath }) => realPath);
  if (realProject) projectBoundaries.push(realProject);

  const byRealPath = new Map<string, ResolvedRoot>();
  for (const candidate of candidates) {
    const { root, realPath } = candidate;
    if (root.scope === "project" && !isPathInsideAnyRoot(projectBoundaries, realPath)) {
      issues.push({
        path: root.path,
        reason: `Project root escapes discovery boundaries (${realPath})`,
      });
      continue;
    }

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
  return allowedRoots.some((root) => isInsideOrEqual(root, candidateRealPath));
}

function collectSkillFiles(
  allowedRoots: string[],
  entry: ResolvedRoot,
  results: Map<string, SkillHit>,
  issues: ScanIssue[],
): void {
  const directDepths = new Map<string, number>();
  const linkedDepths = new Map<string, number>();

  function addHit(filePath: string, viaSymlink: boolean): void {
    const hit = { filePath, root: entry.root, viaSymlink };
    const existing = results.get(filePath);
    if (!existing || preferHit(hit, existing)) results.set(filePath, hit);
  }

  function walk(directory: string, depth: number, viaSymlink: boolean): void {
    if (depth > MAX_SCAN_DEPTH) return;
    // A second route may reach this directory at a shallower depth or
    // directly, yielding more descendants or better provenance.
    if ((directDepths.get(directory) ?? Number.POSITIVE_INFINITY) <= depth) return;
    const depths = viaSymlink ? linkedDepths : directDepths;
    if ((depths.get(directory) ?? Number.POSITIVE_INFINITY) <= depth) return;
    depths.set(directory, depth);

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch (err) {
      issues.push({ path: directory, reason: `Unreadable directory: ${errorMessage(err)}` });
      return;
    }

    for (const child of entries) {
      if (IGNORED_DIRS.has(child.name) || isVaultStage(child.name)) continue;
      const isSkillFile = child.name.toLowerCase() === "skill.md";

      if (child.isDirectory()) {
        if (depth < MAX_SCAN_DEPTH) {
          walk(path.join(directory, child.name), depth + 1, viaSymlink);
        }
      } else if (child.isSymbolicLink()) {
        const link = path.join(directory, child.name);
        try {
          // Probe without throwing for dangling paths. Relocated inventories
          // can contain hundreds of dangling links.
          const stat = fs.statSync(link, { throwIfNoEntry: false });
          if (!stat) {
            issues.push({ path: link, reason: "Broken symlink: target does not exist" });
            continue;
          }
          const target = realpath(link);
          if (target.split(path.sep).some(isVaultStage)) continue;
          if (!isPathInsideAnyRoot(allowedRoots, target)) {
            issues.push({ path: link, reason: `Symlink escapes configured roots (${target})` });
          } else if (stat.isDirectory()) {
            walk(target, depth + 1, true);
          } else if (stat.isFile() && isSkillFile) {
            addHit(target, true);
          }
        } catch (err) {
          issues.push({ path: link, reason: `Broken symlink: ${errorMessage(err)}` });
        }
      } else if (isSkillFile && child.isFile()) {
        addHit(path.join(directory, child.name), viaSymlink);
      }
    }
  }

  walk(entry.realPath, 0, entry.isSymlink);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fileRejection(stat: fs.Stats): string | undefined {
  if (!stat.isFile()) return "Skill file is not a regular file";
  if (stat.nlink !== 1) return `Hard-linked skill file rejected (nlink=${stat.nlink})`;
  if (stat.size > MAX_SKILL_BYTES) {
    return `Skill file exceeds ${MAX_SKILL_BYTES} bytes (${stat.size})`;
  }
}

function fileMatches(
  stat: fs.Stats,
  stamp: Pick<CachedEntry, "dev" | "ino" | "size" | "mtimeMs" | "ctimeMs">,
): boolean {
  return (
    stat.dev === stamp.dev &&
    stat.ino === stamp.ino &&
    stat.size === stamp.size &&
    stat.mtimeMs === stamp.mtimeMs &&
    stat.ctimeMs === stamp.ctimeMs
  );
}

const READ_FLAGS = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;

function checkCanonicalFile(file: string, allowedRoots: string[]): void {
  const realFile = realpath(file);
  if (!isPathInsideAnyRoot(allowedRoots, realFile)) {
    throw new Error(`Skill file escapes configured roots (${realFile})`);
  }
  if (realFile !== file) throw new Error("Skill file changed during discovery");
}

function readSkillFile(
  file: string,
  stat: fs.Stats,
  allowedRoots: string[],
  buffer: Buffer,
): string {
  const fd = fs.openSync(file, READ_FLAGS);
  try {
    const opened = fs.fstatSync(fd);
    const rejection = fileRejection(opened);
    if (rejection) throw new Error(rejection);
    if (!fileMatches(opened, stat)) {
      throw new Error("Skill file changed during discovery");
    }
    // Check the path after opening and before reading. The final component
    // may not be a symlink, and a changed ancestor must not redirect a read.
    checkCanonicalFile(file, allowedRoots);

    let length = 0;
    while (length < opened.size) {
      const read = fs.readSync(fd, buffer, length, opened.size - length, null);
      if (read === 0) break;
      length += read;
    }
    if (length !== opened.size || !fileMatches(fs.fstatSync(fd), opened)) {
      throw new Error("Skill file changed while reading");
    }
    return buffer.toString("utf8", 0, length);
  } finally {
    fs.closeSync(fd);
  }
}

function parseSkillFile(
  hit: SkillHit,
  allowedRoots: string[],
  issues: ScanIssue[],
  resolveTrust: (target: { sourcePath?: string; skillFile?: string }) => TrustState,
  cached: CachedEntry | undefined,
  freshEntries: CachedEntry[] | undefined,
  readBuffer: Buffer,
): SkillRecord | null {
  const file = hit.filePath;
  const sourcePath = path.dirname(file);
  try {
    const stat = fs.lstatSync(file);
    const rejection = fileRejection(stat);
    if (rejection) throw new Error(rejection);

    let metadata: CachedEntry;
    if (cached && fileMatches(stat, cached)) {
      checkCanonicalFile(file, allowedRoots);
      metadata = cached;
    } else {
      const parsed = parseSkillContent(readSkillFile(file, stat, allowedRoots, readBuffer));
      if (!parsed.ok) throw new Error(parsed.reason);
      const { size, mtimeMs, ctimeMs, dev, ino } = stat;
      metadata = {
        file,
        sourcePath,
        rootPath: hit.root.path,
        size,
        mtimeMs,
        ctimeMs,
        dev,
        ino,
        ...parsed.value,
      };
    }

    const {
      id,
      name,
      description,
      category,
      tags,
      contentHash,
      estimatedTokens,
      extraFrontmatter,
    } = metadata;
    const record: SkillRecord = {
      id,
      name,
      description,
      tags,
      sourcePath,
      skillFile: file,
      scope: hit.root.scope,
      trust: resolveTrust({ sourcePath, skillFile: file }),
      contentHash,
      estimatedTokens,
      extraFrontmatter,
      ...(category !== undefined ? { category } : {}),
      ...(hit.root.agent !== undefined ? { agent: hit.root.agent } : {}),
    };
    if (freshEntries && metadata.lexical === null) freshEntries.push(metadata);
    else if (freshEntries) {
      const lexical = indexMetadata(record, metadata.lexical);
      freshEntries.push(lexical === metadata.lexical ? metadata : { ...metadata, lexical });
    }
    return record;
  } catch (err) {
    issues.push({ path: file, reason: errorMessage(err) });
    return null;
  }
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

function isSafeCustomIndexPath(indexPath: string, homeDir: string): boolean {
  const stateDir = path.resolve(resolveStateDir(homeDir));
  let directory = path.dirname(path.resolve(indexPath));
  try {
    // An override nested in the app state dir must respect the same boundary
    // as the default cache. Other overrides retain their explicit base path.
    while (isPathInsideAnyRoot([stateDir], directory)) {
      const stat = fs.lstatSync(directory, { throwIfNoEntry: false });
      if (stat && !stat.isDirectory()) return false;
      directory = path.dirname(directory);
    }
    return true;
  } catch {
    return false;
  }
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
    /** Exact lookup must not share the ordinary inventory cache or native precedence. */
    vaultOnly?: boolean;
    /** Narrow native admission checks to one canonical vault folder before reading bodies. */
    vaultFolderId?: string;
    openCodeLocalOnly?: boolean;
    /** Override the cache location; defaults to `<homeDir>/.hey-hi-hello/index.json`. */
    indexPath?: string;
  } = {},
): ScanResult {
  const start = performance.now();
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? os.homedir();
  const config = options.config ?? DEFAULT_CONFIG;
  const discovery = options.vaultOnly
    ? config.vault.enabled
      ? [{ path: resolveVaultPath(config, homeDir), scope: "vault" as const }]
      : []
    : getDefaultDiscoveryRoots(cwd, options.customPaths ?? [], homeDir, {
        enabled: config.vault.enabled,
        path: resolveVaultPath(config, homeDir),
      });
  const roots = options.openCodeLocalOnly
    ? discovery.filter(
        (r) => r.scope !== "vault" && (!r.agent || r.agent === "opencode" || r.agent === "claude"),
      )
    : discovery;
  const issues: ScanIssue[] = [];

  for (const root of roots) {
    if (root.scope === "global" && !fs.existsSync(root.path)) {
      issues.push({
        path: root.path,
        reason: "Configured custom root does not exist",
      });
    }
  }

  const vault = options.openCodeLocalOnly
    ? tryRealpath(resolveVaultPath(config, homeDir))
    : undefined;
  const resolvedRoots = resolveRoots(roots, cwd, homeDir, issues).filter((entry) => {
    // A native alias may point into the vault or encompass it. Neither
    // location authorizes a vault read in a local catalog preview.
    if (
      !vault ||
      (!isInsideOrEqual(vault, entry.realPath) && !isInsideOrEqual(entry.realPath, vault))
    )
      return true;
    issues.push({ path: entry.root.path, reason: "Local root overlaps the vault" });
    return false;
  });
  const allowedRoots = resolvedRoots.map((entry) => entry.realPath);

  const useCache =
    !options.vaultOnly &&
    !options.openCodeLocalOnly &&
    (options.useCache ?? true) &&
    (options.indexPath === undefined || isSafeCustomIndexPath(options.indexPath, homeDir));
  const indexPath = options.indexPath ?? resolveIndexPath(homeDir);
  const scanSignature = useCache
    ? computeScanSignature(resolvedRoots.map((entry) => entry.root))
    : "";
  const existing = useCache ? loadIndex(indexPath) : null;
  const reusable = existing !== null && existing.scanSignature === scanSignature ? existing : null;

  const byPhysicalFile = new Map<string, SkillHit>();
  for (const entry of resolvedRoots) {
    collectSkillFiles(allowedRoots, entry, byPhysicalFile, issues);
  }

  const cachedEntries = new Map(reusable?.entries.map((entry) => [entry.file, entry]));
  const freshEntries = useCache ? ([] as CachedEntry[]) : undefined;
  const readBuffer = Buffer.allocUnsafe(MAX_SKILL_BYTES);

  const chosenHits = Array.from(byPhysicalFile.values());
  const compareFiles = fileOrder(chosenHits);
  chosenHits.sort(
    (left, right) =>
      SCOPE_PRECEDENCE[left.root.scope] - SCOPE_PRECEDENCE[right.root.scope] ||
      compareFiles(left.filePath, right.filePath),
  );

  const byId = new Map<string, SkillRecord>();
  const droppedRecords: SkillRecord[] = [];
  const { disabled_directories, trusted_directories, default_trust } = config.safety;
  const resolveTrust =
    disabled_directories.length === 0 && trusted_directories.length === 0
      ? () => default_trust
      : createTrustResolver(config, { homeDir });

  for (const hit of chosenHits) {
    if (
      options.vaultOnly &&
      options.vaultFolderId &&
      path.basename(path.dirname(hit.filePath)) !== options.vaultFolderId
    )
      continue;
    const record = parseSkillFile(
      hit,
      allowedRoots,
      issues,
      resolveTrust,
      cachedEntries.get(hit.filePath),
      freshEntries,
      readBuffer,
    );
    if (!record) continue;

    // OpenCode uses the folder name as its case-sensitive ID. Keep this
    // isolated from the shared index and the normal name-based inventory.
    if (options.openCodeLocalOnly) record.id = path.basename(record.sourcePath);
    const existing = byId.get(record.id);
    if (!existing) {
      byId.set(record.id, record);
      continue;
    }

    if (compareRecords(record, existing) < 0) {
      droppedRecords.push(existing);
      byId.set(record.id, record);
    } else {
      droppedRecords.push(record);
    }
  }

  if (
    freshEntries &&
    (reusable === null ||
      freshEntries.length !== cachedEntries.size ||
      freshEntries.some((entry) => cachedEntries.get(entry.file) !== entry))
  ) {
    try {
      if (options.indexPath === undefined || isSafeCustomIndexPath(indexPath, homeDir)) {
        saveIndex(indexPath, {
          version: INDEX_VERSION,
          updatedAt: new Date().toISOString(),
          scanSignature,
          roots: [],
          entries: freshEntries,
        });
      }
    } catch {
      // A cache that cannot be written is a performance problem, never a
      // correctness one: the next run rebuilds it.
    }
  }

  const skills = Array.from(byId.values());
  const compareIds = idOrder(skills);
  skills.sort((left, right) => compareIds(left.id, right.id));
  const collisions: ScanCollision[] = [];
  for (const dropped of droppedRecords) {
    const kept = byId.get(dropped.id);
    if (!kept) continue;
    collisions.push({
      ...(options.openCodeLocalOnly && {
        sameContentAndTrust:
          kept.contentHash === dropped.contentHash && kept.trust === dropped.trust,
      }),
      skillId: kept.id,
      keptPath: kept.skillFile,
      keptScope: kept.scope,
      droppedPath: dropped.skillFile,
      droppedScope: dropped.scope,
    });
  }

  return {
    ok: true,
    skills,
    checkedRoots: resolvedRoots.map((entry) => entry.root),
    collisions,
    issues,
    scanMs: Number((performance.now() - start).toFixed(2)),
  };
}
