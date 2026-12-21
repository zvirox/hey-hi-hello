# ADR 0005 — Context budgeting

- **Status:** Accepted in the V2-P5 source build
- **Date:** 2026-12-09

## Context

The inventory status report estimates name and description overhead.
Earlier ranking already estimated the full skill file, but stopped at
the first group that did not fit. Hooks used flat top-K selection.

## Decision

Estimate tokens per skill body and referenced
resources, preferring a host tokenizer when available and otherwise
labelled estimates with a safety margin. Selection within budget
prefers coverage and diversity, resolves dependency groups atomically,
defers optional references until requested, and explains every
exclusion. Mandatory instructions are never silently truncated.
Reports distinguish estimated reduction from billed savings and prompt
-caching effects; actual usage is claimed only where a host exposes it.

## Consequences

- Budget overflows always produce an explicit, explainable decision.
- [Implementation and limits](../PROFILES.md) cover the 10% estimate margin,
  optional references, overlap and full-group deferrals.
