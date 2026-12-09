# ADR 0004 — Privacy and diagnostics

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Prompts are sensitive. The hook already stores only SHA-256 prompt
hashes (never prompt text) in session state, prunes after 7 days, and
writes `0600` files — but hashes themselves can still be sensitive,
and diagnostics for fail-silent hooks are currently nonexistent.

## Decision

hey-hi-hello never uses the network on its own; only `update` (and, if
V2-P3 ships, the explicit model installer) talks to npm. Prompt text is
never persisted by default. Diagnostics are opt-in, local-only, and
record error category, duration, and skill IDs — never prompt text.
Session hashes get short retention, restricted permissions, and an
opt-out. The `privacy.*` config switches stay unimplemented-and-refused
until a real, reviewed use exists.

## Consequences

- The src-wide no-network guard test stays green; any new network path
  requires the ADR 0007 allowlist change in the same commit.
- Diagnostics output goes to stderr or opt-in local logs, never hook
  stdout.
