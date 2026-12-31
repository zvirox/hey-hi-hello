import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { routingEvents } from "./activation.js";
import { admissionResponse } from "./adapters/opencode-catalog.js";
import { readPolicy } from "./adapters/opencode-policy.js";
import type { ActivationResult } from "./adapters/types.js";
import { type AppConfig, loadConfig } from "./config.js";
import { HOOK_MARKER, hintLine } from "./context-budget.js";
import {
  type HookHost,
  hookSession,
  peekSession,
  reserveSession,
  writeHookDiagnostic,
} from "./hook-state.js";
import { profileBudgets, resolveProfile } from "./profile.js";
import { rankSkills, tokenizeWords } from "./ranker.js";
import { scanSkills } from "./scanner.js";
import type { RankedSkill } from "./types.js";
import { recordUsage } from "./usage.js";

export { HOOK_MARKER };

/** Kept small on purpose: this text enters the model's context on every turn. */
export const HOOK_TOP_K = 3;

/** A pasted prompt can be huge; anything past this is not a task description. */
export const MAX_HOOK_INPUT_BYTES = 2 * 1024 * 1024;

/** Session ids longer than this are treated as absent. */
export const MAX_SESSION_ID_LENGTH = 200;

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
 * Keep greetings, vague follow-ups, shell/slash commands, and the hook's own
 * output out of routing. A standalone action can still match a local skill.
 */
export function isTrivialPrompt(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (trimmed.length < 3) return true;
  if (trimmed.startsWith("!") || trimmed.startsWith("/")) return true;
  if (trimmed.includes(HOOK_MARKER)) return true;
  const standalone = trimmed
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[.!?]+$/, "")
    .trim();
  if (/^(?:debug|lint|refactor|review|test)$/.test(standalone)) return false;
  if (standalone === "go ahead") return true;
  return tokenizeWords(trimmed).length < 2;
}

/** The block Claude Code adds to context, or "" when there is nothing to say. */
export function formatHookContext(selected: RankedSkill[]): string {
  if (selected.length === 0) return "";
  const lines = [HOOK_MARKER, ...selected.map((item) => hintLine(item.skill))];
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
 */
export function buildActivation(
  prompt: string,
  cwd: string,
  sessionId?: string,
  agent: HookHost = "unknown",
  retry = false,
): ActivationResult {
  return routeHook(
    { prompt, cwd, ...(sessionId !== undefined ? { sessionId } : {}) },
    loadConfig().config,
    agent,
    retry,
  ).activation;
}

type HookOutcome =
  | "injected"
  | "skipped"
  | "no_match"
  | "token_budget"
  | "selection_limits"
  | "duplicate"
  | "capped"
  | "state_unavailable";
interface HookRoute {
  activation: ActivationResult;
  outcome: HookOutcome;
}

function routeHook(
  event: HookEvent,
  config: AppConfig,
  agent: HookHost,
  retry: boolean,
): HookRoute {
  const empty = { mode: "prompt_injection", text: "", skillIds: [] } as const;
  const noHint = (outcome: HookOutcome): HookRoute => ({
    outcome,
    activation: { ...empty, skillIds: [], events: routingEvents(outcome) },
  });
  const { prompt, cwd, sessionId } = event;
  if (isTrivialPrompt(prompt)) return noHint("skipped");
  // Codex expands a leading native mention itself. Never suppress a vault
  // fallback or a skill from another host just because it has the same ID.
  const mention =
    agent === "codex"
      ? (/^\$([a-z0-9-]+)(?:\s|$)/u.exec(prompt.trimStart())?.[1] ??
        /^\[\$([a-z0-9-]+)\]\([^\r\n]*?[/\\]\1[/\\]SKILL\.md\)(?:\s|$)/u.exec(
          prompt.trimStart(),
        )?.[1])
      : undefined;
  if (mention === "hey-hi-hello") return noHint("skipped");
  // The initial read saves a scan for duplicates. The reservation after
  // ranking makes the final decision against concurrent writers.
  const session =
    sessionId === undefined
      ? undefined
      : hookSession(
          os.homedir(),
          sessionId,
          cwd,
          agent,
          prompt,
          config.hooks.session_max_injections,
          retry,
        );
  const previous = session ? peekSession(session) : undefined;
  if (previous === "duplicate" || previous === "capped") return noHint(previous);

  const profile = resolveProfile(cwd, config);
  const budgets = profileBudgets(config, profile);
  const scan = scanSkills({ cwd, config });
  const ranked = rankSkills(prompt, scan.skills, {
    mode: config.ranking.lexical_mode,
    ...(agent !== "unknown" && { agent }),
    topK: HOOK_TOP_K,
    context: { hook: true, openCode: agent === "opencode" },
    profile,
    budgets: { ...budgets, maxActivated: Math.min(budgets.maxActivated, HOOK_TOP_K) },
    dependencies: config.dependencies,
    minScore: config.ranking.minimum_score,
    strictTrust: config.safety.strict_trust,
    cwd,
  });
  if (ranked.selected.length === 0) {
    if (ranked.deferred.some((item) => item.reason === "token_budget"))
      return noHint("token_budget");
    return noHint(ranked.deferred.length ? "selection_limits" : "no_match");
  }
  const selected = ranked.selected.filter(
    ({ skill }) =>
      !(
        mention === skill.id &&
        skill.name === mention &&
        (skill.scope === "shared" || (skill.scope === "project" && !skill.agent))
      ),
  );
  if (!selected.length) return noHint("skipped");
  const admission = session ? reserveSession(session) : undefined;
  if (admission && admission !== "accepted")
    return noHint(admission === "unavailable" ? "state_unavailable" : admission);
  if (config.vault.usage_counters) recordUsage(selected);
  return {
    outcome: "injected",
    activation: {
      mode: "prompt_injection",
      text: formatHookContext(selected),
      events: routingEvents("injected"),
      ...(agent === "opencode" && {
        candidates: selected
          .filter(({ skill }) => skill.scope !== "vault")
          .map(({ skill }) => ({ id: skill.id, path: skill.skillFile })),
      }),
      skillIds: selected.map((item) => item.skill.id),
    },
  };
}

async function readStdin(limit: number = MAX_HOOK_INPUT_BYTES): Promise<string | null> {
  // A terminal means no event is being piped in; reading would just block.
  if (process.stdin.isTTY) return null;

  // Hosts can leave the pipe open even after writing syntactically valid JSON.
  // Only a complete stream is an event. Discard everything on timeout.
  const deadline = setTimeout(() => process.stdin.destroy(new Error("Hook input timed out")), 3000);
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buffer.length;
      if (size > limit) return null;
      chunks.push(buffer);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    clearTimeout(deadline);
  }
}

