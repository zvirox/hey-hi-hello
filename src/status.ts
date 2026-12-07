import fs from "node:fs";
import os from "node:os";
import { type AppConfig, DEFAULT_CONFIG, resolveConfigPath, resolveVaultPath } from "./config.js";
import { agentSkillRoots } from "./init.js";
import { estimateTokens } from "./parser.js";
import type { AgentType } from "./types.js";
import {
  discoverNativeSkills,
  loadManifest,
  readSkillSummary,
  resolveManifestPath,
  resolveVaultSkillDir,
} from "./vault.js";

export interface AgentStatus {
  agent: AgentType;
  /** Skills still in this agent's native folder (injected every turn). */
  nativeSkills: number;
  nativeTokens: number;
  /** Skills parked in the vault (not injected). */
  vaultSkills: number;
  vaultTokens: number;
}

export interface StatusReport {
  ok: true;
  config: {
    path: string;
    exists: boolean;
    vaultEnabled: boolean;
    vaultPath: string;
    visibility: AppConfig["visibility"];
    privacy: AppConfig["privacy"];
  };
  agents: AgentStatus[];
  totals: {
    nativeSkills: number;
    nativeTokens: number;
    vaultSkills: number;
    vaultTokens: number;
    /** Everything that would be injected with an empty vault. */
    beforeTokens: number;
    /** What is injected now. */
    afterTokens: number;
    savedTokens: number;
  };
  /** How tokens are estimated, so the number is never mistaken for a measurement. */
  estimate: string;
}

export interface StatusOptions {
  config?: AppConfig;
  configPath?: string;
  configExists?: boolean;
  /** Vault directory; defaults to the path resolved from config. */
  vaultDir?: string;
}

/**
 * Estimated tokens an agent injects per turn for one skill: the characters of
 * its name and description divided by four. This is an estimate, not a
 * tokenizer measurement, and is labeled as one everywhere it is shown.
 */
export function estimateSkillTokens(skillDir: string): number {
  const { name, description } = readSkillSummary(skillDir);
  return estimateTokens(`${name}${description}`);
}

export function collectStatus(
  homeDir: string = os.homedir(),
  options: StatusOptions = {},
): StatusReport {
  const config = options.config ?? DEFAULT_CONFIG;
  const vaultPath = options.vaultDir ?? resolveVaultPath(config, homeDir);
  const byAgent = new Map<AgentType, AgentStatus>();
  const entry = (agent: AgentType): AgentStatus => {
    let status = byAgent.get(agent);
    if (status === undefined) {
      status = { agent, nativeSkills: 0, nativeTokens: 0, vaultSkills: 0, vaultTokens: 0 };
      byAgent.set(agent, status);
    }
    return status;
  };

  // Every configured root gets a row, even if it is empty or missing.
  for (const root of agentSkillRoots(homeDir)) {
    try {
      if (fs.statSync(root.skillsDir).isDirectory()) entry(root.agent);
    } catch {
      // Not installed; omitted from the report.
    }
  }

  for (const skill of discoverNativeSkills(homeDir)) {
    const status = entry(skill.agent);
    status.nativeSkills++;
    status.nativeTokens += estimateSkillTokens(skill.path);
  }

  const manifest = loadManifest(resolveManifestPath(homeDir, vaultPath));
  for (const item of manifest.entries) {
    const status = entry(item.agent);
    status.vaultSkills++;
    status.vaultTokens += estimateSkillTokens(resolveVaultSkillDir(item, manifest));
  }

  const agents = Array.from(byAgent.values()).sort((left, right) =>
    left.agent.localeCompare(right.agent),
  );
  const nativeTokens = agents.reduce((sum, agent) => sum + agent.nativeTokens, 0);
  const vaultTokens = agents.reduce((sum, agent) => sum + agent.vaultTokens, 0);

  return {
    ok: true,
    config: {
      path: options.configPath ?? resolveConfigPath(homeDir),
      exists: options.configExists ?? false,
      vaultEnabled: config.vault.enabled,
      vaultPath,
      visibility: config.visibility,
      privacy: config.privacy,
    },
    agents,
    totals: {
      nativeSkills: agents.reduce((sum, agent) => sum + agent.nativeSkills, 0),
      nativeTokens,
      vaultSkills: agents.reduce((sum, agent) => sum + agent.vaultSkills, 0),
      vaultTokens,
      beforeTokens: nativeTokens + vaultTokens,
      afterTokens: nativeTokens,
      savedTokens: vaultTokens,
    },
    estimate: "name + description characters / 4 (an estimate, not a tokenizer count)",
  };
}

/** Human-readable number with thousands separators, locale-independent. */
export function formatTokens(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
