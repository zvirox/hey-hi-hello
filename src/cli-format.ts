import type { AppConfig, ResolvedVisibility } from "./config.js";
import type { DoctorReport } from "./doctor.js";
import type { runInit, runInitRefresh } from "./init.js";
import type { RankExplanation } from "./ranker.js";
import { type StatusReport, formatTokens } from "./status.js";
import { sanitizeDisplay } from "./text.js";
import type { DeferReason, RankOutput, RetrievalReport, ScanIssue, ScanResult } from "./types.js";
import type { UpdateOutcome } from "./update.js";
import type { VaultResult, vaultRecover, vaultVerify } from "./vault.js";

const MAX_TEXT_ISSUES = 20;

export function writeJson(value: unknown, pretty: boolean): void {
  process.stdout.write(`${JSON.stringify(value, null, pretty ? 2 : 0)}\n`);
}

export function writeText(value: string): void {
  process.stdout.write(`${value}\n`);
}

function formatDeferReason(reason: DeferReason): string {
  return reason.replaceAll("_", " ");
}

function printIssues(issues: ScanIssue[]): void {
  if (issues.length === 0) return;
  writeText("\nIssues:");
  for (const issue of issues.slice(0, MAX_TEXT_ISSUES)) {
    writeText(`  ! ${sanitizeDisplay(issue.path)}: ${sanitizeDisplay(issue.reason)}`);
  }
  if (issues.length > MAX_TEXT_ISSUES) {
    writeText(`  … and ${issues.length - MAX_TEXT_ISSUES} more (use --json for the full list)`);
  }
}

export function printScan(result: ScanResult): void {
  writeText(`Hey-Hi-Hello — Discovery Scan (${result.scanMs} ms)`);
  writeText(`Roots checked: ${result.checkedRoots.length}`);
  writeText(`Valid skills discovered: ${result.skills.length}`);
  writeText(`Duplicate collisions resolved: ${result.collisions.length}`);
  writeText(`Parse/symlink issues: ${result.issues.length}\n`);

  for (const skill of result.skills) {
    const agentTag = skill.agent === undefined ? "" : `/${skill.agent}`;
    writeText(
      `  - ${sanitizeDisplay(skill.id).padEnd(28)} [${skill.scope}${agentTag}/${skill.trust}] ~${skill.estimatedTokens} tok`,
    );
  }

  printIssues(result.issues);
}

export function printRetrieval(report?: RetrievalReport): void {
  if (!report) return;
  const details = [`Retrieval: ${report.used}`, `minimum ${report.threshold}`];
  if (report.fallback) details.push(`fallback ${report.fallback}`);
  if (report.quotedTextMasked) details.push("quoted text omitted from scoring");
  if (report.abstention) details.push(`abstained ${report.abstention}`);
  writeText(details.join(" · "));
}

export function printContext(report: RankOutput["context"]) {
  if (!report) return;
  writeText(
    `Estimated context ${report.totalTokens}/${report.limit} tokens · ${report.marginPercent}% margin · entry ${report.entryTokens} · hints ${report.hintTokens} · skills ${report.bodyTokens} · references ${report.referenceTokens}`,
  );
  if (report.entryOverBudget)
    writeText("Entry instructions exceed the token budget. No additional skills selected.");
  if (report.referenceRequest)
    writeText(
      `Reference request · ${report.referenceRequest.skillId} · ${report.referenceRequest.status}`,
    );
  for (const ref of report.references)
    writeText(`  ${sanitizeDisplay(ref.skillId)} · ${sanitizeDisplay(ref.file)} · ${ref.decision}`);
}

