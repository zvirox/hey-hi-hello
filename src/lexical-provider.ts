import { readProjectSignals } from "./project-signals.js";
import { type TaskEnvelope, splitIdentifiers } from "./task-envelope.js";
import type { HybridEvidence, SkillRecord } from "./types.js";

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

// Relative signal quality. Name and tags are stronger evidence than free-text
// description; category is structured but often absent. These weights keep the
// five PRD signals while letting a name+description skill reach a strong band.
const FIELD_QUALITY = {
  name: 1.0,
  tags: 0.92,
  category: 0.85,
  description: 0.78,
} as const;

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

const SUPPORTING_FLOOR = 55;
const RELEVANT_FLOOR = 70;

export interface ScoredCandidate {
  evidence?: HybridEvidence;
  skill: SkillRecord;
  score: number;
  matchedTerms: string[];
  matchedFields: string[];
  reason: string;
  requiredBy?: string;
}

export type LexicalSignal = "facets" | "identifiers" | "typos" | "project";

export interface CandidateProvider<Options> {
  score(task: TaskEnvelope, skills: readonly SkillRecord[], options: Options): ScoredCandidate[];
}

interface LexicalOptions {
  baseline: boolean;
  disabledSignals: ReadonlySet<LexicalSignal>;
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
  return uniqueTokens(tokenizeSequence(text));
}

function uniqueTokens(sequence: AnalyzedToken[]): AnalyzedToken[] {
  const byStem = new Map<string, AnalyzedToken>();
  for (const token of sequence) {
    if (!byStem.has(token.stem)) byStem.set(token.stem, token);
  }
  return Array.from(byStem.values());
}

