import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AgentType, DiscoveryRoot, SkillScope } from "./types.js";

/** Bumped whenever the cached shape or the discovery rules change. */
export const INDEX_VERSION = 1;

/** State directory name under the user's home. */
export const STATE_DIR_NAME = ".hey-hi-hello";

export const INDEX_FILE_NAME = "index.json";

/** Hard cap on the cache file. A larger index is discarded, not trusted. */
export const MAX_INDEX_BYTES = 8 * 1024 * 1024;

export interface CachedDirectory {
  path: string;
  mtimeMs: number;
  size: number;
}

export interface CachedRoot {
  rootPath: string;
  scope: SkillScope;
  agent?: AgentType;
  /** Every directory visited, with the mtime/size that makes the list valid. */
  dirs: CachedDirectory[];
  /**
   * The hits this root produced, in discovery order. Storing the whole hit
   * (not just paths) is what lets a warm run rebuild the same winner set
   * without re-walking, including the `viaSymlink` flag.
   */
  hits: CachedHit[];
}

export interface CachedHit {
  filePath: string;
  viaSymlink: boolean;
  /** Configured root path this hit was discovered through. */
  rootPath: string;
}

export interface CachedEntry {
  file: string;
  sourcePath: string;
  rootPath: string;
  mtimeMs: number;
  size: number;
  contentHash: string;
  id: string;
  name: string;
  description: string;
  category?: string;
  tags: string[];
  estimatedTokens: number;
  extraFrontmatter: Record<string, unknown>;
}

export interface IndexDocument {
  version: number;
  updatedAt: string;
  /** Hash of the resolved root set; a different inventory shape rebuilds. */
  scanSignature: string;
  roots: CachedRoot[];
  entries: CachedEntry[];
}

export function resolveStateDir(homeDir: string = os.homedir()): string {
  return path.join(homeDir, STATE_DIR_NAME);
}

export function resolveIndexPath(homeDir: string = os.homedir()): string {
  return path.join(resolveStateDir(homeDir), INDEX_FILE_NAME);
}

/**
 * Fingerprint of the inventory shape. Two runs with identical roots reuse the
 * cache; adding a `--custom` directory or changing `--cwd` rebuilds it.
 */
export function computeScanSignature(roots: DiscoveryRoot[]): string {
  const shape = roots
    .map((root) => ({
      path: path.resolve(root.path),
      scope: root.scope,
      agent: root.agent ?? null,
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
  return `sha256:${createHash("sha256")
    .update(JSON.stringify({ version: INDEX_VERSION, shape }))
    .digest("hex")}`;
}

export function loadIndex(indexPath: string): IndexDocument | null {
  let raw: string;
  try {
    const stat = fs.statSync(indexPath);
    if (!stat.isFile() || stat.size > MAX_INDEX_BYTES) return null;
    raw = fs.readFileSync(indexPath, "utf8");
  } catch {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const candidate = parsed as Partial<IndexDocument>;
  if (candidate.version !== INDEX_VERSION) return null;
  if (typeof candidate.scanSignature !== "string") return null;
  if (!Array.isArray(candidate.roots) || !Array.isArray(candidate.entries)) return null;

  return {
    version: candidate.version,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : "",
    scanSignature: candidate.scanSignature,
    roots: candidate.roots,
    entries: candidate.entries,
  };
}

/** Atomic write: a crash leaves the previous index or the new one, never half. */
export function saveIndex(indexPath: string, document: IndexDocument): void {
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  const temporary = `${indexPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(document)}\n`, "utf8");
  fs.renameSync(temporary, indexPath);
}

/**
 * Reuse a cached root's discovery only when every directory still has the
 * recorded mtime and size. Directory mtime is the invalidation signal for
 * additions, removals, and renames anywhere in that subtree, so a warm run
 * never has to walk the tree to trust the cached file list.
 */
export function canReuseRoot(cached: CachedRoot): boolean {
  for (const dir of cached.dirs) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(dir.path);
    } catch {
      return false;
    }
    if (!stat.isDirectory()) return false;
    if (stat.mtimeMs !== dir.mtimeMs || stat.size !== dir.size) return false;
  }
  return true;
}

export function findCachedRoot(document: IndexDocument, rootPath: string): CachedRoot | undefined {
  return document.roots.find((entry) => entry.rootPath === rootPath);
}

export function findCachedEntry(
  document: IndexDocument,
  filePath: string,
): CachedEntry | undefined {
  return document.entries.find((entry) => entry.file === filePath);
}

export function directoryStamp(directoryPath: string): CachedDirectory | null {
  try {
    const stat = fs.statSync(directoryPath);
    if (!stat.isDirectory()) return null;
    return { path: directoryPath, mtimeMs: stat.mtimeMs, size: stat.size };
  } catch {
    return null;
  }
}

export function fileStamp(filePath: string): { mtimeMs: number; size: number } | null {
  try {
    const stat = fs.statSync(filePath);
    return { mtimeMs: stat.mtimeMs, size: stat.size };
  } catch {
    return null;
  }
}
