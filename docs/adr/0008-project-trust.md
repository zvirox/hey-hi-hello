# ADR 0008 — Project trust model

- **Status:** Accepted in the V2-P5 source build
- **Date:** 2026-12-09

## Context

Project profiles let a repository influence which skills
are included, pinned, or budgeted. A cloned repository is
attacker-controlled: a repo-supplied profile must never widen trust,
add roots, or authorize network/destructive actions. Saying "trusted
project preferences" without defining trust would be a hole.

## Decision

A project becomes trusted only through an explicit local user action
(e.g. `profile trust`), recorded **outside** the repository and bound
to the canonical project path plus the profile file's content hash —
editing the file after trusting it revokes trust. Untrusted profiles
may only narrow what global config allows, never widen it. Precedence:
explicit safe CLI options > trusted project preferences > user config
> defaults. Global security restrictions cannot be weakened by any
project file.

## Consequences

- Trust state is local machine state, never committed or synced by the repo.
- [Profile preview and explain](../PROFILES.md) report requested and effective
  settings. Unapproved project preferences are ignored.
- Schema validation rejects permission-widening keys in project files.
