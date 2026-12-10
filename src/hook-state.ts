import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { MAX_HOOK_SESSION_LIMIT } from "./config.js";
import { projectDirectory } from "./executable.js";
import { resolveStateDir } from "./index.js";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSION_BYTES = 64 * 1024;
const WAIT_CELL = new Int32Array(new SharedArrayBuffer(4));

export type HookHost = "claude" | "codex" | "opencode" | "antigravity" | "unknown";
export type SessionAdmission = "accepted" | "duplicate" | "capped" | "unavailable";

export interface HookSession {
  homeDir: string;
  file: string;
  prompt: string;
  limit: number;
  retry: boolean;
}

interface SessionEvent {
  id: string;
  promptHash: string;
  at: number;
}

export function hookStatePath(
  homeDir: string,
  sessionId: string,
  project: string,
  agent: HookHost,
): string {
  const canonical = projectDirectory(project);
  const workspace = process.platform === "win32" ? canonical.toLowerCase() : canonical;
  const key = createHash("sha256")
    .update(JSON.stringify([agent, workspace, sessionId]))
    .digest("hex");
  return path.join(resolveStateDir(homeDir), "hook-state", `${key}.v2.json`);
}

export function hookSession(
  homeDir: string,
  sessionId: string,
  project: string,
  agent: HookHost,
  prompt: string,
  limit: number,
  retry: boolean,
): HookSession {
  return { homeDir, file: hookStatePath(homeDir, sessionId, project, agent), prompt, limit, retry };
}

function isOwned(stat: fs.Stats): boolean {
  const uid = process.getuid?.();
  return uid === undefined || stat.uid === uid;
}

function checkDirectory(dir: string, create: boolean): boolean {
  let stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!stat && create) {
    try {
      fs.mkdirSync(dir, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    stat = fs.lstatSync(dir);
  }
  if (!stat) return false;
  if (
    !stat.isDirectory() ||
    !isOwned(stat) ||
    (process.platform !== "win32" && (stat.mode & 0o022) !== 0)
  ) {
    throw new Error("Unsafe hook state directory");
  }
  return true;
}

function checkSessionPath(session: HookSession, create: boolean): boolean {
  return (
    checkDirectory(resolveStateDir(session.homeDir), create) &&
    checkDirectory(path.dirname(session.file), create)
  );
}

function privateRead(file: string, limit: number): Buffer | undefined {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (
    !stat.isFile() ||
    !isOwned(stat) ||
    stat.size > limit ||
    (process.platform !== "win32" && (stat.mode & 0o077) !== 0)
  ) {
    throw new Error("Unsafe hook state record");
  }
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev) {
      throw new Error("Hook state changed during read");
    }
    const bytes = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = fs.readSync(fd, bytes, length, bytes.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > limit) throw new Error("Oversized hook state");
    return bytes.subarray(0, length);
  } finally {
    fs.closeSync(fd);
  }
}

function privateReplace(file: string, content: string | Buffer): void {
  const temporary = `${file}.${randomUUID()}.tmp`;
  const fd = fs.openSync(temporary, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, content);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function withLock<T>(lock: string, timeoutMs: number, task: () => T): T | undefined {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    try {
      fs.mkdirSync(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const remaining = deadline - performance.now();
      if (remaining <= 0) return undefined;
      Atomics.wait(WAIT_CELL, 0, 0, Math.min(5, remaining));
    }
  }
  try {
    return task();
  } finally {
    fs.rmdirSync(lock);
  }
}

function promptHash(session: HookSession, create: boolean): string | undefined {
  const keyPath = path.join(resolveStateDir(session.homeDir), "hook-key");
  let key = privateRead(keyPath, 32);
  if (!key && create) {
    key = withLock(`${keyPath}.lock`, 100, () => {
      const existing = privateRead(keyPath, 32);
      if (existing) return existing;
      const generated = randomBytes(32);
      privateReplace(keyPath, generated);
      return generated;
    });
  }
  return key?.length === 32
    ? createHmac("sha256", key)
        .update(JSON.stringify([path.basename(session.file), session.prompt]))
        .digest("hex")
    : undefined;
}

function readSession(file: string, now = Date.now()): SessionEvent[] {
  const raw = privateRead(file, MAX_SESSION_BYTES);
  if (!raw) return [];
  const data = JSON.parse(raw.toString("utf8")) as { version?: unknown; events?: unknown };
  if (
    data?.version !== 2 ||
    !Array.isArray(data.events) ||
    data.events.length > MAX_HOOK_SESSION_LIMIT ||
    !data.events.every((event: unknown): event is SessionEvent => {
      if (typeof event !== "object" || event === null) return false;
      const record = event as Partial<SessionEvent>;
      return (
        typeof record.id === "string" &&
        typeof record.promptHash === "string" &&
        /^[a-f0-9]{64}$/.test(record.promptHash) &&
        typeof record.at === "number" &&
        Number.isFinite(record.at)
      );
    })
  )
    throw new Error("Invalid hook session record");
  if (!data.events.some((event) => event.at >= now - SESSION_TTL_MS)) return [];
  return data.events;
}

function decide(session: HookSession, events: SessionEvent[], hash: string): SessionAdmission {
  if (events.length >= session.limit) return "capped";
  return !session.retry && events.some((event) => event.promptHash === hash)
    ? "duplicate"
    : "accepted";
}

export function peekSession(session: HookSession): SessionAdmission {
  try {
    if (!checkSessionPath(session, false)) return "accepted";
    const events = readSession(session.file);
    if (events.length === 0) return "accepted";
    const hash = promptHash(session, false);
    return hash ? decide(session, events, hash) : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function reserveSession(session: HookSession): SessionAdmission {
  try {
    checkSessionPath(session, true);
    const hash = promptHash(session, true);
    if (!hash) return "unavailable";
    const result = withLock(`${session.file}.lock`, 100, (): SessionAdmission => {
      const events = readSession(session.file);
      const outcome = decide(session, events, hash);
      if (outcome !== "accepted") return outcome;
      events.push({ id: randomUUID(), promptHash: hash, at: Date.now() });
      privateReplace(session.file, JSON.stringify({ version: 2, events }));
      return "accepted";
    });
    if (result === "accepted") pruneExpiredSessions(path.dirname(session.file), session.file);
    return result ?? "unavailable";
  } catch {
    return "unavailable";
  }
}

function pruneExpiredSessions(parent: string, current: string): void {
  try {
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = path.join(parent, entry.name);
      if (file === current) continue;
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile() || !isOwned(stat) || stat.mtimeMs >= cutoff) continue;
      if (/^[a-f0-9]{32}\.json$/.test(entry.name)) {
        fs.rmSync(file, { force: true });
      } else if (/^[a-f0-9]{64}\.v2\.json$/.test(entry.name)) {
        withLock(`${file}.lock`, 0, () => {
          if (readSession(file).length === 0) fs.rmSync(file, { force: true });
        });
      }
    }
  } catch {
    // A racing cleanup or a bad state file is not a hook failure.
  }
}

export function writeHookDiagnostic(homeDir: string, data: object): void {
  try {
    const state = resolveStateDir(homeDir);
    checkDirectory(state, true);
    privateReplace(path.join(state, "hook-diagnostics.json"), `${JSON.stringify(data)}\n`);
  } catch {
    // Diagnostics never alter the hook response.
  }
}
