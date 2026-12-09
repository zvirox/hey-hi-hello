import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentSkillRoots } from "./init.js";
import { parseSkillContent } from "./parser.js";
import type { AgentType } from "./types.js";

/** The router's own entry skill is never moved. */
export const ENTRY_SKILL_ID = "hey-hi-hello";

export const VAULT_MANIFEST_VERSION = 1;

export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultError";
  }
}

export interface VaultManifestEntry {
  skillId: string;
  agent: AgentType;
  originalPath: string;
  vaultPath: string;
  movedAt: string;
  contentHash: string;
  kind: "directory" | "symlink";
  /** Present only for symlinked skills: the link target that was recorded. */
  linkTarget?: string;
}

export interface VaultManifest {
  version: number;
  entries: VaultManifestEntry[];
}

export type VaultItemStatus = "planned" | "moved" | "restored" | "skipped" | "failed";

/**
 * Fixed one-line notice on move dry runs (V2-P0): with a vault, a routing
 * miss does not merely demote a skill, it makes it invisible to the agent.
 */
export const VAULT_DRY_RUN_NOTICE =
  "If routing finds no match, a vaulted skill is not visible to the agent. Keep skills you depend on with --keep <ids...>, or bring one back with vault restore <id>.";

export interface VaultItem {
  skillId: string;
  agent: AgentType;
  kind: "directory" | "symlink";
  from: string;
  to: string;
  status: VaultItemStatus;
  reason?: string;
}

export interface VaultResult {
  ok: boolean;
  action: "move" | "restore";
  /** Dry runs plan and print but change nothing. */
  mode: "dry-run" | "applied";
  vaultPath: string;
  manifestPath: string;
  items: VaultItem[];
  /** Count of items that were (or would be) moved/restored. */
  changed: number;
  /** Non-fatal notes, for example a disabled vault after a move. */
  warnings: string[];
}

export interface NativeSkill {
  skillId: string;
  agent: AgentType;
  path: string;
  kind: "directory" | "symlink";
  linkTarget?: string;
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

/**
 * Content hash of a file, directory tree, or symlink.
 *
 * Directories are hashed from their entries in sorted relative-path order, so
 * the digest is stable across machines. Symlinks hash their target string and
 * are never followed, which is what makes "move the link, not the target"
 * verifiable.
 */
export function hashPath(target: string): string {
  const hash = createHash("sha256");

  const walk = (current: string, relative: string): void => {
    const stat = fs.lstatSync(current);
    const tag = relative.length > 0 ? `${relative}\0` : "";

    if (stat.isSymbolicLink()) {
      hash.update(`l:${tag}${fs.readlinkSync(current)}\0`);
      return;
    }
    if (stat.isFile()) {
      hash.update(`f:${tag}${stat.size}\0`);
      hash.update(fs.readFileSync(current));
      hash.update("\0");
      return;
    }
    if (stat.isDirectory()) {
      hash.update(`d:${tag}\0`);
      const entries = fs.readdirSync(current).sort();
      for (const entry of entries) {
        walk(path.join(current, entry), relative.length > 0 ? `${relative}/${entry}` : entry);
      }
      return;
    }
    hash.update(`o:${tag}${stat.mode}\0`);
  };

  walk(target, "");
  return `sha256:${hash.digest("hex")}`;
}

function isSkillDir(candidate: string): boolean {
  try {
    return fs.statSync(path.join(candidate, "SKILL.md")).isFile();
  } catch {
    return false;
  }
}

/** Skill folders present in the native agent directories, symlinks included. */
export function discoverNativeSkills(homeDir: string = os.homedir()): NativeSkill[] {
  const skills: NativeSkill[] = [];

  for (const root of agentSkillRoots(homeDir)) {
    let entries: string[];
    try {
      if (!fs.statSync(root.skillsDir).isDirectory()) continue;
      entries = fs.readdirSync(root.skillsDir);
    } catch {
      continue;
    }

    for (const entry of entries.sort()) {
      const candidate = path.join(root.skillsDir, entry);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(candidate);
      } catch {
        continue;
      }
      const kind = stat.isSymbolicLink() ? "symlink" : "directory";
      // Antigravity's skills dir is a symlink farm into the shared store;
      // once the shared targets are vaulted the links dangle but are still
      // vault entries (restoring recreates them after the targets). Other
      // agents keep requiring a readable SKILL.md through the link.
      const danglingAntigravityLink = root.agent === "antigravity" && kind === "symlink";
      if (!isSkillDir(candidate) && !danglingAntigravityLink) continue;
      skills.push({
        skillId: entry,
        agent: root.agent,
        path: candidate,
        kind,
        ...(kind === "symlink" ? { linkTarget: fs.readlinkSync(candidate) } : {}),
      });
    }
  }

