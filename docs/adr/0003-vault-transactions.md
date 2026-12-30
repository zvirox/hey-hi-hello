# ADR 0003 — Vault transaction model

- **Status:** Accepted for V2-P6
- **Date:** 2026-12-09
- **Implementation update:** 2026-12-26

## Context

Replacing a manifest atomically protects the document itself. A process
can still stop between transferring a skill and saving its entry. Two
writers can also plan from the same old snapshot.

## Decision

Serialize applied operations with a per-vault lock. Commit the first item
alone so a failed manifest write stops the operation early. Then save
one checkpoint per group of up to 32 items to reduce repeated writes.
Before transferring a group, publish a v2 journal with each unique ID,
the intended entries, the direction and a digest of all unrelated entries.
Read v1 journals as groups of one. Use staged,
verified copies across filesystems. Save the manifest before retiring
the journal. A failed item stops the batch.

Recovery verifies every surviving copy against the journal and checks
the manifest. It can commit a contiguous run of completed transfers from
the start of the group while retaining all untouched sources.
Conflicts require review. Preserve competing files and refuse automatic
deletion. Keep previews read-only and all moves outside prompt routing.
See [commands and operating limits](../VAULT.md).

## Consequences

Manifest v1 stays compatible. The existing v0 migration keeps an exact
backup. Older writers cannot participate in locking. Additional checks
increase transfer time. The [Linux fixture](../VERIFICATION.md#v2-p6-vault-transactions)
covers interrupted writes and 445 round trips. The [idle policy](../VAULT.md#idle-archival) reuses these operations.
A batch UUID in the journal and manifest limits undo to that archive.
[Four host checks](../VERIFICATION.md#vault-visibility-and-opencode-admission)
passed on Linux. Grok Build remains open.
