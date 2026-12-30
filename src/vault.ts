import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentSkillRoots } from "./init.js";
import { parseSkillContent } from "./parser.js";
import { privateRead, privateReplace } from "./private-state.js";
import type { AgentType } from "./types.js";
import { idleFilter, withIdleTransfer } from "./usage.js";
import {
  ENTRY_SKILL_ID,
  VAULT_MANIFEST_VERSION,
  type VaultManifest,
  type VaultManifestEntry,
  containingFolder,
  ensureManifestMigrated,
  loadManifest,
  migrateManifest,
  resolveManifestPath,
  resolveVaultDir,
  resolveVaultSkillDir,
  saveManifest,
} from "./vault-manifest.js";
import {
  VaultError,
  assertDirectories,
  hashPath,
  isVaultStage,
  movePath,
  pathExists,
  stagePath,
  vaultLock,
  withVaultLock,
} from "./vault-transaction.js";
export {
  ENTRY_SKILL_ID,
  VAULT_MANIFEST_VERSION,
  type VaultManifest,
  type VaultManifestEntry,
  ensureManifestMigrated,
  hashPath,
  loadManifest,
  migrateManifest,
  movePath,
  pathExists,
  resolveManifestPath,
  resolveVaultDir,
  resolveVaultSkillDir,
  saveManifest,
  VaultError,
};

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
  archiveId?: string;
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

function requireMissing(error: unknown, candidate: string) {
  const code = (error as NodeJS.ErrnoException).code;
  if (code !== "ENOENT" && code !== "ENOTDIR")
    throw new VaultError(`Cannot inspect ${candidate}: ${String(error)}`);
}

