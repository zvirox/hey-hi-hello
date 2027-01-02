# Hey-Hi-Hello — Project Planning & Phased Roadmap

**Repository:** `https://github.com/zvirox/hey-hi-hello`  
**Package:** `hey-hi-hello` (TypeScript / Node.js >=20.12.0)<br>
**Aligned With:** `docs/PRD.md`, `docs/DISTRIBUTION.md`, `docs/ARCHITECTURE.md`  
**Status:** V2-P0 shipped in v1.0.1 (2026-12-09). V2-P1 hardening is included in v1.0.9 (2026-12-10). V2-P2 passed the v1.1.0 prerelease gate on 2026-12-12 (npm `next`). v1.2.0 (2026-12-19) promoted V2-P2 to `latest` and shipped experimental opt-in V2-P3 hybrid ranking. v1.3.0 (2026-12-25) ships V2-P4 activation reporting, [V2-P5](PROFILES.md) project profiles and context budgeting, [V2-P6](VAULT.md) journaled vault transfers/recovery, and audit fixes. v1.3.1 (2026-12-26) resolves the [14 audit findings](#post-v130-audit-follow-up). Lexical `baseline` remains the default; hybrid missed its blind recall and Hit@3 targets. See [host verification](VERIFICATION.md#v2-p4-host-verification).

**Source checkout · 2026-12-30.** V2-P6 has opt-in selection counts and
reversible idle archival. Four Linux clients passed the visibility check.
Grok Build was checked separately on December 31. [OpenCode skills on demand](#opencode-skills-on-demand)
passed the 2.6.7 permission and rollback checks. The temporary pilot is off.
Matched desktop measurements remain open. These changes are unreleased.

**V2-P7 validation passed on 2026-12-31.** All 22 [hosted checks](VERIFICATION.md#v2-p7-hosted-validation)
passed across Linux, Windows and macOS. Physical Mac and Windows installs
remain deferred. Registry provenance belongs to the next authorized
[release](RELEASE.md#publish-only-after-approval).

**V2-P8 started on 2026-12-31.** The [release review](VERIFICATION.md#v2-p8-release-review)
records the feature freeze, ranking shortfalls, recovery drill and client
checks. After [broader inventory testing](VERIFICATION.md#v2-p8-broader-inventories),
hybrid release precision reached 87.0%. Hit@3 and selected recall reached
74.1%. Version 2.0.0 remains on hold. The approved
[adaptive routing plan](#adaptive-routing-plan) starts with diagnosing
selection losses and calibrating relevance in the opt-in modes.

---

## 1. Non-Negotiable Engineering Invariants

Every phase must preserve these reconciled rules from the core specifications:

1. **Zero Native Dependencies (v1):** Pure TypeScript bundled via `tsup` (`dist/cli.js`). No `better-sqlite3` or C++ addons that break `npx` on Windows.
2. **Tri-State Trust:** Skills are `trusted` | `unknown` | `disabled`. Newly discovered skills default to `unknown`. Default ranking filters out **only** `disabled` and malformed skills.
3. **Total Five-Scope Precedence:** Duplicate skill IDs resolve deterministically in order: `Project > Agent-specific > Global > Shared > Vault`.
4. **Read-Only by Default / Reversible Vault:** Discovery and ranking never mutate skill files or execute skill scripts. They may update local metadata, vector caches and opt-in selection counts. Explicit move, restore, archive and undo operations write atomic, versioned entries (`{ version: 1, entries: [...] }`) with **absolute paths** and `contentHash` to `~/.hey-hi-hello/vault/manifest.json`.
5. **Fail-Closed Non-TTY / CI Guard:** Operational commands (`rank`, `scan`, `explain`, `inventory`, `doctor`, `vault`) are 100% non-interactive. `init` detects `!process.stdin.isTTY || process.env.CI` and exits non-zero without touching the filesystem unless `--yes` (all detected agents) or `--agents <list>` (explicit targets) is passed.
6. **Split Latency Budgets:** Track **in-process ranking** (`< 50 ms`) separately from **CLI wall-clock cold start** (`< 150 ms`).
7. **Honest Activation Reporting:** Never report `loaded_verified` without explicit evidence from the host agent.

---

## 2. Phase 0 — Lean Prototype & Validation (Weekend MVP)

**Objective:** Prove that local lexical ranking over ~157 real `SKILL.md` files selects the right skills fast enough to improve coding-agent output before building hooks or wizards.

### Tasks
- [x] **Repo Scaffold:** single-package TypeScript project (`package.json`, `tsconfig.json`, `biome.json`, `vitest.config.ts`, `tsup.config.ts`) with `bin: { "hey-hi-hello": "./dist/cli.js" }`.
- [x] **Root Entry-Point Skill:** root `SKILL.md` (`hey-hi-hello`) instructing agents to call `hey-hi-hello rank "<prompt>" --json`, version-stamped (`<!-- hey-hi-hello v… -->`); the template defaults to `npx -y hey-hi-hello` so a verbatim copy works, and `init`/`init --refresh` replace it with the runnable local command (the `hey-hi-hello` binary on PATH, or `node <absolute path to dist/cli.js>`).
- [x] **Read-Only Scanner (`src/scanner.ts`):** canonicalizes every root, accepts symlinks into any configured root, rejects out-of-root targets, hard links, and oversized files, then applies `Project > Agent > Global > Shared > Vault` precedence.
- [x] **Frontmatter Parser (`src/parser.ts`):** BOM-safe `yaml` frontmatter, scalar `tags` coercion, bounded unknown-field sanitization, slug IDs, and token estimation.
- [x] **Ranker (`src/ranker.ts`):** calibrated coverage scorer with decision bands (`85–100`, `70–84`, `55–69`, `< 55`), explainable reasons, and `--min-score` default `55`.
- [x] **Minimal CLI (`src/cli.ts`):** `rank`, `scan`, and a scriptable `init`, with strict flag validation, exit codes, and a JSON error contract.
- [x] **Unit & CLI Tests:** 280 Vitest tests (278 passing, 2 platform-conditional skips) over temp `HOME` fixtures covering the P0/P1 defect classes, config parsing, trust resolution, and shared-target vault moves.

### Post-Audit Hardening (2026-12-06)
- [x] Cross-root symlinks resolve correctly; 268 false `Symlink escapes configured root` issues are gone and the real inventory is 162 skills with 0 scan issues.
- [x] Scalar `tags:` no longer drops real skills; UTF-8 BOM is stripped; whitespace-only names fail validation.
- [x] Recursive YAML aliases, oversized tags, and 256 KB skill files are rejected instead of crashing or exhausting memory.
- [x] `zod` upgraded to `4.6.7` (dev toolchain upgraded too); `npm audit` reports 0 vulnerabilities.
- [x] `--json` errors are structured (`ok:false`), exit codes are `0/1/2/3` (`1` = update failures, added with `update`), and `rank` surfaces scan issue/collision samples.
- [x] `lint`, `test`, `typecheck`, and `pack` gates are green; `prepack` guarantees `dist/cli.js` in the tarball.

### Phase 1 Config & Trust (2026-12-06, slice 1+2)
- [x] `src/config.ts`: Zod schema for every documented section, platform config-path resolution, `~` expansion, and directory-provenance trust resolution.
- [x] `scanner.ts` replaces the hardcoded `trust: "unknown"` with the resolver; the Phase 0 `scope === "global"` narrow for `--strict-trust` is replaced by a real trust gate.
- [x] `scan` / `rank` accept `--config <file>`; `HEY_HI_HELLO_CONFIG` overrides the platform path. Explicit `--min-score` / `--top` beat `ranking.*` config.
- [x] Invalid config → `CONFIG` error, exit `2`, structured JSON in `--json` mode.
- [x] Precedence contract fixed: scope (total) → trust → `skillFile`.
- [x] Config-driven budgets, `visibility`, vault settings, `privacy`, and the `config` / `status` / `doctor` reporting commands.

### Exit Criteria
- [x] Scans and ranks the user's 162 installed skills with **zero file mutations**.
- [x] **In-process ranking latency:** `< 50 ms` (measured ~5–7 ms).
- [ ] **CLI wall-clock latency (cold start):** `< 150 ms`. After the scanner and index changes, median cold `rank` improved from 224.57 to 174.31 ms on a 275-skill sample and from 339.62 to 251.29 ms on a 437-skill installed inventory. See [the measurements](VERIFICATION.md#cache-and-scanner-follow-up).
- [x] Manual `/hey-hi-hello` tested on **10 real tasks** in Claude Code or OpenCode with verifiable improvement in skill selection. ✅ Field-tested 2026-12-08 in OpenCode against the real 275-skill inventory with pre-registered expectations: 4/10 exact top-1 hits, 1 better-than-expected top pick, 5 empty (2 with the expected skill as near-miss) — the same messy-phrasing gap the held-out eval measures. Full table in `docs/VERIFICATION.md`.

---

## 3. Phase 1 — Vault, Config & Reliable Manual Mode

**Objective:** Eliminate the skill system-prompt token tax and deliver a polished, cross-platform manual workflow across all five target agents.

### Tasks
- [x] **Configuration & Trust (`src/config.ts`) — core delivered:** Zod-validated config with a platform-correct config path (`XDG_CONFIG_HOME` / `~/Library/Application Support` / `%APPDATA%`), `~` expansion, and tri-state trust (`trusted` | `unknown` | `disabled`) resolved from `trusted_directories` / `disabled_directories` provenance. `scan` and `rank` accept `--config` and honor `HEY_HI_HELLO_CONFIG`; explicit flags beat config, config beats built-in defaults.
- [x] **Config remainder:** budgets (`max_activated`, `max_context_tokens`), `visibility.*` in human output, vault settings used by discovery/vault/status/doctor, `privacy.*` reported by `doctor`, and the `config` command that reports the resolved state.
- [x] **Five-Scope Precedence:** `Project > Agent-specific > Global > Shared > Vault` deduplication with canonical root classification is implemented in `scanner.ts`.
- [x] **Dependency Resolution & Budgeting:** Resolve declared skill dependencies recursively (with cycle detection) and enforce skill-count (max 8) and token-budget (12,000 default) caps with `deferred_budget` status.
- [x] **Reversible Skill Vault (`src/vault.ts`):**
  - [x] `hey-hi-hello vault move <skill> | --all [--keep ids]` and `hey-hi-hello vault restore [skill | --all]`, dry run by default with `--yes` to apply.
  - [x] Shared-target layout: a vaulted symlink whose target is vaulted too stays accounted for by `status` and `doctor` (found and fixed on a real 442-skill inventory).
  - [x] Atomic manifest writes (`manifest.json.<pid>.tmp` -> rename) using `{ version: 1, entries: [...] }` with resolved absolute paths.
  - [x] Hash verification on restore, symlink-aware moves, and a copy-verify-delete fallback across filesystems.
- [x] **Full Operational CLI:** Add `config`; `scan`, `status`, `inventory`, `explain`, and `doctor` already exist.
- [x] **Setup Wizard (`src/init.ts`):**
  - [x] Non-TTY / CI fail-closed guard (`!process.stdin.isTTY || process.env.CI` exits non-zero with the flag hint and zero mutations; `--json` counts as non-interactive too).
  - [x] Accessible scriptable flags: `--yes` / `-y`, `--agents <list>`, `--vault`, `--hook <agent>` / `--remove`, `--no-hooks`.
  - [x] Claude Code hook wiring: `hey-hi-hello hook` plus `init --hook claude [--remove]`, which merges into `~/.claude/settings.json` after backing it up.
  - [x] Accessible `@clack/prompts` flow replaces the single confirmation. Verified in a real TTY (tmux): detected agents pre-selected, vault and hook questions, plan summary, cancel installs nothing, `--json`/CI fail closed.
- [x] **Index Cache:** `~/.hey-hi-hello/index.json` caches parsed metadata. Discovery walks the current roots each run and validates file signatures before reusing entries. See [cold and warm measurements](VERIFICATION.md#cache-and-scanner-follow-up).

### Exit Criteria
- `vault move --all` followed by `vault restore --all` is 100% lossless: unit/integration tests, plus a real 442-skill inventory where all 5,395 entries and 4,339 file hashes matched after restore. ✅
- `init` passes both interactive TTY and non-TTY/CI fail-closed tests. ✅
- Manual entry skill verification is tracked separately from automatic hooks. Codex ran the manual command with hooks disabled. OpenCode attached the skill with `@hey-hi-hello` in a live server with a local model stub. Claude Code and Antigravity CLI expanded native slash commands against loopback fixtures. Grok Build read the entry at startup and ran the attached skill in a live desktop session. See [Verification](VERIFICATION.md#v2-p4-host-verification).

---

## 4. Phase 2 — Automatic Routing & First Agent Hooks

**Objective:** Enable zero-mention pre-execution routing on agents that expose reliable lifecycle hooks, while keeping unsupported agents cleanly on manual fallback.

### Tasks
- [x] **Adapter Contract (`src/adapters/types.ts`):** Implement `AgentAdapter`, `AgentCapabilities`, and two-mode `ActivationResult` (`direct_api` | `prompt_injection` | `cli_directive`). (Built 2026-12-08: contract + registry in `src/adapters/`; Claude/Codex/OpenCode/Antigravity adapters wrap the existing installers and are consumed by `init`, refresh, wizard, and `doctor`. No adapter implements `direct_api`; capabilities declare each host's prompt-injection delivery plus the `cli_directive` manual fallback.)
- [x] **Claude Code Hook (`src/hook.ts`, `src/hook-settings.ts`):**
  - [x] Validate installed Claude Code `UserPromptSubmit` hook contract.
  - [x] Implement `prompt_injection` output returning top ranked skills (Vault/native paths follow once the vault exists).
- [x] **Codex Hook (`src/hook-settings.ts`):** `init --hook codex` merges a `UserPromptSubmit` command hook into `~/.codex/hooks.json` (same event JSON and plain-stdout context contract as Claude Code, verified against the official Codex hooks docs 2026-12-07). Codex additionally requires the user to trust the hook via `/hooks`; `doctor` has a `hook (codex)` check that executes the wired command.
- [x] **OpenCode Adapter (`src/opencode-hook.ts`):** `init --hook opencode` installs the local prompt-admission plugin. It ranks from the session workspace and appends the hint to the admitted prompt. Delivery and session deduplication were verified on installed OpenCode v2.4.5 with a loopback model stub. See [Verification](VERIFICATION.md#opencode-hooks-and-manual-skill-attachment).
- [x] **Grok Build (formerly Cursor) & Antigravity Adapters:**
  - [x] Grok Build uses the manual entry. The 2026-12-07 check found that `beforeSubmitPrompt` can allow or block a prompt and show a message, but cannot inject a hint.
  - [x] Antigravity: `PreInvocation` adapter built 2026-12-08 against the official hooks contract (`~/.gemini/config/hooks.json`, JSON `injectSteps`); verified end-to-end at CLI level (install, execute, dedupe) and live in a real Antigravity session the same day after an app restart (injected hint block pointing at vault paths; hook-state record written). Since then a first-class agent: entry-skill install/discovery/`doctor` include it, and the vault covers its symlink farm including links dangling after the shared store was vaulted (verified on the maintainer machine 2026-12-08: 216 links vaulted, entry kept). The installed hook initially pointed at the dev `dist/cli.js`; the 1.0.0 `update` refresh repointed it to the PATH binary (`hey-hi-hello hook --agent antigravity`, doctor-verified).
- [x] **Recursion Prevention & Idempotency:** Add session-scoped routing state, unique routing event IDs, and bounded re-entry guards so injected prompts never loop. (Built 2026-12-08: marker refusal plus per-session prompt-hash dedupe, 50-injection cap, unique routing event ids, and 7-day state pruning in `~/.hey-hi-hello/hook-state/`; installs were already idempotent. See `docs/VERIFICATION.md`.)
- [x] **Failure Recovery:** Ensure hook or ranking errors report cleanly and allow the host agent to proceed with the user's original task. (The hook is fail-silent: it prints nothing and exits `0` on any error.)

### Exit Criteria
- Automatic hint delivery has been observed in installed Claude Code, Codex CLI, OpenCode, and Antigravity hosts. OpenCode's live host used a local model stub and verified same-session deduplication. See [Verification](VERIFICATION.md). ✅
- `hey-hi-hello status` reports per-agent routing capabilities and local hook configuration. `doctor` checks installation health. Live hook delivery is verified in the host agent and recorded in [Verification](VERIFICATION.md). ✅
- Zero false `"loaded_verified"` claims across all adapters. ✅ (No adapter implements `direct_api`, and none claims verified loading.)

---

## 5. Phase 3 — Evaluation, Benchmarks & Optimization

**Objective:** Measure ranking quality objectively and tune the engine before public release.

### Tasks
- [x] **Ranking evaluation (`tests/eval/`):** `npm run eval` reports **96% top-1/top-3** (48/50) on the tuning set and **50%** (15/30) on validation prompts (formerly "held-out": written blind, since checked in aggregate during tuning so no longer blind; relabelled in V2-P0). Validation selection remains below the 85% target. Its 15 misses all returned no skill. The changes were developed against separate prompts, using only aggregate validation results as a check.
- [x] **50-Prompt Benchmark Dataset (`tests/benchmarks/`):** Curate 50 human-reviewed prompts across Rust, TypeScript/APIs, Kotlin/Android, UI/UX, security auditing, debugging, performance, databases, Linux packaging, CI/CD, and architecture. (Built 2026-12-08: `tests/benchmarks/prompts.json`, 50 prompts / 11 domains over the 28 synthetic fixtures; see `tests/benchmarks/README.md`.)
- [x] **Automated Evaluation Runner:** Compute `Precision@5`, `Recall@5`, false-activation rate, in-process latency, and cold-start latency. (`npm run benchmark`: baseline Recall@5 94%, Hit@1 86%, false-activation 0%, in-process mean 1.38 ms, cold-start 124.6 ms on the fixture inventory.)
- [x] **Scoring Weight Tuning:** Adjust the scorer's signal weights (`intent`, `description`, `tech`, `category`, `workspace`) based on benchmark error analysis. (Done 2026-12-08 from benchmark misses only: canonical fixture vocabulary for security-audit/debugging + `silently→silent` synonym. Benchmark → Recall@5 99%, Hit@3 100%; held-out guardrail 33.3% → 36.7%, tuning set unchanged at 96%.)
- [x] **Conditional Scaling Upgrades (Only if Benchmark Requires):** Evaluated 2026-12-08 (see `tests/benchmarks/README.md`).
  - [x] Local semantic embeddings: **evaluated, deferred** — curated-prompt recall is 99% with the keyword scorer; embeddings would cost a model download/runtime dependency against the zero-native/no-network invariants for a gap that lives in messy-phrasing coverage, not curated ranking. Revisit if held-out top-3 stays below 50% after keyword tuning.
  - [x] Node's built-in `node:sqlite`: **not triggered** — reference inventory is 275 skills, far below the ~1,000-skill trigger; JSON index is sufficient.
- [x] **Additional Automatic Hooks:** Expand automatic routing to Codex, Grok Build, and Antigravity if their official APIs support reliable prompt interception.
  - [x] Codex: done (see the Phase 2 Codex Hook task).
  - [x] Grok Build retains manual routing. The [prompt hook](https://docs.grok.com/build/agents-window/hooks) cannot inject context.
  - [x] Antigravity: adapter built 2026-12-08 against the official `PreInvocation` contract (see Phase 2); live-verified 2026-12-08 after an app restart.

### Exit Criteria
- **Precision@5:** $\ge 85\%$ on the 50-prompt benchmark. (✅ Judged by Recall@5/Hit@3: **99% / 100%** after tuning. Precision@5 as literally defined is capped near 20% by single-label expected sets — measured 20.0%, at ceiling — so the ≥85% bar is applied to Recall@5/Hit@3, stated here rather than silently redefined.)
- **Discovery Coverage:** All 16 expected paths in the configured discovery fixture were found with the index disabled, empty, and populated. The installed-inventory comparison also matched all 437 discovered records. ✅
- **Zero regressions** in privacy (zero external network calls) and read-only scanning guarantees. ✅ (Precise claim, enforced by a src-wide no-fetch/http guard test: hey-hi-hello never uses the network on its own; `update` spawns npm and V2-P3 adds the explicit `model install --yes` download. Scanning and routing stay offline.)

---

## 6. Phase 4 — Distribution, CI & Public Release (`v1.0.0`)

**Objective:** Ship a clean, cross-platform npm package and GitHub release at `https://github.com/zvirox/hey-hi-hello`.

### Tasks
- [x] **Tarball Hygiene:** `package.json` `"files": ["dist", "SKILL.md", "README.md", "LICENSE"]` keeps `docs/` and `tests/` out of npm downloads; `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` stay GitHub-only, and the CI pack job fails if that changes.
- [x] **Cross-platform CI:** Phase 4 introduced GitHub Actions for Linux, Windows and macOS. See [release validation](RELEASE.md#platform-and-host-evidence) for the V2-P7 matrix and separate device checks.
- [x] **Dual Install Verification:** On Linux, both the published npm CLI and `npx skills add zvirox/hey-hi-hello -g` were exercised in clean profiles. CI includes an npm tarball install and CLI smoke check. Real macOS and Windows device installs are deferred. See [Verification](VERIFICATION.md#clean-linux-installs-from-github-and-npm).
- [x] **Public Documentation:** `README.md` (quick start, vault guide, agent matrix), `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` all present and linked from the README.
- [x] **Automated Release:** `.github/workflows/release.yml` publishes from a trusted publisher on a GitHub Release with `npm publish --provenance`; no npm token is stored in the repo. The trusted publisher is attached at npmjs.com (GitHub Actions, `zvirox/hey-hi-hello`, `release.yml`, environment `release`) and was validated by the `v0.1.1` publish on 2026-12-07; `v0.2.0` shipped the same way the same day, so `latest` is served through OIDC.
- [x] **Update Mechanism (`src/update.ts`, fix3):**
  - [x] Entry-skill version stamp + `doctor` `entry skill version` freshness check (warns with the `init --refresh` fix).
  - [x] `init --refresh`: offline re-render of already-installed entry skills and already-wired hook commands; unstamped copies backed up first; never installs into a new agent.
  - [x] Vault manifest migration chain: older manifests migrate (backed up, atomic), newer ones refused with an update hint.
  - [x] `hey-hi-hello update` (`--check`/`--dry-run`/`--yes`/`--tag`): install-method detection, exact-version upgrade for npm-global installs, verification with the new binary, refresh from the new binary, rollback line; other methods get manual instructions. Lazy-loaded. V2-P3 adds a separate explicit network path for model installation.

### Exit Criteria
- Green CI across Linux, macOS, and Windows. ✅
- Both `npx` installation paths work on a clean Linux machine. ✅ Real macOS and Windows device installs are deferred per the maintainer.
- `v1.0.0` publication to npm and GitHub Releases is performed by the release workflow. Outstanding performance and manual verification work remains tracked above.

---

## 7. Targeted V2 Roadmap (post-1.0.0)

**Objective:** Install hundreds of skills, remember none, and reliably activate the right ones without unnecessary context overhead — local-first, explainable hybrid retrieval with truthful activation evidence, within each host's real capabilities.

**Source & analysis verdict (2026-12-09):** Based on the maintainer-supplied V2 engineering plan, reviewed against the shipped v1.0.0 baseline (`628995b`). Verdict: **safe to implement with the amendments below** — no daemon, no mandatory keys/cloud/telemetry/GUI, fail-open routing, explicit approval before models/settings/publishing, temporary HOME in tests. Two corrections are blocking and recorded here so they are not lost: (1) the version line is already at 1.0.0, so V2 milestones run 1.0.x → 1.6.0 with **2.0.0** as the V2 stable; prereleases go on the npm `next` tag, never `latest`; (2) three issues found in shipped 1.0.0 move into a **1.0.1 hotfix before any V2 feature work** (see V2-P0).

### Analysis against the v1.0.0 codebase

**Already shipped — extend, do not rebuild:** the lexical (coverage-based, not BM25) ranker with the 0–100 bands and 55 floor; `AgentAdapter` contract + registry and hook adapters for Claude Code/Codex/OpenCode/Antigravity (Grok Build manual by contract); session recursion guards (marker refusal, prompt-hash dedupe, 50-injection cap, unique event IDs); reversible vault with dry-run default, content hashes, and the v0→v1 manifest migration chain; `update` command with install-method detection and exact-version upgrades; entry-skill version stamps + `doctor` freshness check + offline `init --refresh`; tuning/validation/benchmark evaluation harnesses.

**Confirmed gaps — 1.0.1 hotfix first (verified in code 2026-12-09):**
- Entry skill runs `rank "<task>"` in double quotes: task text containing `$(...)` is executed by the shell mediation of the agent. No `rank --stdin` exists yet. (Hook path unaffected — JSON on stdin.)
- Root `SKILL.md` runs unpinned `npx -y hey-hi-hello` (newest-on-registry at routing time; a network use the current statements don't cover) and still carries the literal `v{{HEY_HI_HELLO_VERSION}}` stamp placeholder.
- `init --refresh` overwrites a **stamped** hand-edited entry skill with no backup (`src/init.ts` backs up only unstamped files).

**Absent in v1.0.0:** task-envelope/intent analysis, fuzzy typo matching, semantic provider/vector cache/model install commands, RRF fusion + contextual reranker, calibrated abstention replacing the 55 floor, project profiles and project-trust recording, token-budget selection beyond current caps, vault transaction journal/`verify`/`recover`/`plan`, `agents` command, `doctor --verbose`, ADR repository, fixture-freeze hash check.

### V2 amendments (design constraints, not optional)

- **Naming:** the current scorer is `lexical`, not BM25. Rename `ranking.strategy` to `lexical` with `bm25` kept as a deprecated alias (+ migration test); true BM25 enters only if an ablation beats the current scorer.
- **Scores:** RRF yields rank scores, not the 0–100 bands / `minimum_score` 55 floor used by CLI, `explain`, and the hook. Replacing the floor with calibrated abstention is a behaviour change requiring an ADR, a documented mapping, and migration — never a silent swap.
- **Embeddings are a separate, opt-in install** (own package/command, license/size/native-binary footprint checked per OS), never a dependency of the main package. Model install is a **second network path**: update the network statement, `SECURITY.md`, README, and the CI network-API guard in the same change with a narrow allowlist (update module + model installer only). Routing never downloads; offline mode never fetches. Start hybrid in manual `rank` with a lexical hook — no model loading in the per-prompt hook unless measured latency fits the deadline without a daemon.
- **Project trust is an explicit local user action**, recorded outside the repository and bound to the canonical project path + profile content hash (editing the file revokes trust). Repository-supplied profiles are untrusted by default and can only narrow, never widen, what is allowed.
- **Evaluation hygiene:** freeze the 28-fixture corpus (content hash + CI check, changes need a decision record); rename the current "held-out" set to **validation** (it has been inspected in aggregate across revisions and is no longer blind); build a fresh blind set in V2-P2, evaluated only at release gates. Quote four labelled numbers everywhere — tuning set (in-sample), validation set, curated benchmark (in-sample), field test (n=10, maintainer-reported) — never as general accuracy, always with abstention/empty counts beside them.
- **Vault invisibility warning** lands in Phase 0 docs (below), not Phase 4: with a vault, a routing miss makes a skill invisible to the agent.
- **Release policy:** stay on the ≥1.0.0 line; refuse to publish a version lower than current `latest`; prereleases on `next` only; publishing/tagging/pushing remain maintainer-approved. Preserve CLI/JSON compatibility where possible; breaking schema/config changes are versioned with migrations.
- **Out of scope for V2:** GUI, remote marketplace, background daemon, enterprise features — unless separately justified later.

### Tasks by milestone

#### V2-P0 — Baseline freeze, evidence & 1.0.1 security hotfix (blocking; no features)

- [x] **Baseline freeze record (done 2026-12-09; see VERIFICATION.md):** commit SHA, Node/OS, test results, package contents; rerun `npm ci`, `npm run check`, `npm run eval`, `npm run benchmark` in isolated fixtures/temp HOME; explain deltas vs the reviewed baseline (tuning 96% top-3; validation 50% top-3, all misses empty; benchmark Hit@3 100% / Recall@5 99% in-sample). Freeze the current benchmark as historical comparison, not a tuning target.
- [x] **Release-policy fixes (done 2026-12-09; release.yml guards + pin checks):** refuse publishing below current `latest`; CI check that `package.json` version, entry-skill stamp, and the root `SKILL.md` pin agree.
- [x] **Hotfix a — structured task input (done 2026-12-09):** add `rank --stdin` (plain text in, `--json` unchanged) and switch the entry skill to a single-quoted heredoc (`hey-hi-hello rank --stdin --json --top 3 <<'HEYHIHELLO_TASK'`). Adversarial tests: quotes, newlines, `$(...)`, backticks, `$VAR`, `;`, `&&`, Windows quoting — nothing executed, task byte-identical. Keep positional `rank "<task>"` for manual use with documented quoting limits; test the hook JSON path is unaffected.
- [x] **Hotfix b — no unpinned npx (done 2026-12-09):** pin the root template to `npx -y hey-hi-hello@<exact version>` (generated at release time, CI-checked against `package.json`), resolve the literal stamp placeholder in the root file, prefer installed/absolute binaries in installed copies, and state the first-run network use plainly in README + `SECURITY.md`.
- [x] **Hotfix c — no silent edit loss (done 2026-12-09):** `init --refresh` backs up **any** differing existing file (stamped or not, `SKILL.md.bak-<timestamp>`, `0600`, atomic write, keep only the most recent few); `unchanged` files untouched. Test with a stamped hand-edited file.
- [x] **Vault safety notice (done 2026-12-09):** README vault section + `docs/CLI.md` warn that a routing miss leaves a vaulted skill invisible; recommend `--keep <ids...>` / `vault restore <id>`; `vault move` dry run prints the same one-line notice.
- [x] **Metrics reconciliation (done 2026-12-09; validation relabel + fixture freeze):** apply the four labelled numbers + abstention counts across README/CHANGELOG/benchmark README/VERIFICATION; freeze fixtures with a recorded content hash and CI drift check.
- [x] **ADRs recorded (done 2026-12-09; nine ADRs in `docs/adr/`):** hybrid retrieval, activation evidence, vault transactions, privacy, context budgeting, calibrated abstention vs the 55 floor, optional-embedding packaging + network allowlist, project trust, and the `lexical`/`bm25` rename. (The rename landed in V2-P2.)
  - [x] Open GitHub issues from the ADRs with acceptance criteria (done 2026-12-09: #2–#10).

**Exit gate:** reproducible baseline or documented blockers; 1.0.1 tests (a–c) pass in temp HOME; docs/changelog/README agree on versions, agent counts, and the four metric labels.

#### V2-P1 — Security & reliability hardening (1.0.x patches; extends shipped update/refresh/migration)

- [x] Bind generated commands to the local Node executable and CLI. Validate package entry points and exclude project paths from executable lookup. `doctor` and `update` launch verified scripts with literal arguments. Automatic routing uses the installed binary.
- [x] Entry skill ownership and path checks for `init` and `init --refresh`. Foreign entries, symbolic links, and hard links are skipped with warnings. Recognized entries are backed up before replacement. Existing hook settings preservation tests remain in the suite.
- [x] Audit discovery boundaries, trust provenance, YAML and byte limits, duplicate selection, and cache writes. Project links cannot widen discovery roots, collision reports use the final winner, and stale or invalid cached metadata is reparsed.
- [x] Scope deduplication by host, workspace, and session. Serialize admission and expiry across processes. Support configurable limits (1–200), explicit `--retry` under the same cap, and opt-in private diagnostics with fixed error categories, elapsed time, and skill IDs.
- [x] Distinguish standalone actions (`debug`, `lint`, `refactor`, `review`, `test`) from greetings and vague replies. Slash and shell commands still bypass the hook.

**Exit gate:** adversarial tests pass; no unexpected writes outside fixture roots; install/remove preserves unrelated settings; routing stays fail-open for prompts and fail-closed for unauthorized activation.

#### V2-P2 — Evaluation & lexical improvements (1.1.0; prereleases on `next`)

- [x] Extract scoring behind a provider and keep baseline as the default. Add a transient typed task envelope, independently scored facets, Unicode and identifier handling, bounded typo recovery, negative triggers, and a bounded manifest signal in enhanced mode.
- [x] Freeze 224 prompts across 14 domains with required, useful, and prohibited labels. Development and validation each have 112 prompts, with all 56 intent families confined to a single split.
- [x] Freeze a separate inventory of 27 public skill descriptions with pinned provenance and a 32-prompt blind set. CI checks fixture hashes. Evaluate the blind set only at a release gate.
- [x] Measure historical validation empties and compare the baseline, enhanced mode, and signal ablations. Report candidate recall and selection metrics, including negatives and abstentions, by domain.
- [x] Use `lexical` as the strategy name and normalize existing `bm25` settings in memory. Test the migration and CLI behavior.

**V2-P2 exit gate passed on 2026-12-12.** Development required Recall@5 rose from 47.7% to 49.5% and selected precision rose from 93.0% to 93.1%. Across development, validation, and the blind release set, enhanced mode added zero prohibited prompt/skill pairs and zero newly activated negative prompts. The blind run yielded 14/27 Hit@3 with 16/32 empty results. Enhanced ranking remains opt-in. The higher hybrid targets below apply to V2-P3. [V2-P2 evidence](VERIFICATION.md#v2-p2-lexical-evaluation-on-linux)

#### V2-P3 — Hybrid semantic ranking (1.2.0, experimental unless gates pass)

- [x] Implement `SemanticProvider` with deterministic test fakes and a [pinned MiniLM provider](MODEL.md) for real evaluations. ONNX Runtime Web and Hugging Face Tokenizers supply portable WebAssembly and JavaScript. License, revision, sizes and Linux memory measurements are recorded.
- [x] Add preview, explicit install, offline verification and removal. Pin bytes and SHA-256, restrict download origins, update network statements and narrow the CI exception to the installer.
- [x] Cache metadata vectors under canonical ID, hash, model, tokenizer, pooling and schema. Check corrupt and stale entries, atomic publication, concurrent writers and exact cosine search.
- [x] Combine 30 hits per channel with equal reciprocal rank weights at k=60. Bound contextual adjustments, keep trust and scope checks, suppress negative triggers and penalize duplicates. Rank positions never replace the score floor.
- [x] Enforce at most three primary and eight total selections under the configured budgets. Supporting skills add facets. Retain dependency checks, near misses, explicit exclusions and abstention reporting.
- [x] Add manual strategy controls, JSON evidence and `explain`. Keep hooks lexical and enforce a ten-second inference deadline with lexical fallback.
- [x] Record [cold and warm latency, RSS, disk, rebuild and concurrent hooks](../tests/benchmarks/README.md#linux-scale-measurements-on-2026-12-12) for 134, 442 and 1,000 skills.
- [x] Overlap encoder startup with scoring and cache validation. The [fresh CLI benchmark](VERIFICATION.md#v2-p3-calibration-and-cli-latency) met the one-second warm p95 target on Linux for 1,000 synthetic skills.
- [x] Add 80 distinct negative development cases, freeze their content before scoring, and check for new false selections per prompt and skill. Keep original development, validation and release sets unchanged.
- [x] Exclude quoted input from scoring for direct text edits in hybrid requests, including lexical fallback. Keep negative triggers and explicit requests outside the edit in force.
- [x] Compare writing requests with ten technical requests on the same topics before changing hybrid ranking. Keep the fixed splits unchanged and check both sides of every pair.
- [x] [Account for development misses](VERIFICATION.md#development-selection-misses) before changing calibration. Of 49 missed required skills in hybrid mode, 44 fell below the score floor, four were outside the first five candidates and one was deferred.

**Experimental only, 2026-12-15.** [Linux validation](VERIFICATION.md#v2-p3-writing-and-technical-requests) remained at 47.5% Hit@3, 80.9% selected precision, 43.6% selected required Recall@5 and 9.4% false activation, with 65/112 empty. On the development supplement, hybrid false activations fell from 7/80 to 0/80 and technical Hit@3 stayed at 10/10. Keep lexical defaults. Further calibration and platform verification remain open.

The [v1.2.0 release evaluation](https://github.com/zvirox/hey-hi-hello/releases/tag/v1.2.0) recorded 88.2% selected precision, 55.6% Hit@3, 55.6% selected required Recall@5 and 0/5 false activations on the frozen blind set. Hybrid stays experimental.

**Exit gate:** blind Hit@3 ≥85%, selected precision ≥85%, required Recall@5 ≥85%, false activation ≤5% on negatives (proposed targets — if missed, ship experimental and publish numbers, never lower the bar silently).

#### V2-P4 — Native activation & cross-agent verification (1.3.0)

- [x] Record native discovery, invocation, prompt interception, context injection, tool events and verification for all five hosts in [the capability matrix](ACTIVATION.md) and `agents --json`. Distinguish documented support from local hook registration.
- [x] Exercise Claude Code and Codex native mentions and automatic hints in isolated CLI sessions, including Codex hook review and restart. Verify OpenCode's native skill tool against its host catalog and paired tool events.
- [x] Verify Antigravity CLI 1.6.1 `PreInvocation` hints and native `/hey-hi-hello` expansion in real CLI sessions using a local provider fixture.
- [x] Compare Grok Build documentation with the installed desktop client. Verify global and project skill discovery, entry refresh and the generated rank command. Keep automatic hooks unsupported.
- [x] Verify manual invocation in a signed-in Grok Build desktop session. The [2026-12-21 run](VERIFICATION.md#grok-build-manual-entry) showed the attached v1.2.0 skill running the ranker.
- [ ] Confirm `/hey-hi-hello` in the [open slash menu](ACTIVATION.md#check-the-grok-build-entry). The live screenshot shows the skill after selection.
- [x] Report timestamped `discovered`, `selected`, `invocation_requested`, `loaded_verified`, `not_verifiable`, `failed` and `skipped` events with evidence. Only matching host tool results can verify a load.
- [x] Keep vaulted files in place. Use permitted direct reads and exact `inventory --vault-id <id> --json` lookup for an explicitly named vault skill after abstention. Preserve recursion and duplicate guards.
- [x] Test local package installation, refresh from published v1.2.0 and removal for all four automatic adapters in temporary Linux profiles.
- [x] Confirm restart behavior after upgrade and removal for Claude Code, Codex and OpenCode. Codex reused its reviewed command path.
- [x] Repeat the restart checks in Antigravity CLI. All nine prompt and lifecycle cases passed. See [observations and limits](VERIFICATION.md#v2-p4-host-verification).

**Exit gate:** real-session smoke evidence per advertised integration; unsupported capabilities documented; zero false verified statuses; install/remove/restart/trust/upgrade flows tested.

#### V2-P5 — Project profiles & context budgeting (1.4.0)

- [x] Project profiles (include/exclude, pinned skills, technology preferences, max skill count, token budget, allowed roots) trusted **only** via explicit local action recorded outside the repo, bound to canonical project path + profile content hash (edits revoke trust). Repo-supplied profiles can only narrow. Precedence: explicit safe CLI options > trusted project preferences > user config > defaults.
- [x] `profile` preview/explain of resolved configuration; bounded manifest detection (no recursive private-repo reads).
- [x] Token estimation per skill body/references (host tokenizer when available, otherwise labelled estimates + safety margin), accounting for entry instructions, hints, dependency closure, and already-loaded skills when observable.
- [x] Dependency-group selection within budget (coverage + diversity), optional references deferred until requested, every exclusion explained; never silently truncate mandatory instructions. Distinguish estimated reduction from billed savings/cache effects in reporting.

**Local gate passed on 2026-12-21.** [Profile and budget verification](VERIFICATION.md#v2-p5-project-profiles-and-context-budgets) covers precedence, disabled roots, trust changes, atomic closures and explicit overflow decisions. Current clients provide no pre-ranking tokenizer or loaded-file hashes. Estimates use a 10% margin. [Usage and rollback](PROFILES.md) describe the limits of reference estimation.

#### V2-P6 — Intelligent vault lifecycle (1.5.0)

- [x] Journal individual transfers with unique IDs, lock writers, stage cross-device copies, check hashes and report conflicts. Test interrupted operations, disk and permission failures, link substitutions, duplicate names and concurrent writers. Document [metadata and platform limits](VAULT.md#format-rollback-and-limits).
- [x] Add user-configured pins and groups, profile-aware inventory and advisory duplicate reports. No automatic deletion or global moves during routing.
- [x] Add `vault verify`, `vault recover` and `vault plan`. Retain manifest v1 and test reversible migration from v0.
- [x] Restore 445 synthetic skill trees byte-identically across five native directory layouts. See [verification and timing](VERIFICATION.md#v2-p6-vault-transactions).
- [x] Add opt-in local selection counters and [idle archival with preview and batch undo](VAULT.md#idle-archival). The explicit maintenance command selects candidates automatically. Routing never moves files.
- [x] Verify visibility before moving a unique synthetic skill, after a fresh host launch and after restore in Codex, Claude Code, OpenCode and Antigravity on Linux. See [host evidence](VERIFICATION.md#vault-visibility-and-opencode-admission).
- [x] Repeat [startup discovery in Grok Build](ACTIVATION.md#check-grok-build-startup-discovery). Version 3.36.4 read the native specialist before vaulting and after restore. The vaulted file and off-path control stayed unread. Menu visibility remains a separate V2-P4 check.

**Exit gate:** byte-identical restoration on a 442+-skill fixture; crash-recovery and conflict tests pass; zero lost files; native-visibility implications verified per host.

##### Post-v1.3.0 audit follow-up

- [x] P0 (1–7) — enforce group budgets, prioritize exact requests, honor explicit exclusions, protect nested targets, validate partial restores, hide staging trees and publish complete first installs.
- [x] P1 (8–12) — recognize Codex Markdown mentions, report unreadable roots, checkpoint bulk transfers, reuse the status lookup map and keep update JSON parseable.
- [x] P2 (13–14) — share the package version reader and use portable README links.

These changes are included in stable v1.3.1 (2026-12-26). See the [audit checks](VERIFICATION.md#post-v130-audit-checks).
The exact-ID syntax is available independently of the aliases, workspace
selection and visibility controls planned below.

##### OpenCode skills on demand

[Approved design](superpowers/specs/2026-12-23-opencode-on-demand-skills-design.md) · [Implementation plan](superpowers/plans/2026-12-23-opencode-on-demand-skills.md) · [Catalog baseline](VERIFICATION.md#opencode-catalog-baseline)

Pilot in Mothership Vibe only, disabled by default. This work extends
V2-P4 activation and V2-P5 budgeting without changing the vault or the
existing V2-P6 exit gate. Keep the six local essentials visible when
permitted. Leave host, plugin and remote registrations untouched.

- [x] Approve option B and the six local IDs on 2026-12-23 — `hey-hi-hello`, `brainstorming`, `systematic-debugging`, `code-review-sensei`, `frontend-design` and `better-accessibility`.

**2026-12-30 checkpoint.** The [permission and rollback checks](VERIFICATION.md#opencode-permission-and-rollback-checks)
passed with the generated plugin. The approved temporary Mothership Vibe
test used an isolated configuration and loopback provider. After rollback,
original plugin, skill and vault manifest hashes matched.

- [x] Add the disposable two-location smoke, including restart and rollback.
- [x] Add read-only `catalog preview` and `catalog status`. Preview names, aliases and bounded web or mobile UI batches without a vault search, live delivery or session state.
- [x] **1. Verify the OpenCode API.** In a disposable location, hide one description, attach that skill by ID once, respect denials and reverse the change. Confirm a second location stays unchanged.
- [x] **2. Control visibility.** Add preview, explicit enable, status and disable. Report source counts and the affected agents. Preserve existing manual-only settings and all original skill files.
- [x] **3. Resolve named requests.** Recognize exact IDs, unique names and approved aliases before broad ranking. Respect exclusions and permissions. Never substitute an unrelated result or bypass a denial through the vault.
- [x] **4. Route by workspace and budget.** Detect the relevant package, batch related skills, support “load the rest” and prevent duplicate charges. Ordinary prompts keep a short hint by default when the hook is enabled.
- [x] **5. Verify provider delivery and rollback.** Coordinate entry and hook, verify repeat evidence and rerun evaluations.
- [ ] Measure the desktop Skills meter in matched fresh sessions before enablement, while enabled, after restart and after disablement. Keep the pilot off pending this check.

**Pilot acceptance.** Require fewer than 5,000 Skills tokens in a fresh
session before specialist loading, zero extra skills on a single named
request except mandatory dependencies, no repeated verified body, no
new prohibited selections and no false load confirmations. Preserve
original flags, other locations, skill hashes and the vault manifest.
Record the desktop measurements separately from the catalog estimate.

#### V2-P7 — Cross-platform validation & release engineering (1.6.0)

- [x] Configure nine full-suite jobs and twelve installed-CLI jobs across Ubuntu, Windows and Intel macOS. Test the Node 20.12.0 runtime floor separately from Vitest. Cover custom hook paths, Unicode and spaces, mixed case, permissions, executable discovery and platform-specific junction handling.
- [x] Compare two clean builds, enforce the package file list and version pins, inventory locked production dependencies and licenses, audit the runtime tree and pass one archive and digest through CI to the publisher.
- [x] Run Linux install, offline routing, upgrade from 1.3.0, rollback, hook removal and uninstall. Exercise the optional model separately in a disposable profile.
- [x] Replay [versioned host events](../tests/hosts/events.json), test malformed and duplicate input and impose a three-second stdin deadline. Document the [client matrix and live checks](ACTIVATION.md#host-support).
- [x] Generate README metrics from [versioned results](../tests/benchmarks/results), check drift and record methodology, hardware, [migration and rollback](RELEASE.md) and changelog.
- [x] Verify hosted results for [`7e5c773`](https://github.com/zvirox/hey-hi-hello/actions/runs/52892793375). All nine suites passed. All twelve installed CLI reports matched the downloaded tarball and independent pack log. Reviewed platform-specific skips and the clean runtime audit.
- [ ] At the next authorized release, compare npm integrity to the tested archive and verify registry provenance.

**Validation before publication passed.** Two clean builds matched on the CI toolchain.
The runtime audit reported zero vulnerabilities. [Limitations and rollback](RELEASE.md)
are documented. The maintainer deferred physical Mac and Windows installs
separately from the hosted checks.

#### V2-P8 — V2 stable release (2.0.0)

**Feature freeze starts at `963b572`.** Keep the CLI, configuration, routing
defaults and evaluation fixtures fixed while validating this source snapshot.

The maintainer reopened ranking quality for V2-P8. Use development data to
test identifier handling, writing context and corroborating technical vocabulary
in the enhanced lexical provider shared with hybrid. Compare ablations and
negative controls, then evaluate the candidate on validation and the frozen release set.
Preserve score thresholds, trust checks, explicit requests and budgets.

[Release review and measured results](VERIFICATION.md#v2-p8-release-review)

- [x] Freeze features and verify fixture hashes. Keep baseline lexical routing as the default and hybrid experimental.
- [x] Run the existing blind release set once at the freeze. This is a repeat evaluation. All modes missed the proposed 85% Hit@3 and selected recall targets. No new prohibited pairs appeared, but two prohibited selections remain per mode.
- [x] Run `npm run check`, the 442-skill benchmark and the Linux package rehearsal. Extend `tests/release/smoke.mjs` to verify interrupted transfer recovery, byte-identical restoration and host registration before setup, after setup and after removal.
- [x] Confirm startup discovery across five Linux clients, including `tests/hosts/grok-visibility.py`. Record the limits of each observation.
- [x] Review the misses using development data, add technical vocabulary and writing guards to opt-in ranking, and rerun validation and the frozen release comparison. [Results and ablations](VERIFICATION.md#v2-p8-ranking-follow-up).
- [x] Exercise untagged and mixed catalogs, name collisions and ambiguous event references. Add `eval:inventory` to local checks. [Results](VERIFICATION.md#v2-p8-broader-inventories) cover 84 new development prompts and the frozen comparison.
- [x] Extend development coverage, reject the semantic promotion that introduced a new prohibited pair and start the incremental index. [P2 and P3 evidence](VERIFICATION.md#adaptive-routing-p2-and-p3).
- [x] Remove the two prohibited selections and meet the [repeated release targets](VERIFICATION.md#workflow-selection-and-json-startup) in both opt-in modes. Hybrid reached 24/27 hits and required selections, enhanced 23/27. Both left all five negatives empty.
- [ ] Close the validation gaps. Hybrid needs 68/80 hits and 67/78 required selections while preserving at least 85% precision, at most one negative activation and zero prohibited selections. Collect a separately authored blind set before release review.
- [ ] Confirm the signed-in Grok Build slash menu and matched OpenCode desktop Skills meter readings. Keep the pilot off until the desktop checks pass.
- [ ] Review compatibility, migrations and rollback, then rerun the full hosted matrix including the expanded smoke checks on the actual release candidate.
- [ ] Only after V2-P0 through V2-P7 and release review pass, obtain explicit release authorization, tag the approved version and verify registry integrity and provenance against the published archive.

No migration is needed for the opt-in ranking and test changes. Breaking CLI or config
changes require migration documentation and a major version. GUI, remote
marketplace, daemon and enterprise features remain out of scope.

### Adaptive routing plan

Approved 2027-01-01. These seven steps belong to the ranking workstream.
They do not renumber V2 milestones or change the current release gates.
The reopened work includes P1, P2 and the start of P3. The January 2
[research exception](#blood-project-intelligence) covers C0 and a disposable
C1 benchmark only. P4 through P6 production integration remains frozen.

**Progress on January 2.** P1 is complete. P2 and P3 remain open.
The [initial index study](VERIFICATION.md#adaptive-routing-p2-and-p3)
and [follow-up](VERIFICATION.md#implicit-requests-and-cold-startup)
record the measurements.

- [x] P2 added 87 development requests and 32 shared negatives, then
  47 implicit requests and 20 more negatives. Description-only development
  recall improved from 71/107 to 95/107. Hybrid validation reached 49/80
  Hit@3, 49/59 precision and 43/78 required recall. The repeated release
  set reached 21/27 hits, 21/24 precision and 21/27 required selections.
- [x] P2 added 76 scope cases and checked the
  [frozen evaluations](VERIFICATION.md#requested-work-and-warm-startup).
  Hybrid validation reached 51/60 precision, 51/80 Hit@3, 44/78 required
  recall and 1/32 negative activations. Both opt-in modes removed the
  two prohibited validation selections.
- [x] P2 added 161 development cases covering specialist requests,
  competing operations and negative controls. Both opt-in modes passed
  the [repeated release checks](VERIFICATION.md#workflow-selection-and-json-startup).
- [ ] P2 hybrid validation needs 13 more hits and 21 more required
  selections. It reached 55/80 Hit@3, 46/78 required recall and 55/64
  precision with one negative activation and no prohibited selections.
  Separate declined and requested work within one clause. Test unfamiliar
  task families on independently written development data. Of 32 missed
  requirements, 27 were below the floor and 20 missed by at least 16 points.
  Keep validation and release prompts out of tuning.
- [x] P3 persists versioned lexical stems and defers CLI imports. Measured
  discovery and cache loading separately. A fast path for simple headers
  reduced cold CLI p95 by 34–42% on repeated templates and 22–36% on
  synthetic variants with distinct descriptions and some nested YAML.
- [x] P3 reduced baseline metadata unpacking, deferred technology analysis
  and OpenCode catalog loading, and avoided locale setup for simple ASCII
  sorts. Checked 250 pairs including a separate 442-skill metadata sample.
- [x] P3 defers Commander for common JSON rank calls. Across 250 pairs,
  median baseline latency decreased by 5.49–8.86 ms with matching output.
  Both 1,000-skill catalogs and the standalone run met 100 ms p95.
- [ ] P3 needs repeatable warm p95 below 75 ms at 442 skills. Only the
  varied catalog passed. Standalone p95 was 75.77 ms. Profile offline
  session initialization and model verification without weakening
  integrity checks. Hybrid p95 was 774.78 ms in the paired trial and
  1,035.88 ms standalone, above the 500 ms goal. See the
  [startup comparison](VERIFICATION.md#warm-json-ranking).

Keep TypeScript responsible for eligibility, orchestration, explanations,
host adapters and selection. Resolve explicit requests against eligible
skills first. For broader requests, use bounded project evidence and a
cached lexical index. Use the optional local semantic model only when
lexical evidence is inconclusive and the caller has opted in. Apply trust,
exclusions, dependencies, context budgets and activation limits on every
path. Abstain on weak or contradictory evidence. Keep hooks offline and
within their deadlines. No automatic downloads or persistent service.

| Step | Work and acceptance evidence |
| --- | --- |
| P1 · Selection diagnostics | Reconcile each required skill with candidate and selected top five. Separate absent candidates, score gaps, deferrals and recoveries. Report aggregate counts on all splits without publishing prompts. |
| P2 · Relevance calibration | Use development data and paired negative controls to evaluate requested operations, metadata, competing candidates and corroboration. Compare disabled signals. Preserve the score floor, explicit controls, trust and budgets. Review false positives and prohibited pairs before promotion. |
| P3 · Incremental index | Persist tokenized metadata by content hash and tokenizer version. Handle edits, deletions, collisions and corrupt caches. Reapply current policy per request. Measure rebuild, warm, cold and concurrent runs, including lazy CLI imports. |
| P4 · Named and project-aware routing | Resolve canonical IDs, normalized names and verified aliases. Ask on ambiguity. Test web, native and cross-platform projects, bounded manifest invalidation, missing skills and explicitly excluded IDs. |
| P5 · Adaptive inference | Calibrate when to rerank ambiguous lexical candidates with local embeddings. Compare with always-on hybrid and lexical controls, measure fallback frequency and enforce deadlines. |
| P6 · Optional Blood prototype | Compare equivalent scoring and full CLI output including startup, transfer and explanations. Require cross-platform parity and a TypeScript fallback. Revisit adoption only with at least 30% lower end-to-end p95. No native dependency in the default package. |
| P7 · Independent evaluation | Freeze the candidate before separately authored blind tests. Include distinct inventories, overlapping descriptions, typos, multilingual tasks, ambiguous negatives and prohibited pairs. Repeat latency, package and host checks. |

**Engineering goals for this workstream.** Aim for 100% correct resolution
of eligible unambiguous names, at least 90% Hit@3 and selected precision,
at least 85% required Recall@5, at most 3% negative activation, zero
prohibited selections and no default external prompt uploads. Target warm
lexical CLI p95 below 75 ms at 442 skills and 100 ms at 1,000, with
semantic fallback below 500 ms p95. Measure CLI and in-process time
separately. The earlier Linux Blood experiment improved full CLI p95 by
9.4% and 15.5% respectively on repeated fixtures. Recheck with distinct
catalogs before making a portability decision.

### Blood project intelligence

Approved 2027-01-02. [Option C](superpowers/specs/2027-01-02-blood-project-intelligence-design.md)
combines local project evidence, explicit corrections and optional verified
behavioral feedback. Every project starts with neutral history. TypeScript
retains eligibility, explicit requests, trust, context limits, dependencies
and final selection. Training and behavioral collection stay off. No new
host access, automatic downloads, live project reads or native dependency.

The [C0–C1 checklist](superpowers/plans/2027-01-02-blood-intelligence-c0-c1.md)
and [measurements](VERIFICATION.md#blood-intelligence-controls-and-parity)
track the approved research work alongside P2 and P3. The V2-P8 hold remains.

| Phase | Status and dependency | Evidence required to advance |
| --- | --- | --- |
| C0 · Measurement | Linux controls recorded. Two runs matched across 120 requests in seven project groups. Further timing work remains open. | Check family and project isolation, review labels, account for every missed requirement and publish only aggregate results. |
| C1 · Blood prototype | Linux prototype tested. All 600 CLI pairs matched. The speed gate failed. Adoption blocked. | Match TypeScript scores, decisions and reasons. Require 30% lower whole-CLI p95 across both layouts and sizes, supported-platform parity and a working fallback before shipping. |
| C2 · Project index | Planned after C0 and project-scope approval. | Bound reads to approved project and skill roots. Test mixed packages, changes, revocation and context-free fallback. |
| C3 · Selection model | Planned after C1 reference and C2. | Calibrate operation and graph features on grouped development folds. Compare in shadow mode with no history. Reject new prohibited selections or negative triggers. |
| C4 · Hybrid learning | Planned after C3. | Test explicit feedback, receipts, undo and erasure first. Require separate consent and measurable future benefit for behavioral learning. |
| C5 · Adaptive inference | Planned after C3, parallel to C4. | Measure conditional model startup and actual fallback latency. Retain integrity checks, deadlines and offline hooks. |
| C6 · Independent review | Planned after C4 and C5 at candidate freeze. | Verify fresh independently authored tasks, cross-platform packaging, hosts, privacy and rollback before a release decision. |

Keep frozen comparisons separate from development. Each proposed mode must
independently meet the [acceptance protocol](superpowers/specs/2027-01-02-blood-project-intelligence-design.md#acceptance-protocol).
Do not reopen the repeated release evaluation until a candidate is frozen.

### CLI additions by phase

```sh
# V2-P3 development build
hey-hi-hello rank --stdin --strategy hybrid --json
hey-hi-hello model install                          # preview, add --yes to install
hey-hi-hello model status
hey-hi-hello model remove                           # preview, add --yes to remove
hey-hi-hello index rebuild

# V2-P4 source build
hey-hi-hello agents --json
hey-hi-hello inventory --vault-id <id> --json

# V2-P5 source build
hey-hi-hello profile list
hey-hi-hello profile validate
hey-hi-hello profile preview --json
hey-hi-hello profile trust
hey-hi-hello profile explain
hey-hi-hello profile revoke
hey-hi-hello rank --stdin --with-references <id> --json

# V2-P6 source build
hey-hi-hello catalog preview --agent opencode --cwd . --request "use ux ui pro max skill"
hey-hi-hello vault usage
hey-hi-hello vault archive                         # preview only, requires both opt-ins
hey-hi-hello vault undo <archiveId>                # preview the exact batch
hey-hi-hello vault plan
hey-hi-hello vault verify
hey-hi-hello vault recover                         # preview, add --yes to apply
hey-hi-hello inventory --profile
hey-hi-hello inventory --duplicates

# Later proposals
hey-hi-hello doctor --verbose
```

Define exact stdin format, flags, exit codes, and JSON schemas before implementing. Diagnostics go to stderr or opt-in local logs only — never corrupt hook stdout; hooks stay silent on failure by default.

### Proposed configuration direction (merge into existing validated config)

Illustrative only: `schema_version: 2`; `ranking: {strategy: lexical, candidate_limit: 30, max_selected: 8, primary_target: 3, rrf_k: 60}` (with `bm25` as deprecated alias); `semantic: {enabled: false, provider, model, offline: true}`; `activation: {prefer_native, allow_prompt_hint_fallback, require_trusted_skills}`; `context.skill_token_budget`; `hooks: {session_max_injections, diagnostics: false}`; `privacy: {persist_prompt_text: false, telemetry: false}`; `vault: {dry_run_default: true, automatic_archival: false}`. Defaults are hypotheses to benchmark; strict validation, bounded values, migration tests; a project file must never authorize network uploads, new trust roots, or destructive actions.

### Quality gates (proposed V2 targets — not current results)

| Metric | Target |
| :--- | :--- |
| Blind Hit@3 | ≥85% |
| Selected precision | ≥85% |
| Required-skill Recall@5 | ≥85% |
| False activation on negative tasks | ≤5% |
| Lexical warm p95 at 442 skills | ≤300 ms (reference hardware) |
| Hybrid warm p95 | ≤1 s; lexical fallback within host deadline |
| Truthful activation status | 100% in tested cases |
| Vault recovery | Zero lost files in tested failure scenarios |
| External prompt uploads by default | Zero |

Denominators are defined per metric (Hit@3 over positive tasks; precision = relevant selected / selected; recall = retrieved required / labelled required; false activation over negative tasks); report empty selections separately, p50/p95/p99 with hardware, cold/warm state, inventory size, and model revision. Track verified activation separately from invocation success and verification coverage; never require impossible verification on hosts without evidence APIs.

### Maintainer-only checklist

- [x] GitHub private vulnerability reporting enabled (verified via GitHub API 2026-12-09); 72-hour acknowledgment / 30-day decision promises confirmed by the maintainer (2026-12-07) and kept in `SECURITY.md`.
- [x] Approve or decline the 1.0.1 hotfix release and its npm publish (approved by the maintainer 2026-12-09; released as v1.0.1).
- [x] Maintainer approved the explicit model installer, narrow CI exception and temporary downloads for testing on 2026-12-12. Routing remains offline.
- [x] Refresh `overview.md` and any marketing material (done 2026-12-09): `update` exists, four hook adapters (+ manual Grok Build), the precise network statement (+ model-install path if V2-P3 ships), and the four labelled accuracy numbers instead of a single figure.

### Execution rules for V2 work

Inspect current code/tests before editing; small written plan with exact files + acceptance tests per phase; reuse existing modules, no unrelated refactors, preserve CLI compatibility; failing regression tests first where practical; small reviewable commits with `npm run check` green; temp HOME everywhere (never mutate the maintainer's real inventory in tests); **no model installs, real agent-settings changes, npm publishes, or releases without explicit maintainer approval**; at each phase report changed files, tests actually run, benchmark deltas, remaining risks, migrations, and rollback steps; stop at failed gates — never fabricate activation or benchmark numbers.

---

## 8. Definition of Done (Per Feature)

A feature or phase task is complete only when:
1. TypeScript compiles cleanly under `strict: true` and passes `biome check`.
2. Unit and integration tests pass via `vitest run`.
3. Non-TTY / CI behavior and error paths are explicitly tested.
4. No source skill files are modified outside opt-in `vault` commands.
5. Documentation (`README.md` or `docs/`) reflects any CLI flag or config changes.
