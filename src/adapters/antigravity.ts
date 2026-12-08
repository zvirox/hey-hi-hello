import fs from "node:fs";
import path from "node:path";
import {
  type HookChange,
  HookSettingsError,
  backupSettings,
  isOurHookCommand,
  writeSettingsOrRestore,
} from "../hook-settings.js";

/**
 * Antigravity hooks (official docs, fetched 2026-12-08): a global
 * `hooks.json` maps hook names to per-event handler lists. Our entry is
 * the "hey-hi-hello" key with a single PreInvocation command handler that
 * injects the hint block via `injectSteps`. The same merge/backup/remove
 * discipline as the Claude/Codex settings adapters applies.
 */
export const ANTIGRAVITY_HOOK_NAME = "hey-hi-hello";
export const ANTIGRAVITY_HOOK_EVENT = "PreInvocation";

export function antigravityHooksPath(homeDir: string): string {
  return path.join(homeDir, ".gemini", "config", "hooks.json");
}

type HooksFile = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ourEntry(hooks: HooksFile, hooksPath: string): Record<string, unknown> {
  const entry = hooks[ANTIGRAVITY_HOOK_NAME];
  if (entry === undefined) return {};
  if (!isRecord(entry)) {
    throw new HookSettingsError(
      `"${ANTIGRAVITY_HOOK_NAME}" in ${hooksPath} must be an object; leaving it untouched.`,
    );
  }
  if (
    entry[ANTIGRAVITY_HOOK_EVENT] !== undefined &&
    !Array.isArray(entry[ANTIGRAVITY_HOOK_EVENT])
  ) {
    throw new HookSettingsError(
      `"${ANTIGRAVITY_HOOK_NAME}.${ANTIGRAVITY_HOOK_EVENT}" in ${hooksPath} must be an array; leaving it untouched.`,
    );
  }
  return entry;
}

function readHooksFile(hooksPath: string): { raw: string | null; hooks: HooksFile } {
  let raw: string;
  try {
    raw = fs.readFileSync(hooksPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { raw: null, hooks: {} };
    throw new HookSettingsError(
      `Cannot read ${hooksPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (raw.trim().length === 0) return { raw, hooks: {} };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HookSettingsError(`${hooksPath} is not valid JSON; leaving it untouched.`);
  }
  if (!isRecord(parsed)) {
    throw new HookSettingsError(`${hooksPath} must contain a JSON object; leaving it untouched.`);
  }
  ourEntry(parsed, hooksPath);
  return { raw, hooks: parsed };
}

function handlerCommand(handler: unknown): string | undefined {
  if (!isRecord(handler) || typeof handler.command !== "string") return undefined;
  return handler.command;
}

function preInvocationHandlers(entry: Record<string, unknown>): unknown[] {
  const handlers = entry[ANTIGRAVITY_HOOK_EVENT];
  return Array.isArray(handlers) ? handlers : [];
}

function withoutOurHandlers(handlers: unknown[]): unknown[] {
  return handlers.filter((handler) => {
    const command = handlerCommand(handler);
    return command === undefined || !isOurHookCommand(command);
  });
}

/** Our registered Antigravity PreInvocation commands. */
export function listAntigravityHookCommands(hooksPath: string): string[] {
  const { hooks } = readHooksFile(hooksPath);
  return preInvocationHandlers(ourEntry(hooks, hooksPath))
    .map(handlerCommand)
    .filter((command): command is string => command !== undefined && isOurHookCommand(command));
}

/** Add (or refresh) our PreInvocation handler, backing the file up first. */
export function installAntigravityHook(hooksPath: string, command: string): HookChange {
  const { raw, hooks } = readHooksFile(hooksPath);
  const entry = ourEntry(hooks, hooksPath);
  const handlers = preInvocationHandlers(entry);
  const ours = handlers.filter((handler) => {
    const handlerCommandValue = handlerCommand(handler);
    return handlerCommandValue !== undefined && isOurHookCommand(handlerCommandValue);
  });
  const wanted = { type: "command", command, timeout: 10 };
  if (
    ours.length === 1 &&
    isRecord(ours[0]) &&
    ours[0].command === command &&
    ours[0].timeout === 10
  ) {
    return { status: "unchanged", path: hooksPath, agent: "antigravity" };
  }

  const backupPath = raw === null ? undefined : backupSettings(hooksPath, raw);
  const next: HooksFile = {
    ...hooks,
    [ANTIGRAVITY_HOOK_NAME]: {
      ...entry,
      [ANTIGRAVITY_HOOK_EVENT]: [...withoutOurHandlers(handlers), wanted],
    },
  };
  writeSettingsOrRestore(hooksPath, next, raw, backupPath);
  return {
    status: ours.length > 0 ? "updated" : "installed",
    path: hooksPath,
    agent: "antigravity",
    ...(backupPath !== undefined ? { backupPath } : {}),
  };
}

/** Remove only our PreInvocation handlers; everything else is preserved. */
export function removeAntigravityHook(hooksPath: string): HookChange {
  const { raw, hooks } = readHooksFile(hooksPath);
  const entry = ourEntry(hooks, hooksPath);
  const handlers = preInvocationHandlers(entry);
  if (withoutOurHandlers(handlers).length === handlers.length) {
    return { status: "absent", path: hooksPath, agent: "antigravity" };
  }

  const backupPath = raw === null ? undefined : backupSettings(hooksPath, raw);
  const kept = withoutOurHandlers(handlers);
  const nextEntry: Record<string, unknown> = { ...entry };
  if (kept.length > 0) {
    nextEntry[ANTIGRAVITY_HOOK_EVENT] = kept;
  } else {
    delete nextEntry[ANTIGRAVITY_HOOK_EVENT];
  }
  const next: HooksFile = { ...hooks };
  if (Object.keys(nextEntry).length === 0) {
    delete next[ANTIGRAVITY_HOOK_NAME];
  } else {
    next[ANTIGRAVITY_HOOK_NAME] = nextEntry;
  }
  writeSettingsOrRestore(hooksPath, next, raw, backupPath);
  return {
    status: "removed",
    path: hooksPath,
    agent: "antigravity",
    ...(backupPath !== undefined ? { backupPath } : {}),
  };
}
