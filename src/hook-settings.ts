import fs from "node:fs";
import path from "node:path";

/** The Claude Code event that fires before a submitted prompt reaches the model. */
export const CLAUDE_HOOK_EVENT = "UserPromptSubmit";

export class HookSettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HookSettingsError";
  }
}

export interface HookChange {
  status: "installed" | "updated" | "unchanged" | "removed" | "absent";
  /** The settings file that was (or would have been) edited. */
  path: string;
  /** Copy of the previous content, written before any edit. */
  backupPath?: string;
}

interface CommandHook {
  type?: string;
  command?: string;
  [key: string]: unknown;
}

interface HookGroup {
  matcher?: string;
  hooks?: CommandHook[];
  [key: string]: unknown;
}

interface SettingsFile {
  hooks?: Record<string, HookGroup[]>;
  [key: string]: unknown;
}

export function claudeSettingsPath(homeDir: string): string {
  return path.join(homeDir, ".claude", "settings.json");
}

/**
 * Whether a hook command is one of ours. The command is `<invocation> hook`,
 * where the invocation is either the `hey-hi-hello` binary or this package's
 * cli.js, so the package name is the reliable marker across reinstalls and
 * moved checkouts.
 */
export function isOurHookCommand(command: string): boolean {
  return /\bhook\s*$/.test(command) && command.includes("hey-hi-hello");
}

function isOurHookEntry(hook: CommandHook): boolean {
  return typeof hook.command === "string" && isOurHookCommand(hook.command);
}

