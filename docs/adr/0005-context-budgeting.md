# ADR 0005 — Context budgeting

- **Status:** Proposed (direction V2-P5; current caps remain in force)
- **Date:** 2026-12-09

## Context

Selection today enforces count caps (max 8 activated) and a token cap
(12,000 default) using `(name + description) characters / 4`
estimates — labelled estimates, not measurements. Skill bodies,
referenced resources, entry instructions, dependency closures, and
already-loaded skills are not fully accounted.

## Decision

Target model (V2-P5): estimate tokens per skill body and referenced
resources, preferring a host tokenizer when available and otherwise
labelled estimates with a safety margin. Selection within budget
prefers coverage and diversity, resolves dependency groups atomically,
defers optional references until requested, and explains every
exclusion. Mandatory instructions are never silently truncated.
Reports distinguish estimated reduction from billed savings and prompt
-caching effects; actual usage is claimed only where a host exposes it.

## Consequences

- Budget overflows always produce an explicit, explainable decision.
- Existing caps stay until the V2-P5 estimator lands with tests.
