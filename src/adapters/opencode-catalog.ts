import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../config.js";
import { hashContent } from "../parser.js";
import { profileBudgets, resolveProfile } from "../profile.js";
import { prepareRanking, rankSkills, selectRanking } from "../ranker.js";
import { relatedIds, resolveWorkspace } from "../related-skills.js";
import { scanSkills } from "../scanner.js";
import {
  manualOnly,
  matchesFor,
  parseSkillRequest,
  resolveNamed,
  restriction,
} from "../skill-request.js";
import type { ScanResult } from "../types.js";

import { ESSENTIALS, policyStatus } from "./opencode-policy.js";
export { ESSENTIALS };
import { projectCatalog } from "./opencode-projection.js";
export { type CatalogRow, projectCatalog } from "./opencode-projection.js";
import type { Continuation } from "./opencode-session.js";
interface Admission {
  remaining?: number;
  registered?: string[];
  continuation?: Continuation;
  files?: string[];
  userIds?: string[];
  explainId?: string;
  top?: number;
  strict?: boolean;
}
export function routeRequest(
  text: string,
  location: string,
  config: AppConfig,
  scan: ScanResult,
  options: Admission = {},
) {
  const request = parseSkillRequest(text);
  const profile = resolveProfile(location, config);
  if (options.strict) profile.effective.strict_trust = true;
  const more = request.kind === "more" ? options.continuation : undefined;
  const workspace =
    more || request.kind === "related"
      ? resolveWorkspace(
          location,
          more && !options.files?.length ? more.workspace : request.analysisText,
          options.files,
        )
      : undefined;
  const fingerprint = hashContent(
    JSON.stringify([
      workspace,
      profile.effective,
      config.dependencies,
      scan.skills.map((s) => [s.id, s.skillFile, s.contentHash, s.trust]),
      scan.collisions,
    ]),
  );
  const stale =
    request.kind === "more" &&
    (!workspace ||
      !more ||
      more.fingerprint !== fingerprint ||
      workspace.directory !== more.workspace);
  const named = resolveNamed(request, scan, profile, options.registered);
  const blocked = named.filter((d) => !d.skill).map(({ name, reason }) => ({ name, reason }));
  const candidates = workspace
    ? relatedIds(workspace).filter((id) => !stale && (!more || more.ids.includes(id)))
    : named.flatMap((d) => (d.skill ? [d.skill.id] : []));
  const excluded = new Set(request.exclusions.flatMap((name) => matchesFor(name, scan.skills)));
  const allowed = scan.skills.filter(
    (skill) => !excluded.has(skill) && !restriction(skill, scan, profile),
  );
  const budgets = profileBudgets(config, profile, options.top);
  const userIds = [...new Set(options.userIds ?? [])].filter((id) => id !== "hey-hi-hello");
  const entry = scan.skills.find((s) => s.id === "hey-hi-hello");
  let userTokens =
    options.userIds?.includes("hey-hi-hello") && entry ? Math.ceil(entry.estimatedTokens * 1.1) : 0;
  for (const id of userIds) {
    const skill = allowed.find((s) => s.id === id);
    userTokens += skill ? Math.ceil(skill.estimatedTokens * 1.1) : Number.POSITIVE_INFINITY;
  }
  const cap = Math.min(budgets.maxActivated, 3) - userIds.length;
  const limit = Math.max(
    0,
    Math.min(
      options.remaining ?? 12000,
      Math.min(budgets.maxContextTokens, workspace ? 8000 : 12000) - userTokens,
    ),
  );
  const conflict =
    userIds.length > Math.min(budgets.maxActivated, 3) ||
    userTokens > Math.min(budgets.maxContextTokens, workspace ? 8000 : 12000);
  const ordinary = request.kind === "ordinary";
  const rankedSkills = allowed.filter((s) => !userIds.includes(s.id));
  const prepared = prepareRanking(request.analysisText, rankedSkills, {
    mode: ordinary ? config.ranking.lexical_mode : "enhanced",
    ...(ordinary ? { minScore: config.ranking.minimum_score, profile } : {}),
    cwd: location,
    strictTrust: profile.effective.strict_trust,
    ...(options.explainId ? { explainId: options.explainId } : {}),
    dependencies: config.dependencies,
    budgets: {
      ...budgets,
      maxActivated: ordinary ? 1 : Math.max(1, cap),
      maxContextTokens: cap <= 0 ? 0 : limit,
    },
    context: { openCode: true },
  });
  const byId = new Map(prepared.eligible.map((skill) => [skill.id, skill]));
  const scored = [...new Set(candidates)].flatMap((id) => {
    if (userIds.includes(id)) return [];
    const skill = byId.get(id);
    if (!skill) {
      if (request.kind === "named") blocked.push({ name: id, reason: "ineligible" });
      return [];
    }
    return [
      {
        skill,
        score: 100,
        matchedTerms: [id],
        matchedFields: ["id"],
        reason: workspace ? `${workspace.platform} UI` : "named request",
      },
    ];
  });
  const result =
    ordinary &&
    options.remaining !== undefined &&
    !userIds.length &&
    request.analysisText.trim().split(/\s+/u).length >= 3
      ? rankSkills(request.analysisText, rankedSkills, prepared.options)
      : selectRanking(prepared, scored);
  if (options.explainId && !result.explained) {
    const skill = scan.skills.find((s) => s.id === options.explainId);
    if (skill) {
      const reason = excluded.has(skill)
        ? "excluded by request"
        : (restriction(skill, scan, profile) ?? "unavailable");
      result.explained = {
        skill,
        eligible: false,
        excludedReason: reason,
        reason,
        matchedTerms: [],
        matchedFields: [],
        selected: false,
        minScore: prepared.minScore,
      };
    }
  }
  const ids = result.deferred.map((d) => d.skill.id);
  const next =
    workspace && ids.length ? { ids, workspace: workspace.directory, fingerprint } : undefined;
  const clarification =
    request.kind === "related" && !workspace
      ? "Specify a unique supported workspace."
      : stale
        ? "No live batch. Name the skills to preview."
        : undefined;
  return {
    result,
    conflict,
    next,
    selected: result.selected.map(({ skill }) => ({
      id: skill.id,
      hash: skill.contentHash,
      paths: [
        skill.skillFile,
        ...scan.collisions
          .filter((c) => c.skillId === skill.id && c.sameContentAndTrust)
          .map((c) => c.droppedPath),
      ],
    })),
    kind: request.kind,
    workspace,
    clarification,
    blocked,
    selectedIds: result.selected.map((r) => r.skill.id),
    deferred: result.deferred.map((d) => ({
      id: d.skill.id,
      reason: d.reason,
      requiredTokens: d.requiredTokens,
      remainingTokens: d.remainingTokens,
    })),
    estimatedTokens: result.context?.totalTokens,
  };
}

