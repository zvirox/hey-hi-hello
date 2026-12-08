import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { resolveDependencies } from "./dependencies.js";
import type {
  DeferReason,
  DeferredSkill,
  DependencyIssue,
  RankBand,
  RankedSkill,
  SkillRecord,
} from "./types.js";

const STOP_WORDS = new Set([
  "a",
  "add",
  "after",
  "all",
  "allow",
  "also",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "before",
  "build",
  "by",
  "can",
  "could",
  "create",
  "did",
  "do",
  "does",
  "done",
  "during",
  "ensure",
  "fix",
  "for",
  "from",
  "get",
  "give",
  "has",
  "have",
  "help",
  "how",
  "i",
  "if",
  "implement",
  "in",
  "into",
  "is",
  "it",
  "just",
  "let",
  "make",
  "may",
  "me",
  "might",
  "must",
  "my",
  "need",
  "needs",
  "of",
  "on",
  "or",
  "over",
  "please",
  "provide",
  "set",
  "shall",
  "should",
  "so",
  "some",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "they",
  "this",
  "to",
  "too",
  "under",
  "up",
  "us",
  "use",
  "used",
  "using",
  "very",
  "want",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "whose",
  "why",
  "will",
  "with",
  "without",
  "would",
  "write",
  "you",
  "your",
]);

/** Self-exclusion keeps the router from selecting its own entry-point skill. */
export const DEFAULT_EXCLUDED_IDS = ["hey-hi-hello"] as const;

export const DEFAULT_MIN_SCORE = 55;
export const DEFAULT_TOP_K = 5;
const MAX_TOP_K = 50;

const BAND_STRONG = 85;
const BAND_RELEVANT = 70;
const BAND_SUPPORTING = 55;

// Relative signal quality. Name and tags are stronger evidence than free-text
// description; category is structured but often absent. These weights keep the
// five PRD signals while letting a name+description skill reach a strong band.
const FIELD_QUALITY = {
  name: 1.0,
  tags: 0.92,
  category: 0.85,
  description: 0.78,
  context: 0.7,
} as const;

const CONTEXT_FILES = ["package.json", "Cargo.toml", "pyproject.toml", "go.mod"];
const MAX_CONTEXT_BYTES = 64 * 1024;

// A phrase is stronger evidence than the same words scattered in a description:
// "crash looping" against "crash loops", or "threat model" against "threat
// modeling". The bonus is additive and capped so one phrase cannot carry a
// skill on its own.
const PHRASE_BONUS = 8;
const MAX_PHRASE_BONUS = 16;

// A term in the skill's name is the strongest evidence there is; the max-field
// aggregation otherwise flattens name, tags, and description into one number.
const NAME_BONUS = 5;
const MAX_NAME_BONUS = 10;

// Document-frequency smoothing uses a fixed reference corpus so adding
// unrelated skills to the inventory does not silently change existing scores.
const REFERENCE_CORPUS_SIZE = 200;

const MAX_ANCHOR_DOCUMENTS = 4;
const ANCHOR_WINDOW = 4;
const MIN_CALIBRATION_LEAD = 3;
const UNINDEXED_WEIGHT_LIMIT = 0.2;

type FieldName = "name" | "tags" | "category" | "description";

interface SkillDoc {
  skill: SkillRecord;
  fields: Record<FieldName, Map<string, number>>;
  /** Stems in their original order, for phrase matching. */
  sequences: Record<FieldName, string[]>;
  allTerms: Set<string>;
}

