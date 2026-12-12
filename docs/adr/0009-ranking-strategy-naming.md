# ADR 0009 — Ranking strategy naming: `lexical`, with `bm25` alias

- **Status:** Accepted and implemented in V2-P2
- **Date:** 2026-12-09

## Context

`ranking.strategy: bm25 | hybrid` is parsed and displayed only, but
the name misleads: the shipped scorer is a coverage-based keyword
scorer, not BM25/TF-IDF. Docs already carry the "legacy key name"
disclaimer, which is debt, not a fix.

## Decision

The canonical strategy name becomes `lexical` (the current scorer,
and the fallback channel for hybrid). `bm25` remains an accepted,
deprecated alias with a migration test; `hybrid` keeps its reserved
meaning (opt-in until V2-P3 validates it). True BM25, if ever added
per ADR 0001's ablation rule, gets its own honest name in a later ADR.

## Consequences

- Existing `bm25` config files are read as `lexical` without rewriting them.
- Config reporting shows the canonical name.
- `ranking.lexical_mode` defaults to `baseline`. Users can explicitly select `enhanced` during evaluation.
