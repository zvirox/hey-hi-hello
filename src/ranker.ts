import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type { RankBand, RankedSkill, SkillRecord } from "./types.js";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "have",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "use",
  "using",
  "want",
  "with",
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

// Document-frequency smoothing uses a fixed reference corpus so adding
// unrelated skills to the inventory does not silently change existing scores.
const REFERENCE_CORPUS_SIZE = 200;

type FieldName = "name" | "tags" | "category" | "description";

interface SkillDoc {
  skill: SkillRecord;
  fields: Record<FieldName, Map<string, number>>;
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
  if (token.endsWith("es") && token.length > 4) return token.slice(0, -2);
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
 * Unicode-aware tokenizer. Hyphens and dots separate words, so "frontend-ui"
 * matches "frontend ui" and "node.js" matches "node js". Single-letter terms
 * such as C and R are preserved; stop words are dropped after stemming.
 */
export function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);

  const tokens = new Set<string>();
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[+#]+|[+#]+$/g, "");
    if (cleaned.length === 0) continue;
    const stemmed = stem(cleaned);
    if (STOP_WORDS.has(cleaned) || STOP_WORDS.has(stemmed)) continue;
    tokens.add(stemmed);
  }
  return Array.from(tokens);
}

function countTokens(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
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
}

export function rankSkills(
  query: string,
  skills: SkillRecord[],
  options: RankOptions = {},
): {
  eligibleCount: number;
  selected: RankedSkill[];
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

  const queryTerms = Array.from(new Set(tokenize(query)));
  if (queryTerms.length === 0 || eligible.length === 0) {
    return {
      eligibleCount: eligible.length,
      selected: [],
      inProcessRankMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  const docs: SkillDoc[] = eligible.map((skill) => {
    const fields: Record<FieldName, Map<string, number>> = {
      name: countTokens(tokenize(skill.name)),
      tags: countTokens(tokenize(skill.tags.join(" "))),
      category: countTokens(tokenize(skill.category ?? "")),
      description: countTokens(tokenize(skill.description)),
    };
    const allTerms = new Set<string>();
    for (const field of Object.values(fields)) {
      for (const term of field.keys()) allTerms.add(term);
    }
    return { skill, fields, allTerms };
  });

  const contextTokens = readContextTokens(options.cwd ?? process.cwd());

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (doc.allTerms.has(term)) count++;
    }
    df.set(term, count);
  }

  const scored = docs.map((doc) => {
    const matchedTerms = new Set<string>();
    const matchedFields = new Set<FieldName>();
    let coverageSum = 0;
    let contextHits = 0;

    for (const term of queryTerms) {
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + REFERENCE_CORPUS_SIZE / (1 + docFreq));
      const idfQuality = 0.4 + 0.6 * (idf / (1 + idf));

      const nameScore = fieldTermScore("name", doc.fields.name.get(term) ?? 0, idfQuality);
      const tagScore = fieldTermScore("tags", doc.fields.tags.get(term) ?? 0, idfQuality);
      const categoryScore = fieldTermScore(
        "category",
        doc.fields.category.get(term) ?? 0,
        idfQuality,
      );
      const descriptionScore = fieldTermScore(
        "description",
        doc.fields.description.get(term) ?? 0,
        idfQuality,
      );

      if (nameScore > 0) matchedFields.add("name");
      if (tagScore > 0) matchedFields.add("tags");
      if (categoryScore > 0) matchedFields.add("category");
      if (descriptionScore > 0) matchedFields.add("description");

      // The strongest field wins for this term. A term buried in a long
      // description never counts as much as the same term in the name.
      const termQuality = Math.max(nameScore, tagScore, categoryScore, descriptionScore);
      if (termQuality > 0) {
        matchedTerms.add(term);
        coverageSum += termQuality;
      }

      if (contextTokens.has(term) && doc.allTerms.has(term)) contextHits++;
    }

    const denominator = queryTerms.length;
    const coverage = coverageSum / denominator;
    const contextCoverage = contextHits / denominator;

    // Multiple independent fields reinforce each other; a single weak field
    // does not. The bonus is deliberately small and capped.
    const synergy = matchedFields.size >= 2 ? Math.min(5, (matchedFields.size - 1) * 2) : 0;
    const score = Math.max(
      0,
      Math.min(100, Math.round(100 * Math.sqrt(coverage) + synergy + 5 * contextCoverage)),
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
          : `Matched ${matched.join(", ")} in ${fields.join(", ")}`,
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

  return {
    eligibleCount: eligible.length,
    selected: ranked,
    inProcessRankMs: Number((performance.now() - start).toFixed(2)),
  };
}
