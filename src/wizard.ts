import os from "node:os";
import { HOOK_ADAPTER_LIST } from "./adapters/index.js";
import { type HookAgent, agentSkillRoots, detectAgents } from "./init.js";
import type { AgentType } from "./types.js";

const SUPPORTED_AGENTS: AgentType[] = ["claude", "codex", "opencode", "cursor", "antigravity"];

export interface WizardMultiselectOptions {
  message: string;
  options: ReadonlyArray<{ value: string; label: string; hint?: string }>;
  initialValues: string[];
  required: boolean;
}

export interface WizardConfirmOptions {
  message: string;
  initialValue: boolean;
}

/**
 * The slice of `@clack/prompts` the wizard needs. Tests inject a scripted
 * prompter; the CLI uses the real one.
 */
export interface WizardPrompter {
  intro(message: string): void;
  outro(message: string): void;
  note(message: string, title: string): void;
  multiselect(options: WizardMultiselectOptions): Promise<unknown>;
  confirm(options: WizardConfirmOptions): Promise<unknown>;
  isCancel(value: unknown): boolean;
  cancel(message: string): void;
}

export interface InitWizardOptions {
  homeDir?: string;
  prompter?: WizardPrompter;
  /** Preselect vault creation (`--vault`). */
  vault?: boolean;
  /** Preselect hook wiring (`--hook claude`). */
  hook?: boolean;
}

export interface InitWizardResult {
  agents: AgentType[];
  vault: boolean;
  hooks: HookAgent[];
}

/** Agents with an automatic hook, in question order (from the adapter registry). Cursor has none. */
const HOOK_AGENTS: Array<{ agent: HookAgent; label: string }> = HOOK_ADAPTER_LIST.map(
  (adapter) => ({ agent: adapter.id, label: adapter.label }),
);

/**
 * Load the real `@clack/prompts` prompter. Dynamic import on purpose: the
 * wizard is the only interactive surface, and every other command (`hook`,
 * `rank`, `scan`, non-interactive `init`) must not pay to load clack.
 */
export async function loadClackPrompter(): Promise<WizardPrompter> {
  const { cancel, confirm, intro, isCancel, multiselect, note, outro } = await import(
    "@clack/prompts"
  );
  return {
    intro,
    outro,
    note: (message, title) => note(message, title),
    multiselect: (options) => multiselect(options),
    confirm: (options) => confirm(options),
    isCancel,
    cancel,
  };
}

function agentLabel(agent: AgentType): string {
  return agent.charAt(0).toUpperCase() + agent.slice(1);
}

function isAgentType(value: unknown): value is AgentType {
  return typeof value === "string" && (SUPPORTED_AGENTS as string[]).includes(value);
}

/**
 * Interactive install flow. Returns the user's choices, or `undefined` when
 * they cancel; the caller must not touch the filesystem in that case.
 */
export async function runInitWizard(
  options: InitWizardOptions = {},
): Promise<InitWizardResult | undefined> {
  const homeDir = options.homeDir ?? os.homedir();
  const prompter = options.prompter ?? (await loadClackPrompter());
  const detected = new Set(detectAgents(homeDir).map((target) => target.agent));

  prompter.intro("hey-hi-hello");
  const selected = await prompter.multiselect({
    message: "Install the entry skill for which agents?",
    options: agentSkillRoots(homeDir).map((root) => ({
      value: root.agent,
      label: agentLabel(root.agent),
      hint: detected.has(root.agent) ? "detected" : "not detected",
    })),
    initialValues: [...detected],
    required: true,
  });
  if (prompter.isCancel(selected)) {
    prompter.cancel("Installation cancelled.");
    return undefined;
  }
  const agents = Array.isArray(selected) ? selected.filter(isAgentType) : [];
  if (agents.length === 0) {
    prompter.cancel("Select at least one agent.");
    return undefined;
  }

  const vault = await prompter.confirm({
    message: "Create the optional skill vault directory?",
    initialValue: options.vault ?? false,
  });
  if (prompter.isCancel(vault)) {
    prompter.cancel("Installation cancelled.");
    return undefined;
  }

  const hooks: HookAgent[] = [];
  for (const { agent, label } of HOOK_AGENTS) {
    if (!agents.includes(agent)) continue;
    const wireHook = await prompter.confirm({
      message: `Wire the automatic ${label} prompt hook?`,
      initialValue: options.hook ?? false,
    });
    if (prompter.isCancel(wireHook)) {
      prompter.cancel("Installation cancelled.");
      return undefined;
    }
    if (wireHook === true) hooks.push(agent);
  }

  const summary = [
    `agents: ${agents.map(agentLabel).join(", ")}`,
    `vault:  ${vault === true ? "create" : "skip"}`,
    `hooks:  ${
      hooks.length > 0
        ? hooks.map((agent) => HOOK_AGENTS.find((entry) => entry.agent === agent)?.label).join(", ")
        : "not wired"
    }`,
  ];
  prompter.note(summary.join("\n"), "Plan");

  const proceed = await prompter.confirm({ message: "Install now?", initialValue: true });
  if (prompter.isCancel(proceed) || proceed !== true) {
    prompter.cancel("Installation cancelled.");
    return undefined;
  }

  prompter.outro("Installing.");
  return { agents, vault: vault === true, hooks };
}
