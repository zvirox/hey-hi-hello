import fs from "node:fs";
import path from "node:path";
import {
  isLegacyNpx,
  isNodeLauncher,
  parseInvocation,
  resolvePackageScript,
} from "./executable.js";

/** The prompt-submit event both Claude Code and Codex hooks use. */
export const COMMAND_HOOK_EVENT = "UserPromptSubmit";

/** Backwards-compatible alias for the Claude Code name of the same event. */
export const CLAUDE_HOOK_EVENT = COMMAND_HOOK_EVENT;

export class HookSettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HookSettingsError";
  }
}

export interface HookChange {
  status: "installed" | "updated" | "unchanged" | "removed" | "absent";
  /** Which agent this change belongs to, when known. */
  agent?: "claude" | "codex" | "opencode" | "antigravity";
  /** The settings file (or plugin directory) that was (or would have been) edited. */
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
 * User-level Codex hooks file: `$CODEX_HOME/hooks.json`, or
 * `~/.codex/hooks.json` when CODEX_HOME is unset/empty.
 */
export function codexHooksPath(homeDir: string, codexHome?: string): string {
  const override = codexHome !== undefined ? codexHome : process.env.CODEX_HOME;
  if (override !== undefined && override.trim().length > 0) {
    return path.join(override, "hooks.json");
  }
  return path.join(homeDir, ".codex", "hooks.json");
}

/**
 * Match recognized launch forms, including stale paths that refresh can replace.
 * Ownership of a setting is separate from permission to execute its command.
 */
export function isOurHookCommand(command: string): boolean {
  const invocation = parseInvocation(command);
  if (invocation?.action !== "hook") return false;
  if (isLegacyNpx(invocation.launcher) || !isNodeLauncher(invocation.launcher)) return true;
  const script = invocation.operand ?? "";
  return (
    /(?:^|[/\\])hey-hi-hello[/\\]dist[/\\]cli\.js$/i.test(script) ||
    resolvePackageScript(script, "hey-hi-hello") !== undefined
  );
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

/** Validate the shape we edit and return the live groups for one event. */
function hookGroups(settings: SettingsFile, settingsPath: string, eventName: string): HookGroup[] {
  const hooks = settings.hooks;
  if (hooks === undefined) return [];
  if (typeof hooks !== "object" || hooks === null || Array.isArray(hooks)) {
    throw new HookSettingsError(
      `"hooks" in ${settingsPath} must be an object; leaving it untouched.`,
    );
  }

  const groups = hooks[eventName];
  if (groups === undefined) return [];
  if (!Array.isArray(groups)) {
    throw new HookSettingsError(
      `"hooks.${eventName}" in ${settingsPath} must be an array; leaving it untouched.`,
    );
  }

  for (const group of groups) {
    if (typeof group !== "object" || group === null || Array.isArray(group)) {
      throw new HookSettingsError(
        `Every entry of "hooks.${eventName}" in ${settingsPath} must be an object; leaving it untouched.`,
      );
    }
    if (group.hooks !== undefined && !Array.isArray(group.hooks)) {
      throw new HookSettingsError(
        `"hooks.${eventName}[].hooks" in ${settingsPath} must be an array; leaving it untouched.`,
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
export function backupSettings(settingsPath: string, raw: string): string {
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
export function writeSettingsOrRestore(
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
export function listOurHookCommands(
  settingsPath: string,
  eventName: string = COMMAND_HOOK_EVENT,
): string[] {
  const { settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath, eventName);
  return groups
    .flatMap((group) => group.hooks ?? [])
    .filter(isOurHookEntry)
    .map((hook) => hook.command ?? "");
}

/**
 * Add (or refresh) our command hook for one event in a hooks settings file
 * (Claude Code `settings.json` and Codex `hooks.json` share this shape).
 * Merges into the existing file and backs it up first; never overwrites.
 */
export function installCommandHook(
  settingsPath: string,
  command: string,
  eventName: string = COMMAND_HOOK_EVENT,
): HookChange {
  const { raw, settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath, eventName);

  const ours = groups.flatMap((group) => group.hooks ?? []).filter(isOurHookEntry);
  if (ours.length === 1 && ours[0]?.command === command) {
    return { status: "unchanged", path: settingsPath };
  }

  const backupPath = raw === null ? undefined : backupSettings(settingsPath, raw);
  const rebuilt = withoutOurHooks(groups);
  rebuilt.push({ hooks: [{ type: "command", command }] });
  settings.hooks = { ...(settings.hooks ?? {}), [eventName]: rebuilt };
  writeSettingsOrRestore(settingsPath, settings, raw, backupPath);

  return {
    status: ours.length > 0 ? "updated" : "installed",
    path: settingsPath,
    ...(backupPath !== undefined ? { backupPath } : {}),
  };
}

/** Remove only our hook for one event; every other setting and hook is preserved. */
export function removeCommandHook(
  settingsPath: string,
  eventName: string = COMMAND_HOOK_EVENT,
): HookChange {
  const { raw, settings } = readSettingsFile(settingsPath);
  const groups = hookGroups(settings, settingsPath, eventName);
  if (ourHookCount(groups) === 0) {
    return { status: "absent", path: settingsPath };
  }

  const backupPath = raw === null ? undefined : backupSettings(settingsPath, raw);
  const rebuilt = withoutOurHooks(groups);

  const hooks = { ...(settings.hooks ?? {}) };
  if (rebuilt.length === 0) {
    delete hooks[eventName];
  } else {
    hooks[eventName] = rebuilt;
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

/** Add (or refresh) our UserPromptSubmit hook in Claude Code's user settings. */
export function installClaudeHook(settingsPath: string, command: string): HookChange {
  return { ...installCommandHook(settingsPath, command), agent: "claude" };
}

/** Remove only our hook from Claude Code's user settings. */
export function removeClaudeHook(settingsPath: string): HookChange {
  return { ...removeCommandHook(settingsPath), agent: "claude" };
}

/**
 * Add (or refresh) our UserPromptSubmit hook in Codex's hooks.json. Codex
 * sends the same event JSON our hook command already parses and treats
 * plain stdout as added context, so the same command works for both.
 * Note Codex requires the user to review/trust the hook (`/hooks`) before
 * it runs; installing the file is only half the step.
 */
export function installCodexHook(settingsPath: string, command: string): HookChange {
  return { ...installCommandHook(settingsPath, command), agent: "codex" };
}

/** Remove only our hook from Codex's hooks.json. */
export function removeCodexHook(settingsPath: string): HookChange {
  return { ...removeCommandHook(settingsPath), agent: "codex" };
}
