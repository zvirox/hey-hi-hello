# OpenCode skills on demand implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Keep six local essentials discoverable in Mothership Vibe and load permitted specialists by name or project context within a predictable budget.

**Architecture** — The OpenCode plugin owns location-specific visibility, admission and evidence. The offline TypeScript router resolves intent, workspace, permissions and complete dependency groups. The entry and hook share one decision per message.

**Tech stack** — Node.js 20.12+, TypeScript, Commander, Zod, Vitest and the existing generated OpenCode server plugin. No new runtime dependencies.

**Spec** — [Approved design, 2026-12-23](../specs/2026-12-23-opencode-on-demand-skills-design.md). Read it with the [roadmap](../../PLAN.md#opencode-skills-on-demand) and [baseline](../../VERIFICATION.md#opencode-catalog-baseline).

## Global constraints

- Start disabled. Pilot only in the approved canonical Mothership Vibe location. Exercise synthetic locations in tests. The design approval does not install or enable anything.
- Preserve permission checks, manual-only flags, user selections, prompts and offsets. Project settings can narrow eligibility only. No source skill edits, vault moves, new downloads, prompt persistence or usage tracking.
- Keep these six local IDs visible where already permitted — `hey-hi-hello`, `brainstorming`, `systematic-debugging`, `code-review-sensei`, `frontend-design`, `better-accessibility`. Leave host, remote and plugin entries alone.
- Keep the lower applicable user, approved profile and host limits. Estimate with the existing 10% margin. Treat the 5,000-token catalog target separately from the 12,000-token session allowance.
- Use disposable homes and local fixtures. The CLI tests build `dist` first. Run `npm run check` before each commit and stage only that task's files. Live changes need separate maintainer approval.

## Review focus

1. Two locations share a server. Only the opted-in location changes, even after reload.
2. A manual-only or denied skill shares an ID with a vaulted file. No alternate read may evade restrictions.
3. A Markdown router mention includes a path. Ignore wrapper tokens for matching and retain the original message and offsets.
4. A monorepo contains web and mobile packages. Ask for the target if the request and files cannot disambiguate.
5. Two retries race or compaction interrupts a batch. Charge once, invalidate stale evidence and suspend additions if state is unknown.

---

## File map

| Responsibility | Planned files |
| --- | --- |
| Live contract and repeatable smoke | New `tests/hosts/opencode-on-demand.ts`, existing `tests/opencode-hook.test.ts` |
| Location policy, catalog projection and controls | New `src/adapters/opencode-catalog.ts`, existing `src/config.ts`, `src/opencode-hook.ts`, `src/private-state.ts` helpers, `src/cli.ts`, `src/status.ts` |
| Name resolution and eligibility | New `src/skill-request.ts`, existing `src/task-envelope.ts`, `src/ranker.ts`, `src/scanner.ts`, `src/hook.ts`, `src/cli.ts` |
| Workspace choice, related batches and accounting | Existing `src/project-signals.ts`, `src/profile.ts`, `src/context-budget.ts`, `src/dependencies.ts` and new `src/related-skills.ts`, `src/adapters/opencode-session.ts` |
| Attachment, result evidence and rollback | Existing `src/init.ts`, `src/opencode-hook.ts`, `src/adapters/opencode-observer.ts`, `src/activation.ts`, `src/types.ts` |

## Task 1 — Prove native visibility and attachment

**Files** — Create `tests/hosts/opencode-on-demand.ts`. Extend `tests/opencode-hook.test.ts` and `docs/ACTIVATION.md`.

**Interface** — The opt-in smoke takes an absolute OpenCode executable path. It returns exit 0 only when the synthetic provider saw the expected requests. Record separate booleans for `transform`, `attach`, `isolated` and `reversible`, with client and server versions. No real prompts or credentials.

- [ ] Create two locations in one disposable server. Give both a visible router, a unique body marker in `quasar-photometry`, a manual-only entry and a denied entry. Reuse the loopback pattern from `tests/hosts/antigravity.ts`. Baseline must show the specialist description and zero body markers.
- [ ] Run `node --import tsx tests/hosts/opencode-on-demand.ts "$(command -v opencode)"` with the unmodified plugin. Expect the enabled-location assertion to fail because the description is still advertised.
- [ ] Add a fixture-only plugin using the installed SDK's skill transform and prompt admission schema. Record the actual selected-skill payload, location and reload sequence in the activation guide. Capture only synthetic requests. Keep the harness outside default CI.
- [ ] Rerun the smoke. Assert `expect([visibleA, visibleB, afterUndoA]).toEqual([false, true, true])` in the corresponding Vitest contract test. Require one marker on a named attachment, none on denial, no flag changes for originally manual-only entries, unchanged hashes and the same results after restart.
- [ ] If the contract fails, record the unsupported capability and stop dependent enablement. Keep the old hint path available. On success, run `npm test -- tests/opencode-hook.test.ts` and commit as `test(opencode): capture location and native attachment behavior`.

## Task 2 — Preview and reversibly limit the catalog

**Files** — Create `src/adapters/opencode-catalog.ts` and `tests/opencode-catalog.test.ts`. Update `src/config.ts`, `src/opencode-hook.ts`, `src/cli.ts`, `src/status.ts`, `tests/cli.test.ts`, `docs/CLI.md` and `docs/CONFIGURATION.md`.

**Interfaces** — Consume task 1's capability observations. Define `CatalogRow` as `{id:string, path:string, source:"local"|"host"|"remote"|"unknown", autoinvoke?:boolean, described:boolean}`. Produce `projectCatalog(rows: readonly CatalogRow[], essentials: readonly string[]): CatalogPlan`. The plan contains `hide: string[]`, `issues: string[]`, registered and eligible counts, projected visible counts by source and an estimate. Never cache body text.

- [ ] Add a synthetic 456-row fixture with 435 eligible entries including four host entries and the six essentials. Assert `expect(plan.hide).toHaveLength(425)` and `expect(plan.projectedVisible).toBe(10)`. Test missing essentials, conflicting IDs, disabled permissions, remote paths, a symlinked policy directory and a second location. Invalid plans modify zero entries.
- [ ] Run `npm test -- tests/opencode-catalog.test.ts tests/cli.test.ts`. Expect missing catalog behavior and unknown commands.
- [ ] Add planned commands `catalog preview|enable|status|disable --agent opencode --cwd <dir> [--json]`. Take no stdin. Require `--yes` to persist enable or disable. Validate the approved list using the existing Zod loader. Use existing private state helpers with a canonical location key outside the project. Never source enablement from project files. Display affected agents including Build and Plan. Preview and status never mutate state.
- [ ] Report `{ok, location, agents, enabled, observed, plan}` where `observed` is null until a host snapshot exists. Show estimates as estimates. Exit 2 on invalid arguments or unsafe settings, 3 on operational failure. An offline inventory cannot establish host visibility.
- [ ] In the generated plugin, bind the original metadata snapshot to the current location and registration generation. Preflight every edit, then change only eligible local entries outside the list to `autoinvoke=false`. Rebuild on catalog reload. Never turn false to true. On failure unregister the transform and reload the original catalog. Keep the plugin self-contained. Refresh metadata on catalog changes and avoid fetching the full catalog per prompt. Distinguish original manual-only entries from entries hidden by the pilot.
- [ ] Rerun the focused command and task 1 smoke using the generated plugin. Require passing tests plus identical registration IDs and original flags after disable. Commit as `feat(opencode): preview and control local skill visibility`.

## Task 3 — Resolve explicit names before scoring

**Files** — Create `src/skill-request.ts` and `tests/skill-request.test.ts`. Connect the task envelope, scanner, ranker, CLI, hook and existing CLI and hook tests.

**Interfaces** — Produce `parseSkillRequest(text:string): SkillRequest` with `kind` of `named`, `related`, `more` or `ordinary`, ordered names, exclusions and analysis text. Produce `resolveNamed(request:SkillRequest, scan:ScanResult, profile:ProjectProfile): NamedDecision[]`. Each decision contains the requested name, optional exact skill record, outcome and reason. Host authorization stays with task 5.

- [ ] Write parity tests for plain text, `@hey-hi-hello` and the full Markdown wrapper. For all three assert `expect(selectedIds).toEqual(["ui-ux-pro-max"])` with no dependencies. Cover `ux ui pro max`, `ui ux pro max` and `UI/UX Pro Max`, repeated names, quoted examples, code, negation, ambiguous aliases, stale hashes and conflicting copies.
- [ ] Run `npm test -- tests/skill-request.test.ts tests/cli.test.ts tests/hook.test.ts`. Expect the wrapper and exact-selection assertions to fail before integration.
- [ ] Parse only a copy of the request. Resolve exact case-sensitive host IDs before unique normalized names and reviewed aliases. Preserve order. No implicit word permutations. Exclude negative requests first. Require matching canonical path and content for the chosen host definition. Ask for clarification on different copies. Use the existing uncached exact vault lookup only for genuinely vault-only IDs.
- [ ] Apply global trust, project exclusions and atomic dependency closure before scoring. Blocked named requests have no substitute. Support the same decision for rank, explain and hook. Use an additive, versioned plugin response with the existing text fallback. Preserve unrelated hosts' defaults and leave normal lexical ranking unchanged for ordinary requests.
- [ ] Rerun the focused tests. Require `expect(vaultReadCalls).toBe(0)` when a denied native ID has a vaulted copy. Confirm user text, offsets and existing attachments are unchanged. Commit as `feat(router): resolve named skills before general ranking`.

## Task 4 — Match a workspace and bound each batch

**Files** — Create `src/related-skills.ts`, `src/adapters/opencode-session.ts`, `tests/related-skills.test.ts` and `tests/opencode-session.test.ts`. Extend the project signals and context budget modules. Reuse profile and dependency checks.

**Interfaces** — Consume `SkillRequest`. Produce `resolveWorkspace(cwd:string, targets:readonly string[]): WorkspaceChoice` with a canonical path or a clarification reason, and recognized technologies. Produce `selectRelated(request:SkillRequest, workspace:WorkspaceChoice, scan:ScanResult, options:RankOptions): RankingResult`. The plugin's in-memory `reserve(sessionID:string, messageID:string, identity:string, tokens:number)` returns `reserved`, `duplicate`, `over_budget` or `unknown`. Identity includes location, canonical path and content hash.

- [ ] Build fixtures with a root package lacking UI dependencies, a pnpm workspace containing React, Vite and Tailwind under `apps/web`, a mobile sibling and an unknown workspace. Assert `expect(webIds).not.toContain("react-native")`. With both targets and no clarifying path require zero attachments and a scope question. Test the original misspelled UI request and “load the rest”.
- [ ] Run `npm test -- tests/related-skills.test.ts tests/opencode-session.test.ts tests/ranker.test.ts`. Expect missing workspace selection and reservation behavior.
- [ ] Resolve explicit path, attachment, current package and unique workspace in that order. Stop at 12 files, 64 KiB per file or 256 KiB total. Count bytes before reading. Reject links and paths outside the canonical project. Use recognized dependency names only. Test oversized manifests, ambiguous workspaces, ignored instructions and exact read bounds.
- [ ] Search all eligible candidates with a reviewed UI category map and platform evidence. Prefer complementary coverage. Expose pick and deferral reasons. Never split a dependency group. Keep at most three skills and 8,000 estimated tokens per related batch. Ordinary prompts retain at most one hint. Keep optional unattended loading off, with a separate limit of one primary plus dependencies within 4,000 tokens if explicitly enabled later.
- [ ] Apply the lowest effective limits, including the 12,000-token cumulative cap for all router additions. Include the 10% margin and overhead once. Count native user selections against the request only. Reserve per message and identity before attaching. Release only on proven failure. Test `expect(reserve("s","m","a",8000)).toBe("duplicate")` on retry and reject a new 4,001-token addition after 8,000. Admit exactly 4,000 when other limits allow.
- [ ] Keep only bounded session metadata and deferred IDs. For “load the rest”, offer the next eligible batch or ask for clarification when no unambiguous set remains. A generic “continue” never triggers another batch. Recheck identity, scope, trust and remaining budget for follow-ups. Invalidate stale batches on edits, project changes or compaction. Suspend new automatic loads on lost state. Reset on a confirmed context reset or fresh session. Rerun the focused tests with concurrent messages and separate sessions. Commit as `feat(router): budget related skills by workspace and session`.

## Task 5 — Deliver once, prove behavior and roll back

**Files** — Update `src/init.ts`, `src/opencode-hook.ts`, `src/adapters/opencode-observer.ts`, `src/activation.ts`, `src/types.ts`, `tests/opencode-hook.test.ts`, `tests/cli.test.ts`, the task 1 smoke and `docs/VERIFICATION.md`.

**Interfaces** — Consume the catalog, request, batch and reservation results. Map each allowed exact ID to the native attachment type proven in task 1. Keep the existing `ActivationEvent` states. Carry reasons separately for blocked and deferred decisions.

- [ ] Write tests for old and refreshed entries, an already selected skill, missing API, concurrent retries, an expired catalog generation, conflicting user attachments, truncated results and permission refusal. Assert `expect(rankCalls).toBe(1)`, `expect(attachedIds).toEqual(["ui-ux-pro-max"])` for a bare named request, and zero verified events from admission alone.
- [ ] Run `npm test -- tests/opencode-hook.test.ts tests/cli.test.ts`. Expect the current hint-only plugin to fail native attachment assertions.
- [ ] Bind one admission decision to the real host session and message. Render an OpenCode-specific entry that consumes that result. Preserve user attachments and offsets. If coordination is unavailable, leave router turns to the manual entry and label the fallback. Never accept receipt evidence from prompt text. Let host policy decide approval. Never use alternate reads after denial.
- [ ] Rerun the focused tests and task 1 smoke. Confirm the provider receives one complete permitted body and no second copy on a verified repeat. Use only matching host evidence to report loading. Exercise absent, changed, ambiguous and manual-only IDs. Verify the fallback offers a native mention or short hint and never claims success.
- [ ] Run `npm run check`, `npm run eval:development` and `npm run eval:validation`. Compare against the same fixtures at the pre-implementation commit. Require zero new prohibited selections and zero false load confirmations. Publish regressions and keep the feature disabled if a gate fails.
- [ ] With separate approval for a live pilot, measure fresh baseline, enabled, restarted and disabled sessions. Hold model, agent, workspace, build and first prompt constant. Require **under 5,000 Skills tokens** before specialist loading. Record first-load cost, repeat growth and latency separately. Verify the second location, original flags, source hashes and vault manifest. If authorization or evidence is missing, leave the live gate open.
- [ ] Disable and unregister the handlers, reload skills and open a fresh session. Restore the prior plugin backup if needed. Verify ordinary native loading and original flags. Record evidence before checking off the [roadmap](../../PLAN.md#opencode-skills-on-demand). Commit as `feat(opencode): coordinate native skill delivery and evidence`.
