import { performance } from "node:perf_hooks";
import { ContextBudget, type ContextOptions, type ContextReport } from "./context-budget.js";
import { resolveDependencies } from "./dependencies.js";
import { type LexicalSignal, type ScoredCandidate, lexicalProvider } from "./lexical-provider.js";
import { type ProjectProfile, profileExclusion } from "./profile.js";
import {
  analyzeTask,
  focusWriting,
  maskQuotedOperands,
  matchesNegativeTrigger,
} from "./task-envelope.js";
export { tokenize, tokenizeWords } from "./lexical-provider.js";
import type {
  AgentType,
  DeferReason,
  DeferredSkill,
  DependencyIssue,
  HybridEvidence,
  RankBand,
  RankedSkill,
  SkillRecord,
} from "./types.js";

/** Self-exclusion keeps the router from selecting its own entry-point skill. */
export const DEFAULT_EXCLUDED_IDS = ["hey-hi-hello"] as const;

export const DEFAULT_MIN_SCORE = 55;
export const DEFAULT_TOP_K = 5;
const MAX_TOP_K = 50;

const BAND_STRONG = 85;
const BAND_RELEVANT = 70;
const BAND_SUPPORTING = 55;

export function scoreBand(score: number): RankBand {
  if (score >= BAND_STRONG) return "strong";
  if (score >= BAND_RELEVANT) return "relevant";
  if (score >= BAND_SUPPORTING) return "supporting";
  return "excluded";
}

interface SelectionContext {
  contextOptions: ContextOptions | undefined;
  budgets: NormalizedBudgets;
  dependencyGraph: Readonly<Record<string, readonly string[]>>;
  skillsById: ReadonlyMap<string, SkillRecord>;
  scoredById: ReadonlyMap<string, ScoredCandidate>;
  excludedIds: ReadonlySet<string>;
  untrustedIds: ReadonlySet<string>;
}

interface NormalizedBudgets {
  primaryLimit: number;
  supportingLimit: number;
  maxActivated: number;
  maxContextTokens: number;
}

function normalizeBudgets(budgets: RankBudgets): NormalizedBudgets {
  return {
    primaryLimit: bounded(budgets.primaryLimit, DEFAULT_BUDGETS.primaryLimit, 0, MAX_TOP_K),
    supportingLimit: bounded(
      budgets.supportingLimit,
      DEFAULT_BUDGETS.supportingLimit,
      0,
      MAX_TOP_K,
    ),
    maxActivated: bounded(budgets.maxActivated, DEFAULT_BUDGETS.maxActivated, 1, MAX_TOP_K),
    maxContextTokens: bounded(
      budgets.maxContextTokens,
      DEFAULT_BUDGETS.maxContextTokens,
      0,
      1_000_000,
    ),
  };
}

/**
 * Apply the PRD selection policy in score order: primary bands first, then
 * supporting, with a hard count cap and a cumulative token cap. A selected
 * skill's declared dependency closure must fit too; if it does not, the whole
 * activation is deferred so a skill is never loaded without its requirements.
 * An oversized group does not prevent later, smaller groups from fitting.
 */