export function printRank(output: RankOutput, visibility: ResolvedVisibility): void {
  writeText("Hey-Hi-Hello — Skill Routing Report\n");
  writeText(`Task: ${sanitizeDisplay(output.query)}`);
  printRetrieval(output.retrieval);
  printContext(output.context);
  if (visibility.showActivationStatus) {
    const deferredSuffix =
      output.deferred.length > 0 ? ` | Deferred: ${output.deferred.length}` : "";
    writeText(
      `Discovered: ${output.discoveredCount} | Eligible: ${output.eligibleCount} | Selected: ${output.selected.length}${deferredSuffix}`,
    );
  }
  if (output.scan.issuesCount > 0 || output.scan.collisionsCount > 0) {
    writeText(
      `Scan warnings: ${output.scan.issuesCount} issue(s), ${output.scan.collisionsCount} collision(s)`,
    );
  }
  writeText(
    `Timing: scan ${output.timing.scanMs} ms | rank ${output.timing.inProcessRankMs} ms | process ${output.timing.totalWallClockMs} ms\n`,
  );

  if (output.selected.length === 0) {
    writeText(
      output.deferred.length
        ? "No eligible group fit the activation limits or dependencies."
        : "No matching skills met the relevance threshold.",
    );
  } else {
    for (const item of output.selected) {
      const trustTag = visibility.showTrust && item.skill.trust === "unknown" ? " [unknown]" : "";
      const scoreTag = visibility.showScores
        ? ` score=${String(item.score).padStart(3)} (${item.band})`
        : "";
      writeText(`  • ${sanitizeDisplay(item.skill.id)}${scoreTag}${trustTag}`);
      if (visibility.showReasons) {
        writeText(`    ${sanitizeDisplay(item.reason)} (${sanitizeDisplay(item.skill.skillFile)})`);
      }
    }
  }

  if (visibility.showActivationStatus && output.deferred.length > 0) {
    writeText(`\nDeferred to stay within budget: ${output.deferred.length}`);
    for (const item of output.deferred) {
      const scoreTag = visibility.showScores
        ? ` score=${String(item.score).padStart(3)} (${item.band})`
        : "";
      writeText(
        `  - ${sanitizeDisplay(item.skill.id)}${scoreTag} - ${formatDeferReason(item.reason)}`,
      );
    }
  }

  if (output.dependencyIssues.length > 0) {
    writeText(`\nDependency problems: ${output.dependencyIssues.length}`);
    for (const issue of output.dependencyIssues) {
      writeText(`  - ${sanitizeDisplay(issue.detail)}`);
    }
  }
}

export function scanSummary(result: ScanResult): RankOutput["scan"] {
  return {
    checkedRoots: result.checkedRoots.length,
    issuesCount: result.issues.length,
    collisionsCount: result.collisions.length,
    issueSamples: result.issues.slice(0, 5),
    collisionSamples: result.collisions.slice(0, 5),
  };
}

export function printInit(result: ReturnType<typeof runInit>): void {
  writeText("Hey-Hi-Hello — Setup\n");
  if (result.installed.length === 0) {
    writeText("No agent entry-point skills were installed.");
  } else {
    for (const entry of result.installed) {
      const backup = entry.backupPath ? ` (backup: ${sanitizeDisplay(entry.backupPath)})` : "";
      writeText(
        `  ${entry.status.padEnd(9)} ${entry.agent}: ${sanitizeDisplay(entry.path)}${backup}`,
      );
    }
  }
  if (result.vaultPath !== undefined) {
    writeText(`  vault ${result.vaultStatus}: ${sanitizeDisplay(result.vaultPath)}`);
  }
  for (const hook of result.hooks) {
    const backup =
      hook.backupPath !== undefined ? ` (backup: ${sanitizeDisplay(hook.backupPath)})` : "";
    writeText(
      `  hook ${hook.status.padEnd(9)} ${hook.agent ?? "hook"}: ${sanitizeDisplay(hook.path)}${backup}`,
    );
  }
  if (result.hookError !== undefined) {
    writeText(`  hook ${"failed".padEnd(9)} (see error below)`);
  }
  for (const warning of result.warnings) {
    writeText(`  note: ${sanitizeDisplay(warning)}`);
  }
}

export function printRefresh(result: ReturnType<typeof runInitRefresh>): void {
  writeText("Hey-Hi-Hello — Refresh\n");
  for (const entry of result.agents) {
    const backup =
      entry.backupPath !== undefined ? ` (backup: ${sanitizeDisplay(entry.backupPath)})` : "";
    writeText(
      `  ${entry.status.padEnd(9)} ${entry.agent}: ${sanitizeDisplay(entry.path)}${backup}`,
    );
  }
  for (const hook of result.hooks) {
    const backup =
      hook.backupPath !== undefined ? ` (backup: ${sanitizeDisplay(hook.backupPath)})` : "";
    writeText(
      `  hook ${hook.status.padEnd(9)} ${hook.agent ?? "hook"}: ${sanitizeDisplay(hook.path)}${backup}`,
    );
  }
  if (result.hookError !== undefined) {
    writeText(`  hook ${"failed".padEnd(9)} (see error below)`);
  }
  for (const warning of result.warnings) {
    writeText(`  note: ${sanitizeDisplay(warning)}`);
  }
}