function isSkillDir(candidate: string): boolean {
  try {
    return fs.statSync(path.join(candidate, "SKILL.md")).isFile();
  } catch (error) {
    requireMissing(error, candidate);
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
    } catch (error) {
      requireMissing(error, root.skillsDir);
      continue;
    }

    for (const entry of entries.sort()) {
      if (isVaultStage(entry)) continue;
      const candidate = path.join(root.skillsDir, entry);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(candidate);
      } catch (error) {
        requireMissing(error, candidate);
        continue;
      }
      const kind = stat.isSymbolicLink() ? "symlink" : "directory";
      // Antigravity's skills dir is a symlink farm into the shared store;
      // once the shared targets are vaulted the links dangle but are still
      // vault entries (restoring recreates them after the targets). Other
      // agents keep requiring a readable SKILL.md through the link.
      const danglingAntigravityLink = root.agent === "antigravity" && kind === "symlink";
      const readable = isSkillDir(candidate);
      if (!readable && !danglingAntigravityLink) continue;
      if (
        kind === "symlink" &&
        readable &&
        fs.realpathSync(candidate).split(path.sep).some(isVaultStage)
      )
        continue;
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
type Transfer = { operationId: string; entry: VaultManifestEntry };
type Journal = {
  version: 2;
  action: "move" | "restore";
  transfers: Transfer[];
  otherEntriesHash: string;
};
const CHECKPOINT_SIZE = 32;
const JOURNAL_LIMIT = 1024 * 1024;

// The manifest can be either side of a checkpoint. All other rows must match.
function otherEntriesHash(manifest: VaultManifest, transfers: Transfer[]) {
  const paths = new Set(transfers.map(({ entry }) => entry.originalPath));
  const others = manifest.entries.filter((row) => !paths.has(row.originalPath));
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
  const bytes = privateRead(paths.journal, JOURNAL_LIMIT);
  if (!bytes) return undefined;
  try {
    const raw = JSON.parse(bytes.toString());
    // Older writers journaled one transfer, using the same unaffected-row digest.
    const record: Journal =
      raw.version === 1
        ? {
            version: 2,
            action: raw.action,
            otherEntriesHash: raw.otherEntriesHash,
            transfers: [{ operationId: raw.operationId, entry: raw.entry }],
          }
        : raw;
    if (
      record.version !== 2 ||
      !/^[0-9a-f]{64}$/.test(record.otherEntriesHash) ||
      (record.action !== "move" && record.action !== "restore") ||
      !Array.isArray(record.transfers) ||
      !record.transfers.length ||
      record.transfers.length > CHECKPOINT_SIZE
    )
      throw new Error();
    const seen = new Set<string>();
    for (const { operationId, entry } of record.transfers) {
      if (
        !/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(operationId) ||
        seen.has(operationId) ||
        seen.has(entry.originalPath)
      )
        throw new Error();
      migrateManifest({ version: 1, entries: [entry] }, paths.journal);
      validateEntry(entry, paths);
      seen.add(operationId);
      seen.add(entry.originalPath);
    }
    return record;
  } catch {
    throw new VaultError("Invalid pending vault transaction. Inspect the journal before retrying.");
  }
}

function updateManifest(manifest: VaultManifest, record: Journal, count: number) {
  const completed = record.transfers.slice(0, count);
  const paths = new Set(completed.map(({ entry }) => entry.originalPath));
  manifest.entries = manifest.entries.filter((row) => !paths.has(row.originalPath));
  if (record.action === "move") manifest.entries.push(...completed.map(({ entry }) => entry));
}

function applyItems(
  paths: Locations,
  manifest: VaultManifest,
  items: VaultItem[],
  action: Journal["action"],
  archive?: { id: string; days: number },
) {
  const planned = items.filter((item) => item.status === "planned");
  const byVault = new Map(manifest.entries.map((entry) => [entry.vaultPath, entry]));
  // Checkpoint the first item alone to catch write errors before a bulk transfer.
  for (let offset = 0; offset < planned.length; ) {
    const batch = planned.slice(offset, offset + (offset === 0 ? 1 : CHECKPOINT_SIZE));
    let active = 0;
    try {
      const transfers = batch.map((item, index) => {
        active = index;
        assertDirectories(path.dirname(item.from), paths.home);
        const entry =
          action === "restore"
            ? byVault.get(item.from)
            : {
                skillId: item.skillId,
                agent: item.agent,
                originalPath: item.from,
                vaultPath: item.to,
                ...(archive && { archiveId: archive.id }),
                movedAt: new Date().toISOString(),
                contentHash: hashPath(item.from),
                kind: item.kind,
                ...(item.kind === "symlink" ? { linkTarget: fs.readlinkSync(item.from) } : {}),
              };
        if (!entry) throw new VaultError("Missing manifest entry.");
        validateEntry(entry, paths);
        if (fs.lstatSync(item.from).isSymbolicLink() !== (item.kind === "symlink"))
          throw new VaultError("Source type changed during planning.");
        return { operationId: randomUUID(), entry };
      });
      active = 0;
      const record: Journal = {
        version: 2,
        action,
        transfers,
        otherEntriesHash: otherEntriesHash(manifest, transfers),
      };
      const data = JSON.stringify(record);
      if (Buffer.byteLength(data) > JOURNAL_LIMIT)
        throw new VaultError("Journal too large. Select fewer skills.");
      privateReplace(paths.journal, data);
      for (const [index, item] of batch.entries()) {
        active = index;
        const transfer = transfers[index];
        if (!transfer) throw new VaultError("Missing transfer.");
        item.operationId = transfer.operationId;
        if (
          action === "restore" &&
          item.kind === "symlink" &&
          !isSkillDir(path.resolve(path.dirname(item.to), fs.readlinkSync(item.from)))
        ) {
          throw new VaultError("Link target became unavailable before restore.");
        }
        const move = () =>
          movePath(
            item.from,
            item.to,
            transfer.entry.contentHash,
            transfer.operationId,
            paths.home,
          );
        if (archive) withIdleTransfer(paths.home, archive.days, item.from, move);
        else move();
      }
      updateManifest(manifest, record, batch.length);
      saveManifest(paths.manifestPath, manifest);
      fs.unlinkSync(paths.journal);
      for (const item of batch) item.status = action === "move" ? "moved" : "restored";
      offset += batch.length;
    } catch (err) {
      for (const [index, item] of planned.slice(offset).entries()) {
        if (index === active || item.operationId) {
          item.status = "failed";
          item.reason = `${String(err)}. Run vault verify and vault recover.`;
        } else {
          item.status = "skipped";
          item.reason = "batch transfer failed";
        }
      }
      break;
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
    operationId: journal?.transfers[0]?.operationId ?? null,
  };
}

// Transfers run in order. Only a verified prefix can be committed. The
// remainder must still be intact at its source, including on a recovery retry.
function recoveryDecision(record: Journal, manifest: VaultManifest): number | string {
  if (record.otherEntriesHash !== otherEntriesHash(manifest, record.transfers))
    return "Other manifest entries changed. Inspect the journal and restore the matching manifest.";
  const moving = record.action === "move";
  const byPath = new Map(manifest.entries.map((entry) => [entry.originalPath, entry]));
  let completed = 0;
  for (const [index, { entry, operationId }] of record.transfers.entries()) {
    const current = byPath.get(entry.originalPath);
    const from = moving ? entry.originalPath : entry.vaultPath;
    const to = moving ? entry.vaultPath : entry.originalPath;
    const stage = stagePath(to, operationId);
    if (current && JSON.stringify(current) !== JSON.stringify(entry))
      return "Manifest entry differs from the journal.";
    if (pathExists(stage)) return `Inspect and set aside the interrupted staging copy: ${stage}`;
    const transferred = pathExists(to);
    if (pathExists(from) === transferred)
      return `Expected exactly one copy. Inspect ${from} and ${to}.`;
    const only = transferred ? to : from;
    if (hashPath(only) !== entry.contentHash)
      return `Content changed at ${only}. Preserve it and inspect the journal.`;
    if (!transferred && Boolean(current) === moving)
      return "Manifest disagrees with the surviving source.";
    if (transferred) {
      if (completed !== index) return "Out-of-order transfer. Inspect the journal.";
      if (!moving && entry.kind === "symlink" && !isSkillDir(to))
        return `Missing target of restored link: ${to}`;
      completed++;
    }
  }
  return completed;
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
    const outcome = record ? recoveryDecision(record, manifest) : 0;
    const decision = !record
      ? "none"
      : typeof outcome === "string"
        ? "conflict"
        : outcome > 0
          ? "commit"
          : "cancel";
    const reason =
      typeof outcome === "string"
        ? outcome
        : decision === "commit"
          ? `Reconcile ${outcome} verified transfer(s) with the manifest. Retry remaining items separately.`
          : decision === "cancel"
            ? "Keep the verified source and clear the journal."
            : "No pending transaction.";
    if (options.yes && record && typeof outcome === "number") {
      if (decision === "commit") {
        ensureManifestMigrated(paths.manifestPath);
        updateManifest(manifest, record, outcome);
        saveManifest(paths.manifestPath, manifest);
      }
      fs.unlinkSync(paths.journal);
    }
    return {
      ok: decision !== "conflict",
      action: "recover" as const,
      mode: options.yes ? "applied" : "dry-run",
      lock,
      operationId: record?.transfers[0]?.operationId ?? null,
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
  archiveAfterDays?: number;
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
    const days = options.archiveAfterDays;
    if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 3650))
      throw new VaultError("Invalid archive threshold");
    const idle = days === undefined ? undefined : idleFilter(homeDir, days);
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
    // An alias can cross a directory outside the inventory before reaching
    // another native folder. Protect the final physical owner as well.
    const physical = new Map(
      native
        .filter((s) => s.kind === "directory")
        .map((s) => [fs.realpathSync.native(s.path), s.path]),
    );

    for (const skill of native) {
      if (
        !idle &&
        skill.skillId !== ENTRY_SKILL_ID &&
        !keep.has(skill.skillId) &&
        !pinned.has(skill.skillId)
      )
        continue;
      if (skill.linkTarget) {
        try {
          const owner = containingFolder(physical, fs.realpathSync.native(skill.path));
          if (owner) protectedTargets.add(owner.value);
        } catch (error) {
          requireMissing(error, skill.path);
        }
      }
      let current: NativeSkill | undefined = skill;
      while (current?.linkTarget) {
        const target = path.resolve(path.dirname(current.path), current.linkTarget);
        const owner = containingFolder(byPath, target);
        if (!owner || protectedTargets.has(owner.dir)) break;
        protectedTargets.add(owner.dir);
        current = owner.value;
      }
    }
    const recorded = new Set(manifest.entries.map((entry) => entry.originalPath));
    const items: VaultItem[] = [];
    for (const skill of native) {
      if (!inAgentFilter(skill.agent, options.agents)) continue;
      if (!options.all && !wanted.has(skill.skillId)) continue;
      // The entry skill is never moved and never listed as a candidate.
      if (skill.skillId === ENTRY_SKILL_ID) continue;

      const to = path.join(vaultPath, skill.agent, skill.skillId);
      assertDirectories(path.dirname(skill.path), homeDir);
      assertDirectories(path.dirname(to), homeDir);
      if (idle && (skill.kind !== "directory" || !idle(skill.path))) continue;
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
      } else if (recorded.has(skill.path)) {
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
    const archive =
      days !== undefined && options.yes && items.some((i) => i.status === "planned")
        ? { id: randomUUID(), days }
        : undefined;
    if (options.yes) applyItems(paths, manifest, items, "move", archive);
    return {
      ok: items.every((item) => item.status !== "failed"),
      action: "move",
      ...(archive && { archiveId: archive.id }),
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
  archiveId?: string;
  homeDir?: string;
  /** Vault directory; defaults to `<home>/.hey-hi-hello/vault`. */
  vaultDir?: string;
  all?: boolean;
  skillIds?: string[];
  agents?: AgentType[];
  yes?: boolean;
}

// Follow links from their original locations. Plan a link only after the
// directory (or intermediate link) it needs will be readable.
function orderRestore(items: VaultItem[]) {
  const ready: VaultItem[] = [];
  const available = new Map<string, string>();
  let waiting: VaultItem[] = [];
  for (const item of items) {
    if (item.status === "planned" && item.kind === "symlink") waiting.push(item);
    else {
      ready.push(item);
      if (item.status === "planned") available.set(item.to, item.from);
    }
  }
  while (waiting.length) {
    const remaining: VaultItem[] = [];
    for (const item of waiting) {
      const target = path.resolve(path.dirname(item.to), fs.readlinkSync(item.from));
      const owner = containingFolder(available, target);
      const physical = owner ? path.join(owner.value, path.relative(owner.dir, target)) : target;
      if (!isSkillDir(physical)) {
        remaining.push(item);
        continue;
      }
      available.set(item.to, physical);
      ready.push(item);
    }
    if (remaining.length === waiting.length) {
      for (const item of remaining) {
        item.status = "failed";
        item.reason = `Missing skill target ${fs.readlinkSync(item.from)}. Restore its target first or use vault restore --all.`;
        ready.push(item);
      }
      break;
    }
    waiting = remaining;
  }
  return ready;
}

export function vaultRestore(options: VaultRestoreOptions = {}): VaultResult {
  return withManifest(options, (paths, manifest) => {
    const { vault: vaultPath, manifestPath } = paths;
    const wanted = new Set(options.skillIds ?? []);

    if (!options.all && wanted.size === 0) {
      throw new VaultError("Nothing to restore: pass a skill id or --all.");
    }

    const selected = manifest.entries
      .filter((entry) => options.archiveId === undefined || entry.archiveId === options.archiveId)
      .filter((entry) => options.all || wanted.has(entry.skillId))
      .filter((entry) => inAgentFilter(entry.agent, options.agents));

    const items = orderRestore(
      selected.map((entry): VaultItem => {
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
      }),
    );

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
