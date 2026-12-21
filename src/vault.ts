import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentSkillRoots } from "./init.js";
import { parseSkillContent } from "./parser.js";
import { privateRead, privateReplace } from "./private-state.js";
import type { AgentType } from "./types.js";
import {
  VaultError,
  assertDirectories,
  hashPath,
  movePath,
  pathExists,
  stagePath,
  vaultLock,
  withVaultLock,
} from "./vault-transaction.js";
export { hashPath, movePath, pathExists, VaultError };

/** The router's own entry skill is never moved. */
export const ENTRY_SKILL_ID = "hey-hi-hello";

export const VAULT_MANIFEST_VERSION = 1;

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
  operationId?: string;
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
    fs.writeFileSync(backupPath, raw, { encoding: "utf8", mode: 0o600, flag: "wx" });
    saveManifest(manifestPath, manifest);
  }
  return manifest;
}

/** Atomic: a crash leaves the previous manifest or the new one, never half. */
export function saveManifest(manifestPath: string, manifest: VaultManifest): void {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  privateReplace(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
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

interface VaultOptions {
  homeDir?: string;
  vaultDir?: string;
  yes?: boolean;
}
function locations(options: VaultOptions) {
  const home = path.resolve(options.homeDir ?? os.homedir());
  const vault = path.resolve(options.vaultDir ?? resolveVaultDir(home));
  const manifestPath = resolveManifestPath(home, vault);
  assertDirectories(vault, home);
  if (fs.lstatSync(manifestPath, { throwIfNoEntry: false })?.isFile() === false)
    throw new VaultError("Unsafe manifest path.");
  for (const { skillsDir } of agentSkillRoots(home)) {
    if (
      vault === skillsDir ||
      vault.startsWith(skillsDir + path.sep) ||
      skillsDir.startsWith(vault + path.sep)
    )
      throw new VaultError("Vault path overlaps a native skill root.");
  }
  return { home, vault, manifestPath, journal: path.join(vault, ".transaction.json") };
}
type Locations = ReturnType<typeof locations>;
type Journal = {
  version: 1;
  operationId: string;
  action: "move" | "restore";
  entry: VaultManifestEntry;
  otherEntriesHash: string;
};

// An interrupted save may leave the old or new manifest. In either case
// every entry outside the active transfer must match the original snapshot.
function otherEntriesHash(manifest: VaultManifest, entry: VaultManifestEntry) {
  const others = manifest.entries.filter((row) => row.originalPath !== entry.originalPath);
  return createHash("sha256").update(JSON.stringify(others)).digest("hex");
}

function validateEntry(entry: VaultManifestEntry, paths: Locations) {
  const root = agentSkillRoots(paths.home).find((r) => r.agent === entry.agent);
  const id = entry.skillId;
  if (
    !root ||
    !id ||
    id === "." ||
    id === ".." ||
    id === ENTRY_SKILL_ID ||
    path.basename(id) !== id ||
    id.includes("\0") ||
    entry.originalPath !== path.join(root.skillsDir, id) ||
    entry.vaultPath !== path.join(paths.vault, entry.agent, id) ||
    typeof entry.movedAt !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(entry.contentHash)
  )
    throw new VaultError("Invalid vault entry path or metadata.");
  assertDirectories(root.skillsDir, paths.home);
  assertDirectories(path.dirname(entry.vaultPath), paths.home);
}
function checkedManifest(paths: Locations, apply = false) {
  const manifest = loadManifest(paths.manifestPath);
  const seen = new Set<string>();
  for (const entry of manifest.entries) {
    validateEntry(entry, paths);
    if (seen.has(entry.originalPath)) throw new VaultError("Duplicate manifest path.");
    seen.add(entry.originalPath);
  }
  if (apply) ensureManifestMigrated(paths.manifestPath);
  return manifest;
}
function pending(paths: Locations): Journal | undefined {
  const bytes = privateRead(paths.journal, 64 * 1024);
  if (!bytes) return undefined;
  try {
    const record: Journal = JSON.parse(bytes.toString());
    if (
      record.version !== 1 ||
      !/^[0-9a-f]{64}$/.test(record.otherEntriesHash) ||
      !/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(record.operationId) ||
      (record.action !== "move" && record.action !== "restore")
    )
      throw new Error();
    migrateManifest({ version: 1, entries: [record.entry] }, paths.journal);
    validateEntry(record.entry, paths);
    return record;
  } catch {
    throw new VaultError("Invalid pending vault transaction. Inspect the journal before retrying.");
  }
}

function updateManifest(manifest: VaultManifest, record: Journal) {
  const index = manifest.entries.findIndex((e) => e.originalPath === record.entry.originalPath);
  if (record.action === "move" && index === -1) manifest.entries.push(record.entry);
  if (record.action === "restore" && index !== -1) manifest.entries.splice(index, 1);
}

function applyItems(
  paths: Locations,
  manifest: VaultManifest,
  items: VaultItem[],
  action: Journal["action"],
) {
  let stopped = false;
  for (const item of items) {
    if (item.status !== "planned") continue;
    if (stopped) {
      item.status = "skipped";
      item.reason = "earlier transfer failed";
      continue;
    }
    item.operationId = randomUUID();
    try {
      assertDirectories(path.dirname(item.from), paths.home);
      const entry =
        action === "restore"
          ? manifest.entries.find((e) => e.vaultPath === item.from)
          : {
              skillId: item.skillId,
              agent: item.agent,
              originalPath: item.from,
              vaultPath: item.to,
              movedAt: new Date().toISOString(),
              contentHash: hashPath(item.from),
              kind: item.kind,
              ...(item.kind === "symlink" ? { linkTarget: fs.readlinkSync(item.from) } : {}),
            };
      if (!entry) throw new VaultError("Missing manifest entry.");
      validateEntry(entry, paths);
      if (fs.lstatSync(item.from).isSymbolicLink() !== (item.kind === "symlink"))
        throw new VaultError("Source type changed during planning.");
      const record: Journal = {
        version: 1,
        operationId: item.operationId,
        action,
        entry,
        otherEntriesHash: otherEntriesHash(manifest, entry),
      };
      privateReplace(paths.journal, JSON.stringify(record));
      movePath(item.from, item.to, entry.contentHash, item.operationId, paths.home);
      updateManifest(manifest, record);
      saveManifest(paths.manifestPath, manifest);
      fs.unlinkSync(paths.journal);
      item.status = action === "move" ? "moved" : "restored";
    } catch (err) {
      item.status = "failed";
      item.reason = `${String(err)}. Run vault verify and vault recover.`;
      stopped = true;
    }
  }
}

function withManifest(
  options: VaultOptions,
  run: (paths: Locations, manifest: VaultManifest) => VaultResult,
) {
  const paths = locations(options);
  const execute = () => {
    if (pathExists(paths.journal))
      throw new VaultError("Unfinished transaction. Run vault recover.");
    return run(paths, checkedManifest(paths, options.yes));
  };
  return options.yes ? withVaultLock(paths.vault, false, execute) : execute();
}

export function vaultVerify(options: VaultOptions = {}) {
  const paths = locations(options);
  const lock = vaultLock(paths.vault);
  const journal = pending(paths);
  const manifest = checkedManifest(paths);
  const issues: string[] = [];
  if (lock !== "free") issues.push(`Vault lock is ${lock}.`);
  if (journal) issues.push("Unfinished transaction. Run vault recover.");
  const known = new Set<string>();
  for (const entry of manifest.entries) {
    known.add(entry.vaultPath);
    if (pathExists(entry.originalPath))
      issues.push(`Original path already exists: ${entry.originalPath}`);
    try {
      if (!pathExists(entry.vaultPath)) issues.push(`Missing: ${entry.vaultPath}`);
      else if (hashPath(entry.vaultPath) !== entry.contentHash)
        issues.push(`Content changed: ${entry.vaultPath}`);
    } catch (err) {
      issues.push(String(err));
    }
  }
  for (const { agent } of agentSkillRoots(paths.home)) {
    const dir = path.join(paths.vault, agent);
    assertDirectories(dir, paths.home);
    if (!pathExists(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (!known.has(file)) issues.push(`Untracked vault path: ${file}`);
    }
  }
  return {
    ok: !issues.length,
    action: "verify" as const,
    checked: manifest.entries.length,
    issues,
    lock,
    operationId: journal?.operationId ?? null,
  };
}

function recoveryDecision(record: Journal, manifest: VaultManifest) {
  const { entry, action, operationId } = record;
  const current = manifest.entries.find((e) => e.originalPath === entry.originalPath);
  const moving = action === "move";
  const from = moving ? entry.originalPath : entry.vaultPath;
  const to = moving ? entry.vaultPath : entry.originalPath;
  const stage = stagePath(to, operationId);
  if (record.otherEntriesHash !== otherEntriesHash(manifest, entry))
    return "Other manifest entries changed. Inspect the journal and restore the matching manifest.";
  if (current && JSON.stringify(current) !== JSON.stringify(entry))
    return "Manifest entry differs from the journal.";
  if (pathExists(stage)) return `Inspect and set aside the interrupted staging copy: ${stage}`;
  if (pathExists(from) === pathExists(to))
    return `Expected exactly one copy. Inspect ${from} and ${to}.`;
  const transferred = pathExists(to);
  const only = transferred ? to : from;
  if (hashPath(only) !== entry.contentHash)
    return `Content changed at ${only}. Preserve it and inspect the journal.`;
  if (!transferred && Boolean(current) === moving)
    return "Manifest disagrees with the surviving source.";
  return transferred ? "commit" : "cancel";
}

export function vaultRecover(options: VaultOptions = {}) {
  const paths = locations(options);
  const lock = vaultLock(paths.vault);
  const inspect = () => {
    if (lock === "busy")
      return {
        ok: false,
        action: "recover" as const,
        mode: "dry-run",
        lock,
        operationId: null,
        decision: "conflict",
        reason: "Vault is busy. Retry after the active writer exits.",
      };
    const record = pending(paths);
    const manifest = checkedManifest(paths);
    const outcome = record ? recoveryDecision(record, manifest) : "none";
    const decision =
      outcome === "commit" || outcome === "cancel" || outcome === "none" ? outcome : "conflict";
    const reason =
      decision === "conflict"
        ? outcome
        : decision === "commit"
          ? "Reconcile the verified destination with the manifest."
          : decision === "cancel"
            ? "Keep the verified source and clear the journal."
            : "No pending transaction.";
    if (options.yes && record && decision !== "conflict") {
      if (decision === "commit") {
        ensureManifestMigrated(paths.manifestPath);
        updateManifest(manifest, record);
        saveManifest(paths.manifestPath, manifest);
      }
      fs.unlinkSync(paths.journal);
    }
    return {
      ok: decision !== "conflict",
      action: "recover" as const,
      mode: options.yes ? "applied" : "dry-run",
      lock,
      operationId: record?.operationId ?? null,
      decision,
      reason,
    };
  };
  if (options.yes && lock === "busy") throw new VaultError("Vault locked by an active operation.");
  return options.yes && pathExists(paths.vault)
    ? withVaultLock(paths.vault, true, inspect)
    : inspect();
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
  pinned?: string[];
  /** Restrict to these agents. */
  agents?: AgentType[];
  /** Apply the plan; without it nothing is changed. */
  yes?: boolean;
}

function inAgentFilter(agent: AgentType, agents: AgentType[] | undefined): boolean {
  return agents === undefined || agents.length === 0 || agents.includes(agent);
}

export function vaultMove(options: VaultMoveOptions = {}): VaultResult {
  return withManifest(options, (paths, manifest) => {
    const { home: homeDir, vault: vaultPath, manifestPath } = paths;
    const keep = new Set(options.keep);
    const pinned = new Set(options.pinned);
    const wanted = new Set(options.skillIds ?? []);

    if (!options.all && wanted.size === 0) {
      throw new VaultError("Nothing to move: pass a skill id or --all.");
    }
    if (wanted.has(ENTRY_SKILL_ID)) {
      throw new VaultError(`The ${ENTRY_SKILL_ID} entry skill is never moved.`);
    }

    // Protect every native hop of a retained alias, even if its target
    // belongs to another agent and uses a different folder name.
    const native = discoverNativeSkills(homeDir);
    const byPath = new Map(native.map((skill) => [skill.path, skill]));
    const protectedTargets = new Set<string>();
    for (const skill of native) {
      if (
        skill.skillId !== ENTRY_SKILL_ID &&
        !keep.has(skill.skillId) &&
        !pinned.has(skill.skillId)
      )
        continue;
      let current: NativeSkill | undefined = skill;
      while (current?.linkTarget) {
        const target = path.resolve(path.dirname(current.path), current.linkTarget);
        if (protectedTargets.has(target)) break;
        protectedTargets.add(target);
        current = byPath.get(target);
      }
    }
    const items: VaultItem[] = [];
    for (const skill of native) {
      if (!inAgentFilter(skill.agent, options.agents)) continue;
      if (!options.all && !wanted.has(skill.skillId)) continue;
      // The entry skill is never moved and never listed as a candidate.
      if (skill.skillId === ENTRY_SKILL_ID) continue;

      const to = path.join(vaultPath, skill.agent, skill.skillId);
      assertDirectories(path.dirname(skill.path), homeDir);
      assertDirectories(path.dirname(to), homeDir);
      const base = { skillId: skill.skillId, agent: skill.agent, kind: skill.kind };
      if (
        keep.has(skill.skillId) ||
        pinned.has(skill.skillId) ||
        protectedTargets.has(skill.path)
      ) {
        items.push({
          ...base,
          from: skill.path,
          to,
          status: "skipped",
          reason: pinned.has(skill.skillId)
            ? "pinned"
            : keep.has(skill.skillId)
              ? "protected by --keep"
              : "target of a protected link",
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
    if (options.yes) applyItems(paths, manifest, items, "move");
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
  });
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
  return withManifest(options, (paths, manifest) => {
    const { vault: vaultPath, manifestPath } = paths;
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
    if (options.yes) applyItems(paths, manifest, items, "restore");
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
  });
}
