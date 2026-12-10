import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HookAgent } from "./adapters/types.js";

export function realFile(file: string, mode: number = fs.constants.R_OK): string | undefined {
  if (!path.isAbsolute(file)) return undefined;
  try {
    const resolved = fs.realpathSync.native(file);
    if (!fs.statSync(resolved).isFile()) return undefined;
    fs.accessSync(resolved, mode);
    return resolved;
  } catch {
    return undefined;
  }
}

export const currentNodePath = (): string =>
  realFile(process.execPath, fs.constants.X_OK) ?? process.execPath;

export const bundledCliPath = (): string =>
  fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function isWithin(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function realDirectory(directory: string): string | undefined {
  try {
    const resolved = fs.realpathSync.native(directory);
    return fs.statSync(resolved).isDirectory() ? resolved : undefined;
  } catch {
    return undefined;
  }
}

export function projectDirectory(cwd: string): string {
  const directory = realDirectory(cwd) ?? path.resolve(cwd);
  for (let parent = directory; path.dirname(parent) !== parent; parent = path.dirname(parent)) {
    if (fs.existsSync(path.join(parent, ".git"))) return parent;
  }
  return directory;
}

/** Resolve an explicit PATH only. Exclude relative and project-local entries. */
function pathLookup(pathEnv: string, cwd: string) {
  const workingDirectory = projectDirectory(cwd);
  const atFilesystemRoot = path.dirname(workingDirectory) === workingDirectory;
  const outsideProject = (file: string): boolean =>
    file !== workingDirectory && (atFilesystemRoot || !isWithin(workingDirectory, file));
  return { directories: pathDirectories(pathEnv, outsideProject), outsideProject };
}

function* pathDirectories(
  pathEnv: string,
  outsideProject: (file: string) => boolean,
): Iterable<string> {
  for (const entry of pathEnv.split(path.delimiter)) {
    const candidate = process.platform === "win32" ? entry.replace(/^"([^"]+)"$/, "$1") : entry;
    if (!path.isAbsolute(candidate)) continue;
    if (process.platform === "win32" && !/^[A-Za-z]:[/\\]/.test(candidate)) continue;
    const directory = realDirectory(candidate);
    if (directory !== undefined && outsideProject(directory)) yield directory;
  }
}

export function resolveNodeOnPath(pathEnv: string, cwd: string): string | undefined {
  const name = process.platform === "win32" ? "node.exe" : "node";
  const { directories, outsideProject } = pathLookup(pathEnv, cwd);
  for (const directory of directories) {
    const executable = realFile(path.join(directory, name), fs.constants.X_OK);
    if (executable !== undefined) return outsideProject(executable) ? executable : undefined;
  }
  return undefined;
}

const PACKAGE_BINS = {
  "hey-hi-hello": { name: "hey-hi-hello", script: "dist/cli.js" },
  npm: { name: "npm", script: "bin/npm-cli.js" },
  npx: { name: "npm", script: "bin/npx-cli.js" },
} as const;
type PackageBin = keyof typeof PACKAGE_BINS;

/** Recognize the package's declared entry point at its normal relative path. */
export function resolvePackageScript(file: string, bin: PackageBin): string | undefined {
  const expected = PACKAGE_BINS[bin];
  const script = realFile(file);
  if (script === undefined) return undefined;
  const root = path.dirname(path.dirname(script));
  if (script !== path.join(root, expected.script)) return undefined;

  const manifest = path.join(root, "package.json");
  try {
    const stat = fs.lstatSync(manifest);
    if (!stat.isFile() || stat.size > 1024 * 1024) return undefined;
    const metadata = JSON.parse(fs.readFileSync(manifest, "utf8")) as {
      name?: string;
      bin?: Record<string, string> | string;
    };
    const declared =
      typeof metadata.bin === "string"
        ? metadata.name === bin && metadata.bin
        : metadata.bin?.[bin];
    if (
      metadata.name === expected.name &&
      typeof declared === "string" &&
      !path.isAbsolute(declared) &&
      path.resolve(root, declared) === script
    ) {
      return script;
    }
  } catch {
    // A missing or malformed package manifest cannot identify this entry point.
  }
  return undefined;
}

/** Follow POSIX npm bin links, or use the JS sibling of a Windows npm .cmd shim. */
export function resolvePackageBin(
  bin: PackageBin,
  pathEnv: string = process.env.PATH ?? "",
  cwd: string = process.cwd(),
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const expected = PACKAGE_BINS[bin];
  const { directories, outsideProject } = pathLookup(pathEnv, cwd);
  for (const directory of directories) {
    let script: string | undefined;
    if (platform === "win32") {
      const shim = realFile(path.join(directory, `${bin}.cmd`));
      if (shim === undefined) continue;
      if (!outsideProject(shim)) return undefined;
      script = path.join(path.dirname(shim), "node_modules", expected.name, expected.script);
    } else {
      script = realFile(path.join(directory, bin), fs.constants.X_OK);
      if (script === undefined) continue;
    }
    const resolved = resolvePackageScript(script, bin);
    return resolved !== undefined && outsideProject(resolved) ? resolved : undefined;
  }
  return undefined;
}

