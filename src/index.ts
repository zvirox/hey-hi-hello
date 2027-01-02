import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EXTRA_DEPTH,
  MAX_EXTRA_ENTRIES,
  MAX_EXTRA_VALUES,
  MAX_NAME_LENGTH,
  MAX_SKILL_BYTES,
  MAX_SKILL_ID_LENGTH,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  isSafeFrontmatterKey,
} from "./parser.js";
import type { DiscoveryRoot } from "./types.js";

/** The compatible on-disk envelope shared with older installed hooks. */
export const INDEX_VERSION = 2;

// Invalidate parsed metadata when parser rules change without changing the
// envelope that older hooks and diagnostics can read.
const PARSER_REVISION = 1;

/** State directory name under the user's home. */
export const STATE_DIR_NAME = ".hey-hi-hello";

export const INDEX_FILE_NAME = "index.json";

/** Hard cap on the cache file. A larger index is discarded, not trusted. */
export const MAX_INDEX_BYTES = 8 * 1024 * 1024;

export interface CachedEntry {
  /** Optional derived data, independently checked before reuse. */
  lexical?: unknown;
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
    .update(JSON.stringify({ version: INDEX_VERSION, parserRevision: PARSER_REVISION, shape }))
    .digest("hex")}`;
}

function hasBoundedExtraFrontmatter(value: object): boolean {
  let remainingValues = MAX_EXTRA_VALUES;
  function check(item: unknown, depth: number): boolean {
    if (--remainingValues < 0) return false;
    if (typeof item === "number") return Number.isFinite(item);
    if (item === null || typeof item === "string" || typeof item === "boolean") return true;
    if (typeof item !== "object" || depth >= MAX_EXTRA_DEPTH) return false;
    if (Array.isArray(item)) {
      return item.length <= MAX_EXTRA_ENTRIES && item.every((child) => check(child, depth + 1));
    }
    const keys = Object.keys(item);
    return (
      keys.length <= MAX_EXTRA_ENTRIES &&
      keys.every(
        (key) =>
          isSafeFrontmatterKey(key) && check((item as Record<string, unknown>)[key], depth + 1),
      )
    );
  }
  return check(value, 0);
}

function isCachedEntry(value: unknown): value is CachedEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<CachedEntry>;
  return (
    typeof entry.file === "string" &&
    typeof entry.sourcePath === "string" &&
    typeof entry.rootPath === "string" &&
    typeof entry.size === "number" &&
    Number.isInteger(entry.size) &&
    entry.size >= 0 &&
    entry.size <= MAX_SKILL_BYTES &&
    Number.isFinite(entry.mtimeMs) &&
    (entry.ctimeMs === undefined || Number.isFinite(entry.ctimeMs)) &&
    (entry.dev === undefined || Number.isFinite(entry.dev)) &&
    (entry.ino === undefined || Number.isFinite(entry.ino)) &&
    typeof entry.contentHash === "string" &&
    typeof entry.id === "string" &&
    entry.id.length <= MAX_SKILL_ID_LENGTH &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id) &&
    typeof entry.name === "string" &&
    entry.name.length > 0 &&
    entry.name.length <= MAX_NAME_LENGTH &&
    typeof entry.description === "string" &&
    entry.description.length > 0 &&
    entry.description.length <= MAX_DESCRIPTION_LENGTH &&
    (entry.category === undefined ||
      (typeof entry.category === "string" && entry.category.length <= MAX_CATEGORY_LENGTH)) &&
    typeof entry.estimatedTokens === "number" &&
    Number.isInteger(entry.estimatedTokens) &&
    entry.estimatedTokens >= 0 &&
    entry.estimatedTokens <= MAX_SKILL_BYTES &&
    Array.isArray(entry.tags) &&
    entry.tags.length <= MAX_TAGS &&
    entry.tags.every((tag) => typeof tag === "string" && tag.length <= MAX_TAG_LENGTH) &&
    typeof entry.extraFrontmatter === "object" &&
    entry.extraFrontmatter !== null &&
    !Array.isArray(entry.extraFrontmatter) &&
    hasBoundedExtraFrontmatter(entry.extraFrontmatter)
  );
}

const READ_FLAGS = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;

function cacheDirectoryStat(directory: string): fs.Stats | undefined {
  const stat = fs.lstatSync(directory, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw new Error("Unsafe index directory");
  return stat;
}

/** Identify an atomic replacement without following a linked state directory. */
export function cacheGeneration(indexPath: string): string {
  if (!cacheDirectoryStat(path.dirname(indexPath))) return "missing";
  const stat = fs.lstatSync(indexPath, { bigint: true, throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1n)) throw new Error("Unsafe cache file");
  return stat ? `${stat.dev}:${stat.ino}:${stat.ctimeNs}:${stat.size}` : "missing";
}

export function readCacheFile(indexPath: string, maxBytes: number): string | null {
  if (!cacheDirectoryStat(path.dirname(indexPath))) return null;
  const stat = fs.lstatSync(indexPath, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > maxBytes) return null;

  const fd = fs.openSync(indexPath, READ_FLAGS);
  try {
    const opened = fs.fstatSync(fd);
    if (
      !opened.isFile() ||
      opened.size > maxBytes ||
      opened.dev !== stat.dev ||
      opened.ino !== stat.ino
    ) {
      return null;
    }

    const buffer = Buffer.allocUnsafe(opened.size);
    let length = 0;
    while (length < buffer.length) {
      const read = fs.readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) return null;
      length += read;
    }
    const after = fs.fstatSync(fd);
    if (
      after.size !== opened.size ||
      after.mtimeMs !== opened.mtimeMs ||
      after.ctimeMs !== opened.ctimeMs
    ) {
      return null;
    }
    return buffer.toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

export function loadIndex(indexPath: string): IndexDocument | null {
  try {
    const content = readCacheFile(indexPath, MAX_INDEX_BYTES);
    if (content === null) return null;
    const parsed: unknown = JSON.parse(content);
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

export function saveIndex(indexPath: string, document: IndexDocument): void {
  const serialized = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(serialized) <= MAX_INDEX_BYTES) {
    publishCache(indexPath, serialized);
    return;
  }
  // Keep parsed metadata reusable even when the optional stems exceed the
  // byte budget. Null prevents an identical oversized rewrite on every scan.
  const entries = document.entries.map((entry) => ({ ...entry, lexical: null }));
  writeCacheFile(indexPath, { ...document, entries }, MAX_INDEX_BYTES);
}

/** Return true only after publishing a complete generation by atomic rename. */
export function writeCacheFile(
  indexPath: string,
  document: unknown,
  maxBytes: number,
  generation?: string,
): boolean {
  const serialized = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(serialized) > maxBytes) return false;
  return publishCache(indexPath, serialized, generation);
}

function publishCache(indexPath: string, serialized: string, generation?: string): boolean {
  const directory = path.dirname(path.resolve(indexPath));
  let expected = cacheDirectoryStat(directory);
  if (!expected) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    expected = cacheDirectoryStat(directory);
  }
  if (!expected) return false;
  const { dev, ino } = expected;

  function directoryUnchanged(): boolean {
    const current = fs.lstatSync(directory, { throwIfNoEntry: false });
    return current?.isDirectory() === true && current.dev === dev && current.ino === ino;
  }

  const destination = path.join(directory, path.basename(indexPath));
  const temporary = `${destination}.${randomUUID()}.tmp`;
  if (!directoryUnchanged()) return false;
  const fd = fs.openSync(temporary, "wx", 0o600);
  let published = false;
  try {
    try {
      fs.writeFileSync(fd, serialized, "utf8");
    } finally {
      fs.closeSync(fd);
    }
    if (!directoryUnchanged()) return false;
    if (generation !== undefined && cacheGeneration(destination) !== generation) return false;
    fs.renameSync(temporary, destination);
    published = true;
    return true;
  } finally {
    if (!published && directoryUnchanged()) fs.rmSync(temporary, { force: true });
  }
}
