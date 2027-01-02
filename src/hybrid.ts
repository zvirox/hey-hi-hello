import { type ScoredCandidate, lexicalProvider, tokenize } from "./lexical-provider.js";
import {
  DEFAULT_MIN_SCORE,
  type RankOptions,
  type RankingResult,
  prepareRanking,
  selectRanking,
} from "./ranker.js";
import type { SemanticProvider } from "./semantic.js";
import { type TaskEnvelope, analyzeTask, splitIdentifiers } from "./task-envelope.js";
import type { HybridEvidence, RetrievalReport, SkillRecord } from "./types.js";
import { buildVectorIndex } from "./vector-index.js";

const DEPTH = 30;
const RRF_K = 60;
// Development sweep in docs/VERIFICATION.md. Only corroborated hits get the bonus.
const AGREEMENT_BONUS = 10;
const reciprocal = (rank?: number) => (rank ? 1 / (RRF_K + rank) : 0);

interface Hit {
  id: string;
  similarity: number;
  facets: number[];
}

function semanticHits(index: Awaited<ReturnType<typeof buildVectorIndex>>, queries: number[][]) {
  const byId = new Map<string, Hit>();
  for (const [facet, query] of queries.entries()) {
    for (const { id, similarity } of index.search(query, DEPTH)) {
      if (similarity <= 0) continue;
      const hit = byId.get(id) ?? { id, similarity, facets: [] as number[] };
      hit.similarity = Math.max(hit.similarity, similarity);
      if (similarity >= (DEFAULT_MIN_SCORE - AGREEMENT_BONUS) / 100) hit.facets.push(facet);
      byId.set(id, hit);
    }
  }
  return [...byId.values()]
    .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id))
    .slice(0, DEPTH);
}

// Adjust order only. Scope, model rank and cost cannot turn a miss into an activation.
function adjustment(task: TaskEnvelope, candidate: ScoredCandidate, evidence: HybridEvidence) {
  const { skill } = candidate;
  const technologies = analyzeTask([skill.name, ...skill.tags].join(" "), task.cwd).technologies;
  const compatible = [...technologies].some((tech) => task.technologies.has(tech));
  const mismatch = technologies.size > 0 && task.technologies.size > 0 && !compatible;
  const nameHit = candidate.matchedFields.includes("name");
  const cost = Math.min(1, skill.estimatedTokens / 12000);
  const features =
    evidence.lexicalScore / 100 +
    (evidence.similarity ?? 0) +
    Number(nameHit) +
    Number(compatible) -
    Number(mismatch) +
    Math.min(2, evidence.facets.length) +
    Number(skill.scope === "project") -
    cost;
  return features * 0.001;
}

