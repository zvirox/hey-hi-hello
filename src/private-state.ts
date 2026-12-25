import { randomUUID } from "node:crypto";
import fs from "node:fs";

export function backupPathWithStamp(basePath: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let candidate = `${basePath}.bak-${stamp}`;
  let counter = 1;
  while (fs.lstatSync(candidate, { throwIfNoEntry: false }) !== undefined) {
    candidate = `${basePath}.bak-${stamp}-${counter}`;
    counter++;
  }
  return candidate;
}

export function isOwned(stat: fs.Stats): boolean {
  const uid = process.getuid?.();
  return uid === undefined || stat.uid === uid;
}

export function checkDirectory(dir: string, create: boolean): boolean {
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
    throw new Error("Unsafe private state directory");
  }
  return true;
}

export function privateRead(file: string, limit: number): Buffer | undefined {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (
    !stat.isFile() ||
    !isOwned(stat) ||
    stat.size > limit ||
    (process.platform !== "win32" && (stat.mode & 0o077) !== 0)
  ) {
    throw new Error("Unsafe private state record");
  }
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev) {
      throw new Error("Private state changed during read");
    }
    const bytes = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = fs.readSync(fd, bytes, length, bytes.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > limit) throw new Error("Oversized private state");
    return bytes.subarray(0, length);
  } finally {
    fs.closeSync(fd);
  }
}

export function privateReplace(file: string, content: string | Buffer): void {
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