export function printUpdate(outcome: UpdateOutcome): void {
  writeText("Hey-Hi-Hello — Update\n");
  switch (outcome.action) {
    case "check":
    case "current": {
      writeText(`\n  current   ${outcome.current}\n`);
      if (outcome.latest !== undefined) writeText(`  latest    ${outcome.latest}\n`);
      writeText(
        outcome.updateAvailable
          ? "\n  A newer version is available. Run `hey-hi-hello update` to upgrade.\n"
          : "\n  Already up to date.\n",
      );
      if (outcome.installMethod !== "npm-global") {
        writeText(`  install   ${outcome.installMethod}\n`);
      }
      if (outcome.entrySkillStale) {
        writeText("  Your installed entry skill is stale; run `hey-hi-hello init --refresh`.\n");
      }
      return;
    }
    case "dry-run": {
      writeText(`\n${outcome.message}\n`);
      for (const command of outcome.plannedCommands ?? []) {
        writeText(`  $ ${command}\n`);
      }
      return;
    }
    case "updated": {
      writeText(`\n${outcome.message}\n`);
      if (outcome.refresh !== undefined) {
        writeText("\n");
        printRefresh(outcome.refresh);
      }
      if (outcome.rollbackCommands !== undefined && outcome.rollbackCommands.length > 0) {
        writeText("\nRollback:\n");
        for (const command of outcome.rollbackCommands) {
          writeText(`  $ ${command}\n`);
        }
      }
      return;
    }
    case "instructions":
    case "cancelled":
    case "refused": {
      writeText(`\n${outcome.message}\n`);
      return;
    }
  }
}

export function printDoctor(report: DoctorReport): void {
  writeText("Hey-Hi-Hello — Doctor\n");
  if (report.config !== undefined) {
    writeText(
      `  source ${sanitizeDisplay(report.config.path)}${report.config.exists ? "" : " (not found; defaults in effect)"}\n`,
    );
  }
  for (const check of report.checks) {
    writeText(
      `  ${check.status.padEnd(5)} ${check.name.padEnd(15)} ${sanitizeDisplay(check.detail)}`,
    );
  }
  if (!report.ok) writeText("\nSome checks failed. Fix the entries marked fail.");
}

export interface ConfigReport {
  path: string;
  exists: boolean;
  config: AppConfig;
  derived: {
    vaultPath: string;
  };
}

export function printConfig(report: ConfigReport): void {
  const { config } = report;
  const source = report.exists ? report.path : `${report.path} (not found; defaults in effect)`;
  const visibility = config.visibility;
  const ranking = config.ranking;
  const safety = config.safety;
  const privacy = config.privacy;

  writeText("Hey-Hi-Hello — Config\n");
  writeText(`  file        ${sanitizeDisplay(source)}`);
  writeText(`  mode        ${config.mode}`);
  writeText(
    `  vault       ${config.vault.enabled ? "enabled" : "disabled"} · ${sanitizeDisplay(report.derived.vaultPath)}`,
  );
  writeText(
    `  ranking     ${ranking.strategy} (${ranking.lexical_mode}) · min ${ranking.minimum_score} · primary ${ranking.primary_limit}` +
      ` · supporting ${ranking.supporting_limit} · max ${ranking.max_activated}` +
      ` · ${formatTokens(ranking.max_context_tokens)} tokens`,
  );
  writeText(
    `  deps        ${Object.keys(config.dependencies).length} skill(s) declare dependencies`,
  );
  writeText(
    `  visibility  ${visibility.level} · scores ${visibility.show_scores ? "on" : "off"}` +
      ` · reasons ${visibility.show_reasons ? "on" : "off"}` +
      ` · activation ${visibility.show_activation_status ? "on" : "off"}` +
      ` · trust ${visibility.show_trust ? "on" : "off"}`,
  );
  writeText(
    `  safety      default ${safety.default_trust} · strict ${safety.strict_trust ? "on" : "off"}` +
      ` · trusted ${safety.trusted_directories.length} · disabled ${safety.disabled_directories.length}`,
  );
  writeText(
    `  privacy     external embeddings ${privacy.external_embedding_api ? "requested (not implemented; stays local)" : "off"}` +
      ` · prompt storage ${privacy.store_prompt_content ? "requested (not implemented; nothing is stored)" : "off"}`,
  );
}