  return skills;
}

/** Read a skill's name and description for the token estimate; never throws. */
export function readSkillSummary(skillDir: string): { name: string; description: string } {
  const fallback = { name: path.basename(skillDir), description: "" };
  try {
    const content = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
    const parsed = parseSkillContent(content);
    if (!parsed.ok) return fallback;
    return { name: parsed.value.name, description: parsed.value.description };
  } catch {
    return fallback;
  }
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
      (value.kind !== "directory" && value.kind !== "symlink")
    ) {
      throw new VaultError(`${manifestPath} contains a malformed entry.`);
    }
  }
  return { version: VAULT_MANIFEST_VERSION, entries };
}

export function loadManifest(manifestPath: string): VaultManifest {
  let raw: string;
  try {
    raw = fs.readFileSync(manifestPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: VAULT_MANIFEST_VERSION, entries: [] };
    }
    throw new VaultError(`Cannot read ${manifestPath}: ${String(err)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new VaultError(`${manifestPath} is not valid JSON; refusing to touch the vault.`);
  }
  // Read-only migration: older manifests load fine for status/doctor/restore
  // planning, but nothing is written here. ensureManifestMigrated persists.
  return migrateManifest(parsed, manifestPath);
}

/**
 * Load the manifest for a mutating vault command, persisting any needed
 * migration first: the original file is backed up (`manifest.json.bak-*`,
 * mode 0600) and the migrated manifest written atomically, so an upgrade
 * never strands or silently rewrites a vault.
 */
export function ensureManifestMigrated(manifestPath: string): VaultManifest {
  let raw: string;
  try {
    raw = fs.readFileSync(manifestPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: VAULT_MANIFEST_VERSION, entries: [] };
    }
    throw new VaultError(`Cannot read ${manifestPath}: ${String(err)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new VaultError(`${manifestPath} is not valid JSON; refusing to touch the vault.`);
  }
  const manifest = migrateManifest(parsed, manifestPath);
  if (manifestVersionOf(parsed) < VAULT_MANIFEST_VERSION) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    let backupPath = `${manifestPath}.bak-${stamp}`;
    let counter = 1;
    while (fs.existsSync(backupPath)) {
      backupPath = `${manifestPath}.bak-${stamp}-${counter}`;
      counter++;
    }
    fs.writeFileSync(backupPath, raw, { encoding: "utf8", mode: 0o600 });
    saveManifest(manifestPath, manifest);
  }
  return manifest;
}