function stemOnce(token: string): string {
  if (token.length <= 4 || /[+#]$/.test(token)) return token;

  const undouble = (value: string): string => {
    if (/([b-df-hj-np-tv-z])\1$/.test(value)) return value.slice(0, -1);
    return value;
  };

  if (token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ing") && token.length > 5) {
    return undouble(token.slice(0, -3));
  }
  if (token.endsWith("ed") && token.length > 4) {
    return undouble(token.slice(0, -2));
  }
  // Only sibilants take the full "es" ("boxes", "classes", "watches").
  // Otherwise "updates" would become "updat" while "update" stays "update",
  // and "pages" would stop matching "page".
  if (token.endsWith("es") && token.length > 4) {
    const base = token.slice(0, -2);
    return /(?:s|x|z|ch|sh)$/.test(base) ? base : token.slice(0, -1);
  }
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 3) {
    return token.slice(0, -1);
  }
  return token;
}

function stem(token: string): string {
  let current = token;
  for (let pass = 0; pass < 2; pass++) {
    const next = stemOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Canonical forms for common shorthand. Applied to prompts and skill text
 * alike, before stemming; the report still shows the word the user wrote.
 */
const SYNONYMS: Record<string, string> = {
  a11y: "accessibility",
  accessible: "accessibility",
  auth: "authentication",
  authz: "authorization",
  k8s: "kubernetes",
  postgres: "postgresql",
  js: "javascript",
  ts: "typescript",
  py: "python",
  golang: "go",
  // Derivational families the suffix stemmer cannot reduce to one root.
  analyze: "analysis",
  analyzed: "analysis",
  analyzes: "analysis",
  analyzing: "analysis",
  analyses: "analysis",
  doc: "documentation",
  docs: "documentation",
  document: "documentation",
  documents: "documentation",
  documented: "documentation",
  documenting: "documentation",
  config: "configuration",
  configs: "configuration",
  configure: "configuration",
  configured: "configuration",
  configures: "configuration",
  configuring: "configuration",
  migrate: "migration",
  migrated: "migration",
  migrates: "migration",
  migrating: "migration",
  plot: "chart",
  plots: "chart",
  plotted: "chart",
  plotting: "chart",
  slowly: "slow",
  silently: "silent",
  intermittently: "intermittent",
  // Tailwind is a CSS framework; prompts naming it mean the CSS vocabulary.
  tailwind: "css",
};

/**
 * Unicode-aware tokenizer. Hyphens and dots separate words, so "frontend-ui"
 * matches "frontend ui" and "node.js" matches "node js". Underscores split the
 * same way ("web_motion" → "web", "motion"). Stop words are dropped from the
 * original word only, never from the stem — "set" is noise, but it must not
 * also remove "settings", whose stem is "set".
 */
export interface AnalyzedToken {
  /** The token as the user wrote it, e.g. "settings". */
  word: string;
  /** The stemmed form used for matching, e.g. "set". */
  stem: string;
}

export function tokenizeWords(text: string): AnalyzedToken[] {
  const byStem = new Map<string, AnalyzedToken>();
  for (const token of tokenizeSequence(text)) {
    if (!byStem.has(token.stem)) byStem.set(token.stem, token);
  }
  return Array.from(byStem.values());
}

/** Ordered tokens, with duplicates retained and stop words dropped by default. */
function tokenizeSequence(text: string, keepStopWords = false): AnalyzedToken[] {
  const rawTokens = text
    .toLowerCase()
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);

  const tokens: AnalyzedToken[] = [];
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[+#]+|[+#]+$/g, "");
    if (cleaned.length === 0 || (!keepStopWords && STOP_WORDS.has(cleaned))) continue;
    const canonical = SYNONYMS[cleaned] ?? cleaned;
    tokens.push({ word: cleaned, stem: stem(canonical) });
  }
  return tokens;
}

export function tokenize(text: string): string[] {
  return tokenizeWords(text).map((token) => token.stem);
}

function countTokens(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

function hasAdjacentPair(sequence: string[], first: string, second: string): boolean {
  for (let index = 0; index < sequence.length - 1; index++) {
    if (sequence[index] === first && sequence[index + 1] === second) return true;
  }
  return false;
}

function hasCorroboratedTerms(
  doc: SkillDoc,
  distinctiveTerms: ReadonlySet<string>,
  query: string,
): boolean {
  const anchors = [...distinctiveTerms].filter((term) => doc.allTerms.has(term));
  if (anchors.length < 2) return false;
  if (anchors.some((term) => doc.fields.name.has(term) || doc.fields.tags.has(term))) return true;

  const descriptionAnchors = new Set(anchors.filter((term) => doc.fields.description.has(term)));
  if (descriptionAnchors.size < 2) return false;
  if (descriptionAnchors.size === 2) {
    // Require actual adjacency and the end of a description fragment.
    // A prefix like "reduce image" in "reduce image sizes" is too ambiguous.
    const queryStems = tokenizeSequence(query, true).map(({ stem }) => stem);
    return doc.skill.description.split(/[,.;:!?()]|\b(?:and|or)\b/iu).some((fragment) => {
      const [first, second] = tokenizeSequence(fragment, true).slice(-2);
      return (
        first !== undefined &&
        second !== undefined &&
        first.stem !== second.stem &&
        descriptionAnchors.has(first.stem) &&
        descriptionAnchors.has(second.stem) &&
        hasAdjacentPair(queryStems, first.stem, second.stem)
      );
    });
  }

  // Three distinct description terms provide more evidence, but still need
  // a nearby pair to avoid combining scattered mentions from separate topics.
  const description = doc.sequences.description;
  return description.some(
    (term, index) =>
      descriptionAnchors.has(term) &&
      description
        .slice(index + 1, index + 1 + ANCHOR_WINDOW)
        .some((neighbor) => term !== neighbor && descriptionAnchors.has(neighbor)),
  );
}

function readContextTokens(cwd: string): Set<string> {
  const tokens = new Set<string>();

  for (const filename of CONTEXT_FILES) {
    const filePath = path.join(cwd, filename);
    let content: string;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size > MAX_CONTEXT_BYTES) continue;
      content = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }
    for (const token of tokenize(content)) tokens.add(token);
  }

  return tokens;
}

function fieldTermScore(field: FieldName, termFrequency: number, idfQuality: number): number {
  if (termFrequency === 0) return 0;
  // Any frontmatter occurrence is strong evidence; repeats add a small amount.
  const tfQuality = Math.min(1, 0.85 + 0.05 * (termFrequency - 1));
  return Math.min(1, FIELD_QUALITY[field] * idfQuality * tfQuality);
}

export function scoreBand(score: number): RankBand {
  if (score >= BAND_STRONG) return "strong";
  if (score >= BAND_RELEVANT) return "relevant";
  if (score >= BAND_SUPPORTING) return "supporting";
  return "excluded";
}

interface ScoredCandidate {
  skill: SkillRecord;
  score: number;
  matchedTerms: string[];
  matchedFields: string[];
  reason: string;
  /** Set when the skill was pulled in as a required dependency. */
  requiredBy?: string;
}

interface SelectionContext {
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
 * Selection stops at the first skill that does not fit the token budget; a
 * lower-scored skill never displaces a higher-scored one just because it is
 * smaller.
 */
function selectWithinBudgets(
  candidates: ScoredCandidate[],
  context: SelectionContext,
): { selected: ScoredCandidate[]; deferred: DeferredSkill[]; issues: DependencyIssue[] } {
  const { budgets, dependencyGraph, skillsById, scoredById, excludedIds, untrustedIds } = context;
  const selected: ScoredCandidate[] = [];
  const selectedIds = new Set<string>();
  const deferred: DeferredSkill[] = [];
  const issues: DependencyIssue[] = [];
  const issueDetails = new Set<string>();
  let primary = 0;
  let supporting = 0;
  let tokens = 0;
  let tokensExhausted = false;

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
    if (tokensExhausted) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "token_budget" });
      continue;
    }
    if (isPrimary && primary >= budgets.primaryLimit) {
      deferred.push({ skill: item.skill, score: item.score, band, reason: "primary_limit" });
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

    const dependencyTokens = newDependencies.reduce((sum, dependency) => {
      return sum + (skillsById.get(dependency.skillId)?.estimatedTokens ?? 0);
    }, 0);
    const activationTokens = item.skill.estimatedTokens + dependencyTokens;
    if (tokens + activationTokens > budgets.maxContextTokens) {
      tokensExhausted = true;
      deferred.push({ skill: item.skill, score: item.score, band, reason: "token_budget" });
      continue;
    }

    selected.push(item);
    selectedIds.add(item.skill.id);
    tokens += item.skill.estimatedTokens;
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
      tokens += dependencySkill.estimatedTokens;
    }
  }

  return { selected, deferred, issues };
}

