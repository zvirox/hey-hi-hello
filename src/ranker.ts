import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type { RankBand, RankedSkill, SkillRecord } from "./types.js";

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

/** Ordered tokens, duplicates and stop words handled, used for phrase matching. */
function tokenizeSequence(text: string): AnalyzedToken[] {
  const rawTokens = text
    .toLowerCase()
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);

  const tokens: AnalyzedToken[] = [];
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[+#]+|[+#]+$/g, "");
    if (cleaned.length === 0 || STOP_WORDS.has(cleaned)) continue;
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

export interface RankOptions {
  topK?: number;
  minScore?: number;
  strictTrust?: boolean;
  excludeIds?: readonly string[];
  cwd?: string;
  /** Also report this skill's score and why it was or was not selected. */
  explainId?: string;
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
  minScore: number;
}

export function rankSkills(
  query: string,
  skills: SkillRecord[],
  options: RankOptions = {},
): {
  eligibleCount: number;
  selected: RankedSkill[];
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
  // information each query term carries - including terms no skill contains,
  // which stay maximally informative and therefore fully penalize a miss.
  const idfQualityByStem = new Map<string, number>();
  for (const term of queryTerms) {
    const docFreq = df.get(term.stem) ?? 0;
    const idf = Math.log(1 + REFERENCE_CORPUS_SIZE / (1 + docFreq));
    idfQualityByStem.set(term.stem, 0.4 + 0.6 * (idf / (1 + idf)));
  }
  const denominator = Math.max(
    1e-9,
    queryTerms.reduce((sum, term) => sum + (idfQualityByStem.get(term.stem) ?? 0), 0),
  );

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
    const score = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          100 * Math.sqrt(coverage) + synergy + 5 * contextCoverage + phraseBonus + nameBonus,
        ),
      ),
    );

    const matched = Array.from(matchedTerms);
    const fields = Array.from(matchedFields);

    return {
      skill: doc.skill,
      score,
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

  const ranked: RankedSkill[] = scored
    .filter((item) => item.matchedTerms.length > 0 && item.score >= minScore)
    .sort((left, right) => right.score - left.score || left.skill.id.localeCompare(right.skill.id))
    .slice(0, topK)
    .map((item) => ({
      skill: item.skill,
      score: item.score,
      matchedTerms: item.matchedTerms,
      matchedFields: item.matchedFields,
      band: scoreBand(item.score),
      reason: item.reason,
    }));

  let explained: RankExplanation | undefined;
  const explainId = options.explainId?.toLowerCase();
  if (explainId !== undefined) {
    const skill = skills.find((candidate) => candidate.id.toLowerCase() === explainId);
    if (skill !== undefined) {
      const scoredItem = scored.find((item) => item.skill.id === skill.id);
      if (scoredItem !== undefined) {
        explained = {
          skill,
          eligible: true,
          score: scoredItem.score,
          band: scoreBand(scoredItem.score),
          matchedTerms: scoredItem.matchedTerms,
          matchedFields: scoredItem.matchedFields,
          reason: scoredItem.reason,
          selected: ranked.some((item) => item.skill.id === skill.id),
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
    ...(explained !== undefined ? { explained } : {}),
    inProcessRankMs: Number((performance.now() - start).toFixed(2)),
  };
}
