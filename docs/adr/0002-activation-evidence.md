# ADR 0002 — Activation evidence states

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

"Selected" does not mean "loaded": a hint block, a vault path, or a CLI
exit code is not evidence the host agent loaded a skill or followed it.
Host capabilities vary. Grok Build (formerly Cursor) supports [manual
invocation](../VERIFICATION.md#grok-build-manual-entry). The adapter
cannot verify subsequent file reads.

## Decision

Every adapter reports explicit states — `discovered`, `selected`,
`invocation_requested`, `loaded_verified`, `not_verifiable`, `failed`,
`skipped` — and only host-produced evidence (e.g. a native tool-read
event) may justify `loaded_verified`. File existence, prompt hints, and
exit statuses never do. Where a host offers no evidence API, the
fallback is a labelled prompt hint or direct read with stated
limitations, and status says `not_verifiable`.

## Consequences

- The [V2-P4 OpenCode observer](../ACTIVATION.md) can report
  `loaded_verified` from paired native tool events. All prompt hooks
  retain their hint fallback. No adapter forces direct invocation.
- A host tool-read event proves loading, not instruction compliance —
  reports must keep those separate.
- Capability records (V2-P4) are validated against official docs and
  installed host versions; no API is invented.
