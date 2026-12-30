import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { backupPathWithStamp, privateReplace } from "./private-state.js";
import type { AgentType } from "./types.js";
import { VaultError } from "./vault-transaction.js";

/** The router's own entry skill is never moved. */
export const ENTRY_SKILL_ID = "hey-hi-hello";

export const VAULT_MANIFEST_VERSION = 1;

export function isArchiveId(id: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
}

export interface VaultManifestEntry {
  skillId: string;
  agent: AgentType;
  originalPath: string;
  vaultPath: string;
  movedAt: string;
  archiveId?: string;
  contentHash: string;
  kind: "directory" | "symlink";
  /** Present only for symlinked skills: the link target that was recorded. */
  linkTarget?: string;
}

export interface VaultManifest {
  version: number;
  entries: VaultManifestEntry[];
}

export function resolveVaultDir(homeDir: string = os.homedir()): string {
  return path.join(homeDir, ".hey-hi-hello", "vault");
}

export function resolveManifestPath(
  homeDir: string = os.homedir(),
  vaultDir: string = resolveVaultDir(homeDir),
): string {
  return path.join(vaultDir, "manifest.json");
}

type ManifestMigration = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * Upgrade steps keyed by the version they upgrade FROM. A future manifest
 * format change adds one step here (plus a test fixture of the previous
 * version — see CONTRIBUTING.md) instead of stranding existing vaults.
 * v0 → v1 is identity-plus-version: v1 entries already carry every field
 * the current shape validates.
 */
const MANIFEST_MIGRATIONS: Record<number, ManifestMigration> = {
  0: (raw) => ({ ...raw, version: 1 }),
};

function manifestVersionOf(raw: unknown): number {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const version = (raw as { version?: unknown }).version;
    if (typeof version === "number") return version;
  }
  return 0;
}

/**
 * Validate a parsed manifest of any known older version and migrate it to
 * the current one, in memory. A newer manifest (written by a newer
 * hey-hi-hello) is refused with an update hint rather than misread.
 */
export function migrateManifest(raw: unknown, manifestPath: string): VaultManifest {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new VaultError(`${manifestPath} must contain a JSON object.`);
  }
  let candidate = raw as Record<string, unknown>;
  let version = manifestVersionOf(candidate);
  if (version > VAULT_MANIFEST_VERSION) {
    throw new VaultError(
      `${manifestPath} was written by a newer hey-hi-hello (manifest version ${version}; this version supports up to ${VAULT_MANIFEST_VERSION}). Run \`hey-hi-hello update\` or install the newer release, then retry.`,
    );
  }
  while (version < VAULT_MANIFEST_VERSION) {
    const step = MANIFEST_MIGRATIONS[version];
    if (step === undefined) {
      throw new VaultError(
        `${manifestPath} has an unsupported shape (expected version ${VAULT_MANIFEST_VERSION}).`,
      );
    }
    candidate = step(candidate);
    version++;
  }
  if (!Array.isArray(candidate.entries)) {
    throw new VaultError(
      `${manifestPath} has an unsupported shape (expected version ${VAULT_MANIFEST_VERSION}).`,
    );
  }
  const entries = candidate.entries as VaultManifestEntry[];
  for (const entry of entries) {
    const value = entry as Partial<VaultManifestEntry> | null;
    if (
      typeof value !== "object" ||
      value === null ||
      typeof value.skillId !== "string" ||
      typeof value.originalPath !== "string" ||
      typeof value.vaultPath !== "string" ||
      typeof value.contentHash !== "string" ||
      (value.archiveId !== undefined &&
        (typeof value.archiveId !== "string" || !isArchiveId(value.archiveId))) ||
      (value.kind !== "directory" && value.kind !== "symlink")
    ) {
      throw new VaultError(`${manifestPath} contains a malformed entry.`);
    }
  }
  return { version: VAULT_MANIFEST_VERSION, entries };
}

function readManifestFile(
  manifestPath: string,
): { raw: string; parsed: unknown; manifest: VaultManifest } | null {
  let raw: string;
  try {
    raw = fs.readFileSync(manifestPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new VaultError(`Cannot read ${manifestPath}: ${String(err)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new VaultError(`${manifestPath} is not valid JSON; refusing to touch the vault.`);
  }
  return { raw, parsed, manifest: migrateManifest(parsed, manifestPath) };
}

export function loadManifest(manifestPath: string): VaultManifest {
  // Read-only migration: older manifests load fine for status/doctor/restore
  // planning, but nothing is written here. ensureManifestMigrated persists.
  return (
    readManifestFile(manifestPath)?.manifest ?? { version: VAULT_MANIFEST_VERSION, entries: [] }
  );
}

/**
 * Load the manifest for a mutating vault command, persisting any needed
 * migration first: the original file is backed up (`manifest.json.bak-*`,
 * mode 0600) and the migrated manifest written atomically, so an upgrade
 * never strands or silently rewrites a vault.
 */
export function ensureManifestMigrated(manifestPath: string): VaultManifest {
  const loaded = readManifestFile(manifestPath);
  if (!loaded) return { version: VAULT_MANIFEST_VERSION, entries: [] };
  if (manifestVersionOf(loaded.parsed) < VAULT_MANIFEST_VERSION) {
    const backupPath = backupPathWithStamp(manifestPath);
    fs.writeFileSync(backupPath, loaded.raw, { encoding: "utf8", mode: 0o600, flag: "wx" });
    saveManifest(manifestPath, loaded.manifest);
  }
  return loaded.manifest;
}

/** Atomic: a crash leaves the previous manifest or the new one, never half. */
export function saveManifest(manifestPath: string, manifest: VaultManifest): void {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  privateReplace(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

// Find the recorded folder containing a target, including nested skills.
export function containingFolder<T>(folders: ReadonlyMap<string, T>, target: string) {
  for (let dir = target; dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const value = folders.get(dir);
    if (value) return { dir, value };
  }
}

/**
 * Directory whose `SKILL.md` describes a vaulted skill.
 *
 * A symlinked skill is stored as a link with its original target text, so it
 * can dangle once the shared target is vaulted as well. Resolve the target
 * against the original folder, then map it to that skill's vault path when the
 * manifest owns it. Targets outside the vault (a project folder, an unmoved
 * skill) are read where they are.
 */
export function resolveVaultSkillDir(
  entry: VaultManifestEntry,
  byOriginalPath: ReadonlyMap<string, VaultManifestEntry>,
): string {
  const seen = new Set<string>();
  let current = entry;
  let suffix = "";

  for (;;) {
    if (current.kind === "directory") return path.join(current.vaultPath, suffix);

    let target: string;
    try {
      target = fs.readlinkSync(current.vaultPath);
    } catch {
      return current.vaultPath;
    }

    const resolved = path.resolve(path.dirname(current.originalPath), target, suffix);
    if (seen.has(current.originalPath)) return current.vaultPath;
    seen.add(current.originalPath);
    const owner = containingFolder(byOriginalPath, resolved);
    if (!owner) return resolved;
    suffix = path.relative(owner.dir, resolved);
    current = owner.value;
  }
}
