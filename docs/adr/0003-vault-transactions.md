# ADR 0003 — Vault transaction model

- **Status:** Accepted for V2-P6
- **Date:** 2026-12-09
- **Implementation update:** 2026-12-21

## Context

Replacing a manifest atomically protects the document itself. A process
can still stop between transferring a skill and saving its entry. Two
writers can also plan from the same old snapshot.

## Decision

Serialize applied operations with a per-vault lock. Before each transfer,
publish a versioned journal with a unique ID, the intended manifest
entry, the direction and a digest of the other entries. Use staged,
verified copies across filesystems. Save the manifest before retiring
the journal. A failed item stops the batch.

Recovery compares the surviving copy and manifest with the journal.
Conflicts require review. Preserve competing files and refuse automatic
deletion. Keep previews read-only and all moves outside prompt routing.
See [commands and operating limits](../VAULT.md).

## Consequences

Manifest v1 stays compatible. The existing v0 migration keeps an exact
backup. Older writers cannot participate in locking. Additional checks
increase transfer time. The [Linux fixture](../VERIFICATION.md#v2-p6-vault-transactions)
covers interrupted writes and 445 round trips. Live host catalog checks,
opt-in counting and archival remain separate roadmap items.
