# Blood intelligence C0 and C1 Implementation Plan

> For agentic workers, use superpowers:executing-plans or superpowers:subagent-driven-development to execute the checklist in order.

**Goal** — Establish reproducible controls and measure the cost and correctness of a disposable Blood scorer against the same TypeScript algorithm.

**Architecture** — Keep the experimental code and fixtures under tests. TypeScript generates inputs and applies the selector. Blood scores numeric features in an isolated process. Real routing, host configuration and personal learning stay unchanged.

**Tech stack** — Node, TypeScript, Vitest, Blood 0.0.28 and an optional verified temporary MiniLM installation.

**Spec** — [Approved design](../specs/2027-01-02-blood-project-intelligence-design.md). The [phase table](../../PLAN.md#blood-project-intelligence) governs sequencing.

**Execution record** — [Linux measurements and review](../../VERIFICATION.md#blood-intelligence-controls-and-parity). These tasks establish the initial controls and prototype. They leave portability and promotion gates open.

## Global Constraints

- Never use validation or repeated release prompts for tuning. Reserve the repeat release check for a frozen candidate.
- Preserve the 55 minimum and existing access, budget and activation rules. No production or installer dependency on Blood.
- No real project or skill content in the report. Use synthetic inventories and disposable profiles. No downloads, daemon or enrollment.
- Limit frames to 1 MiB input and 64 KiB output. Require absolute numeric error at most 0.000001 and identical decisions.
- Keep the 30% whole-CLI p95 promotion threshold, both catalog sizes, both layouts, three rounds and cross-platform checks.

## Review Focus

1. Related tasks or project variants crossing folds must fail validation.
2. Unknown labels, overlapping judgments and incomplete negative controls must fail validation.
3. Zero tokens, incompatible platforms and exact ties must have deterministic results.
4. Malformed, oversized or mismatched frames and late helpers must yield no accepted answer.
5. A fast isolated score must never be presented as a production CLI speedup.

---

### Task 1: C0 grouped controls

**Files** — Create `tests/eval/intelligence.ts`, `tests/eval/intelligence-development.json` and `tests/intelligence.test.ts`.

- [x] Write tests for 30 groups, four variants including a negative, six or more layouts, disjoint folds, label consistency and duplicate scenarios. Run `node_modules/.bin/vitest run tests/intelligence.test.ts`. Expected initial failure on missing implementation.
- [x] Expand compact family rows into facet judgments, fixture revision and package target. Check the catalog and frozen fixture hashes. Evaluate independent, zero-history development cases against the existing routing modes and reconcile every miss.
- [x] Run the focused tests again. Expect every case accounted for. Keep these results exploratory until reviewed.

### Task 2: C1 parity and process boundary

**Files** — Add `tests/benchmarks/intelligence/reference.ts`, `protocol.ts`, the experimental Blood package and `parity.ts`. Extend `tests/intelligence.test.ts`.

- [x] Test fixed sparse examples, empty cases, ties, conflicting evidence and bounded framing before implementing. Expect missing module failures.
- [x] Implement versioned numeric inputs, sparse overlap, BM25, platform compatibility, fixed logistic scoring and deterministic ordering in TypeScript and Blood. Match ordinals, rounded scores, bands and evidence. Keep IDs, raw text and policy outside Blood.
- [x] Run Blood tests, check, lint and a release build in temporary storage. Run cross-process differential tests, malformed requests, bad responses and timeouts. Expect rejection or parity with no silent fallback.

### Task 3: C0 timing and C1 comparison

**Files** — Add harnesses in `tests/benchmarks/intelligence/`, results under `tests/benchmarks/results/` and reproduction steps in `tests/benchmarks/README.md`. Update `docs/VERIFICATION.md`, `docs/PLAN.md`, `README.md` and `CHANGELOG.md`.

- [x] Check aggregate-only reporting and matching experimental decisions. Include startup, module loading, scan, model setup, encoding, transfer and selection where measured. Keep stage probes separate from paired wall time.
- [x] Compare fresh process runs over all 50 prompts with alternating order, warmed indexes and unmodified fixtures. Record each unmet acceptance condition explicitly.
- [x] Run `npm run check`, development, ablation, inventory, negatives and validation with the verified model. Expect unchanged control gates. Run offline package checks, review the diff and document outstanding platform or evidence gaps. Keep review changes separate from the pre-existing uncommitted work.
