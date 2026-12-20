import os from "node:os";
import { inspectRouting } from "../status.js";
import type { AgentType } from "../types.js";

// Documented host mechanisms, separate from local registration. See docs/ACTIVATION.md.
// checkedVersion is a dated observation, never inferred from files on a user's machine.
interface HostContract {
  checkedVersion: string | null;
  nativeDiscovery: "SKILL.md" | "unconfirmed";
  nativeInvocation: string | null;
  promptInterception: string | null;
  contextInjection: string | null;
  toolEventObservation: string | null;
  activationVerification: "skill_tool_result" | "not_verifiable";
}

const contracts: Record<AgentType, HostContract> = {
  claude: {
    checkedVersion: "2.1.353",
    nativeDiscovery: "SKILL.md",
    nativeInvocation: "/skill-name",
    promptInterception: "UserPromptSubmit",
    contextInjection: "stdout",
    toolEventObservation: "PostToolUse",
    activationVerification: "not_verifiable",
  },
  codex: {
    checkedVersion: "0.179.0-alpha.5.1",
    nativeDiscovery: "SKILL.md",
    nativeInvocation: "$skill-name",
    promptInterception: "UserPromptSubmit",
    contextInjection: "stdout",
    toolEventObservation: "PostToolUse",
    activationVerification: "not_verifiable",
  },
  opencode: {
    checkedVersion: "2.6.4",
    nativeDiscovery: "SKILL.md",
    nativeInvocation: "skill({id})",
    promptInterception: 'ctx.session.hook("prompt")',
    contextInjection: "prompt.text",
    toolEventObservation: 'ctx.tool.hook("execute.after")',
    activationVerification: "skill_tool_result",
  },
  antigravity: {
    checkedVersion: "2.42.0-2",
    nativeDiscovery: "SKILL.md",
    nativeInvocation: "/skill-name",
    promptInterception: "PreInvocation",
    contextInjection: "injectSteps",
    toolEventObservation: "PostToolUse",
    activationVerification: "not_verifiable",
  },
  cursor: {
    checkedVersion: null,
    nativeDiscovery: "unconfirmed",
    nativeInvocation: null,
    promptInterception: null,
    contextInjection: null,
    toolEventObservation: null,
    activationVerification: "not_verifiable",
  },
};

export function agentReport(homeDir = os.homedir()) {
  return (Object.keys(contracts) as AgentType[]).map((agent) => ({
    agent,
    routing: inspectRouting(agent, homeDir, {}),
    capabilities: { ...contracts[agent], checkedOn: "2026-12-20" },
  }));
}
