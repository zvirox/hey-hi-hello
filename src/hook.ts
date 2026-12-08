import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ActivationResult } from "./adapters/types.js";
import { loadConfig } from "./config.js";
import { resolveStateDir } from "./index.js";
import { rankSkills, tokenizeWords } from "./ranker.js";
import { scanSkills } from "./scanner.js";
import { sanitizeDisplay } from "./text.js";
import type { RankedSkill } from "./types.js";

/**
 * First line of the injected block. It doubles as the recursion guard: if a
 * prompt ever contains it, the block came back as input and must not be ranked
 * again.
 */
export const HOOK_MARKER = "Relevant skills for this task (read before starting):";

/** Kept small on purpose: this text enters the model's context on every turn. */
export const HOOK_TOP_K = 3;

/** A pasted prompt can be huge; anything past this is not a task description. */
export const MAX_HOOK_INPUT_BYTES = 2 * 1024 * 1024;

/** Max injections remembered (and allowed) per session before suppressing. */
export const MAX_SESSION_EVENTS = 50;

/** Session ids longer than this are treated as absent (hostile/garbage input). */
export const MAX_SESSION_ID_LENGTH = 200;

/** Session state files older than this are pruned on the next write. */
export const HOOK_STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const HOOK_STATE_DIR_NAME = "hook-state";

interface HookSessionEvent {
  /** Unique routing event id for this admission. */
  id: string;
  /** sha256 of the prompt text — prompts themselves are never stored. */
  promptHash: string;
  at: number;
}

interface HookSessionState {
  version: 1;
  events: HookSessionEvent[];
}

/** State file for one session; the id is hashed so any string is a safe filename. */
export function hookStatePath(homeDir: string, sessionId: string): string {
  const key = createHash("sha256").update(sessionId).digest("hex").slice(0, 32);
  return path.join(resolveStateDir(homeDir), HOOK_STATE_DIR_NAME, `${key}.json`);
}

function readHookSessionState(homeDir: string, sessionId: string): HookSessionState | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(hookStatePath(homeDir, sessionId), "utf8"),
    ) as Partial<HookSessionState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.events)) return null;
    const events = parsed.events.filter(
      (event): event is HookSessionEvent =>
        typeof event?.id === "string" &&
        typeof event?.promptHash === "string" &&
        typeof event?.at === "number",
    );
    return { version: 1, events };
  } catch {
    return null;
  }
}

function pruneOldHookStateFiles(dir: string): void {
  try {
    const cutoff = Date.now() - HOOK_STATE_TTL_MS;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const file = path.join(dir, name);
        if (fs.statSync(file).mtimeMs < cutoff) fs.rmSync(file, { force: true });
      } catch {
        // Best-effort pruning; a racing cleanup is not a hook failure.
      }
    }
  } catch {
    // Best-effort pruning; a racing cleanup is not a hook failure.
  }
}

function recordHookSessionEvent(homeDir: string, sessionId: string, promptHash: string): void {
  try {
    const state = readHookSessionState(homeDir, sessionId) ?? { version: 1 as const, events: [] };
    state.events.push({ id: randomUUID(), promptHash, at: Date.now() });
    state.events = state.events.slice(-MAX_SESSION_EVENTS);
    const file = hookStatePath(homeDir, sessionId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(state)}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temporary, file);
    pruneOldHookStateFiles(path.dirname(file));
  } catch {
    // Bookkeeping must never break the hook (fail-silent contract).
  }
}

export interface HookEvent {
  prompt: string;
  cwd: string;
  sessionId?: string;
}

function isDirectory(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Parse the JSON Claude Code writes to a UserPromptSubmit hook's stdin.
 * Returns null for anything unexpected; the caller stays silent.
 */
export function parseHookEvent(raw: string): HookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;

  const event = parsed as {
    prompt?: unknown;
    cwd?: unknown;
    hook_event_name?: unknown;
    session_id?: unknown;
  };
  if (event.hook_event_name !== undefined && event.hook_event_name !== "UserPromptSubmit") {
    return null;
  }

  const prompt = typeof event.prompt === "string" ? event.prompt.trim() : "";
  if (prompt.length === 0) return null;

  const cwd =
    typeof event.cwd === "string" && isDirectory(event.cwd)
      ? path.resolve(event.cwd)
      : process.cwd();

  const rawSessionId = typeof event.session_id === "string" ? event.session_id.trim() : "";
  const sessionId =
    rawSessionId.length > 0 && rawSessionId.length <= MAX_SESSION_ID_LENGTH
      ? rawSessionId
      : undefined;
  return { prompt, cwd, ...(sessionId !== undefined ? { sessionId } : {}) };
}

/**
 * Parse an Antigravity PreInvocation event (official docs 2026-12-08):
 * JSON on stdin with `hookEventName`, `lastUserInput`, `cwd`, and
 * `conversationId`. Lenient about a missing event name so synthetic
 * doctor probes still route; a present non-PreInvocation name is ignored.
 */
