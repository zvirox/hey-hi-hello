# ADR 0001 — Hybrid retrieval with a lexical baseline

- **Status:** Accepted for experimental manual ranking on 2026-12-12
- **Date:** 2026-12-09

## Context

The shipped scorer is a coverage-based keyword scorer (weighted field
coverage, phrase/name signals, 0–100 bands, floor 55), not BM25. Curated
benchmarks score high (Recall@5 99%), but messy real phrasing often
returns nothing (validation set 50%, all misses empty). The weak point
is generalization and abstention, not curated ranking.

## Decision

Keep the lexical scorer as baseline and permanent fallback behind a
provider interface (V2-P2). Add an optional semantic channel only in
V2-P3, fused with weighted reciprocal rank fusion (starting hypothesis
k=60, tuned on development data only) plus a bounded-feature reranker.
True BM25 is added only if an ablation beats the current scorer.
Hybrid enables by default only if the V2-P3 quality/latency gates pass;
otherwise it stays opt-in/experimental with results published.

## V2-P3 implementation

Reciprocal ranks use equal weights and k=60. A bounded adjustment considers
name matches, lexical score, cosine similarity, technologies, scope, facet
coverage, estimated cost and duplicate descriptions. Explicit requests take
priority after eligibility checks. The worker falls back to enhanced lexical
ranking. The [measured results](../VERIFICATION.md#v2-p3-hybrid-evaluation-on-linux)
keep hybrid opt-in.

## Consequences

- The hook stays lexical until hybrid latency is measured to fit hook
  deadlines without a daemon.
- Floor semantics change only via ADR 0006's calibration work.
- Every retrieval change needs candidate-recall vs abstention measured
  separately (validation empties are a coverage problem first).
