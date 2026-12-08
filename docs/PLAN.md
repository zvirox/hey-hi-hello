# Hey-Hi-Hello — Project Planning & Phased Roadmap

**Repository:** `https://github.com/zvirox/hey-hi-hello`  
**Package:** `hey-hi-hello` (TypeScript / Node.js 20+ LTS)  
**Aligned With:** `docs/PRD.md`, `docs/DISTRIBUTION.md`, `docs/ARCHITECTURE.md`  
**Status:** Phase 0 and Phase 1 complete; Phase 4 shipped as 0.2.0 (2026-12-07, including the fix3 update mechanism). Phase 2 is partial (Claude Code, Codex, and Antigravity hooks built against documented contracts — Antigravity live-verified 2026-12-08; OpenCode plugin implemented against the documented API but not yet exercised live; adapter contract and session recursion guards built) and Phase 3 is partial (fix-plan eval, held-out set, benchmark dataset + metrics runner + benchmark-driven tuning done; held-out messy-phrasing gap remains tracked). Still open: the `< 150 ms` cold-start (cache-miss) target (measured ~245–265 ms cold vs ~116–159 ms warm on 275 skills), per-agent manual verification evidence beyond Claude Code, and real macOS/Windows hardware installs.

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
- [ ] **CLI wall-clock latency (cold start):** `< 150 ms` (measured 2026-12-08 on the 275-skill inventory after lazy zod/yaml loading: ~245–265 ms cold (cache miss) vs ~116–159 ms warm, median ~129 ms; warm typically meets the target, cache-miss does not — remaining cold cost is first-parse YAML/zod work, profiled 2026-12-08; see `docs/VERIFICATION.md`).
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
- [x] **Index Cache:** `~/.hey-hi-hello/index.json` with per-directory `mtime`/`size`/entry-count/name-digest invalidation. Repeat runs measure ~116–159 ms (median ~129 ms) on the current 275-skill inventory; the first uncached run is still ~245–265 ms, above the `< 150 ms` cold-start target. The extra readdir per directory (versus mtime alone) is what makes a Windows warm run correct — NTFS does not bump a parent directory's mtime when a child directory is created.