export function admissionResponse(
  text: string,
  cwd: string,
  config: AppConfig,
  options: Admission,
) {
  const scan = scanSkills({ cwd, config, useCache: false, openCodeLocalOnly: true });
  const { result, ...decision } = routeRequest(text, cwd, config, scan, options);
  // A registered definition, including a denied or manual one, is terminal.
  // A vault-only match can be reported but has no native attachment channel.
  let vaultOnly = false;
  const missing = decision.blocked[0];
  if (
    !decision.selected.length &&
    decision.blocked.length === 1 &&
    missing?.reason === "no local match" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(missing.name) &&
    options.registered &&
    !options.registered.some((id) => id.toLowerCase() === missing.name) &&
    !parseSkillRequest(text).exclusions.length
  ) {
    const vault = scanSkills({
      cwd,
      config,
      vaultOnly: true,
      vaultFolderId: missing.name,
      useCache: false,
    });
    const candidate = vault.skills.find((s) => s.id === missing.name);
    vaultOnly =
      !!candidate &&
      !vault.collisions.some((c) => c.skillId === missing.name) &&
      !restriction(candidate, vault, resolveProfile(cwd, config));
  }
  return { version: 2, vaultOnly, ...decision };
}
function previewRequest(text: string, cwd: string, config: AppConfig, scan: ScanResult) {
  const { result, next, selected, ...report } = routeRequest(text, cwd, config, scan);
  return report;
}
export function previewCatalog(cwd: string, config: AppConfig, text?: string) {
  const location = fs.realpathSync.native(cwd);
  const scan = scanSkills({ cwd: location, config, useCache: false, openCodeLocalOnly: true });
  const warnings = scan.collisions
    .filter((c) => !c.sameContentAndTrust)
    .map((c) => `conflicting copies of ${c.skillId}`);
  if (scan.issues.length) warnings.push(`${scan.issues.length} scan issue(s)`);
  const rows = scan.skills.map((skill) => ({
    id: skill.id,
    name: skill.name,
    path: skill.skillFile,
    source: "local" as const,
    autoinvoke: !manualOnly(skill),
    described: !!skill.description,
    description: skill.description,
    allowed:
      skill.trust !== "disabled" && (!config.safety.strict_trust || skill.trust === "trusted"),
  }));
  return {
    ok: true,
    location,
    agents: ["Build", "Plan"],
    ...policyStatus(location),
    reason:
      "Local estimate. Check observed for the last host snapshot. This command attaches no skills.",
    plan: projectCatalog(rows, ESSENTIALS, warnings),
    request: text === undefined ? undefined : previewRequest(text, location, config, scan),
  };
}