/** Ordered tokens, with duplicates retained and stop words dropped by default. */
function tokenizeSequence(text: string, keepStopWords = false, enhanced = false): AnalyzedToken[] {
  const normalized = enhanced ? splitIdentifiers(text) : text;
  const rawTokens = normalized
    .toLowerCase()
    .normalize("NFKC")
    .split(enhanced ? /[^\p{L}\p{M}\p{N}+#]+/u : /[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);

  const tokens: AnalyzedToken[] = [];
  for (const raw of rawTokens) {
    const cleaned =
      enhanced && /^(?:c\+\+|c#)$/.test(raw) ? raw : raw.replace(/^[+#]+|[+#]+$/g, "");
    if (cleaned.length === 0 || (!keepStopWords && STOP_WORDS.has(cleaned))) continue;
    const canonical = Object.hasOwn(SYNONYMS, cleaned) ? (SYNONYMS[cleaned] ?? cleaned) : cleaned;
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
  enhanced: boolean,
): boolean {
  const anchors = [...distinctiveTerms].filter((term) => doc.allTerms.has(term));
  if (anchors.length < 2) return false;
  if (anchors.some((term) => doc.fields.name.has(term) || doc.fields.tags.has(term))) return true;

  const descriptionAnchors = new Set(anchors.filter((term) => doc.fields.description.has(term)));
  if (descriptionAnchors.size < 2) return false;
  if (descriptionAnchors.size === 2) {
    // Require actual adjacency and the end of a description fragment.
    // A prefix like "reduce image" in "reduce image sizes" is too ambiguous.
    const queryStems = tokenizeSequence(query, true, enhanced).map(({ stem }) => stem);
    return doc.skill.description.split(/[,.;:!?()]|\b(?:and|or)\b/iu).some((fragment) => {
      const [first, second] = tokenizeSequence(fragment, true, enhanced).slice(-2);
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

function fieldTermScore(field: FieldName, termFrequency: number, idfQuality: number): number {
  if (termFrequency === 0) return 0;
  // Any frontmatter occurrence is strong evidence; repeats add a small amount.
  const tfQuality = Math.min(1, 0.85 + 0.05 * (termFrequency - 1));
  return Math.min(1, FIELD_QUALITY[field] * idfQuality * tfQuality);
}

function buildDocs(skills: readonly SkillRecord[], enhanced: boolean): SkillDoc[] {
  return skills.map((skill) => {
    const sequences: Record<FieldName, string[]> = {
      name: tokenizeSequence(skill.name, false, enhanced).map(({ stem }) => stem),
      tags: tokenizeSequence(skill.tags.join(" "), false, enhanced).map(({ stem }) => stem),
      category: tokenizeSequence(skill.category ?? "", false, enhanced).map(({ stem }) => stem),
      description: tokenizeSequence(skill.description, false, enhanced).map(({ stem }) => stem),
    };
    const fields: Record<FieldName, Map<string, number>> = {
      name: countTokens([...new Set(sequences.name)]),
      tags: countTokens([...new Set(sequences.tags)]),
      category: countTokens([...new Set(sequences.category)]),
      description: countTokens([...new Set(sequences.description)]),
    };
    const allTerms = new Set<string>();
    for (const field of Object.values(fields)) {
      for (const term of field.keys()) allTerms.add(term);
    }
    return { skill, fields, sequences, allTerms };
  });
}

function oneEdit(left: string, right: string): boolean {
  const diff = left.length - right.length;
  if (Math.abs(diff) > 1) return false;
  if (diff < 0) return oneEdit(right, left);
  let i = 0;
  while (i < right.length && left[i] === right[i]) i++;
  if (diff === 1) return left.slice(i + 1) === right.slice(i);
  if (i === right.length) return false;
  if (left.slice(i + 1) === right.slice(i + 1)) return true;
  return (
    left[i] === right[i + 1] && left[i + 1] === right[i] && left.slice(i + 2) === right.slice(i + 2)
  );
}

function typoCorrections(
  queryTerms: AnalyzedToken[],
  docs: readonly SkillDoc[],
): Map<string, string> {
  const corrections = new Map<string, string>();
  const fuzzyWord = /^[a-z]{5,24}$/;
  const unresolved = queryTerms
    .filter(({ stem }) => fuzzyWord.test(stem) && !docs.some((doc) => doc.allTerms.has(stem)))
    .slice(0, 8);
  if (unresolved.length === 0) return corrections;

  const vocabulary = new Set<string>();
  for (const doc of docs) {
    for (const field of [doc.fields.name, doc.fields.tags]) {
      for (const stem of field.keys()) {
        if (fuzzyWord.test(stem)) vocabulary.add(stem);
        // Skip the fuzzy channel on a large vocabulary; never choose a
        // correction while ignoring possible ambiguous alternatives.
        if (vocabulary.size > 2048) return corrections;
      }
    }
  }
  const exact = new Set(queryTerms.map(({ stem }) => stem));
  for (const { stem } of unresolved) {
    let match: string | undefined;
    for (const candidate of vocabulary) {
      if (!oneEdit(stem, candidate)) continue;
      if (match !== undefined) {
        match = undefined;
        break;
      }
      match = candidate;
    }
    if (match !== undefined && !exact.has(match)) corrections.set(stem, match);
  }
  return corrections;
}

function scoreOrder(left: ScoredCandidate, right: ScoredCandidate): number {
  return right.score - left.score || left.skill.id.localeCompare(right.skill.id);
}

function scoreFacet(
  query: string,
  docs: readonly SkillDoc[],
  contextTokens: ReadonlySet<string>,
  enhanced: boolean,
  splitTerms: boolean,
  fuzzy: boolean,
): ScoredCandidate[] {
  const sequence = tokenizeSequence(query, false, splitTerms);
  const querySequence = enhanced ? sequence.slice(0, 192) : sequence;
  const queryTerms = uniqueTokens(querySequence);
  const exactStems = new Set(queryTerms.map(({ stem }) => stem));
  const corrections = fuzzy ? typoCorrections(queryTerms, docs) : new Map<string, string>();
  const matchingStem = (stem: string) => corrections.get(stem) ?? stem;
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

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (doc.allTerms.has(matchingStem(term.stem))) count++;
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
    let manifestHit = false;
    let typoHit = false;
    const corroboratedTypos =
      corrections.size > 0 && [...exactStems].some((term) => doc.allTerms.has(term));

    for (const term of queryTerms) {
      const isTypo = corrections.has(term.stem);
      if (isTypo && !corroboratedTypos) continue;
      const match = matchingStem(term.stem);
      const idfQuality = (idfQualityByStem.get(term.stem) ?? 0) * (isTypo ? 0.7 : 1);

      const nameScore = fieldTermScore("name", doc.fields.name.get(match) ?? 0, idfQuality);
      const tagScore = fieldTermScore("tags", doc.fields.tags.get(match) ?? 0, idfQuality);
      const categoryScore = fieldTermScore(
        "category",
        doc.fields.category.get(match) ?? 0,
        idfQuality,
      );
      const descriptionScore = fieldTermScore(
        "description",
        doc.fields.description.get(match) ?? 0,
        idfQuality,
      );

      if (nameScore > 0) {
        matchedFields.add("name");
        if (!isTypo) nameHits++;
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
        typoHit ||= isTypo;
        manifestHit ||= !isTypo && enhanced && contextTokens.has(term.stem);
      }

      if (!enhanced && contextTokens.has(term.stem) && doc.allTerms.has(term.stem)) contextHits++;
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
    const bonuses = synergy + (manifestHit ? 4 : 5 * contextCoverage) + phraseBonus + nameBonus;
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
            }${typoHit ? "; corroborated typo" : ""}${manifestHit ? "; project manifest" : ""}`,
    };
  });

  const matches = scored
    .filter((item) => item.matchedTerms.length > 0)
    .sort((left, right) => right.score - left.score || left.skill.id.localeCompare(right.skill.id));
  const [leader, runnerUp] = matches;
  if (
    leader !== undefined &&
    leader.score < SUPPORTING_FLOOR &&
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
    const distinctiveTerms = new Set(
      queryTerms
        .filter(
          (term) => !corrections.has(term.stem) && (df.get(term.stem) ?? 0) <= MAX_ANCHOR_DOCUMENTS,
        )
        .map((term) => term.stem),
    );
    const hasAnchor = [...distinctiveTerms].some(
      (term) => leader.doc.fields.name.has(term) || leader.doc.fields.tags.has(term),
    );
    if (hasCorroboratedTerms(leader.doc, distinctiveTerms, query, splitTerms)) {
      if (conversationalScore >= SUPPORTING_FLOOR) {
        leader.score = Math.min(RELEVANT_FLOOR - 1, conversationalScore);
        leader.reason += "; corroborated terms with limited weight for unindexed words";
      } else if (enhanced && hasAnchor && leader.score >= 30) {
        // A distinctive name/tag anchor plus another independent distinctive
        // match can support a clear leader despite competing generic vocabulary.
        leader.score = SUPPORTING_FLOOR;
        leader.reason += "; corroborated distinctive name or tag";
      }
    }
  }
  return scored;
}

export const lexicalProvider: CandidateProvider<LexicalOptions> = {
  score(task, skills, { baseline, disabledSignals }) {
    const splitTerms = !baseline && !disabledSignals.has("identifiers");
    const docs = buildDocs(skills, splitTerms);
    const contextTokens = disabledSignals.has("project")
      ? new Set<string>()
      : readProjectSignals(task.cwd, baseline, (text) =>
          uniqueTokens(tokenizeSequence(text, false, splitTerms)).map(({ stem }) => stem),
        );
    const facets = baseline
      ? [
          task.explicitRequests.size || task.constraints.excludedSkillIds.size
            ? task.facets.join(" ")
            : task.prompt,
        ]
      : disabledSignals.has("facets")
        ? [task.facets.join(" ") || ""]
        : task.facets.length > 0
          ? task.facets
          : [""];
    const best = new Map<string, ScoredCandidate>();
    for (const facet of facets) {
      for (const candidate of scoreFacet(
        facet,
        docs,
        contextTokens,
        !baseline,
        splitTerms,
        !baseline && !disabledSignals.has("typos"),
      )) {
        const previous = best.get(candidate.skill.id);
        if (previous === undefined || candidate.score > previous.score) {
          best.set(candidate.skill.id, candidate);
        }
      }
    }

    if (task.explicitRequests.size) {
      for (const item of best.values()) {
        if (!task.explicitRequests.has(item.skill.id)) continue;
        item.score = 100;
        item.matchedTerms = [item.skill.id];
        item.matchedFields = ["id"];
        item.reason = "Explicit skill request";
      }
    }
    return [...best.values()].sort(scoreOrder);
  },
};
