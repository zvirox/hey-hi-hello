import { splitIdentifiers } from "./task-envelope.js";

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

export function uniqueTokens(sequence: AnalyzedToken[]): AnalyzedToken[] {
  const byStem = new Map<string, AnalyzedToken>();
  for (const token of sequence) {
    if (!byStem.has(token.stem)) byStem.set(token.stem, token);
  }
  return Array.from(byStem.values());
}

/** Ordered tokens, with duplicates retained and stop words dropped by default. */
export function tokenizeSequence(
  text: string,
  keepStopWords = false,
  enhanced = false,
): AnalyzedToken[] {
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
