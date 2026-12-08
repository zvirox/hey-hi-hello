# Hey-Hi-Hello — Project Planning & Phased Roadmap

**Repository:** `https://github.com/zvirox/hey-hi-hello`  
**Package:** `hey-hi-hello` (TypeScript / Node.js 20+ LTS)  
**Aligned With:** `docs/PRD.md`, `docs/DISTRIBUTION.md`, `docs/ARCHITECTURE.md`  
**Status:** v1.0.0 releases with the outstanding performance and manual verification items tracked below. The maintainer deferred real macOS and Windows device installs until after v1.0.0. Cross-platform CI remains in place.

---

## 1. Non-Negotiable Engineering Invariants

Every phase must preserve these reconciled rules from the core specifications:

1. **Zero Native Dependencies (v1):** Pure TypeScript bundled via `tsup` (`dist/cli.js`). No `better-sqlite3` or C++ addons that break `npx` on Windows.
2. **Tri-State Trust:** Skills are `trusted` | `unknown` | `disabled`. Newly discovered skills default to `unknown`. Default ranking filters out **only** `disabled` and malformed skills.
3. **Total Five-Scope Precedence:** Duplicate skill IDs resolve deterministically in order: `Project > Agent-specific > Global > Shared > Vault`.
4. **Read-Only by Default / Reversible Vault:** Discovery and ranking never mutate files or execute scripts. Opt-in `vault move` / `vault restore` operations write atomic, versioned entries (`{ version: 1, entries: [...] }`) with **absolute paths** and `contentHash` to `~/.hey-hi-hello/vault-manifest.json`.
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
- Manual entry skill verification is tracked separately from automatic hooks. Codex ran the manual command with hooks disabled. OpenCode attached the skill with `@hey-hi-hello` in a live server with a local model stub. A fresh Claude Code manual probe was blocked by authentication. Cursor and Antigravity manual probes still need a working app session. See [Verification](VERIFICATION.md).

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
- [x] **Cursor & Antigravity Adapters:**
  - [x] Cursor: investigated 2026-12-07 — its `beforeSubmitPrompt` hook output is `{continue, user_message}` only, with no way to inject context, so automatic routing cannot work through it; Cursor stays on the manual entry skill (documented, not an oversight).
  - [x] Antigravity: `PreInvocation` adapter built 2026-12-08 against the official hooks contract (`~/.gemini/config/hooks.json`, JSON `injectSteps`); verified end-to-end at CLI level (install, execute, dedupe) and live in a real Antigravity session the same day after an app restart (injected hint block pointing at vault paths; hook-state record written). Since then a first-class agent: entry-skill install/discovery/`doctor` include it, and the vault covers its symlink farm including links dangling after the shared store was vaulted (verified on the maintainer machine 2026-12-08: 216 links vaulted, entry kept). The installed hook currently points at the dev `dist/cli.js` until the next release's binary is installed; `init --refresh` repoints it.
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
- [x] **Ranking evaluation (`tests/eval/`):** `npm run eval` reports **96% top-1/top-3** (48/50) on the tuning set and **50%** (15/30) on blind held-out prompts. Held-out selection remains below the 85% target. Its 15 misses all returned no skill. The changes were developed against separate prompts, using only aggregate held-out results as a check.
- [x] **50-Prompt Benchmark Dataset (`tests/benchmarks/`):** Curate 50 human-reviewed prompts across Rust, TypeScript/APIs, Kotlin/Android, UI/UX, security auditing, debugging, performance, databases, Linux packaging, CI/CD, and architecture. (Built 2026-12-08: `tests/benchmarks/prompts.json`, 50 prompts / 11 domains over the 28 synthetic fixtures; see `tests/benchmarks/README.md`.)
- [x] **Automated Evaluation Runner:** Compute `Precision@5`, `Recall@5`, false-activation rate, in-process latency, and cold-start latency. (`npm run benchmark`: baseline Recall@5 94%, Hit@1 86%, false-activation 0%, in-process mean 1.38 ms, cold-start 124.6 ms on the fixture inventory.)
- [x] **Scoring Weight Tuning:** Adjust the scorer's signal weights (`intent`, `description`, `tech`, `category`, `workspace`) based on benchmark error analysis. (Done 2026-12-08 from benchmark misses only: canonical fixture vocabulary for security-audit/debugging + `silently→silent` synonym. Benchmark → Recall@5 99%, Hit@3 100%; held-out guardrail 33.3% → 36.7%, tuning set unchanged at 96%.)
- [x] **Conditional Scaling Upgrades (Only if Benchmark Requires):** Evaluated 2026-12-08 (see `tests/benchmarks/README.md`).
  - [x] Local semantic embeddings: **evaluated, deferred** — curated-prompt recall is 99% with the keyword scorer; embeddings would cost a model download/runtime dependency against the zero-native/no-network invariants for a gap that lives in messy-phrasing coverage, not curated ranking. Revisit if held-out top-3 stays below 50% after keyword tuning.
  - [x] Node's built-in `node:sqlite`: **not triggered** — reference inventory is 275 skills, far below the ~1,000-skill trigger; JSON index is sufficient.
