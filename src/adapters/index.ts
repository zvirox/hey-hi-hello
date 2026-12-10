import fs from "node:fs";
import path from "node:path";
import {
  claudeSettingsPath,
  codexHooksPath,
  installClaudeHook,
  installCodexHook,
  listOurHookCommands,
  removeClaudeHook,
  removeCodexHook,
} from "../hook-settings.js";
import {
  OPENCODE_PLUGIN_ID,
  inspectOpenCodePackage,
  installOpenCodeHook,
  opencodePluginDir,
  removeOpenCodeHook,
} from "../opencode-hook.js";
import {
  antigravityHooksPath,
  installAntigravityHook,
  listAntigravityHookCommands,
  removeAntigravityHook,
} from "./antigravity.js";
import type { AgentAdapter, HookAgent } from "./types.js";

export type {
  ActivationMode,
  ActivationResult,
  AdapterPathOptions,
  AgentAdapter,
  AgentCapabilities,
  HookAgent,
} from "./types.js";

/**
 * Claude Code: the hook command's plain stdout is added to the model's
 * context by the host. Config: `hooks.UserPromptSubmit` in
 * `~/.claude/settings.json`.
 */
const claudeAdapter: AgentAdapter = {
  id: "claude",
  label: "Claude Code",
  doctorCheckName: "hook",
  installHint: "not installed (optional; run `hey-hi-hello init --hook claude`)",
  capabilities: {
    automatic: "command-stdout",
    manualFallback: "cli_directive",
    requiresTrustStep: false,
    configLabel: "~/.claude/settings.json",
  },
  hookPath: (homeDir) => claudeSettingsPath(homeDir),
  listCommands: (homeDir) => listOurHookCommands(claudeSettingsPath(homeDir)),
  isInstalled: (homeDir) => listOurHookCommands(claudeSettingsPath(homeDir)).length > 0,
  hasExistingHook: (homeDir) => listOurHookCommands(claudeSettingsPath(homeDir)).length > 0,
  install: (_homeDir, invocation) =>
    installClaudeHook(claudeSettingsPath(_homeDir), `${invocation} hook --agent claude`),
  remove: (homeDir) => removeClaudeHook(claudeSettingsPath(homeDir)),
};

/**
 * Codex: same event/output contract as Claude Code (official docs,
 * 2026-12-07), config in `$CODEX_HOME/hooks.json`. Codex additionally
 * requires the user to review/trust the hook via `/hooks` before it runs.
 */
const codexAdapter: AgentAdapter = {
  id: "codex",
  label: "Codex",
  doctorCheckName: "hook (codex)",
  installHint:
    "not installed (optional; run `hey-hi-hello init --hook codex`, then trust it in Codex via `/hooks`)",
  capabilities: {
    automatic: "command-stdout",
    manualFallback: "cli_directive",
    requiresTrustStep: true,
    configLabel: "$CODEX_HOME/hooks.json (~/.codex/hooks.json)",
  },
  hookPath: (homeDir, options) => codexHooksPath(homeDir, options?.codexHome),
  listCommands: (homeDir, options) =>
    listOurHookCommands(codexHooksPath(homeDir, options?.codexHome)),
  isInstalled: (homeDir, options) =>
    listOurHookCommands(codexHooksPath(homeDir, options?.codexHome)).length > 0,
  hasExistingHook: (homeDir, options) =>
    listOurHookCommands(codexHooksPath(homeDir, options?.codexHome)).length > 0,
  install: (homeDir, invocation, _argv, options) =>
    installCodexHook(
      codexHooksPath(homeDir, options?.codexHome),
      `${invocation} hook --agent codex`,
    ),
  remove: (homeDir, options) => removeCodexHook(codexHooksPath(homeDir, options?.codexHome)),
};

/**
 * OpenCode: a local server plugin registering the prompt-admission hook
 * (`ctx.session.hook("prompt", …)`), which appends our hint block to the
 * admitted prompt text. No command-stdout channel exists there.
 */
const opencodeAdapter: AgentAdapter = {
  id: "opencode",
  label: "OpenCode",
  doctorCheckName: "hook (opencode)",
  installHint: "not installed (optional; run `hey-hi-hello init --hook opencode`)",
  capabilities: {
    automatic: "plugin-text-append",
    manualFallback: "cli_directive",
    requiresTrustStep: false,
    configLabel: "~/.config/opencode/plugins/hey-hi-hello/",
  },
  hookPath: (homeDir, options) => opencodePluginDir(homeDir, options?.xdgConfigHome),
  listCommands: () => [],
  isInstalled: (homeDir, options) =>
    inspectOpenCodePackage(opencodePluginDir(homeDir, options?.xdgConfigHome)),
  hasExistingHook: (homeDir, options) => {
    try {
      return fs
        .readFileSync(
          path.join(opencodePluginDir(homeDir, options?.xdgConfigHome), "index.ts"),
          "utf8",
        )
        .includes(`id: "${OPENCODE_PLUGIN_ID}"`);
    } catch {
      return false;
    }
  },
  install: (homeDir, _invocation, invocationArgv, options) =>
    installOpenCodeHook(homeDir, invocationArgv, options?.xdgConfigHome),
  remove: (homeDir, options) => removeOpenCodeHook(homeDir, options?.xdgConfigHome),
};

/**
 * Antigravity: PreInvocation command hooks in `~/.gemini/config/hooks.json`
 * (official docs, fetched 2026-12-08) inject context via JSON
 * `injectSteps`. Our hook command runs with `--agent antigravity` to speak
 * that contract; input carries `lastUserInput` + `conversationId`, which
 * the session dedupe consumes.
 */
const antigravityAdapter: AgentAdapter = {
  id: "antigravity",
  label: "Antigravity",
  doctorCheckName: "hook (antigravity)",
  installHint: "not installed (optional; run `hey-hi-hello init --hook antigravity`)",
  capabilities: {
    automatic: "command-json",
    manualFallback: "cli_directive",
    requiresTrustStep: false,
    configLabel: "~/.gemini/config/hooks.json",
  },
  hookPath: (homeDir) => antigravityHooksPath(homeDir),
  listCommands: (homeDir) => listAntigravityHookCommands(antigravityHooksPath(homeDir)),
  isInstalled: (homeDir) => listAntigravityHookCommands(antigravityHooksPath(homeDir)).length > 0,
  hasExistingHook: (homeDir) =>
    listAntigravityHookCommands(antigravityHooksPath(homeDir)).length > 0,
  install: (homeDir, invocation) =>
    installAntigravityHook(antigravityHooksPath(homeDir), `${invocation} hook --agent antigravity`),
  remove: (homeDir) => removeAntigravityHook(antigravityHooksPath(homeDir)),
};

/** Every automatic-routing adapter, in wizard/doctor display order. */
export const HOOK_ADAPTER_LIST: AgentAdapter[] = [
  claudeAdapter,
  codexAdapter,
  opencodeAdapter,
  antigravityAdapter,
];

/** Adapter registry by agent id. Cursor is absent by contract (no adapter). */
export const AGENT_ADAPTERS: Record<HookAgent, AgentAdapter> = {
  claude: claudeAdapter,
  codex: codexAdapter,
  opencode: opencodeAdapter,
  antigravity: antigravityAdapter,
};

export function getAgentAdapter(id: HookAgent): AgentAdapter {
  return AGENT_ADAPTERS[id];
}