export function formatLocalInvocation(argv: readonly string[]): string {
  return argv
    .map((argument) => {
      if (/[\r\n\0]/.test(argument)) {
        throw new Error("The installation path must fit on one command line.");
      }
      if (process.platform === "win32") {
        // Forward slashes work in both cmd.exe hook strings and Bash entry skills.
        if (/[%!$`"]/.test(argument)) {
          throw new Error("The installation path contains characters that Windows shells expand.");
        }
        return `"${argument.replaceAll("\\", "/")}"`;
      }
      return `"${argument.replace(/["\\$`]/g, "\\$&")}"`;
    })
    .join(" ");
}

interface ParsedInvocation {
  launcher: string;
  operand?: string;
  action: "hook" | "rank";
  agent?: HookAgent;
}

// Only parse the literal words we emit or used to emit. Host shell syntax lives
// outside this grammar and must never be handed to a subprocess by doctor.
const LITERAL_WORD =
  /^("(?:[^"\\$`\r\n\0]|\\["\\$`])*"|'[^'\r\n\0]*'|[^\s'"$`;&|<>()!*?~]+)(?=[ \t]|$)/;
const WINDOWS_QUOTED_PATH = /^"([A-Za-z]:\\[^"\r\n\0%!$`]*)"(?=[ \t]|$)/;
const LEGACY_NPX_SPEC = /^hey-hi-hello(?:@[\w.+-]+)?$/;
const EXACT_NPX_SPEC = /^hey-hi-hello@\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/;

function takeWord(command: string): { word: string; tail: string } | undefined {
  const match = LITERAL_WORD.exec(command);
  const windows = match === null ? WINDOWS_QUOTED_PATH.exec(command) : null;
  const literal = match?.[0] ?? windows?.[0];
  if (literal === undefined) return undefined;
  let word = literal;
  if (literal.startsWith('"')) {
    word = windows?.[1] ?? literal.slice(1, -1).replace(/\\(["\\$`])/g, "$1");
  }
  if (literal.startsWith("'")) word = literal.slice(1, -1);
  if (process.platform === "win32" && /[%!]/.test(word)) return undefined;
  return { word, tail: command.slice(literal.length).replace(/^[ \t]+/, "") };
}

function launcherName(launcher: string): string {
  return path.posix.basename(launcher.replaceAll("\\", "/")).toLowerCase();
}

export function isNodeLauncher(launcher: string): boolean {
  return /^(?:node(?:\.exe)?|nodejs)$/.test(launcherName(launcher));
}

export function isLegacyNpx(launcher: string): boolean {
  return /^(?:npx|npx\.cmd)$/.test(launcher);
}

export function isPinnedNpx(invocation: ParsedInvocation): boolean {
  return EXACT_NPX_SPEC.test(invocation.operand ?? "");
}

export function parseInvocation(command: string): ParsedInvocation | undefined {
  const first = takeWord(command.trim());
  if (first === undefined) return undefined;
  const launcher = first.word;
  let rest = first.tail;
  let operand: string | undefined;
  if (isNodeLauncher(launcher)) {
    const script = takeWord(rest);
    if (script === undefined) return undefined;
    operand = script.word;
    rest = script.tail;
  } else if (isLegacyNpx(launcher)) {
    const spec = /^(?:(?:-y|--yes)[ \t]+)?(\S+)[ \t]+/.exec(rest);
    if (spec?.[1] === undefined || !LEGACY_NPX_SPEC.test(spec[1])) return undefined;
    operand = spec[1];
    rest = rest.slice(spec[0].length);
  } else if (!/^hey-hi-hello(?:\.cmd)?$/.test(launcherName(launcher))) {
    return undefined;
  }

  const prefix = { launcher, ...(operand === undefined ? {} : { operand }) };
  if (/^rank(?:[ \t]|$)/.test(rest)) return { ...prefix, action: "rank" };
  const hook = /^hook(?:[ \t]+--agent[ \t]+(claude|codex|antigravity|opencode))?$/.exec(rest);
  if (hook === null) return undefined;
  const agent = hook[1] as HookAgent | undefined;
  return { ...prefix, action: "hook", ...(agent === undefined ? {} : { agent }) };
}