### Exit Criteria
- `vault move --all` followed by `vault restore --all` is 100% lossless: unit/integration tests, plus a real 442-skill inventory where all 5,395 entries and 4,339 file hashes matched after restore. ✅
- `init` passes both interactive TTY and non-TTY/CI fail-closed tests. ✅
- Manual `/hey-hi-hello` workflow verified on Claude Code, OpenCode, Codex, Cursor, and Antigravity. ⚠️ Claude Code is verified in-repo (hook wiring and the wizard's real-TTY check), Antigravity routing is live-verified (2026-12-08, see Phase 2), and the Codex/OpenCode hook adapters are built (OpenCode not yet exercised live); per-agent manual-workflow evidence for the others is still open.

---

## 4. Phase 2 — Automatic Routing & First Agent Hooks

**Objective:** Enable zero-mention pre-execution routing on agents that expose reliable lifecycle hooks, while keeping unsupported agents cleanly on manual fallback.

### Tasks
- [x] **Adapter Contract (`src/adapters/types.ts`):** Implement `AgentAdapter`, `AgentCapabilities`, and two-mode `ActivationResult` (`direct_api` | `prompt_injection` | `cli_directive`). (Built 2026-12-08: contract + registry in `src/adapters/`; Claude/Codex/OpenCode/Antigravity adapters wrap the existing installers and are consumed by `init`, refresh, wizard, and `doctor`. No adapter implements `direct_api`; capabilities declare each host's prompt-injection delivery plus the `cli_directive` manual fallback.)
- [x] **Claude Code Hook (`src/hook.ts`, `src/hook-settings.ts`):**
  - [x] Validate installed Claude Code `UserPromptSubmit` hook contract.
  - [x] Implement `prompt_injection` output returning top ranked skills (Vault/native paths follow once the vault exists).
- [x] **Codex Hook (`src/hook-settings.ts`):** `init --hook codex` merges a `UserPromptSubmit` command hook into `~/.codex/hooks.json` (same event JSON and plain-stdout context contract as Claude Code, verified against the official Codex hooks docs 2026-12-07). Codex additionally requires the user to trust the hook via `/hooks`; `doctor` has a `hook (codex)` check that executes the wired command.
- [x] **OpenCode Adapter (`src/opencode-hook.ts`):** `init --hook opencode` installs a local plugin package (`~/.config/opencode/plugins/hey-hi-hello/`) registering the documented prompt-admission hook (`ctx.session.hook("prompt", …)`, official OpenCode plugin docs fetched 2026-12-07), which runs the same fail-silent `hook` command and appends its hint block. ⚠️ Not yet exercised in a live OpenCode session (smoke test blocked by a managed-service port conflict on the maintainer machine); `direct_api` skill-tool activation and `loaded_verified` reporting are not implemented — the plugin never claims a skill loaded.
- [x] **Cursor & Antigravity Adapters:**
  - [x] Cursor: investigated 2026-12-07 — its `beforeSubmitPrompt` hook output is `{continue, user_message}` only, with no way to inject context, so automatic routing cannot work through it; Cursor stays on the manual entry skill (documented, not an oversight).
  - [x] Antigravity: `PreInvocation` adapter built 2026-12-08 against the official hooks contract (`~/.gemini/config/hooks.json`, JSON `injectSteps`); verified end-to-end at CLI level (install, execute, dedupe) and live in a real Antigravity session the same day after an app restart (injected hint block pointing at vault paths; hook-state record written). Since then a first-class agent: entry-skill install/discovery/`doctor` include it, and the vault covers its symlink farm including links dangling after the shared store was vaulted (verified on the maintainer machine 2026-12-08: 216 links vaulted, entry kept). The installed hook currently points at the dev `dist/cli.js` until the next release's binary is installed; `init --refresh` repoints it.
- [x] **Recursion Prevention & Idempotency:** Add session-scoped routing state, unique routing event IDs, and bounded re-entry guards so injected prompts never loop. (Built 2026-12-08: marker refusal plus per-session prompt-hash dedupe, 50-injection cap, unique routing event ids, and 7-day state pruning in `~/.hey-hi-hello/hook-state/`; installs were already idempotent. See `docs/VERIFICATION.md`.)
- [x] **Failure Recovery:** Ensure hook or ranking errors report cleanly and allow the host agent to proceed with the user's original task. (The hook is fail-silent: it prints nothing and exits `0` on any error.)

### Exit Criteria
- Automatic routing fires before substantive coding in real Claude Code and OpenCode sessions without infinite recursion. (Claude Code ✅ verified in a headless session; Codex ⚠️ contract-verified and doctor-executed, live session not yet run; OpenCode ⚠️ implemented against the documented API, live-session verification pending; Antigravity ✅ live-verified 2026-12-08 after an app restart — injected hint block from vault paths with a hook-state record; marker refusal + session dedupe/cap now in place.)
- `hey-hi-hello status` accurately reports verified capabilities per installed agent. (⚠️ `doctor` now reports per-adapter hook checks — `hook`, `hook (codex)`, `hook (opencode)`, `hook (antigravity)` — but `status` does not yet surface adapter capabilities.)
- Zero false `"loaded_verified"` claims across all adapters. ✅ (No adapter implements `direct_api`, and none claims verified loading.)

---

## 5. Phase 3 — Evaluation, Benchmarks & Optimization

**Objective:** Measure ranking quality objectively and tune the engine before public release.

### Tasks
- [x] **Fix-plan eval (`tests/eval/`):** 50 prompts over 28 synthetic skills; `npm run eval` reports top-1/top-3 and lists misses. Current: **96% top-1/top-3** (48/50) on the tuning set, target 85% met; **33%** (10/30) on the held-out set (`tests/eval/heldout/`, written blind and never tuned against), below target — mostly empty results where messy phrasing scores under the floor. `rank --json`/`explain` expose `nearMisses` so those empties are diagnosable.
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
- **Discovery Coverage:** 100% of valid fixture and configured paths. (⚠️ Covered by scanner fixture tests, not by a standalone coverage metric.)
- **Zero regressions** in privacy (zero external network calls) and read-only scanning guarantees. ✅ (Precise claim, enforced by a src-wide no-fetch/http guard test: hey-hi-hello never uses the network on its own; only the opt-in `update` command spawns npm, and only when run. `scan`/`rank` remain read-only.)

---

## 6. Phase 4 — Distribution, CI & Public Release (`v1.0.0`)

**Objective:** Ship a clean, cross-platform npm package and GitHub release at `https://github.com/zvirox/hey-hi-hello`.

### Tasks
- [x] **Tarball Hygiene:** `package.json` `"files": ["dist", "SKILL.md", "README.md", "LICENSE"]` keeps `docs/` and `tests/` out of npm downloads; `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` stay GitHub-only, and the CI pack job fails if that changes.
- [x] **Cross-Platform CI (GitHub Actions):** `.github/workflows/ci.yml` runs `biome check`, `tsc --noEmit`, and `vitest run` on Ubuntu and Windows against Node 20.x and 22.x, and on macOS (Intel image `macos-15-intel`) against 22.x; every job green since the matrix first ran.
- [x] **Dual Install Verification:** `npm install hey-hi-hello` on Linux verified from the published registry: 0.2.0 installs into an isolated global prefix, `--version` prints, `update --check` detects the npm-global install, `init --yes` writes the (version-stamped) entry skill into a scratch `HOME`, and `doctor` passes its entry-skill checks. Still open: `npx skills add zvirox/hey-hi-hello -g`, and a real install on macOS and Windows hardware.
- [x] **Public Documentation:** `README.md` (quick start, vault guide, agent matrix), `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md` all present and linked from the README.
- [x] **Automated Release:** `.github/workflows/release.yml` publishes from a trusted publisher on a GitHub Release with `npm publish --provenance`; no npm token is stored in the repo. The trusted publisher is attached at npmjs.com (GitHub Actions, `zvirox/hey-hi-hello`, `release.yml`, environment `release`) and was validated by the `v0.1.1` publish on 2026-12-07; `v0.2.0` shipped the same way the same day, so `latest` is served through OIDC.
- [x] **Update Mechanism (`src/update.ts`, fix3):**
  - [x] Entry-skill version stamp + `doctor` `entry skill version` freshness check (warns with the `init --refresh` fix).
  - [x] `init --refresh`: offline re-render of already-installed entry skills and already-wired hook commands; unstamped copies backed up first; never installs into a new agent.
  - [x] Vault manifest migration chain: older manifests migrate (backed up, atomic), newer ones refused with an update hint.
  - [x] `hey-hi-hello update` (`--check`/`--dry-run`/`--yes`/`--tag`): install-method detection, exact-version upgrade for npm-global installs, verification with the new binary, refresh from the new binary, rollback line; other methods get manual instructions. Lazy-loaded; no other command touches the network.

### Exit Criteria
- Green CI across Linux, macOS, and Windows. ✅
- Both `npx` installation paths work out of the box on a clean machine. ⚠️ `npm install` and `npx hey-hi-hello` verified on Linux from the registry (the latter from a clean directory, prints the version); the `npx skills add` path and real macOS/Windows hardware installs are still open.
- `v1.0.0` published to npm and GitHub Releases. ❌ Currently at 0.2.0, published ahead of schedule; 1.0.0 waits on the Phase 2/3 exit criteria.

---

## 7. Definition of Done (Per Feature)

A feature or phase task is complete only when:
1. TypeScript compiles cleanly under `strict: true` and passes `biome check`.
2. Unit and integration tests pass via `vitest run`.
3. Non-TTY / CI behavior and error paths are explicitly tested.
4. No source skill files are modified outside opt-in `vault` commands.
5. Documentation (`README.md` or `docs/`) reflects any CLI flag or config changes.