/**
 * `hey-hi-hello hook`, wired as a Claude Code UserPromptSubmit hook.
 *
 * Fails silent by contract: on any error it prints nothing and exits 0, so a
 * broken install can never block or corrupt the user's prompt.
 */
export async function runHook(host?: string, retry = false, pluginJson = false): Promise<void> {
  const agent: HookHost =
    host === "claude" || host === "codex" || host === "opencode" || host === "antigravity"
      ? host
      : "unknown";
  // Legacy installations omit --agent. An explicit unsupported host (e.g.
  // Cursor) must never receive the generic hint or reserve a session slot.
  if (host !== undefined && agent === "unknown") return;
  const antigravity = agent === "antigravity";
  const started = performance.now();
  let diagnostics = false;
  let outcome: HookOutcome | "error" = "skipped";
  let errorCategory: "invalid_input" | "routing_failed" | "state_unavailable" | undefined;
  let events: ActivationResult["events"] | undefined;
  let skillIds: string[] = [];
  let text = "";
  try {
    const raw = await readStdin();
    const { config } = loadConfig();
    diagnostics = config.hooks.diagnostics && process.env.HEY_HI_HELLO_HOOK_PROBE !== "1";
    const event =
      raw === null ? null : antigravity ? parseAntigravityHookEvent(raw) : parseHookEvent(raw);
    if (event) {
      if (agent === "opencode" && pluginJson && raw) {
        const options = JSON.parse(raw).on_demand;
        if (options !== undefined) {
          const policy = readPolicy(event.cwd);
          if (
            policy &&
            policy.generation === options.generation &&
            Number.isSafeInteger(options.remaining) &&
            options.remaining >= 0 &&
            options.remaining <= 12000
          ) {
            process.stdout.write(
              JSON.stringify(admissionResponse(event.prompt, event.cwd, config, options)),
            );
          }
          return;
        }
      }
      const route = routeHook(event, config, agent, retry);
      outcome = route.outcome;
      events = route.activation.events;
      skillIds = route.activation.skillIds;
      text = route.activation.text ?? "";
      if (text && agent === "opencode" && pluginJson)
        text = JSON.stringify({ text, candidates: route.activation.candidates });
      if (outcome === "state_unavailable") errorCategory = "state_unavailable";
    } else {
      outcome = "error";
      errorCategory = "invalid_input";
    }
  } catch {
    outcome = "error";
    errorCategory = "routing_failed";
  }
  if (diagnostics) {
    writeHookDiagnostic(os.homedir(), {
      version: 1,
      agent,
      outcome,
      durationMs: Math.round(performance.now() - started),
      activation: events ?? routingEvents(outcome),
      skillIds,
      ...(errorCategory ? { errorCategory } : {}),
    });
  }
  try {
    if (antigravity) process.stdout.write(formatAntigravityOutput(text));
    else if (text) process.stdout.write(text);
  } catch {
    // A broken hook or closed output stream must not block the host.
  }
}