function toRanked(item: ScoredCandidate): RankedSkill {
  return {
    skill: item.skill,
    score: item.score,
    matchedTerms: item.matchedTerms,
    matchedFields: item.matchedFields,
    band: scoreBand(item.score),
    reason: item.reason,
    ...(item.requiredBy !== undefined ? { requiredBy: item.requiredBy } : {}),
  };
}

export interface RankOptions {
  topK?: number;
  minScore?: number;
  strictTrust?: boolean;
  excludeIds?: readonly string[];
  cwd?: string;
  /** Also report this skill's score and why it was or was not selected. */
  explainId?: string;
  /**
   * Enforce the PRD selection policy instead of a flat top-K slice. Omit to
   * keep the legacy top-K behavior used by the hook and focused unit tests.
   */
  budgets?: RankBudgets;
  /**
   * Declared dependencies, keyed by skill id. Resolved only when budgets are
   * enforced so the hook and eval keep their fixed top-K contract.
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
  /** Set when `deferredReason` is `dependency_unavailable`. */
  dependencyIssue?: DependencyIssue;
  minScore: number;
}

export function rankSkills(
  query: string,
  skills: SkillRecord[],
  options: RankOptions = {},
): {
  eligibleCount: number;
  selected: RankedSkill[];
  nearMisses: RankedSkill[];
  deferred: DeferredSkill[];
  dependencyIssues: DependencyIssue[];
  explained?: RankExplanation;
  inProcessRankMs: number;
} {
  const start = performance.now();
  const topK = Math.max(1, Math.min(MAX_TOP_K, Math.trunc(options.topK ?? DEFAULT_TOP_K)));
  const minScore = Math.max(0, Math.min(100, options.minScore ?? DEFAULT_MIN_SCORE));
  const strictTrust = options.strictTrust ?? false;
  const excludeSet = new Set(
    (options.excludeIds ?? DEFAULT_EXCLUDED_IDS).map((id) => id.toLowerCase()),
  );

  const eligible = skills.filter((skill) => {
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

  const queryTerms = tokenizeWords(query);
  const querySequence = tokenizeSequence(query);
  const queryBigrams: Array<{ words: string; first: string; second: string }> = [];
  const seenBigrams = new Set<string>();
  for (let index = 0; index < querySequence.length - 1; index++) {
    const first = querySequence[index];
    const second = querySequence[index + 1];
    if (first === undefined || second === undefined || first.stem === second.stem) continue;
    const key = `${first.stem} ${second.stem}`;
    if (seenBigrams.has(key)) continue;
    seenBigrams.add(key);
    queryBigrams.push({
      words: `${first.word} ${second.word}`,
      first: first.stem,
      second: second.stem,
    });
  }

  const docs: SkillDoc[] = eligible.map((skill) => {
    const nameText = skill.name;
    const tagsText = skill.tags.join(" ");
    const categoryText = skill.category ?? "";
    const descriptionText = skill.description;
    const fields: Record<FieldName, Map<string, number>> = {
      name: countTokens(tokenize(nameText)),
      tags: countTokens(tokenize(tagsText)),
      category: countTokens(tokenize(categoryText)),
      description: countTokens(tokenize(descriptionText)),
    };
    const sequences: Record<FieldName, string[]> = {
      name: tokenizeSequence(nameText).map((token) => token.stem),
      tags: tokenizeSequence(tagsText).map((token) => token.stem),
      category: tokenizeSequence(categoryText).map((token) => token.stem),
      description: tokenizeSequence(descriptionText).map((token) => token.stem),
    };
    const allTerms = new Set<string>();
    for (const field of Object.values(fields)) {
      for (const term of field.keys()) allTerms.add(term);
    }
    return { skill, fields, sequences, allTerms };
  });

  const contextTokens = readContextTokens(options.cwd ?? process.cwd());

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (doc.allTerms.has(term.stem)) count++;
    }
    df.set(term.stem, count);
  }

  // Term informativeness over this inventory. A match on a rare word says far
  // more than a match on "write" or "about", so coverage is normalized by the
  // information each query term carries. The initial score gives unmatched
  // terms their full weight, even when they are absent from the inventory.
  const idfQualityByStem = new Map<string, number>();
  let totalWeight = 0;
  let indexedWeight = 0;
  for (const term of queryTerms) {
    const docFreq = df.get(term.stem) ?? 0;
    const idf = Math.log(1 + REFERENCE_CORPUS_SIZE / (1 + docFreq));
    const weight = 0.4 + 0.6 * (idf / (1 + idf));
    idfQualityByStem.set(term.stem, weight);
    totalWeight += weight;
    if (docFreq > 0) indexedWeight += weight;
  }
  const denominator = Math.max(1e-9, totalWeight);

  const scored = docs.map((doc) => {
    const matchedTerms = new Set<string>();
    const matchedFields = new Set<FieldName>();
    let coverageSum = 0;
    let contextHits = 0;
    let nameHits = 0;

    for (const term of queryTerms) {
      const idfQuality = idfQualityByStem.get(term.stem) ?? 0;

      const nameScore = fieldTermScore("name", doc.fields.name.get(term.stem) ?? 0, idfQuality);
      const tagScore = fieldTermScore("tags", doc.fields.tags.get(term.stem) ?? 0, idfQuality);
      const categoryScore = fieldTermScore(
        "category",
        doc.fields.category.get(term.stem) ?? 0,
        idfQuality,
      );
      const descriptionScore = fieldTermScore(
        "description",
        doc.fields.description.get(term.stem) ?? 0,
        idfQuality,
      );

      if (nameScore > 0) {
        matchedFields.add("name");
        nameHits++;
      }
      if (tagScore > 0) matchedFields.add("tags");
      if (categoryScore > 0) matchedFields.add("category");
      if (descriptionScore > 0) matchedFields.add("description");

      // The strongest field wins for this term. A term buried in a long
      // description never counts as much as the same term in the name.
      const termQuality = Math.max(nameScore, tagScore, categoryScore, descriptionScore);
      if (termQuality > 0) {
        // Report the user's word ("settings"), not the stem ("set").
        matchedTerms.add(term.word);
        coverageSum += termQuality;
      }

      if (contextTokens.has(term.stem) && doc.allTerms.has(term.stem)) contextHits++;
    }

    const coverage = coverageSum / denominator;
    const contextCoverage = contextHits / denominator;

    const matchedPhrases = queryBigrams
      .filter((bigram) =>
        (Object.keys(doc.sequences) as FieldName[]).some((field) =>
          hasAdjacentPair(doc.sequences[field], bigram.first, bigram.second),
        ),
      )
      .map((bigram) => bigram.words);
    const phraseBonus = Math.min(MAX_PHRASE_BONUS, matchedPhrases.length * PHRASE_BONUS);
    const nameBonus = Math.min(MAX_NAME_BONUS, nameHits * NAME_BONUS);

    // Multiple independent fields reinforce each other; a single weak field
    // does not. The bonus is deliberately small and capped.
    const synergy = matchedFields.size >= 2 ? Math.min(5, (matchedFields.size - 1) * 2) : 0;
    const bonuses = synergy + 5 * contextCoverage + phraseBonus + nameBonus;
    const score = Math.min(100, Math.round(100 * Math.sqrt(coverage) + bonuses));

    const matched = Array.from(matchedTerms);
    const fields = Array.from(matchedFields);

    return {
      doc,
      skill: doc.skill,
      score,
      coverageSum,
      bonuses,
      matchedTerms: matched,
      matchedFields: fields,
      reason:
        matched.length === 0
          ? "No query terms matched"
          : `Matched ${matched.join(", ")} in ${fields.join(", ")}${
              matchedPhrases.length > 0 ? `; phrase: ${matchedPhrases.join(", ")}` : ""
            }`,
    };
  });

  const matches = scored
    .filter((item) => item.matchedTerms.length > 0)
    .sort((left, right) => right.score - left.score || left.skill.id.localeCompare(right.skill.id));
  const [leader, runnerUp] = matches;
  if (
    leader !== undefined &&
    leader.score < BAND_SUPPORTING &&
    leader.matchedTerms.length >= 2 &&
    leader.score - (runnerUp?.score ?? 0) >= MIN_CALIBRATION_LEAD
  ) {
    // Extra words that no skill can match often describe the user's situation.
    // Limit their influence only for a clear leader with corroborated evidence.
    // Indexed terms keep their full weight, including those matched by rivals.
    const conversationalDenominator = Math.min(
      denominator,
      indexedWeight * (1 + UNINDEXED_WEIGHT_LIMIT),
    );
    const conversationalScore = Math.round(
      100 * Math.sqrt(leader.coverageSum / conversationalDenominator) + leader.bonuses,
    );
    if (conversationalScore >= BAND_SUPPORTING) {
      const distinctiveTerms = new Set(
        queryTerms
          .filter((term) => (df.get(term.stem) ?? 0) <= MAX_ANCHOR_DOCUMENTS)
          .map((term) => term.stem),
      );
      if (hasCorroboratedTerms(leader.doc, distinctiveTerms, query)) {
        leader.score = Math.min(BAND_RELEVANT - 1, conversationalScore);
        leader.reason += "; corroborated terms with limited weight for unindexed words";
      }
    }
  }
  const candidates = matches.filter((item) => item.score >= minScore);

  let selectedCandidates: ScoredCandidate[];
  let deferred: DeferredSkill[] = [];
  let dependencyIssues: DependencyIssue[] = [];
  if (options.budgets !== undefined) {
    const selection = selectWithinBudgets(candidates, {
      budgets: normalizeBudgets(options.budgets),
      dependencyGraph: options.dependencies ?? {},
      skillsById: new Map(skills.map((skill) => [skill.id, skill])),
      scoredById: new Map(scored.map((item) => [item.skill.id, item])),
      excludedIds: new Set(
        skills.filter((skill) => excludeSet.has(skill.id.toLowerCase())).map((skill) => skill.id),
      ),
      untrustedIds: new Set(
        strictTrust
          ? skills.filter((skill) => skill.trust !== "trusted").map((skill) => skill.id)
          : [],
      ),
    });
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
          band: scoreBand(scoredItem.score),
          matchedTerms: scoredItem.matchedTerms,
          matchedFields: scoredItem.matchedFields,
          reason: scoredItem.reason,
          selected: selectedItem !== undefined,
          ...(selectedItem?.requiredBy !== undefined
            ? { requiredBy: selectedItem.requiredBy }
            : {}),
          ...(deferredItem !== undefined ? { deferredReason: deferredItem.reason } : {}),
          ...(deferredItem?.dependencyIssue !== undefined
            ? { dependencyIssue: deferredItem.dependencyIssue }
            : {}),
          minScore,
        };
      } else {
        let excludedReason = "not eligible for ranking";
        if (excludeSet.has(skill.id)) {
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
    eligibleCount: eligible.length,
    selected: ranked,
    nearMisses,
    deferred,
    dependencyIssues,
    ...(explained !== undefined ? { explained } : {}),
    inProcessRankMs: Number((performance.now() - start).toFixed(2)),
  };
}
