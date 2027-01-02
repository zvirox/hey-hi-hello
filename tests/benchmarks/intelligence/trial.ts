import assert from "node:assert/strict";
// Linked only into the disposable benchmark build. One neutral project, no history.
import { randomInt } from "node:crypto";
import type { ScoredCandidate } from "../../../src/lexical-provider.js";
import { tokenizeSequence } from "../../../src/lexical-tokenizer.js";
import { runHelper } from "./protocol.js";
import { type Request, reference } from "./reference.js";

export function trial(query: string, scored: ScoredCandidate[]) {
  const stamp = process.env.C1_PROFILE ? () => performance.now() : () => 0;
  const start = stamp();
  const terms = [...new Set(tokenizeSequence(query).map((t) => t.stem))];
  const df = terms.map(() => 0);
  let total = 0;
  const documents = scored.map((candidate, index) => {
    const { name, description, tags } = candidate.skill;
    const words = tokenizeSequence([name, description, ...tags].join(" ")).map((t) => t.stem);
    total += words.length;
    const hits = terms.flatMap((word, term) => {
      const tf = words.reduce((n, w) => n + Number(w === word), 0);
      if (!tf) return [];
      df[term] = (df[term] ?? 0) + 1;
      return [{ term, tf, df: 0 }];
    });
    return { candidate, index, hits, length: words.length };
  });
  const pool = documents
    .filter((d) => d.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length || a.index - b.index)
    .slice(0, 30);
  const input: Request = {
    schema: 1,
    model: 1,
    nonce: randomInt(2 ** 32),
    documents: documents.length,
    average: Math.max(1, Math.round(total / documents.length)),
    rows: pool.map(({ hits, length }, id) => ({
      id,
      length,
      terms: terms.length,
      project: 1,
      hits: hits.map((h) => ({ ...h, df: df[h.term] ?? 0 })),
    })),
  };
  const ready = stamp();
  const result = process.env.C1_BINARY ? runHelper(process.env.C1_BINARY, input) : reference(input);
  const done = stamp();
  const rows = result.map(({ id, score, reason }) => {
    const entry = pool[id];
    assert(entry);
    return {
      skill: entry.candidate.skill,
      score,
      reason: `sparse-${reason}`,
      matchedFields: ["metadata"],
      matchedTerms: entry.hits.map((hit) => terms[hit.term] ?? ""),
    };
  });
  const beforeSelect = stamp();
  return {
    rows,
    report: () =>
      console.error(
        JSON.stringify({
          features: ready - start,
          scoreAndTransfer: done - ready,
          selection: performance.now() - beforeSelect,
          peakKiB: process.resourceUsage().maxRSS,
        }),
      ),
  };
}