export function parseAntigravityHookEvent(raw: string): HookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;

  const event = parsed as {
    hookEventName?: unknown;
    lastUserInput?: unknown;
    prompt?: unknown;
    cwd?: unknown;
    conversationId?: unknown;
    session_id?: unknown;
  };
  if (event.hookEventName !== undefined && event.hookEventName !== "PreInvocation") {
    return null;
  }

  const promptText =
    typeof event.lastUserInput === "string"
      ? event.lastUserInput
      : typeof event.prompt === "string"
        ? event.prompt
        : "";
  const prompt = promptText.trim();
  if (prompt.length === 0) return null;

  const cwd =
    typeof event.cwd === "string" && isDirectory(event.cwd)
      ? path.resolve(event.cwd)
      : process.cwd();

  const rawSession =
    typeof event.conversationId === "string"
      ? event.conversationId
      : typeof event.session_id === "string"
        ? event.session_id
        : "";
  const sessionId =
    rawSession.trim().length > 0 && rawSession.trim().length <= MAX_SESSION_ID_LENGTH
      ? rawSession.trim()
      : undefined;
  return { prompt, cwd, ...(sessionId !== undefined ? { sessionId } : {}) };
}

/** Antigravity stdout contract: JSON steps, or `{}` when there is nothing to inject. */
export function formatAntigravityOutput(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "{}\n";
  return `${JSON.stringify({
    injectSteps: [{ systemMessage: { systemMessage: trimmed } }],
  })}\n`;
}
/**
 * Prompts not worth a routing pass: greetings, bare words, shell/slash modes
 * that have their own handling, and our own injected block.
 */
export function isTrivialPrompt(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (trimmed.length < 3) return true;
  if (trimmed.startsWith("!") || trimmed.startsWith("/")) return true;
  if (trimmed.includes(HOOK_MARKER)) return true;
  // One meaningful word is not a task ("hi", "thanks", "refactor").
  return tokenizeWords(trimmed).length < 2;
}

/** The block Claude Code adds to context, or "" when there is nothing to say. */
export function formatHookContext(selected: RankedSkill[]): string {
  if (selected.length === 0) return "";
  const lines = [HOOK_MARKER];
  for (const item of selected) {
    lines.push(`- ${sanitizeDisplay(item.skill.id)} — ${sanitizeDisplay(item.skill.skillFile)}`);
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Rank a prompt against the local inventory and render the hint block.
 * May throw (bad config, unreadable home); `runHook` is the fail-silent edge.
 */
export function buildHookContext(prompt: string, cwd: string, sessionId?: string): string {
  return buildActivation(prompt, cwd, sessionId).text ?? "";
}

/**
 * The `prompt_injection` activation every hook adapter ultimately serves:
 * Claude Code/Codex print `text` to stdout as added context, the OpenCode
 * plugin appends it to the admitted prompt. No adapter implements
 * `direct_api`, and none may claim `loaded_verified`.
 *
 * Recursion prevention: with a session id, an identical prompt already
 * routed in this session is suppressed (hosts that re-admit an injected
 * prompt cannot loop us), and injections stop at MAX_SESSION_EVENTS per
 * session. Without a session id the stateless behavior is unchanged.
 * State problems never fail the hook — they degrade to stateless.
 */
export function buildActivation(prompt: string, cwd: string, sessionId?: string): ActivationResult {
  if (isTrivialPrompt(prompt)) {
    return { mode: "prompt_injection", text: "", skillIds: [] };
  }

  const homeDir = os.homedir();
  const promptHash = createHash("sha256").update(prompt).digest("hex");
  if (sessionId !== undefined) {
    const seen = readHookSessionState(homeDir, sessionId);
    if (
      seen !== null &&
      (seen.events.length >= MAX_SESSION_EVENTS ||
        seen.events.some((event) => event.promptHash === promptHash))
    ) {
      return { mode: "prompt_injection", text: "", skillIds: [] };
    }
  }

  const loaded = loadConfig();
  const scan = scanSkills({ cwd, config: loaded.config });
  const ranked = rankSkills(prompt, scan.skills, {
    topK: HOOK_TOP_K,
    minScore: loaded.config.ranking.minimum_score,
    cwd,
  });
  const text = formatHookContext(ranked.selected);
  if (sessionId !== undefined && text.length > 0) {
    recordHookSessionEvent(homeDir, sessionId, promptHash);
  }
  return {
    mode: "prompt_injection",
    text,
    skillIds: ranked.selected.map((item) => item.skill.id),
  };
}

async function readStdin(limit: number = MAX_HOOK_INPUT_BYTES): Promise<string | null> {
  // A terminal means no event is being piped in; reading would just block.
  if (process.stdin.isTTY) return null;

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > limit) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * `hey-hi-hello hook`, wired as a Claude Code UserPromptSubmit hook.
 *
 * Fails silent by contract: on any error it prints nothing and exits 0, so a
 * broken install can never block or corrupt the user's prompt.
 */
export async function runHook(agent?: string): Promise<void> {
  const antigravity = agent === "antigravity";
  try {
    const raw = await readStdin();
    if (raw === null) {
      if (antigravity) process.stdout.write("{}\n");
      return;
    }

    const event = antigravity ? parseAntigravityHookEvent(raw) : parseHookEvent(raw);
    if (event === null) {
      if (antigravity) process.stdout.write("{}\n");
      return;
    }

    const context = buildHookContext(event.prompt, event.cwd, event.sessionId);
    if (antigravity) {
      process.stdout.write(formatAntigravityOutput(context));
    } else if (context.length > 0) {
      process.stdout.write(context);
    }
  } catch {
    if (antigravity) {
      try {
        process.stdout.write("{}\n");
      } catch {
        // Deliberately silent.
      }
    }
    // Deliberately silent.
  }
}
