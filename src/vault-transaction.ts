import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultError";
  }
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
    throw new VaultError(`Unsupported file type at ${current}`);
  };

  walk(target, "");
  return `sha256:${hash.digest("hex")}`;
}

/**
 * Whether a path exists, without following symlinks. A vaulted link can
 * dangle while its shared target is vaulted too; the link itself is still
 * there, and that is what the manifest records.
 */
export function pathExists(candidate: string): boolean {
  return fs.lstatSync(candidate, { throwIfNoEntry: false }) !== undefined;
}

// A skill may itself be a link. Its parents may not be redirected.
export function assertDirectories(dir: string, home: string) {
  for (let current = path.resolve(dir); current !== home; current = path.dirname(current)) {
    // macOS system prefixes are symlinks even in disposable test homes.
    if (process.platform === "darwin" && ["/tmp", "/var", "/etc"].includes(current)) break;
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new VaultError(`Unsafe directory or link: ${current}`);
    if (path.dirname(current) === current) break;
  }
}

const lockName = ".vault-lock";
function ownerOf(dir: string) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isDirectory()) throw new VaultError("Unsafe vault lock.");
  const owners = fs.readdirSync(dir);
  if (!owners.length) return null; // Process died between unlink and rmdir.
  const owner = owners[0];
  if (owners.length !== 1 || !owner || !/^[1-9]\d{0,9}-[0-9a-f-]{36}$/.test(owner))
    throw new VaultError("Invalid vault lock. Inspect it before retrying.");
  return owner;
}
function alive(owner: string) {
  try {
    process.kill(Number(owner.split("-")[0]), 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== "ESRCH";
  }
}
export function vaultLock(vault: string) {
  const owner = ownerOf(path.join(vault, lockName));
  return owner === undefined ? "free" : owner === null ? "stale" : alive(owner) ? "busy" : "stale";
}

function release(dir: string, owner: string) {
  // Unlink only this owner's unique marker. Another recovering process
  // cannot remove a successor's non-empty lock directory.
  fs.unlinkSync(path.join(dir, owner));
  try {
    fs.rmdirSync(dir);
  } catch (err) {
    if (!["ENOTEMPTY", "EEXIST"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
  }
}

export function withVaultLock<T>(vault: string, recover: boolean, run: () => T): T {
  fs.mkdirSync(vault, { recursive: true, mode: 0o700 });
  const dir = path.join(vault, lockName);
  const previous = ownerOf(dir);
  if (previous !== undefined) {
    if (previous && alive(previous)) throw new VaultError("Vault locked by an active operation.");
    if (!recover) throw new VaultError("Stale vault lock. Run vault recover first.");
    try {
      if (previous) release(dir, previous);
      else fs.rmdirSync(dir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTEMPTY" || code === "EEXIST") {
        throw new VaultError("Vault lock contention. Retry later.");
      }
      throw err;
    }
  }
  // Publish a non-empty directory in one rename, never an ownerless lock.
  const owner = `${process.pid}-${randomUUID()}`;
  const candidate = path.join(vault, `.claim-${owner}`);
  fs.mkdirSync(candidate, { mode: 0o700 });
  try {
    fs.writeFileSync(path.join(candidate, owner), "", { flag: "wx", mode: 0o600 });
    fs.renameSync(candidate, dir);
  } catch (err) {
    fs.rmSync(path.join(candidate, owner), { force: true });
    fs.rmdirSync(candidate);
    if (pathExists(dir)) throw new VaultError("Vault lock contention. Retry later.");
    throw err;
  }
  try {
    return run();
  } finally {
    release(dir, owner);
  }
}

export function isVaultStage(name: string): boolean {
  return /^\.hhh-stage-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(name);
}

export function stagePath(destination: string, id: string) {
  return path.join(path.dirname(destination), `.hhh-stage-${id}`);
}

function checkHash(file: string, expected: string) {
  if (hashPath(file) !== expected)
    throw new VaultError(`${file} did not match its recorded hash. Inspect both paths.`);
}

function preserveModes(source: string, destination: string) {
  const stat = fs.lstatSync(source);
  if (stat.isSymbolicLink()) return;
  const target = fs.lstatSync(destination);
  if (target.isSymbolicLink() || target.isDirectory() !== stat.isDirectory())
    throw new VaultError("Staging path changed during transfer.");
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(source))
      preserveModes(path.join(source, name), path.join(destination, name));
  }
  fs.chmodSync(destination, stat.mode & 0o777);
  fs.utimesSync(destination, stat.atime, stat.mtime);
}

export function movePath(
  source: string,
  destination: string,
  expectedHash: string,
  id: string = randomUUID(),
  home = os.homedir(),
): void {
  const checkParents = () => {
    assertDirectories(path.dirname(source), home);
    assertDirectories(path.dirname(destination), home);
  };
  checkParents();
  const stat = fs.lstatSync(source);
  const verifySource = () => {
    checkParents();
    const current = fs.lstatSync(source);
    if (current.ino !== stat.ino || current.dev !== stat.dev)
      throw new VaultError("Source identity changed.");
    checkHash(source, expectedHash);
  };
  const checkFree = () => {
    if (pathExists(destination)) throw new VaultError(`Destination exists: ${destination}`);
  };
  fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
  verifySource();
  checkFree();
  if (stat.isSymbolicLink()) {
    // rename would silently replace a racing file. Link creation is exclusive.
    const target = fs.readlinkSync(source);
    if (process.platform === "win32" && path.isAbsolute(target) && target.endsWith("\\")) {
      fs.symlinkSync(target, destination, "junction");
    } else if (process.platform === "win32" && path.isAbsolute(target)) {
      // Preserve directory symlinks so Node 20's junction trailing backslash
      // does not alter readlink text or the recorded content hash.
      try {
        fs.symlinkSync(target, destination, "dir");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EPERM") throw err;
        fs.symlinkSync(target, destination, "junction");
      }
    } else {
      // NTFS junctions require absolute paths and corrupt relative targets.
      fs.symlinkSync(target, destination, "dir");
    }
    checkHash(destination, expectedHash);
    verifySource();
    fs.unlinkSync(source);
    return;
  }
  if (!stat.isDirectory()) throw new VaultError("Expected a skill directory or link.");
  try {
    fs.renameSync(source, destination);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    const stage = stagePath(destination, id);
    verifySource();
    if (pathExists(stage)) throw new VaultError("Staging path already exists.");
    fs.cpSync(source, stage, {
      recursive: true,
      dereference: false,
      verbatimSymlinks: true,
      preserveTimestamps: true,
      force: false,
      errorOnExist: true,
    });
    verifySource();
    checkHash(stage, expectedHash);
    preserveModes(source, stage);
    checkHash(stage, expectedHash);
    verifySource();
    checkFree();
    fs.renameSync(stage, destination);
    checkHash(destination, expectedHash);
    verifySource();
    fs.rmSync(source, { recursive: true });
  }
  checkParents();
  checkHash(destination, expectedHash);
}
