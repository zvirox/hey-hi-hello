import type { RankingResult } from "../../src/ranker.js";

type Decisions = Pick<RankingResult, "candidates" | "selected" | "deferred">;

// The candidate window is a reporting limit, not a filter. Count a required
// selection outside that window as a recovery, not a retrieval failure.
export function selectionOutcome(id: string, ranked: Decisions, floor: number, k: number) {
  const candidate = ranked.candidates.slice(0, k).find(({ skill }) => skill.id === id);
  const position = ranked.selected.findIndex(({ skill }) => skill.id === id);
  if (position >= 0 && position < k) return candidate ? "selected" : "recovered";
  if (position >= k) return "selected beyond top K";
  if (!candidate) return "outside candidate top K";
  if (candidate.score < floor) {
    const { lexicalRank, semanticRank } = candidate.evidence ?? {};
    const channel = semanticRank ? (lexicalRank ? "both" : "semantic") : "lexical";
    const gap = floor - candidate.score;
    return `below floor by ${gap <= 5 ? "1–5" : gap <= 15 ? "6–15" : "16+"} (${channel})`;
  }
  const deferred = ranked.deferred.find(({ skill }) => skill.id === id);
  if (!deferred) throw new Error("Missing decision for qualifying required candidate");
  return `deferred (${deferred.reason})`;
}