function selectWithinBudgets(
  candidates: ScoredCandidate[],
  context: SelectionContext,
): {
  selected: ScoredCandidate[];
  deferred: DeferredSkill[];
  issues: DependencyIssue[];
  context: ContextReport;
} {
  const { budgets, dependencyGraph, skillsById, scoredById, excludedIds, untrustedIds } = context;
  const selected: ScoredCandidate[] = [];
  const selectedIds = new Set<string>();
  const deferred: DeferredSkill[] = [];
  const issues: DependencyIssue[] = [];
  const issueDetails = new Set<string>();
  const covered = new Set<number>();
  let primary = 0;
  let supporting = 0;
  const ledger = new ContextBudget(
    budgets.maxContextTokens,
    skillsById.get("hey-hi-hello"),
    context.contextOptions,
  );

  for (const item of candidates) {
    // A dependency added by an earlier selection is already fully resolved.
    if (selectedIds.has(item.skill.id)) continue;

    const band = scoreBand(item.score);
    if (band === "excluded") continue;
    const isPrimary = band === "strong" || band === "relevant";

    if (selected.length >= budgets.maxActivated) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "max_activated" });
      continue;
    }
    if (isPrimary && primary >= budgets.primaryLimit) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "primary_limit" });
      continue;
    }
    if (
      !isPrimary &&
      item.evidence &&
      item.evidence.facets.length > 0 &&
      item.evidence.facets.every((facet) => covered.has(facet))
    ) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "facet_covered" });
      continue;
    }
    if (!isPrimary && supporting >= budgets.supportingLimit) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "supporting_limit" });
      continue;
    }

    const resolution = resolveDependencies(item.skill.id, dependencyGraph, skillsById, {
      excludedIds,
      untrustedIds,
    });
    if (resolution.issue !== undefined) {
      if (!issueDetails.has(resolution.issue.detail)) {
        issues.push(resolution.issue);
        issueDetails.add(resolution.issue.detail);
      }
      deferred.push({
        skill: item.skill,
        score: item.score,
        band,
        reason: "dependency_unavailable",
        dependencyIssue: resolution.issue,
      });
      continue;
    }

    const newDependencies = resolution.dependencies.filter(
      (dependency) => !selectedIds.has(dependency.skillId),
    );
    if (selected.length + newDependencies.length + 1 > budgets.maxActivated) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "max_activated" });
      continue;
    }

    const group = [item.skill];
    for (const dependency of newDependencies) {
      const skill = skillsById.get(dependency.skillId);
      if (!skill) throw new Error("Resolved dependency missing from the inventory");
      group.push(skill);
    }
    const overflow = ledger.admit(group);
    if (overflow) {
      deferred.push({
        skill: item.skill,
        score: item.score,
        band,
        reason: "token_budget",
        ...overflow,
      });
      continue;
    }

    selected.push(item);
    for (const facet of item.evidence?.facets ?? []) covered.add(facet);
    selectedIds.add(item.skill.id);
    if (isPrimary) primary++;
    else supporting++;

    for (const dependency of newDependencies) {
      const dependencySkill = skillsById.get(dependency.skillId);
      if (dependencySkill === undefined) continue;
      const scoredDependency = scoredById.get(dependency.skillId);
      selected.push({
        skill: dependencySkill,
        score: scoredDependency?.score ?? 0,
        matchedTerms: scoredDependency?.matchedTerms ?? [],
        matchedFields: scoredDependency?.matchedFields ?? [],
        reason: `Required by ${dependency.requiredBy}.`,
        requiredBy: dependency.requiredBy,
      });
      selectedIds.add(dependency.skillId);
    }
  }

  return {
    selected,
    deferred: deferred.filter((item) => !selectedIds.has(item.skill.id)),
    issues,
    context: ledger.report(selected.map((item) => item.skill)),
  };
}

function toRanked(item: ScoredCandidate): RankedSkill {
  return {
    skill: item.skill,
    ...(item.evidence && { evidence: item.evidence }),
    score: item.score,
    matchedTerms: item.matchedTerms,
    matchedFields: item.matchedFields,
    band: scoreBand(item.score),
    reason: item.reason,
    ...(item.requiredBy !== undefined ? { requiredBy: item.requiredBy } : {}),
  };
}

export interface RankOptions {
  context?: ContextOptions;
  profile?: ProjectProfile;
  mode?: "baseline" | "enhanced";
  /** Hybrid-only preprocessing, including its offline lexical fallback. */
  hybridPreprocessing?: boolean;
  agent?: AgentType;
  /** Internal evaluation switches for single-signal ablations. */
  disabledSignals?: readonly LexicalSignal[];
  topK?: number;
  minScore?: number;
  strictTrust?: boolean;
  excludeIds?: readonly string[];
  cwd?: string;
  /** Also report this skill's score and why it was or was not selected. */
  explainId?: string;
  /**
   * Enforce the PRD selection policy instead of a flat top-K slice. Omit to
   * keep legacy top-K behavior for callers without a budget.
   */
  budgets?: RankBudgets;
  /**
   * Declared dependencies, keyed by skill id. Resolved only when budgets are
   * enforced.
   */
  dependencies?: Readonly<Record<string, readonly string[]>>;
}

