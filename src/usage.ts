import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ConfigError, zod } from "./config.js";
import { resolveStateDir } from "./index.js";
import { MAX_SKILL_BYTES, hashContent } from "./parser.js";
import { checkDirectory, privateRead, privateReplace, withLock } from "./private-state.js";
import { readBoundedFile } from "./project-signals.js";
import type { RankedSkill } from "./types.js";

const MAX_RECORDS = 4096;
const LIMIT = 2 * 1024 * 1024;
function key(directory: string) {
  return createHash("sha256").update(directory).digest("hex");
}
function fingerprint(directory: string) {
  const stat = fs.lstatSync(directory, { bigint: true });
  return key(`${stat.dev}:${stat.ino}:${stat.ctimeNs}`);
}
function read(home: string) {
  try {
    return parseState(home);
  } catch {
    throw new ConfigError(
      "Cannot read private usage counters. Check the ownership, permissions and format of ~/.hey-hi-hello/usage.json.",
    );
  }
}
function parseState(home: string) {
  const file = path.join(resolveStateDir(home), "usage.json");
  const raw = checkDirectory(path.dirname(file), false) ? privateRead(file, LIMIT) : undefined;
  const { z } = zod();
  const schema = z
    .object({
      version: z.literal(1),
      records: z
        .array(
          z
            .object({
              id: z.string().regex(/^[a-z0-9-]{1,64}$/),
              key: z.string().regex(/^[0-9a-f]{64}$/),
              directory: z.string().regex(/^[0-9a-f]{64}$/),
              hash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
              lastSelected: z.number().int().positive().max(8640000000000000),
              count: z.number().int().safe().positive(),
            })
            .strict(),
        )
        .max(MAX_RECORDS),
    })
    .strict();
  const result = schema.safeParse(raw ? JSON.parse(raw.toString()) : { version: 1, records: [] });
  if (
    !result.success ||
    new Set(result.data.records.map((r) => r.key)).size !== result.data.records.length
  )
    throw new Error("Invalid usage state");
  return result.data.records;
}
export function usageReport(home = os.homedir()) {
  return read(home).map(({ id, count, lastSelected, key }) => ({ id, count, lastSelected, key }));
}

// Selections are local evidence of interest, never proof that a host loaded a body.
export function recordUsage(selected: readonly RankedSkill[], home = os.homedir()) {
  if (!selected.length || process.env.HEY_HI_HELLO_HOOK_PROBE === "1") return;
  try {
    const dir = resolveStateDir(home);
    checkDirectory(dir, true);
    const file = path.join(dir, "usage.json");
    withLock(`${file}.lock`, 100, () => {
      const rows = new Map(read(home).map((r) => [r.key, r]));
      for (const { skill } of selected) {
        const id = key(skill.sourcePath);
        const previous = rows.get(id);
        rows.set(id, {
          id: skill.id,
          key: id,
          directory: fingerprint(skill.sourcePath),
          hash: skill.contentHash,
          lastSelected: Date.now(),
          count:
            previous?.hash === skill.contentHash
              ? Math.min(Number.MAX_SAFE_INTEGER, previous.count + 1)
              : 1,
        });
      }
      const records = [...rows.values()]
        .sort((a, b) => b.lastSelected - a.lastSelected)
        .slice(0, MAX_RECORDS);
      privateReplace(file, JSON.stringify({ version: 1, records }));
    });
  } catch {
    /* Unavailable accounting must not block routing. */
  }
}

// Missing, changed, unobserved or recently selected entries are never idle.
export function idleFilter(home: string, days: number) {
  const cutoff = Date.now() - days * 86400000;
  const rows = new Map(read(home).map((r) => [r.key, r]));
  return (directory: string) => {
    const row = rows.get(key(directory));
    if (!row || row.lastSelected > cutoff) return false;
    if (row.directory !== fingerprint(directory)) return false;
    const content = readBoundedFile(path.join(directory, "SKILL.md"), MAX_SKILL_BYTES);
    return content !== undefined && hashContent(content) === row.hash;
  };
}

// Recheck under the counter writer lock after journaling. A selection or
// edit during planning must stop the transaction before any path is moved.
export function withIdleTransfer(home: string, days: number, source: string, move: () => void) {
  const dir = resolveStateDir(home);
  checkDirectory(dir, false);
  const moved = withLock(path.join(dir, "usage.json.lock"), 100, () => {
    if (!idleFilter(home, days)(source)) return false;
    move();
    return true;
  });
  if (!moved) throw new Error("Usage state is busy or this skill is no longer idle.");
}
