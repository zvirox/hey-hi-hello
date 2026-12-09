# ADR 0007 — Optional embedding packaging & network allowlist

- **Status:** Proposed (requires maintainer approval before V2-P3)
- **Date:** 2026-12-09

## Context

Semantic retrieval (ADR 0001) needs a runtime + model. Bundling either
into the main package would break the zero-native-dependency,
four-runtime-dependency posture and add per-OS native binaries. Model
installation is also a second network path, which the current precise
network statement ("only `update` talks to npm") and the CI src-wide
network-API guard do not cover. A per-prompt hook cannot load a model
without a daemon, which V2 rules out.

## Decision

If V2-P3 proceeds: the embedding runtime and model ship as a separate,
optional install (`model install`, explicit, with size/license
disclosure and integrity verification), never as a main-package
dependency and never fetched during routing. Offline mode never
fetches. The same change updates the network statement in README,
`SECURITY.md`, and docs, and narrows the CI guard to an allowlist
naming only the update module and the model installer. Hybrid starts
in manual `rank`; the hook stays lexical unless measured model
latency fits hook deadlines.

## Consequences

- Default installs keep today's four runtime dependencies.
- The packaging review must record native-binary footprint and disk
  size per supported OS before distribution.
- Without maintainer approval, V2-P3 does not start.