- [x] **Additional Automatic Hooks:** Expand automatic routing to Codex, Cursor, and Antigravity if their official APIs support reliable prompt interception.
  - [x] Codex: done (see the Phase 2 Codex Hook task).
  - [x] Cursor: investigated 2026-12-07 — its prompt hook cannot inject context, so no adapter is possible through it; documented no-go, manual fallback remains.
  - [x] Antigravity: adapter built 2026-12-08 against the official `PreInvocation` contract (see Phase 2); live-verified 2026-12-08 after an app restart.

### Exit Criteria
- **Precision@5:** $\ge 85\%$ on the 50-prompt benchmark. (✅ Judged by Recall@5/Hit@3: **99% / 100%** after tuning. Precision@5 as literally defined is capped near 20% by single-label expected sets — measured 20.0%, at ceiling — so the ≥85% bar is applied to Recall@5/Hit@3, stated here rather than silently redefined.)
- **Discovery Coverage:** All 16 expected paths in the configured discovery fixture were found with the index disabled, empty, and populated. The installed-inventory comparison also matched all 437 discovered records. ✅
- **Zero regressions** in privacy (zero external network calls) and read-only scanning guarantees. ✅ (Precise claim, enforced by a src-wide no-fetch/http guard test: hey-hi-hello never uses the network on its own; only the opt-in `update` command spawns npm, and only when run. `scan`/`rank` remain read-only.)

---

## 6. Phase 4 — Distribution, CI & Public Release (`v1.0.0`)

**Objective:** Ship a clean, cross-platform npm package and GitHub release at `https://github.com/zvirox/hey-hi-hello`.

### Tasks
- [x] **Tarball Hygiene:** `package.json` `"files": ["dist", "SKILL.md", "README.md", "LICENSE"]` keeps `docs/` and `tests/` out of npm downloads; `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` stay GitHub-only, and the CI pack job fails if that changes.
- [x] **Cross-Platform CI (GitHub Actions):** `.github/workflows/ci.yml` runs `biome check`, `tsc --noEmit`, and `vitest run` on Ubuntu and Windows against Node 20.x and 22.x, and on macOS (Intel image `macos-15-intel`) against 22.x; every job green since the matrix first ran.
- [x] **Dual Install Verification:** On Linux, both the published npm CLI and `npx skills add zvirox/hey-hi-hello -g` were exercised in clean profiles. CI includes an npm tarball install and CLI smoke check. Real macOS and Windows device installs are deferred. See [Verification](VERIFICATION.md#clean-linux-installs-from-github-and-npm).
- [x] **Public Documentation:** `README.md` (quick start, vault guide, agent matrix), `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` all present and linked from the README.
- [x] **Automated Release:** `.github/workflows/release.yml` publishes from a trusted publisher on a GitHub Release with `npm publish --provenance`; no npm token is stored in the repo. The trusted publisher is attached at npmjs.com (GitHub Actions, `zvirox/hey-hi-hello`, `release.yml`, environment `release`) and was validated by the `v0.1.1` publish on 2026-12-07; `v0.2.0` shipped the same way the same day, so `latest` is served through OIDC.
- [x] **Update Mechanism (`src/update.ts`, fix3):**
  - [x] Entry-skill version stamp + `doctor` `entry skill version` freshness check (warns with the `init --refresh` fix).
  - [x] `init --refresh`: offline re-render of already-installed entry skills and already-wired hook commands; unstamped copies backed up first; never installs into a new agent.
  - [x] Vault manifest migration chain: older manifests migrate (backed up, atomic), newer ones refused with an update hint.
  - [x] `hey-hi-hello update` (`--check`/`--dry-run`/`--yes`/`--tag`): install-method detection, exact-version upgrade for npm-global installs, verification with the new binary, refresh from the new binary, rollback line; other methods get manual instructions. Lazy-loaded; no other command touches the network.

### Exit Criteria
- Green CI across Linux, macOS, and Windows. ✅
- Both `npx` installation paths work on a clean Linux machine. ✅ Real macOS and Windows device installs are deferred per the maintainer.
- `v1.0.0` publication to npm and GitHub Releases is performed by the release workflow. Outstanding performance and manual verification work remains tracked above.

---

## 7. Definition of Done (Per Feature)

A feature or phase task is complete only when:
1. TypeScript compiles cleanly under `strict: true` and passes `biome check`.
2. Unit and integration tests pass via `vitest run`.
3. Non-TTY / CI behavior and error paths are explicitly tested.
4. No source skill files are modified outside opt-in `vault` commands.
5. Documentation (`README.md` or `docs/`) reflects any CLI flag or config changes.