function readSettingsFile(settingsPath: string): { raw: string | null; settings: SettingsFile } {
  let raw: string;
  try {
    raw = fs.readFileSync(settingsPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { raw: null, settings: {} };
    throw new HookSettingsError(
      `Cannot read ${settingsPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (raw.trim().length === 0) return { raw, settings: {} };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HookSettingsError(`${settingsPath} is not valid JSON; leaving it untouched.`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new HookSettingsError(
      `${settingsPath} must contain a JSON object; leaving it untouched.`,
    );
  }
  return { raw, settings: parsed as SettingsFile };
}

/** Validate the shape we edit and return the live UserPromptSubmit groups. */
function hookGroups(settings: SettingsFile, settingsPath: string): HookGroup[] {
  const hooks = settings.hooks;
  if (hooks === undefined) return [];
  if (typeof hooks !== "object" || hooks === null || Array.isArray(hooks)) {
    throw new HookSettingsError(
      `"hooks" in ${settingsPath} must be an object; leaving it untouched.`,
    );
  }

  const groups = hooks[CLAUDE_HOOK_EVENT];
  if (groups === undefined) return [];
  if (!Array.isArray(groups)) {
    throw new HookSettingsError(
      `"hooks.${CLAUDE_HOOK_EVENT}" in ${settingsPath} must be an array; leaving it untouched.`,
    );
  }

  for (const group of groups) {
    if (typeof group !== "object" || group === null || Array.isArray(group)) {
      throw new HookSettingsError(
        `Every entry of "hooks.${CLAUDE_HOOK_EVENT}" in ${settingsPath} must be an object; leaving it untouched.`,
      );
    }
    if (group.hooks !== undefined && !Array.isArray(group.hooks)) {
      throw new HookSettingsError(
        `"hooks.${CLAUDE_HOOK_EVENT}[].hooks" in ${settingsPath} must be an array; leaving it untouched.`,
      );
    }
    for (const hook of group.hooks ?? []) {
      if (typeof hook !== "object" || hook === null || Array.isArray(hook)) {
        throw new HookSettingsError(
          `Every hook in ${settingsPath} must be an object; leaving it untouched.`,
        );
      }
    }
  }
  return groups;
}

function ourHookCount(groups: HookGroup[]): number {
  return groups.flatMap((group) => group.hooks ?? []).filter(isOurHookEntry).length;
}

/** Drop every entry of ours, keeping the user's other groups and hooks intact. */
function withoutOurHooks(groups: HookGroup[]): HookGroup[] {
  const result: HookGroup[] = [];
  for (const group of groups) {
    const original = group.hooks ?? [];
    const hooks = original.filter((hook) => !isOurHookEntry(hook));
    if (hooks.length === original.length) {
      result.push(group);
    } else if (hooks.length > 0) {
      result.push({ ...group, hooks });
    }
  }
  return result;
}

function detectIndent(raw: string | null): string | number {
  if (raw === null) return 2;
  const match = raw.match(/\n([ \t]+)"/);
  const indent = match?.[1];
  if (indent === undefined) return 2;
  return indent.includes("\t") ? "\t" : indent.length;
}

/** Timestamped so repeated edits never destroy the original file. */
function backupSettings(settingsPath: string, raw: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let backupPath = `${settingsPath}.bak-${stamp}`;
  let counter = 1;
  while (fs.existsSync(backupPath)) {
    backupPath = `${settingsPath}.bak-${stamp}-${counter}`;
    counter++;
  }
  fs.writeFileSync(backupPath, raw, { encoding: "utf8", mode: 0o600 });
  return backupPath;
}

/**
 * Atomic write that keeps the file's permissions and indentation style.
 * A crash leaves either the old settings or the new ones, never half a file.
 * If the settings file is a symlink (common with dotfile managers), the write
 * goes through to its target so the link itself survives.
 */
function writeSettings(
  settingsPath: string,
  settings: SettingsFile,
  previousRaw: string | null,
): void {
  let targetPath = settingsPath;
  try {
    targetPath = fs.realpathSync(settingsPath);
  } catch {
    // New file (or dangling link): write at the requested path.
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const trailingNewline = previousRaw === null || previousRaw.endsWith("\n") ? "\n" : "";
  const content = `${JSON.stringify(settings, null, detectIndent(previousRaw))}${trailingNewline}`;

  let mode = 0o600;
  if (previousRaw !== null) {
    try {
      mode = fs.statSync(targetPath).mode & 0o777;
    } catch {
      // Keep the private default.
    }
  }

  const temporary = `${targetPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, content, { encoding: "utf8", mode });
  fs.renameSync(temporary, targetPath);
}

/**
 * Write the updated settings, deleting the backup again if the write fails:
 * a backup must never outlive a file we did not actually change.
 */
function writeSettingsOrRestore(
  settingsPath: string,
  settings: SettingsFile,
  previousRaw: string | null,
  backupPath: string | undefined,
): void {
  try {
    writeSettings(settingsPath, settings, previousRaw);
  } catch (err) {
    if (backupPath !== undefined) fs.rmSync(backupPath, { force: true });
    throw err;
  }
}

/** Copy of a settings object without its `hooks` key. */
function omitHooks(settings: SettingsFile): SettingsFile {
  const result: SettingsFile = {};
  for (const [key, value] of Object.entries(settings)) {
    if (key !== "hooks") result[key] = value;
  }
  return result;
}

/** Every command of ours currently registered in the settings file. */
export function listOurHookCommands(settingsPath: string): string[] {
  const { settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath);
  return groups
    .flatMap((group) => group.hooks ?? [])
    .filter(isOurHookEntry)
    .map((hook) => hook.command ?? "");
}

/**
 * Add (or refresh) our UserPromptSubmit hook in Claude Code's user settings.
 * Merges into the existing file and backs it up first; never overwrites.
 */
export function installClaudeHook(settingsPath: string, command: string): HookChange {
  const { raw, settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath);

  const ours = groups.flatMap((group) => group.hooks ?? []).filter(isOurHookEntry);
  if (ours.length === 1 && ours[0]?.command === command) {
    return { status: "unchanged", path: settingsPath };
  }

  const backupPath = raw === null ? undefined : backupSettings(settingsPath, raw);
  const rebuilt = withoutOurHooks(groups);
  rebuilt.push({ hooks: [{ type: "command", command }] });
  settings.hooks = { ...(settings.hooks ?? {}), [CLAUDE_HOOK_EVENT]: rebuilt };
  writeSettingsOrRestore(settingsPath, settings, raw, backupPath);

  return {
    status: ours.length > 0 ? "updated" : "installed",
    path: settingsPath,
    ...(backupPath !== undefined ? { backupPath } : {}),
  };
}

/** Remove only our hook; every other setting and hook is preserved. */
export function removeClaudeHook(settingsPath: string): HookChange {
  const { raw, settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath);
  if (ourHookCount(groups) === 0) {
    return { status: "absent", path: settingsPath };
  }

  const backupPath = raw === null ? undefined : backupSettings(settingsPath, raw);
  const rebuilt = withoutOurHooks(groups);

  const hooks = { ...(settings.hooks ?? {}) };
  if (rebuilt.length === 0) {
    delete hooks[CLAUDE_HOOK_EVENT];
  } else {
    hooks[CLAUDE_HOOK_EVENT] = rebuilt;
  }
  const nextSettings: SettingsFile = {
    ...omitHooks(settings),
    ...(Object.keys(hooks).length > 0 ? { hooks } : {}),
  };

  writeSettingsOrRestore(settingsPath, nextSettings, raw, backupPath);
  return {
    status: "removed",
    path: settingsPath,
    ...(backupPath !== undefined ? { backupPath } : {}),
  };
}
