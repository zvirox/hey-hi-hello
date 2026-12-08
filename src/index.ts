import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DiscoveryRoot } from "./types.js";

/** The compatible on-disk envelope shared with older installed hooks. */
export const INDEX_VERSION = 2;

/** State directory name under the user's home. */
export const STATE_DIR_NAME = ".hey-hi-hello";

export const INDEX_FILE_NAME = "index.json";

/** Hard cap on the cache file. A larger index is discarded, not trusted. */
export const MAX_INDEX_BYTES = 8 * 1024 * 1024;

export interface CachedEntry {
  file: string;
  sourcePath: string;
  rootPath: string;
  size: number;
  mtimeMs: number;
  /** Older writers omit these fields. Their metadata is read again from disk. */
  ctimeMs?: number;
  dev?: number;
  ino?: number;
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
  /** Older readers expect this array. Current discovery always walks the roots. */
  roots: unknown[];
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

function isCachedEntry(value: unknown): value is CachedEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<CachedEntry>;
  return (
    typeof entry.file === "string" &&
    typeof entry.sourcePath === "string" &&
    typeof entry.rootPath === "string" &&
    Number.isFinite(entry.size) &&
    Number.isFinite(entry.mtimeMs) &&
    (entry.ctimeMs === undefined || Number.isFinite(entry.ctimeMs)) &&
    (entry.dev === undefined || Number.isFinite(entry.dev)) &&
    (entry.ino === undefined || Number.isFinite(entry.ino)) &&
    typeof entry.contentHash === "string" &&
    typeof entry.id === "string" &&
    typeof entry.name === "string" &&
    typeof entry.description === "string" &&
    (entry.category === undefined || typeof entry.category === "string") &&
    Number.isFinite(entry.estimatedTokens) &&
    Array.isArray(entry.tags) &&
    entry.tags.every((tag) => typeof tag === "string") &&
    typeof entry.extraFrontmatter === "object" &&
    entry.extraFrontmatter !== null &&
    !Array.isArray(entry.extraFrontmatter)
  );
}

export function loadIndex(indexPath: string): IndexDocument | null {
  try {
    const stat = fs.statSync(indexPath, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > MAX_INDEX_BYTES) return null;
    const parsed: unknown = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;

    const candidate = parsed as Partial<IndexDocument>;
    if (candidate.version !== INDEX_VERSION || typeof candidate.scanSignature !== "string") {
      return null;
    }
    if (
      !Array.isArray(candidate.roots) ||
      !Array.isArray(candidate.entries) ||
      !candidate.entries.every(isCachedEntry)
    ) {
      return null;
    }
    return {
      version: candidate.version,
      updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : "",
      scanSignature: candidate.scanSignature,
      roots: candidate.roots,
      entries: candidate.entries,
    };
  } catch {
    return null;
  }
}

/** Atomic write: a crash leaves the previous index or the new one, never half. */
export function saveIndex(indexPath: string, document: IndexDocument): void {
  const serialized = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(serialized) > MAX_INDEX_BYTES) return;

  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  const temporary = `${indexPath}.${randomUUID()}.tmp`;
  const fd = fs.openSync(temporary, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, serialized, "utf8");
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, indexPath);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