export interface RankBudgets {
  /** Strong and relevant selections. */
  primaryLimit?: number;
  /** Supporting selections. */
  supportingLimit?: number;
  /** Hard cap on selected skills, dependencies included once those land. */
  maxActivated?: number;
  /** Sum of `estimatedTokens` for selected skills. */
  maxContextTokens?: number;
}

const DEFAULT_BUDGETS = {
  primaryLimit: 5,
  supportingLimit: 3,
  maxActivated: 8,
  maxContextTokens: 12_000,
} as const;

function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.trunc(value ?? fallback)));
}

/** Why one skill was or was not selected, including skills the ranker never scored. */
export interface RankExplanation {
  evidence?: HybridEvidence;
  skill: SkillRecord;
  eligible: boolean;
  /** Set when the skill was filtered out before scoring. */
  excludedReason?: string;
  score?: number;
  band?: RankBand;
  matchedTerms: string[];
  matchedFields: string[];
  reason: string;
  selected: boolean;
  /** Set when the skill was selected as a required dependency. */
  requiredBy?: string;
  /** Set when the score was high enough but a budget kept the skill out. */
  deferredReason?: DeferReason;
  requiredTokens?: number;
  remainingTokens?: number;
  /** Set when `deferredReason` is `dependency_unavailable`. */
  dependencyIssue?: DependencyIssue;
  minScore: number;
}

export interface RankingResult {
  context?: ContextReport;
  eligibleCount: number;
  /** Ranked evidence before the selection floor and budgets. */
  candidates: RankedSkill[];
  selected: RankedSkill[];
  nearMisses: RankedSkill[];
  deferred: DeferredSkill[];
  dependencyIssues: DependencyIssue[];
  explained?: RankExplanation;
  inProcessRankMs: number;
}
export function prepareRanking(query: string, skills: SkillRecord[], options: RankOptions) {
  const start = performance.now();
  const topK = Math.max(1, Math.min(MAX_TOP_K, Math.trunc(options.topK ?? DEFAULT_TOP_K)));
  const minScore = Math.max(
    options.budgets ? BAND_SUPPORTING : 0,
    Math.min(100, options.minScore ?? DEFAULT_MIN_SCORE),
  );
  const strictTrust = options.strictTrust ?? false;
  const excludeSet = new Set(
    (options.excludeIds ?? DEFAULT_EXCLUDED_IDS).map((id) => id.toLowerCase()),
  );

  const baseline = options.mode !== "enhanced";
  const cwd = options.cwd ?? process.cwd();
  const routingQuery = options.hybridPreprocessing ? maskQuotedOperands(query) : query;
  const original = analyzeTask(routingQuery, cwd, options.agent);
  const task = options.hybridPreprocessing ? focusWriting(original) : original;
  const masking = {
    ...(routingQuery !== query && { quotedTextMasked: true as const }),
    ...(task !== original && { writingContextMasked: true as const }),
  };
  const triggerFacets = [...original.facets];
  if (task !== original) triggerFacets.push(...task.facets);
  if (routingQuery !== query) triggerFacets.push(...analyzeTask(query, cwd, options.agent).facets);
  const suppressedIds = new Set(task.constraints.excludedSkillIds);
  if (!baseline) {
    for (const skill of skills) {
      if (matchesNegativeTrigger(skill.extraFrontmatter, triggerFacets)) {
        suppressedIds.add(skill.id);
      }
    }
  }

  const blocked = new Map<string, string>();
  if (options.profile?.status === "trusted") {
    for (const skill of skills) {
      const reason = profileExclusion(skill, options.profile);
      if (reason) {
        blocked.set(skill.id, reason);
        excludeSet.add(skill.id);
      }
    }
  }
  const eligible = skills.filter((skill) => {
    if (suppressedIds.has(skill.id)) return false;
    if (excludeSet.has(skill.id)) return false;
    if (skill.trust === "disabled") return false;
    // strict_trust is a trust gate, not a scope gate: it keeps only skills whose
    // provenance the user explicitly trusted in config. The scanner has already
    // resolved trust from directory provenance, so this is a plain check.
    if (strictTrust && skill.trust !== "trusted") {
      return false;
    }
    return true;
  });

  return {
    start,
    skills,
    options,
    task,
    masking,
    eligible,
    blocked,
    suppressedIds,
    strictTrust,
    excludeSet,
    topK,
    minScore,
  };
}

