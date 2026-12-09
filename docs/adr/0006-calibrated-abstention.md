# ADR 0006 — Calibrated abstention vs the fixed score floor

- **Status:** Proposed (study required in V2-P2/P3 before any change)
- **Date:** 2026-12-09

## Context

Selection uses a fixed floor (`minimum_score: 55` over 0–100 bands).
Validation misses are almost all empty results: the floor, vocabulary
coverage, and thin descriptions all feed abstention, and today they
are indistinguishable. RRF (ADR 0001) produces rank scores, not
calibrated 0–100 confidence, so it cannot simply replace the floor.

## Decision

No change until measured. V2-P2 investigates abstention (candidate
recall reported separately from abstention; floor vs vocabulary vs
description thinness), and V2-P3 calibrates thresholds on positive
and negative examples with a documented mapping from retrieval
scores to selection decisions. `nearMisses` reporting stays.
Any floor replacement is a behaviour change requiring migration
notes and regression evidence on all evaluation sets.

## Consequences

- The 55 floor and its config key keep working unchanged through V2-P2.
- "Force a match" is never the fix for empty results; abstention with
  reasons is a valid, reportable outcome.