export interface InventoryEntry {
  id: string;
  scope: string;
  trust: string;
  location: "native" | "vault";
  agent?: string;
  path: string;
}

export function inventoryEntries(result: ScanResult): InventoryEntry[] {
  return result.skills.map((skill) => ({
    id: skill.id,
    scope: skill.scope,
    trust: skill.trust,
    location: skill.scope === "vault" ? "vault" : "native",
    ...(skill.agent !== undefined ? { agent: skill.agent } : {}),
    path: skill.skillFile,
  }));
}

export function printInventory(entries: InventoryEntry[], visibility: ResolvedVisibility): void {
  writeText(`Hey-Hi-Hello — Inventory (${entries.length} skills)\n`);
  for (const entry of entries) {
    const agentTag = entry.agent === undefined ? "" : `/${entry.agent}`;
    const trustTag = visibility.showTrust ? `/${entry.trust}` : "";
    writeText(
      `  ${entry.id.padEnd(28)} ${`${entry.scope}${agentTag}${trustTag}`.padEnd(22)} ${entry.location.padEnd(6)} ${sanitizeDisplay(entry.path)}`,
    );
  }
  if (entries.length === 0) writeText("No skills discovered.");
}

export function printExplanation(
  explanation: RankExplanation,
  prompt: string,
  visibility: ResolvedVisibility,
): void {
  const skill = explanation.skill;
  writeText("Hey-Hi-Hello — Explain\n");
  writeText(`  skill:  ${sanitizeDisplay(skill.id)} (${sanitizeDisplay(skill.skillFile)})`);
  writeText(`  scope:  ${skill.scope}${visibility.showTrust ? `   trust: ${skill.trust}` : ""}`);
  writeText(`  prompt: ${sanitizeDisplay(prompt)}`);

  if (!explanation.eligible) {
    writeText(
      `  decision: excluded - ${sanitizeDisplay(explanation.excludedReason ?? "not eligible")}`,
    );
    return;
  }

  if (visibility.showScores) {
    writeText(
      `  score:  ${explanation.score} (${explanation.band})   minimum: ${explanation.minScore}`,
    );
  }
  if (visibility.showReasons) {
    writeText(
      explanation.matchedTerms.length > 0
        ? `  matched: ${sanitizeDisplay(explanation.matchedTerms.join(", "))} in ${explanation.matchedFields.join(", ")}`
        : "  matched: nothing",
    );
  }

  if (explanation.evidence && visibility.showReasons) {
    const e = explanation.evidence;
    writeText(
      `  lexical rank ${e.lexicalRank ?? "—"} · lexical score ${e.lexicalScore} · semantic rank ${e.semanticRank ?? "—"} · cosine ${e.similarity?.toFixed(3) ?? "—"} · RRF ${e.rrf.toFixed(5)}`,
    );
  }
  if (explanation.selected) {
    writeText(
      explanation.requiredBy !== undefined
        ? `  decision: selected - required by ${sanitizeDisplay(explanation.requiredBy)}`
        : "  decision: selected",
    );
  } else if (explanation.deferredReason !== undefined) {
    writeText(`  decision: deferred - ${formatDeferReason(explanation.deferredReason)}`);
    if (explanation.requiredTokens !== undefined)
      writeText(
        `  Group needs ${explanation.requiredTokens} estimated tokens with ${explanation.remainingTokens} remaining.`,
      );
    if (explanation.dependencyIssue !== undefined) {
      writeText(`  dependency: ${sanitizeDisplay(explanation.dependencyIssue.detail)}`);
    }
  } else if (!explanation.evidence && explanation.matchedTerms.length === 0) {
    writeText("  decision: not selected - no query term matched this skill");
  } else {
    writeText(
      `  decision: not selected - score ${explanation.score} is below the minimum ${explanation.minScore}`,
    );
  }
}

