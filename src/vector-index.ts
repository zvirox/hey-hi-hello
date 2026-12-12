import { createHash } from "node:crypto";
import path from "node:path";
import { cacheGeneration, readCacheFile, resolveStateDir, writeCacheFile } from "./index.js";
import type { SemanticProvider } from "./semantic.js";
import type { SkillRecord } from "./types.js";

const BATCH_SIZE = 32;
const VERSION = 1;
// A thousand 384-dimensional vectors take about 8 MiB as JSON doubles.
const MAX_VECTOR_BYTES = 32 * 1024 * 1024;

interface Entry {
  id: string;
  key: string;
  vector: number[];
}

interface Input {
  id: string;
  contentHash: string;
  text: string;
}

export interface VectorIndex {
  search(query: readonly number[], limit: number): Array<{ id: string; similarity: number }>;
  reused: number;
  embedded: number;
  /** A complete cache hit or a successful write. Forced rebuilds always require a write. */
  persisted: boolean;
}

export function vectorIndexPath(homeDir: string): string {
  return path.join(resolveStateDir(homeDir), "vectors.json");
}

function metadata(skill: SkillRecord): string {
  return [skill.name, skill.category, ...skill.tags, skill.description].filter(Boolean).join("\n");
}

function fingerprint(parts: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

// Bind the stored vector to its source so a swapped or damaged unit vector is a miss.
function entryKey(input: Input, vector: number[]): string {
  return fingerprint([input.id, input.contentHash, input.text, vector]);
}

function isUnitVector(value: unknown, dimensions: number): value is number[] {
  if (!Array.isArray(value) || value.length !== dimensions) return false;
  let squared = 0;
  for (const component of value) {
    if (!Number.isFinite(component)) return false;
    squared += component * component;
  }
  return Math.abs(squared - 1) < 1e-10;
}

function loadEntries(
  file: string,
  signature: string,
  dimensions: number,
): Map<string, Entry> | null {
  try {
    const raw = readCacheFile(file, MAX_VECTOR_BYTES);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (
      saved?.version !== VERSION ||
      saved.signature !== signature ||
      !Array.isArray(saved.entries)
    ) {
      return null;
    }
    const entries = new Map<string, Entry>();
    for (const row of saved.entries) {
      if (
        typeof row?.id !== "string" ||
        typeof row.key !== "string" ||
        entries.has(row.id) ||
        !isUnitVector(row.vector, dimensions)
      ) {
        return null;
      }
      entries.set(row.id, { id: row.id, key: row.key, vector: row.vector });
    }
    return entries;
  } catch {
    return null;
  }
}

function normalize(vector: readonly number[] | undefined, dimensions: number): number[] {
  if (!Array.isArray(vector) || vector.length !== dimensions) {
    throw new Error("Unexpected vector dimensions");
  }
  // Scale first so even very large or subnormal finite coordinates have a usable norm.
  let scale = 0;
  for (const value of vector) {
    if (!Number.isFinite(value)) throw new Error("Non-finite vector component");
    scale = Math.max(scale, Math.abs(value));
  }
  if (!scale) throw new Error("Zero-length vector");
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + (value / scale) ** 2, 0));
  return vector.map((value) => value / scale / norm);
}

function searcher(entries: Entry[], dimensions: number): VectorIndex["search"] {
  return (query, limit) => {
    const unit = normalize(query, dimensions);
    if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("Invalid vector search limit");
    if (limit === 0) return [];
    const hits = [];
    for (const { id, vector } of entries) {
      const dot = vector.reduce((sum, value, i) => sum + value * (unit[i] ?? 0), 0);
      hits.push({ id, similarity: Math.max(-1, Math.min(1, dot)) });
    }
    hits.sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id, "en"));
    return hits.slice(0, limit);
  };
}

export async function buildVectorIndex(
  skills: readonly SkillRecord[],
  provider: SemanticProvider,
  options: { homeDir: string; rebuild?: boolean; signal?: AbortSignal },
): Promise<VectorIndex> {
  const { signal } = options;
  signal?.throwIfAborted();
  const { dimensions } = provider;
  if (!Number.isSafeInteger(dimensions) || dimensions <= 0) {
    throw new Error("Invalid embedding dimensions");
  }
  const file = vectorIndexPath(options.homeDir);
  const signature = fingerprint([
    provider.model,
    provider.revision,
    provider.tokenizer,
    provider.pooling,
    dimensions,
  ]);
  let generation: string | undefined;
  try {
    generation = cacheGeneration(file);
  } catch {
    // An inaccessible or redirected state directory disables persistence.
  }
  const cached =
    options.rebuild || generation === undefined ? null : loadEntries(file, signature, dimensions);
  const entries: Entry[] = [];
  const pending: Input[] = [];
  const ids = new Set<string>();
  for (const skill of skills) {
    const { id, contentHash } = skill;
    if (ids.has(id)) throw new Error("Duplicate skill ID in vector index");
    ids.add(id);
    const input = { id, contentHash, text: metadata(skill) };
    const hit = cached?.get(id);
    if (hit && hit.key === entryKey(input, hit.vector)) entries.push(hit);
    else pending.push(input);
  }
  const reused = entries.length;
  await provider.ready?.();
  signal?.throwIfAborted();
  for (let start = 0; start < pending.length; start += BATCH_SIZE) {
    const batch = pending.slice(start, start + BATCH_SIZE);
    const rows = await provider.embed(batch.map((item) => item.text));
    signal?.throwIfAborted();
    if (!Array.isArray(rows) || rows.length !== batch.length) {
      throw new Error("Unexpected embedding count");
    }
    for (const [i, input] of batch.entries()) {
      const vector = normalize(rows[i], dimensions);
      entries.push({ id: input.id, key: entryKey(input, vector), vector });
    }
  }
  let persisted = pending.length === 0 && cached?.size === entries.length;
  if (!persisted && generation !== undefined) {
    // Writers publish complete snapshots only. Skip a late write if another process
    // replaced the file during inference. Every reader checks its own inventory.
    try {
      persisted = writeCacheFile(
        file,
        { version: VERSION, signature, entries },
        MAX_VECTOR_BYTES,
        generation,
      );
    } catch {
      // Cache failures must not prevent searching the validated in-memory snapshot.
    }
  }
  return { search: searcher(entries, dimensions), reused, embedded: pending.length, persisted };
}