function fuse(task: TaskEnvelope, lexical: ScoredCandidate[], hits: Hit[]): ScoredCandidate[] {
  const semantic = new Map(hits.map((hit, i) => [hit.id, { ...hit, rank: i + 1 }]));
  const facetTerms = task.facets.map((facet) => new Set(tokenize(splitIdentifiers(facet))));
  const ranked = lexical.map((item, i) => {
    const id = item.skill.id;
    const explicit = task.explicitRequests.has(id);
    const lexicalRank = item.matchedTerms.length && (i < DEPTH || explicit) ? i + 1 : undefined;
    const hit = semantic.get(id);
    if (!hit && !lexicalRank) {
      return {
        ...item,
        score: 0,
        matchedFields: [],
        matchedTerms: [],
        reason: "Outside both retrieval channels",
      };
    }
    const facets = new Set(hit?.facets);
    const words = tokenize(item.matchedTerms.join(" "));
    for (const [facet, terms] of facetTerms.entries()) {
      if (words.some((word) => terms.has(word))) facets.add(facet);
    }
    const evidence: HybridEvidence = {
      lexicalScore: item.score,
      ...(lexicalRank && { lexicalRank }),
      ...(hit && { semanticRank: hit.rank, similarity: hit.similarity }),
      rrf: reciprocal(lexicalRank) + reciprocal(hit?.rank),
      facets: [...facets],
      adjustment: 0,
    };
    evidence.adjustment = adjustment(task, item, evidence);
    // Channel positions affect order only. Without lexical evidence a
    // cosine of 0.55 is still needed for 55 points.
    const semanticScore = hit
      ? Math.min(100, Math.floor(100 * hit.similarity) + (lexicalRank ? AGREEMENT_BONUS : 0))
      : 0;
    // Shared brand similarity cannot undo a single unambiguous workflow
    // decision. A second facet or an explicit request still stands alone.
    const score =
      item.incidentalWorkflow && !explicit && task.facets.length === 1
        ? item.score
        : Math.max(item.score, semanticScore);
    const reason = hit
      ? `${item.reason}; semantic rank ${hit.rank}, cosine ${hit.similarity.toFixed(3)}`
      : item.reason;
    return { ...item, score, reason, evidence };
  });

  function priority(item: ScoredCandidate) {
    if (task.explicitRequests.has(item.skill.id)) return 1;
    if (!item.evidence) return 0;
    return item.evidence.rrf + item.evidence.adjustment;
  }
  const order = (a: ScoredCandidate, b: ScoredCandidate) =>
    priority(b) - priority(a) || b.score - a.score || a.skill.id.localeCompare(b.skill.id);
  // Prefer one representative of identical descriptions when skills overlap.
  const seen = new Set<string>();
  for (const item of ranked.sort(order)) {
    if (!item.evidence || !item.skill.description) continue;
    const description = item.skill.description.trim().toLowerCase();
    if (seen.has(description)) item.evidence.adjustment -= 0.003;
    seen.add(description);
  }
  return ranked.sort(order);
}

export type HybridResult = RankingResult & { retrieval: RetrievalReport };

export function reportRetrieval(result: RankingResult, report: RetrievalReport): HybridResult {
  if (!result.selected.length) {
    report.abstention = result.deferred.length
      ? "selection_limits"
      : result.nearMisses.length
        ? "below_threshold"
        : "no_evidence";
  }
  return { ...result, retrieval: report };
}

export function hybridOptions(options: RankOptions): RankOptions {
  return {
    ...options,
    mode: "enhanced",
    // Budgeted selection always excludes scores below the supporting band.
    // Report that effective threshold so these hits still appear as near misses.
    minScore: Math.max(DEFAULT_MIN_SCORE, options.minScore ?? DEFAULT_MIN_SCORE),
    budgets: {
      ...options.budgets,
      primaryLimit: Math.min(3, options.budgets?.primaryLimit ?? 3),
      maxActivated: Math.min(8, options.budgets?.maxActivated ?? 8),
    },
  };
}

export async function rankHybrid(
  query: string,
  skills: SkillRecord[],
  options: RankOptions,
  source: SemanticProvider | (() => SemanticProvider) | undefined,
  cache: { homeDir: string; rebuild?: boolean; signal?: AbortSignal },
): Promise<HybridResult> {
  const prepared = prepareRanking(query, skills, hybridOptions(options));
  const { task, eligible, minScore, masking } = prepared;
  const provider =
    task.facets.length && eligible.length
      ? typeof source === "function"
        ? source()
        : source
      : undefined;
  const lexical = lexicalProvider.score(task, eligible, {
    baseline: false,
    disabledSignals: new Set(),
  });
  if (!provider)
    return reportRetrieval(selectRanking(prepared, lexical), {
      requested: "hybrid",
      used: "lexical",
      ...masking,
      threshold: minScore,
    });
  const index = await buildVectorIndex(eligible, provider, cache);
  cache.signal?.throwIfAborted();
  const queries = await provider.embed(task.facets);
  if (queries.length !== task.facets.length) throw new Error("Missing query vectors");
  const scored = fuse(task, lexical, semanticHits(index, queries));
  return reportRetrieval(selectRanking(prepared, scored), {
    requested: "hybrid",
    used: "hybrid",
    ...masking,
    threshold: minScore,
    model: provider.model,
    revision: provider.revision,
    embedded: index.embedded,
    reused: index.reused,
  });
}