export function printVault(result: VaultResult): void {
  const title = result.action === "move" ? "Vault Move" : "Vault Restore";
  const mode = result.mode === "dry-run" ? "dry run" : "applied";
  writeText(`Hey-Hi-Hello — ${title} (${mode})\n`);

  if (result.items.length === 0) {
    writeText("Nothing to do.");
    return;
  }

  for (const item of result.items) {
    const label = `${sanitizeDisplay(item.skillId)} (${item.agent})`;
    if (item.status === "planned") {
      const verb = result.action === "move" ? "would move" : "would restore";
      writeText(
        `  ${verb.padEnd(12)} ${label}: ${sanitizeDisplay(item.from)} -> ${sanitizeDisplay(item.to)}`,
      );
    } else {
      const suffix = item.reason !== undefined ? `: ${sanitizeDisplay(item.reason)}` : "";
      writeText(`  ${item.status.padEnd(12)} ${label}${suffix}`);
    }
  }

  if (result.mode === "dry-run" && result.items.some((item) => item.status === "planned")) {
    writeText("\nNo changes made. Run again with --yes to apply.");
  } else {
    writeText(`\n${result.changed} skill(s) ${result.action === "move" ? "moved" : "restored"}.`);
  }
  if (result.archiveId) writeText(`Preview undo with hey-hi-hello vault undo ${result.archiveId}`);
  for (const warning of result.warnings) {
    writeText(`  note: ${sanitizeDisplay(warning)}`);
  }
}

export function printVaultInspection(
  result: ReturnType<typeof vaultVerify> | ReturnType<typeof vaultRecover>,
) {
  const operation = result.operationId ?? "none";
  writeText(`Vault ${result.action} · lock ${result.lock} · operation ${operation}`);
  if (result.action === "verify") {
    writeText(`${result.checked} checked, ${result.issues.length} issues`);
    for (const issue of result.issues) writeText(sanitizeDisplay(issue));
  } else {
    writeText(`${result.mode} · ${result.decision} · ${sanitizeDisplay(result.reason)}`);
    if (result.ok && result.mode === "dry-run" && (result.operationId || result.lock === "stale"))
      writeText("Run vault recover --yes to apply.");
  }
}

export function printStatus(report: StatusReport): void {
  writeText("Hey-Hi-Hello — Status\n");
  const config = report.config;
  writeText(
    `  config      ${sanitizeDisplay(config.path)}${config.exists ? "" : " (not found; defaults in effect)"}`,
  );
  writeText(
    `  vault       ${config.vaultEnabled ? "enabled" : "disabled"} · ${sanitizeDisplay(config.vaultPath)}`,
  );
  writeText(
    `  visibility  ${config.visibility.level} · scores ${config.visibility.show_scores ? "on" : "off"}` +
      ` · reasons ${config.visibility.show_reasons ? "on" : "off"}`,
  );
  writeText(
    `  privacy     ${config.privacy.external_embedding_api ? "external embeddings requested (not implemented)" : "local-only"}` +
      ` · prompts ${config.privacy.store_prompt_content ? "storage requested (not implemented)" : "never stored"}\n`,
  );

  if (report.agents.length === 0) {
    writeText("No agent configurations or skill inventories found.");
    return;
  }

  for (const agent of report.agents) {
    writeText(
      `  ${agent.agent.padEnd(9)} native ${String(agent.nativeSkills).padStart(3)} skills ~${formatTokens(agent.nativeTokens).padStart(6)} tok` +
        `   vault ${String(agent.vaultSkills).padStart(3)} skills ~${formatTokens(agent.vaultTokens).padStart(6)} tok`,
    );
    const { automatic, hook, requiresTrustStep } = agent.routing;
    const hookLabel = {
      configured: `configured (${automatic})${requiresTrustStep ? "; review trust via /hooks" : ""}`,
      not_configured: `available (${automatic}), unconfigured`,
      unsupported: "unavailable",
      config_error: "configuration error; run doctor",
    }[hook];
    const entrySkill =
      agent.agent === "opencode"
        ? "@hey-hi-hello"
        : agent.agent === "codex"
          ? "$hey-hi-hello"
          : "/hey-hi-hello";
    writeText(`    Routing: automatic ${hookLabel}; manual via ${entrySkill}`);
  }

  const totals = report.totals;
  writeText("");
  writeText(
    `  Estimated injection per turn: before ~${formatTokens(totals.beforeTokens)} tok -> after ~${formatTokens(totals.afterTokens)} tok` +
      ` (saved ~${formatTokens(totals.savedTokens)} tok)`,
  );
  writeText(
    `  Vaulted skills: ${totals.vaultSkills} of ${totals.nativeSkills + totals.vaultSkills}`,
  );
  writeText(`\n  Estimate = ${report.estimate}; actual tokens vary by model.`);
}