/** Atomic: a crash leaves the previous manifest or the new one, never half. */
export function saveManifest(manifestPath: string, manifest: VaultManifest): void {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  const temporary = `${manifestPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, manifestPath);
}

/**
 * Whether a path exists, without following symlinks. A vaulted link can
 * dangle while its shared target is vaulted too; the link itself is still
 * there, and that is what the manifest records.
 */
export function pathExists(candidate: string): boolean {
  try {
    fs.lstatSync(candidate);
    return true;
  } catch {
    return false;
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
export function resolveVaultSkillDir(entry: VaultManifestEntry, manifest: VaultManifest): string {
  if (entry.kind === "directory") return entry.vaultPath;

  const byOriginalPath = new Map(
    manifest.entries.map((candidate) => [candidate.originalPath, candidate]),
  );
  const seen = new Set<string>();
  let current = entry;

  for (;;) {
    if (current.kind === "directory") return current.vaultPath;

    let target: string;
    try {
      target = fs.readlinkSync(current.vaultPath);
    } catch {
      return current.vaultPath;
    }

    const resolved = path.resolve(path.dirname(current.originalPath), target);
    if (seen.has(resolved)) return current.vaultPath;
    seen.add(resolved);

    const next = byOriginalPath.get(resolved);
    if (next === undefined) return resolved;
    current = next;
  }
}

/**
 * Move a path, falling back to copy + verify + delete when rename crosses a
 * device boundary (EXDEV). The original is only removed after the copy hashes
 * identically, so an interrupted move never loses content.
 */
export function movePath(source: string, destination: string, expectedHash: string): void {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  try {
    fs.renameSync(source, destination);
    return;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
  }

  const stat = fs.lstatSync(source);
  if (stat.isSymbolicLink()) {
    fs.symlinkSync(fs.readlinkSync(source), destination);
  } else {
    // `verbatimSymlinks` keeps inner links pointing at the same text they did
    // before; `dereference: false` copies links as links.
    fs.cpSync(source, destination, {
      recursive: true,
      dereference: false,
      verbatimSymlinks: true,
      errorOnExist: true,
      force: false,
    });
  }

  if (hashPath(destination) !== expectedHash) {
    fs.rmSync(destination, { recursive: true, force: true });
    throw new VaultError(
      `Copy of ${source} did not match its hash; the original was left untouched.`,
    );
  }
  fs.rmSync(source, { recursive: true, force: true });
}

export interface VaultMoveOptions {
  homeDir?: string;
  /** Vault directory; defaults to `<home>/.hey-hi-hello/vault`. */
  vaultDir?: string;
  /** Move every native skill except protected ones. */
  all?: boolean;
  /** Skill ids to move when `all` is not set. */
  skillIds?: string[];
  /** Skill ids never moved, even with `all`. */
  keep?: string[];
  /** Restrict to these agents. */
  agents?: AgentType[];
  /** Apply the plan; without it nothing is changed. */
  yes?: boolean;
}

function inAgentFilter(agent: AgentType, agents: AgentType[] | undefined): boolean {
  return agents === undefined || agents.length === 0 || agents.includes(agent);
}

export function vaultMove(options: VaultMoveOptions = {}): VaultResult {
  const homeDir = options.homeDir ?? os.homedir();
  const vaultPath = options.vaultDir ?? resolveVaultDir(homeDir);
  const manifestPath = resolveManifestPath(homeDir, vaultPath);
  // Applied runs persist a needed manifest migration (with backup) first;
  // dry runs only ever read.
  const manifest = options.yes ? ensureManifestMigrated(manifestPath) : loadManifest(manifestPath);
  const keep = new Set([ENTRY_SKILL_ID, ...(options.keep ?? [])]);
  const wanted = new Set(options.skillIds ?? []);

  if (!options.all && wanted.size === 0) {
    throw new VaultError("Nothing to move: pass a skill id or --all.");
  }
  if (wanted.has(ENTRY_SKILL_ID)) {
    throw new VaultError(`The ${ENTRY_SKILL_ID} entry skill is never moved.`);
  }

  const items: VaultItem[] = [];
  for (const skill of discoverNativeSkills(homeDir)) {
    if (!inAgentFilter(skill.agent, options.agents)) continue;
    if (!options.all && !wanted.has(skill.skillId)) continue;
    // The entry skill is never moved and never listed as a candidate.
    if (skill.skillId === ENTRY_SKILL_ID) continue;

    const to = path.join(vaultPath, skill.agent, skill.skillId);
    const base = { skillId: skill.skillId, agent: skill.agent, kind: skill.kind };
    if (keep.has(skill.skillId)) {
      items.push({
        ...base,
        from: skill.path,
        to,
        status: "skipped",
        reason: "protected by --keep",
      });
    } else if (pathExists(to)) {
      items.push({
        ...base,
        from: skill.path,
        to,
        status: "skipped",
        reason: "destination exists",
      });
    } else if (manifest.entries.some((entry) => entry.originalPath === skill.path)) {
      items.push({
        ...base,
        from: skill.path,
        to,
        status: "skipped",
        reason: "already recorded in the manifest",
      });
    } else {
      items.push({ ...base, from: skill.path, to, status: "planned" });
    }
  }

  const mode = options.yes ? "applied" : "dry-run";
  if (options.yes) {
    for (const item of items) {
      if (item.status !== "planned") continue;
      try {
        const contentHash = hashPath(item.from);
        movePath(item.from, item.to, contentHash);
        manifest.entries.push({
          skillId: item.skillId,
          agent: item.agent,
          originalPath: item.from,
          vaultPath: item.to,
          movedAt: new Date().toISOString(),
          contentHash,
          kind: item.kind,
          ...(item.kind === "symlink" ? { linkTarget: fs.readlinkSync(item.to) } : {}),
        });
        saveManifest(manifestPath, manifest);
        item.status = "moved";
      } catch (err) {
        item.status = "failed";
        item.reason = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    ok: items.every((item) => item.status !== "failed"),
    action: "move",
    mode,
    vaultPath,
    manifestPath,
    items,
    changed: items.filter((item) => item.status === "moved").length,
    warnings:
      mode === "dry-run" && items.some((item) => item.status === "planned")
        ? [VAULT_DRY_RUN_NOTICE]
        : [],
  };
}

export interface VaultRestoreOptions {
  homeDir?: string;
  /** Vault directory; defaults to `<home>/.hey-hi-hello/vault`. */
  vaultDir?: string;
  all?: boolean;
  skillIds?: string[];
  agents?: AgentType[];
  yes?: boolean;
}

export function vaultRestore(options: VaultRestoreOptions = {}): VaultResult {
  const homeDir = options.homeDir ?? os.homedir();
  const vaultPath = options.vaultDir ?? resolveVaultDir(homeDir);
  const manifestPath = resolveManifestPath(homeDir, vaultPath);
  const manifest = options.yes ? ensureManifestMigrated(manifestPath) : loadManifest(manifestPath);
  const wanted = new Set(options.skillIds ?? []);

  if (!options.all && wanted.size === 0) {
    throw new VaultError("Nothing to restore: pass a skill id or --all.");
  }

  // Directories first so a restored symlink never points at a missing target.
  const selected = manifest.entries
    .filter((entry) => options.all || wanted.has(entry.skillId))
    .filter((entry) => inAgentFilter(entry.agent, options.agents))
    .sort((left, right) => (left.kind === right.kind ? 0 : left.kind === "directory" ? -1 : 1));

  const items: VaultItem[] = selected.map((entry) => {
    const base = {
      skillId: entry.skillId,
      agent: entry.agent,
      kind: entry.kind,
      from: entry.vaultPath,
      to: entry.originalPath,
    };
    if (!pathExists(entry.vaultPath)) {
      return { ...base, status: "skipped", reason: "missing from the vault" };
    }
    if (pathExists(entry.originalPath)) {
      return { ...base, status: "skipped", reason: "original path already exists" };
    }
    let currentHash: string;
    try {
      currentHash = hashPath(entry.vaultPath);
    } catch (err) {
      return { ...base, status: "failed", reason: String(err) };
    }
    if (currentHash !== entry.contentHash) {
      return { ...base, status: "skipped", reason: "content changed in the vault; refusing" };
    }
    return { ...base, status: "planned" };
  });

  const mode = options.yes ? "applied" : "dry-run";
  if (options.yes) {
    for (const item of items) {
      if (item.status !== "planned") continue;
      const entry = selected.find(
        (candidate) => candidate.vaultPath === item.from && candidate.originalPath === item.to,
      );
      if (entry === undefined) continue;
      try {
        movePath(entry.vaultPath, entry.originalPath, entry.contentHash);
        const index = manifest.entries.indexOf(entry);
        if (index !== -1) manifest.entries.splice(index, 1);
        saveManifest(manifestPath, manifest);
        item.status = "restored";
      } catch (err) {
        item.status = "failed";
        item.reason = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    ok: items.every((item) => item.status !== "failed"),
    action: "restore",
    mode,
    vaultPath,
    manifestPath,
    items,
    changed: items.filter((item) => item.status === "restored").length,
    warnings: [],
  };
}
