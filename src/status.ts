import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  type AdapterPathOptions,
  type AgentCapabilities,
  getAgentAdapter,
} from "./adapters/index.js";
import { type AppConfig, DEFAULT_CONFIG, resolveConfigPath, resolveVaultPath } from "./config.js";
import { type CachedEntry, loadIndex, resolveIndexPath } from "./index.js";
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
  routing: AgentRoutingStatus;
}

interface AgentRoutingStatus extends Omit<AgentCapabilities, "configLabel"> {
  /** Local configuration only. Use the host to confirm execution and delivery. */
  hook: "configured" | "not_configured" | "unsupported" | "config_error";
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

export interface StatusOptions extends AdapterPathOptions {
  config?: AppConfig;
  configPath?: string;
  configExists?: boolean;
  /** Vault directory; defaults to the path resolved from config. */
  vaultDir?: string;
}

export function inspectRouting(
  agent: AgentType,
  homeDir: string,
  options: AdapterPathOptions,
): AgentRoutingStatus {
  if (agent === "cursor") {
    return {
      automatic: null,
      manualFallback: "cli_directive",
      requiresTrustStep: false,
      hook: "unsupported",
    };
  }

  const adapter = getAgentAdapter(agent);
  const { automatic, manualFallback, requiresTrustStep } = adapter.capabilities;
  let hook: AgentRoutingStatus["hook"];
  try {
    hook = adapter.isInstalled(homeDir, options) ? "configured" : "not_configured";
  } catch {
    hook = "config_error";
  }
  return { automatic, manualFallback, requiresTrustStep, hook };
}

/**
 * Estimated tokens an agent injects per turn for one skill: the characters of
 * its name and description divided by four. This is an estimate, not a
 * tokenizer measurement, and is labeled as one everywhere it is shown.
 */
export function estimateSkillTokens(
  skillDir: string,
  cache?: ReadonlyMap<string, CachedEntry>,
): number {
  if (cache) {
    const skillFile = path.join(skillDir, "SKILL.md");
    const cached = cache.get(skillFile);
    if (cached) {
      try {
        const stat = fs.lstatSync(skillFile);
        if (
          stat.isFile() &&
          stat.dev === cached.dev &&
          stat.ino === cached.ino &&
          stat.size === cached.size &&
          stat.mtimeMs === cached.mtimeMs &&
          stat.ctimeMs === cached.ctimeMs
        ) {
          return estimateTokens(`${cached.name}${cached.description}`);
        }
      } catch {
        // Fall back to reading the file directly.
      }
    }
  }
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
  const entry = (agent: AgentType, routing?: AgentRoutingStatus): AgentStatus => {
    let status = byAgent.get(agent);
    if (status === undefined) {
      status = {
        agent,
        nativeSkills: 0,
        nativeTokens: 0,
        vaultSkills: 0,
        vaultTokens: 0,
        routing: routing ?? inspectRouting(agent, homeDir, options),
      };
      byAgent.set(agent, status);
    }
    return status;
  };

  // Include detected agents before their first skill is installed.
  for (const root of agentSkillRoots(homeDir)) {
    const routing = inspectRouting(root.agent, homeDir, options);
    if (
      fs.existsSync(root.configDir) ||
      routing.hook === "configured" ||
      routing.hook === "config_error"
    ) {
      entry(root.agent, routing);
    }
  }

  const cached = loadIndex(resolveIndexPath(homeDir));
  const indexCache = cached ? new Map(cached.entries.map((item) => [item.file, item])) : undefined;

  for (const skill of discoverNativeSkills(homeDir)) {
    const status = entry(skill.agent);
    status.nativeSkills++;
    status.nativeTokens += estimateSkillTokens(skill.path, indexCache);
  }

  const manifest = loadManifest(resolveManifestPath(homeDir, vaultPath));
  const byOriginalPath = new Map(manifest.entries.map((item) => [item.originalPath, item]));
  for (const item of manifest.entries) {
    const status = entry(item.agent);
    status.vaultSkills++;
    status.vaultTokens += estimateSkillTokens(
      resolveVaultSkillDir(item, byOriginalPath),
      indexCache,
    );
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