export function rankSkills(
  query: string,
  skills: SkillRecord[],
  options: RankOptions = {},
): RankingResult {
  const prepared = prepareRanking(query, skills, options);
  const scored = lexicalProvider.score(prepared.task, prepared.eligible, {
    baseline: options.mode !== "enhanced",
    disabledSignals: new Set(options.disabledSignals),
  });
  return selectRanking(prepared, scored);
}

// Keep score bands and hybrid fusion order intact. Among equal lexical
// scores, try one representative of each category/term set before repeats.
function diversifyTies(candidates: ScoredCandidate[]) {
  const ordered: ScoredCandidate[] = [];
  const repeats: ScoredCandidate[] = [];
  const seen = new Set<string>();
  let score: number | undefined;
  for (const item of candidates) {
    if (score !== item.score) {
      for (const repeated of repeats) ordered.push(repeated);
      repeats.length = 0;
      seen.clear();
      score = item.score;
    }
    const key = JSON.stringify([item.skill.category?.toLowerCase(), [...item.matchedTerms].sort()]);
    if (seen.has(key)) repeats.push(item);
    else {
      seen.add(key);
      ordered.push(item);
    }
  }
  return ordered.concat(repeats);
}

export function selectRanking(
  prepared: ReturnType<typeof prepareRanking>,
  scored: ScoredCandidate[],
): RankingResult {
  const {
    start,
    skills,
    options,
    eligible,
    blocked,
    suppressedIds,
    strictTrust,
    excludeSet,
    topK,
    minScore,
  } = prepared;
  const matches = scored.filter(
    (item) => item.matchedTerms.length > 0 || item.evidence?.semanticRank !== undefined,
  );
  const qualifying = matches.filter((item) => item.score >= minScore);
  const candidates =
    options.budgets && !qualifying.some((item) => item.evidence)
      ? diversifyTies(qualifying)
      : qualifying;

  const prefs = options.profile?.effective;
  if (prefs && (prefs.pinned.length || prefs.technologies.length)) {
    // Reorder qualifying matches only. Preferences cannot create evidence.
    const normalizeTech = (text: string): string =>
      text
        .toLowerCase()
        .split(/[^a-z0-9.+#]+/u)
        .map((token) => token.replace(/\.+$/g, ""))
        .filter(Boolean)
        .join(" ");
    const wantedTech = prefs.technologies.map(normalizeTech).filter(Boolean);
    const priority = new Map(
      candidates.map(({ skill }) => {
        const pos = prefs.pinned.indexOf(skill.id);
        const text = ` ${normalizeTech([skill.id, skill.name, ...skill.tags, skill.description].join(" "))} `;
        const preferred = wantedTech.some((tech) => text.includes(` ${tech} `));
        return [skill.id, pos >= 0 ? prefs.pinned.length - pos + 1 : Number(preferred)];
      }),
    );
    candidates.sort((a, b) => (priority.get(b.skill.id) ?? 0) - (priority.get(a.skill.id) ?? 0));
  }

  // A direct request wins even a 100-point tie or a project preference.
  // Keep all eligibility checks and the group budget in the normal path.
  const requested = prepared.task.explicitRequests;
  if (requested.size) {
    candidates.sort(
      (a, b) => Number(requested.has(b.skill.id)) - Number(requested.has(a.skill.id)),
    );
  }

  let selectedCandidates: ScoredCandidate[];
  let deferred: DeferredSkill[] = [];
  let dependencyIssues: DependencyIssue[] = [];
  let context: ContextReport | undefined;
  if (options.budgets !== undefined) {
    const selection = selectWithinBudgets(candidates, {
      budgets: normalizeBudgets(options.budgets),
      contextOptions: options.context,
      dependencyGraph: options.dependencies ?? {},
      skillsById: new Map(skills.map((skill) => [skill.id, skill])),
      scoredById: new Map(scored.map((item) => [item.skill.id, item])),
      excludedIds: new Set(
        skills
          .filter((skill) => suppressedIds.has(skill.id) || excludeSet.has(skill.id.toLowerCase()))
          .map((skill) => skill.id),
      ),
      untrustedIds: new Set(
        strictTrust
          ? skills.filter((skill) => skill.trust !== "trusted").map((skill) => skill.id)
          : [],
      ),
    });
    context = selection.context;
    selectedCandidates = selection.selected;
    deferred = selection.deferred;
    dependencyIssues = selection.issues;
  } else {
    selectedCandidates = candidates.slice(0, topK);
  }
  const ranked = selectedCandidates.map(toRanked);

  // Diagnostics for empty results: the best skills that matched something
  // but stayed under the floor. Never selected, never shown by the hook or
  // the human report — only `rank --json` and `explain` surface these.
  const nearMisses = matches
    .filter((item) => item.score < minScore)
    .slice(0, 2)
    .map(toRanked);

  let explained: RankExplanation | undefined;
  const explainId = options.explainId?.toLowerCase();
  if (explainId !== undefined) {
    const skill = skills.find((candidate) => candidate.id.toLowerCase() === explainId);
    if (skill !== undefined) {
      const scoredItem = scored.find((item) => item.skill.id === skill.id);
      if (scoredItem !== undefined) {
        const deferredItem = deferred.find((item) => item.skill.id === skill.id);
        const selectedItem = ranked.find((item) => item.skill.id === skill.id);
        explained = {
          skill,
          eligible: true,
          score: scoredItem.score,
          ...(scoredItem.evidence && { evidence: scoredItem.evidence }),
          band: scoreBand(scoredItem.score),
          matchedTerms: scoredItem.matchedTerms,
          matchedFields: scoredItem.matchedFields,
          reason: scoredItem.reason,
          selected: selectedItem !== undefined,
          ...(selectedItem?.requiredBy !== undefined
            ? { requiredBy: selectedItem.requiredBy }
            : {}),
          ...(deferredItem !== undefined ? { deferredReason: deferredItem.reason } : {}),
          ...(deferredItem?.requiredTokens !== undefined &&
          deferredItem.remainingTokens !== undefined
            ? {
                requiredTokens: deferredItem.requiredTokens,
                remainingTokens: deferredItem.remainingTokens,
              }
            : {}),
          ...(deferredItem?.dependencyIssue !== undefined
            ? { dependencyIssue: deferredItem.dependencyIssue }
            : {}),
          minScore,
        };
      } else {
        let excludedReason = "not eligible for ranking";
        if (suppressedIds.has(skill.id)) {
          excludedReason = "excluded by a task constraint or negative trigger";
        } else if (blocked.has(skill.id)) {
          excludedReason = blocked.get(skill.id) ?? excludedReason;
        } else if (excludeSet.has(skill.id)) {
          excludedReason = "the router excludes its own entry skill";
        } else if (skill.trust === "disabled") {
          excludedReason = "disabled by trust settings";
        } else if (strictTrust && skill.trust !== "trusted") {
          excludedReason = "strict trust is on and this skill is not trusted";
        }
        explained = {
          skill,
          eligible: false,
          excludedReason,
          matchedTerms: [],
          matchedFields: [],
          reason: excludedReason,
          selected: false,
          minScore,
        };
      }
    }
  }

  return {
    ...(context && { context }),
    eligibleCount: eligible.length,
    candidates: matches.slice(0, topK).map(toRanked),
    selected: ranked,
    nearMisses,
    deferred,
    dependencyIssues,
    ...(explained !== undefined ? { explained } : {}),
    inProcessRankMs: Number((performance.now() - start).toFixed(2)),
  };
}
