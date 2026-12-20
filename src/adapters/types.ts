import type { HookChange } from "../hook-settings.js";
import type { ActivationEvent } from "../types.js";

/** Agents with an automatic prompt-hook adapter. Cursor has none (see below). */
export type HookAgent = "claude" | "codex" | "opencode" | "antigravity";

/**
 * How a selected skill reaches the model:
 * - `direct_api`: the host loads the skill itself (not implemented by any
 *   current adapter; native tool observation is separate).
 * - `prompt_injection`: we inject a hint block into the prompt/context.
 * - `cli_directive`: the entry skill tells the agent to run our CLI (the
 *   host-specific manual entry path).
 */
export type ActivationMode = "direct_api" | "prompt_injection" | "cli_directive";

export interface AgentCapabilities {
  /**
   * How automatic routing delivers its hint block, or `null` when the
   * host has no supported automatic adapter.
   */
  automatic: "command-stdout" | "command-json" | "plugin-text-append" | null;
  /** Manual entry-skill routing where the host discovers the entry. */
  manualFallback: "cli_directive";
  /** The user must trust/approve the hook in the host UI before it runs. */
  requiresTrustStep: boolean;
  /** Human-readable description of where the hook configuration lives. */
  configLabel: string;
}

export interface ActivationResult {
  mode: ActivationMode;
  /** Injected hint text (prompt_injection only). */
  text?: string;
  /** Ids of the skills the hint points at, in rank order. */
  skillIds: string[];
  events: ActivationEvent[];
  /** Non-vault matches to compare with the OpenCode host catalog. */
  candidates?: { id: string; path: string }[];
}

export interface AdapterPathOptions {
  /** Codex home override; defaults to $CODEX_HOME or ~/.codex. */
  codexHome?: string | undefined;
  /** XDG config home override for the OpenCode plugin path. */
  xdgConfigHome?: string | undefined;
}

/**
 * One agent's automatic-routing adapter: where its hook config lives, how
 * to install/remove it (merge + backup + fail-closed, never clobber), and
 * what it can do. Implementations wrap the per-host installers in
 * `hook-settings.ts` / `opencode-hook.ts`.
 */
export interface AgentAdapter {
  id: HookAgent;
  label: string;
  /** Doctor check name for this adapter's hook. */
  doctorCheckName: string;
  /** Doctor hint shown when the hook is not installed. */
  installHint: string;
  capabilities: AgentCapabilities;
  /** Config file (command hooks) or plugin directory (OpenCode). */
  hookPath(homeDir: string, options?: AdapterPathOptions): string;
  /**
   * Our registered hook commands (command-hook agents only; OpenCode
   * returns []). May throw HookSettingsError on a malformed file.
   */
  listCommands(homeDir: string, options?: AdapterPathOptions): string[];
  /** Whether our hook is registered. May throw when its configuration is unreadable or invalid. */
  isInstalled(homeDir: string, options?: AdapterPathOptions): boolean;
  /** Whether an existing install is recognizably ours (refresh gate). */
  hasExistingHook(homeDir: string, options?: AdapterPathOptions): boolean;
  install(
    homeDir: string,
    invocation: string,
    invocationArgv: readonly string[],
    options?: AdapterPathOptions,
  ): HookChange;
  remove(homeDir: string, options?: AdapterPathOptions): HookChange;
}
