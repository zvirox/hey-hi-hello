# ADR 0003 — Vault transaction model

- **Status:** Proposed (target model V2-P6; current manifest + migration chain accepted as interim)
- **Date:** 2026-12-09

## Context

The vault moves user skill files. Current safety: dry-run default,
content-hash verification, atomic manifest writes, manifest migration
chain (v0→v1 today), copy-verify-delete across devices. Gaps: no
transaction journal, no mutation locking, no crash-recovery story
beyond per-file atomicity, and restore conflicts are refusals without a
guided resolution path.

## Decision

Target model (V2-P6): a versioned transaction journal with operation
IDs, mutation locking, staged cross-device copies (verify before
removing source), and `vault verify` / `vault recover` / `vault plan`
commands. Restores never overwrite conflicting files; conflicts are
reported with explicit safe resolutions. Automatic archival stays
opt-in with preview + undo; nothing moves during prompt routing.

## Consequences

- Any manifest format change ships with a migration step and a
  previous-version fixture (standing CONTRIBUTING rule).
- Exit gate is byte-identical restoration on a 442+-skill fixture plus
  crash/conflict/concurrency tests — zero lost files.
