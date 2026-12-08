import fs from "node:fs";
import path from "node:path";
import type { ActivationResult } from "./adapters/types.js";
import { loadConfig } from "./config.js";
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

export interface HookEvent {
  prompt: string;
  cwd: string;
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

  const event = parsed as { prompt?: unknown; cwd?: unknown; hook_event_name?: unknown };
  if (event.hook_event_name !== undefined && event.hook_event_name !== "UserPromptSubmit") {
    return null;
  }

  const prompt = typeof event.prompt === "string" ? event.prompt.trim() : "";
  if (prompt.length === 0) return null;

  const cwd =
    typeof event.cwd === "string" && isDirectory(event.cwd)
      ? path.resolve(event.cwd)
      : process.cwd();
  return { prompt, cwd };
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
export function buildHookContext(prompt: string, cwd: string): string {
  return buildActivation(prompt, cwd).text ?? "";
}

/**
 * The `prompt_injection` activation every hook adapter ultimately serves:
 * Claude Code/Codex print `text` to stdout as added context, the OpenCode
 * plugin appends it to the admitted prompt. No adapter implements
 * `direct_api`, and none may claim `loaded_verified`.
 */
export function buildActivation(prompt: string, cwd: string): ActivationResult {
  if (isTrivialPrompt(prompt)) {
    return { mode: "prompt_injection", text: "", skillIds: [] };
  }

  const loaded = loadConfig();
  const scan = scanSkills({ cwd, config: loaded.config });
  const ranked = rankSkills(prompt, scan.skills, {
    topK: HOOK_TOP_K,
    minScore: loaded.config.ranking.minimum_score,
    cwd,
  });
  return {
    mode: "prompt_injection",
    text: formatHookContext(ranked.selected),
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
export async function runHook(): Promise<void> {
  try {
    const raw = await readStdin();
    if (raw === null) return;

    const event = parseHookEvent(raw);
    if (event === null) return;

    const context = buildHookContext(event.prompt, event.cwd);
    if (context.length > 0) process.stdout.write(context);
  } catch {
    // Deliberately silent.
  }
}
