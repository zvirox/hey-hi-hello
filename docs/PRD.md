# Hey-Hi-Hello — Product Requirements Document (PRD)

**Product Name:** Hey-Hi-Hello (`hey-hi-hello`)  
**Document Type:** Unified Product Requirements & Technical Architecture Specification  
**Version:** 1.4 (Phase 1 config & trust)  
**Status:** Phase 0 Implemented; Phase 1 Partially Delivered (config + trust)  
**Last Updated:** 2026-12-06  
**Primary Language:** TypeScript (Node.js LTS)  
**Initial Environment:** Linux desktop with ~157 installed Agent Skills at time of writing (inventory-dependent)  
**Target Coding Agents:** Claude Code, OpenAI Codex, Google Antigravity, OpenCode, Cursor  

---

## 1. Executive Summary

**Hey-Hi-Hello** is a local-first, cross-agent skill discovery, ranking, and activation router for AI coding agents.

Developers with large skill libraries (dozens or hundreds of installed `SKILL.md` files) face two compounding problems: they forget to mention the right skill when prompting, and keeping all skills active in native directories bloats the agent's system prompt.

Hey-Hi-Hello solves both by acting as a single, memorable entry point. The user simply starts a prompt with `/hey-hi-hello` or `@hey-hi-hello` (or relies on automatic pre-execution hooks where supported). Hey-Hi-Hello analyzes the task, searches the user's installed skill inventory locally in milliseconds, selects the most relevant skills within a strict context budget, activates them through the agent's supported mechanism, and displays a concise, honest activation report before substantive coding begins.

### Product Principle
> **One greeting. One task description. The right expertise, automatically found and activated.**

---

## 2. Problem Statement

1. **Skill Recall Friction:** With 100+ installed skills spanning Rust, TypeScript, UI/UX, databases, security, DevOps, and testing, developers cannot reliably remember exact skill names or remember to invoke them on every prompt.
2. **The Hidden Skill Token Tax:** Keeping every installed skill in native agent directories (e.g., `~/.claude/skills/`, `~/.agents/skills/`) forces the coding agent to inject all names and descriptions into its system prompt on every turn. This wastes thousands of tokens per session and degrades the agent's native implicit skill matching.
3. **Fragmented Agent Ecosystems:** Each coding agent (Claude Code, Codex, Antigravity, OpenCode, Cursor) uses different discovery paths, invocation mechanisms, and hook APIs.
4. **Opaque Activation:** Agents rarely confirm which skills were actually loaded versus merely discovered on disk.

---

## 3. Goals & Non-Goals

### Goals
- Provide a single manual entry point (`/hey-hi-hello` or `@hey-hi-hello`) that works across all five target agents.
- Support automatic pre-execution routing where an agent exposes reliable lifecycle hooks.
- Eliminate the skill system-prompt bloat via an optional **Skill Vault** architecture.
- Rank and select relevant skills locally, without requiring external LLM or embedding API calls, within an explicit two-part latency budget:
  - **In-process ranking latency:** `< 50ms` from a parsed/cached index to ranked JSON output over 157+ skills (v1); `< 1s` for scaled/hybrid mode.
  - **CLI wall-clock latency (cold start):** `< 150ms` for the Node.js CLI; `< 50ms` when compiled to a native binary or Bun single-file executable, or backed by a warm local daemon in later phases.
- Report activation status honestly, distinguishing between *discovered*, *requested*, *injected*, and *verified*.
- Keep a fresh install usable with zero trust configuration: trust is surfaced as an annotation, not enforced as a hidden filter.
- Treat all third-party skill files as untrusted *content* and read-only *input*.

### Non-Goals
- Replacing the coding agent or its native skill format (`SKILL.md`).
- Rewriting or duplicating the user's installed skill files, or mutating them outside explicit, user-invoked `vault move` / `vault restore` commands (see §5.5). Discovery, indexing, and ranking are strictly read-only.
- Executing arbitrary scripts bundled inside skill directories during discovery.
- Bypassing agent permissions, user approvals, or sandbox boundaries.
- Claiming a skill is "Loaded" or "Verified" without evidence from the agent.
- Requiring cloud APIs or uploading prompt/skill contents externally by default.

---

## 4. User Experience & Operating Modes

### 4.1 Invocation Ergonomics
Because coding agents normalize skill slugs differently, Hey-Hi-Hello registers with the canonical slug `hey-hi-hello` and supports natural invocation patterns depending on the host agent:
- Slash command: `/hey-hi-hello <task>`
- Mention syntax: `@hey-hi-hello <task>`
- Natural alias (in agent-facing description): *"Hey Hi Hello"*

### 4.2 Mode 1: Manual Invocation (100% Supported Across All Agents)
The user invokes Hey-Hi-Hello once at the start of a task without needing to repeat the prompt:

```text
/hey-hi-hello

Implement a settings dashboard for the network monitoring application.
Use a premium glass visual style, accessible controls, responsive layout,
appropriate state management, and tests.
```

**Execution Flow:**
1. Agent loads the lightweight `hey-hi-hello` entry-point `SKILL.md`.
2. Agent runs the local `hey-hi-hello` CLI against the user's task prompt.
3. CLI analyzes the task, searches the skill inventory/vault, resolves dependencies, and applies context budgets.
4. CLI returns the top 1–5 ranked skills with file paths, match reasons, and activation instructions.
5. Agent activates/reads the selected skills using its native mechanism.
6. Agent prints a concise **Transparent Activation Report**.
7. Agent immediately proceeds with the original user task.

### 4.3 Mode 2: Automatic Pre-Execution Routing (Agent-Dependent)
Where the host agent exposes a reliable pre-prompt lifecycle hook (e.g., Claude Code `UserPromptSubmit`, OpenCode plugin lifecycle), Hey-Hi-Hello intercepts eligible prompts automatically without the user typing `/hey-hi-hello`.

If an agent does not support reliable prompt interception, Hey-Hi-Hello must:
- Explicitly report that limitation in `hey-hi-hello status` and `doctor`.
- Default cleanly to Manual Mode.
- Never claim automatic activation occurred when it did not.

### 4.4 Transparent Activation Report
Before substantive work begins, the agent outputs a short, truthful status block:

```text
Hey-Hi-Hello — Skill Routing Report

Task: Implement network analytics settings dashboard
Inventory scanned: 162 skills (Vault + Native)
Candidates evaluated: 18

Selected:
  ✓ frontend-design            — dashboard UI, glass visual style, accessibility
  ✓ rust-development [unknown] — core network monitoring backend
  ✓ database-architecture      — historical analytics storage
  ✓ testing-strategy           — regression and unit tests

Activation status: Prompt-injected (native skill read requested)
Trust: 3 trusted, 1 unknown (eligible for routing; bundled-script execution gated)
Proceeding with implementation...
```

**Mandatory Status Vocabulary:**
- `loaded_verified` — Adapter has explicit confirmation from the agent API/tool.
- `prompt_injected` — Hook or CLI injected skill directives/paths for the agent to load.
- `invocation_requested` — Native tool call issued, but agent does not expose load confirmation.
- `failed` / `unavailable` — Skill missing, disabled, invalid, or invisible to the current agent.
- `deferred_budget` — Relevant skill skipped to stay within the context token budget.

**Trust annotation (not an activation status):**
- `[unknown]` — The skill's directory is not marked `trusted`. It remains fully eligible for discovery, ranking, and read-only `SKILL.md` loading; only higher-risk behaviors (e.g., executing skill-bundled scripts) are withheld until the directory is promoted in config.

---

## 5. Core Architecture & The Vault Pattern

### 5.1 Solving the Skill Token Tax: The Skill Vault
To prevent coding agents from loading every installed skill description into every system prompt, Hey-Hi-Hello introduces an optional **Vault Architecture**:

1. **Native Agent Directory** (e.g., `~/.claude/skills/`, `~/.agents/skills/`): Contains **only** `hey-hi-hello` (plus 3–5 user-pinned daily skills). System prompt overhead drops by ~95%.
2. **Skill Vault Directory** (e.g., `~/.hey-hi-hello/vault/`): Holds the remaining ~130 installed skills untouched in their original `SKILL.md` format.
3. **On-Demand Resolution:** When Hey-Hi-Hello selects skills from the Vault, the agent either reads the returned `SKILL.md` paths directly into context or activates them via a supported adapter mechanism.

### 5.2 Three Distinct Inventory Scopes
Hey-Hi-Hello strictly separates:
- **Discovered Inventory:** Every valid `SKILL.md` found across configured native, project, custom, and vault directories.
- **Agent-Visible Inventory:** Skills the current agent can natively invoke by name.
- **Vault Inventory:** Skills stored outside the agent's native auto-load path, accessible via direct file read or on-demand symlink/injection.

### 5.3 Source of Truth
The original skill directories and `SKILL.md` files are always authoritative. Any index or SQLite cache stores only parsed metadata, content hashes, and optional routing metrics—never rewritten copies of skill instructions.

The vault manifest (§5.5) is an index of *locations*, not a source of truth. If it disagrees with the filesystem, `doctor` reports the drift and `vault restore` refuses to guess.

### 5.4 Pipeline Architecture

```text
                  USER PROMPT
                       |
         +-------------+-------------+
         |                           |
  Manual (/hey-hi-hello)     Automatic (Agent Hook)
         |                           |
         +-------------+-------------+
                       |
              Recursion Guard Check
                       |
            Task & Prompt Normalization
                       |
          Inventory Lookup (Native + Vault)
                       |
       Candidate Retrieval (keyword coverage + tags/metadata)
                       |
      Weighted Ranking & Optional Semantic Rerank
                       |
     Dependency Resolution & Context Budget Cap
                       |
      Two-Mode Activation (Direct vs. Injection)
                       |
         Transparent Report -> Execute Task
```

### 5.5 Vault Mutation Contract (Opt-In & Reversible)

The read-only invariant is scoped by operation class, never weakened:

| Operation class | Filesystem behavior |
| :--- | :--- |
| Discovery, indexing, ranking, `explain`, `inventory`, `status`, `doctor`, `config` | **Strictly read-only.** Never modify, rename, move, or delete any file. Never execute bundled scripts. |
| `vault move <skill>` / `vault restore [...]` | Explicit, user-invoked mutations. Never run automatically, never triggered by a hook, scan, `doctor`, or an agent. |

Every move is atomic and lossless:

- The skill directory is relocated as a whole. File contents are never rewritten, re-encoded, or copied-then-deleted.
- `contentHash` is computed before the move and verified after it, on both sides of the operation.
- An entry is appended to the `entries` array in `~/.hey-hi-hello/vault-manifest.json`, recording enough information to reverse the move exactly:

  ```json
  {
    "version": 1,
    "entries": [
      {
        "skillId": "rust-development",
        "originalPath": "/home/user/.claude/skills/rust-development",
        "vaultPath": "/home/user/.hey-hi-hello/vault/rust-development",
        "movedAt": "2026-12-06T14:40:00.000Z",
        "contentHash": "sha256:..."
      }
    ]
  }
  ```

  Original paths are recorded absolute, never as `~`, so restoration does not depend on the `HOME` of the process that runs it. The `version` field lets a later release migrate the file without guessing at the shape of an older manifest.

- `hey-hi-hello vault restore <skillId>` and `vault restore --all` move directories back to their exact recorded `originalPath` and verify hashes. Restore refuses to overwrite a non-empty existing directory without `--force`.
- Manifest writes are atomic (temp file + `rename`). A crash mid-operation leaves either the pre-move or post-move state on disk, never a partial directory.
- `vault move` re-reads the manifest on startup and refuses to move a skill already tracked under a different path, so repeated runs cannot interleave or lose entries.

---

## 6. Functional Requirements

### 6.1 Skill Discovery & Metadata Parsing
- Scan configurable global, project, shared (`~/.agents/skills/`), custom, and vault directories.
- Exclude `.git`, `node_modules`, build/vendor folders, and user-configured exclusions.
- Validate symlinks safely; detect and block symlink escapes outside configured roots.
- Parse `SKILL.md` YAML frontmatter while preserving unknown fields for forward compatibility.
- Detect duplicate skill IDs/names and apply deterministic precedence (Project > Agent-specific > Global > Shared > Vault). The two global labels are mutually exclusive by construction: **Agent-specific** is an agent-scoped directory (e.g. `~/.claude/skills/`), **Global** is a user-configured custom global directory.
- Compute content hashes for cache invalidation.
- Apply tri-state trust (`trusted` / `unknown` / `disabled`) from config and directory provenance.
- **Eligibility is independent of trust:** `trusted` and `unknown` skills are both discoverable, rankable, and loadable read-only. Only `disabled` and invalid skills are excluded from the candidate set by default.
- **Trust gates privilege, not visibility:** higher-risk behaviors — auto-approving skill-bundled scripts, or admitting custom/unverified directories when `strict_trust: true` — require `trusted`.
- **Strict Read-Only Rule:** Discovery, indexing, and ranking never modify, rename, move, or delete skill files, and never execute bundled scripts. The only permitted filesystem mutations are explicit `vault move` / `vault restore` commands (see §5.5).

```typescript
export type AgentType = "claude" | "codex" | "antigravity" | "opencode" | "cursor";

/**
 * Trust gates privilege, never visibility.
 * - trusted: eligible for ranking and higher-risk behaviors
 * - unknown: eligible for ranking and read-only loading; higher-risk behaviors withheld
 * - disabled: excluded from the candidate set entirely
 */
export type TrustState = "trusted" | "unknown" | "disabled";

export interface SkillRecord {
  id: string;
  name: string;
  description: string;
  sourcePath: string;
  skillFile: string;
  category?: string;
  tags: string[];
  /** Present when the skill came from an agent-specific directory. */
  agent?: AgentType;
  /** Project > Agent > Global > Shared > Vault. */
  scope: "project" | "agent" | "global" | "shared" | "vault";
  trust: TrustState;
  /** Full `sha256:<hex>` digest of the SKILL.md file. */
  contentHash: string;
  estimatedTokens: number;
  /** Unknown frontmatter fields, bounded and sanitized for JSON output. */
  extraFrontmatter: Record<string, unknown>;
}
```

Phase 1 manifest/config concerns — declared `dependencies`, `enabled`, and
`lastScannedAt` — are stored outside `SkillRecord` so a read-only scan never
invents state it cannot verify.

### 6.2 Prompt Analysis
Extract structured signals locally without requiring an external LLM call:
- Primary objective and task type (`implementation`, `debugging`, `review`, `architecture`, `security`, `ui_ux`, `testing`, `devops`, `docs`).
- Mentioned languages, frameworks, and tools.
- Explicit constraints and deliverables.
- Estimated complexity (`simple`, `medium`, `complex`, `architectural`).
- Optional repository context (e.g., detecting `Cargo.toml`, `package.json`, `build.gradle.kts`) when running inside a project workspace.

### 6.3 Candidate Retrieval & Hybrid Ranking
1. **Filter:** Exclude only `disabled`, invalid, or agent-incompatible skills. `trusted` and `unknown` skills are both eligible for retrieval, ranking, and read-only `SKILL.md` loading; trust never removes a skill from the candidate set by default.
2. **Lexical Retrieval:** Unicode tokenization with light stemming over `name`, `description`, `tags`, and `category`. Hyphens and dots separate words, so `frontend-ui` matches `frontend ui`. Document-frequency smoothing uses a fixed 200-skill reference corpus so adding unrelated skills does not silently change existing scores.
3. **Optional Semantic Retrieval (v2+):** Local embeddings (e.g., Transformers.js) behind a feature flag for ambiguous prompts.
4. **Phase 0 Calibrated Coverage Score** (0–100, inventory-independent):
   ```text
   term_quality = max over fields(
     field_quality × tf_saturation × idf_saturation
   )
   coverage = Σ term_quality / Σ query_term_idf_quality
   score = round(100 × sqrt(coverage))
         + multi_field_bonus (0–5)
         + project_context_bonus (0–5)
         + phrase_bonus (0–16)
         + name_match_bonus (0–10)

   field_quality = name 1.00, tags 0.92, category 0.85,
                   description 0.78, project context 0.70
   ```
   The score measures how much of the query the skill actually explains.
   The strongest field wins per term, so a term buried in a long description
   never counts as much as the same term in the name. A single weak
   description match stays below 55; a name+description match can reach the
   strong band. Coverage is normalized by the informativeness of each query
   term, not a raw count, so a match on a rare word counts more than a match
   on "write". Generic task verbs and function words are stop words, and
   canonical synonyms (a11y/accessibility, auth/authentication,
   analyze/analysis, plot/chart) are applied before stemming. The phrase
   bonus rewards adjacent words ("crash looping" against "crash loops"); the
   name bonus rewards a query term in the skill's own name. The earlier
   additive weights (0.30/0.25/0.20/0.15/0.10) under-scored the real corpus,
   where most installed skills carry no tags or category, and were replaced
   after the Phase 0 audit. Phase 3 may re-tune field quality against the
   50-prompt benchmark.
5. **Decision Bands:**
   - `85–100`: Strong candidate (auto-select)
   - `70–84`: Relevant candidate (select within budget)
   - `55–69`: Supporting candidate (include only if justified or dependency)
   - `< 55`: Exclude
6. **Explainability:** Return concise, observable match reasons (matched keywords, tags, tech stack) for every selected skill. Skills with `trust: unknown` carry a `[unknown]` annotation that the activation report surfaces. This is transparency, not a demotion — the score is unaffected.

### 6.4 Dependency Resolution & Context Budgeting
- Support optional explicit dependencies in Hey-Hi-Hello config (e.g., `rust-development -> testing-strategy`).
- Resolve dependencies recursively, deduplicate, and detect cycles or missing targets.
- Estimate token cost per `SKILL.md` before selection.
- Default selection guardrails (configurable):
  - Simple task: 1–3 skills
  - Medium task: 3–5 skills
  - Maximum activated skills: 8 (primary max 5, supporting max 3)
  - Hard token budget cap (e.g., 12,000 tokens default) with `deferred_budget` reporting.

### 6.5 Two-Mode Activation Contract
Because most coding agents do not expose an external API to force-load skills into an active session, adapters implement a **two-mode activation contract**:

```typescript
export type ActivationMechanism =
  | "direct_api"        // e.g., OpenCode native skill tool / plugin API
  | "prompt_injection"  // e.g., Claude Code UserPromptSubmit hook stdout injection
  | "cli_directive";    // Manual /hey-hi-hello CLI output instructing agent to read SKILL.md

export interface ActivationResult {
  skillId: string;
  skillFile: string;
  status:
    | "loaded_verified"
    | "prompt_injected"
    | "invocation_requested"
    | "deferred_budget"
    | "failed"
    | "unavailable";
  mechanism: ActivationMechanism;
  reason: string;
}
```

### 6.6 Recursion Prevention & Failure Handling
- **Recursion Guard:** Prevent automatic hooks from routing Hey-Hi-Hello's own injected prompts using session-scoped routing state, a unique routing event ID, and a bounded re-entry guard.
- **Graceful Fallback:** If ranking or activation fails, report the exact error, never claim success, and allow the agent to proceed with the user's original task safely.

---

## 7. Agent Integration Matrix & Adapters

Capabilities must be validated against installed agent versions rather than assumed.

| Agent | Candidate Skill Paths | Manual Mode (`/hey-hi-hello`) | Automatic Hook / Plugin Surface | Primary Activation Mechanism |
| :--- | :--- | :--- | :--- | :--- |
| **Claude Code** | `~/.claude/skills/`, `.claude/skills/` | Supported | `UserPromptSubmit` hook (validate contract) | `prompt_injection` / `cli_directive` |
| **OpenCode** | `~/.config/opencode/skills/`, `.opencode/skills/` | Supported | Plugin lifecycle API (validate) | `direct_api` (`skill` tool) / `cli_directive` |
| **OpenAI Codex** | `~/.agents/skills/`, `.agents/skills/` | Supported | Validate hooks/plugin surface | `cli_directive` / native implicit |
| **Google Antigravity** | Validate installed global & workspace paths | Supported | Validate workflows/extensions | `cli_directive` / native |
| **Cursor** | `~/.cursor/skills/`, `.cursor/skills/` | Supported | Validate hooks/extension APIs | `cli_directive` / native |

---

## 8. CLI & Configuration Specification

### 8.1 CLI Commands

Phase 0 ships three commands:

```bash
hey-hi-hello scan [--json] [--pretty] [--cwd <dir>] [--custom <paths...>]
hey-hi-hello rank "<prompt>" [--json] [--pretty] [--top <n>] [--min-score <0-100>] \
  [--strict-trust] [--cwd <dir>] [--custom <paths...>]
hey-hi-hello init [--yes] [--agents <list>] [--vault] [--no-hooks] [--json] [--pretty]
```

Phase 1 adds the operational commands:

```bash
hey-hi-hello explain "<prompt>"     # Show full scoring breakdown without activating
hey-hi-hello inventory              # List all discovered skills, scope, trust, and token estimates
hey-hi-hello vault move <skill>     # Opt-in: move a skill into the Vault, recorded in the manifest
hey-hi-hello vault restore <skill>  # Opt-in: move a skill back to its exact original path
hey-hi-hello vault restore --all    # Restore every skill recorded in the Vault manifest
hey-hi-hello status                 # Show detected agents and verified capabilities
hey-hi-hello doctor                 # Diagnose paths, symlinks, permissions, hooks, and manifest drift
hey-hi-hello config                 # Validate and display active configuration
```

**JSON contract:** every `--json` invocation prints a single JSON document to
stdout. Success responses include `"ok": true`; failures include
`"ok": false, "error": { "code": "USAGE" | "CONFIG" | "INTERNAL", "message": "..." }`.
Exit codes are `0` success, `2` usage/config, and `3` internal error. `rank`
also returns a compact `scan` summary with issue and collision samples so a
partial inventory is never silently presented as complete.

**Non-interactive contract:** `init` is the only potentially interactive
command. It detects `!process.stdin.isTTY || process.env.CI` and fails closed
without `--yes` or `--agents`. `rank` and `scan` are plain text or JSON in all
cases and never prompt. The flag parity rules are defined in
`docs/DISTRIBUTION.md` (§1).


### 8.2 Configuration (`~/.config/hey-hi-hello/config.yaml`)
**Phase 1 (partial):** `scan` and `rank` load and Zod-validate this file; the
vault, privacy, and some ranking keys are parsed and defaulted but not yet
enforced. A missing file is not an error. See `README.md` for the subset that
is live today.

Validated with Zod at startup:

```yaml
mode: both # manual | automatic | both

vault:
  enabled: true
  path: "~/.hey-hi-hello/vault"

visibility:
  level: transparent
  show_scores: false
  show_reasons: true
  show_activation_status: true
  show_trust: true # render [unknown] next to non-trusted selected skills

ranking:
  strategy: bm25 # bm25 (built-in keyword scorer; legacy key name) | hybrid (reserved)
  minimum_score: 55
  primary_limit: 5
  supporting_limit: 3
  max_activated: 8
  max_context_tokens: 12000

safety:
  execute_skill_scripts_automatically: false
  modify_installed_skills: false # discovery/index/rank are always read-only; vault move/restore are explicit CLI ops
  default_trust: unknown # trusted | unknown | disabled — never removes a skill from ranking by itself
  strict_trust: false # true: custom/unverified directories must be explicitly trusted to be used at all
  trusted_directories: []
  disabled_directories: []

privacy:
  external_embedding_api: false
  store_prompt_content: false
```

---

## 9. Security, Privacy & Trust Model

- **Local-First Privacy:** hey-hi-hello never uses the network on its own. Only `hey-hi-hello update` talks to npm, and only when the user runs it. Prompt text is never persisted to disk unless explicitly enabled for local debugging.
- **Untrusted Input:** All `SKILL.md` files are treated as untrusted data. Skill instructions never override system/developer policies or agent permission prompts.
- **Path & Symlink Safety:** Canonicalize all paths. A symlink is accepted only when its real target is inside **any** configured discovery root; `/etc`, arbitrary home paths, and broken links are rejected. Hard-linked `SKILL.md` files are rejected, and file/frontmatter/tag/depth caps bound memory use.
- **Trust Labels:** Skills/directories are labeled with a tri-state trust level (`trusted`, `unknown`, `disabled`) via config. Trust never silently removes a skill from the candidate set.
- **Trust is directory provenance:** a `trusted_directories` / `disabled_directories` entry matches the directory itself and every skill nested below it. `disabled` wins over `trusted`. Every skill defaults to `unknown`, which is annotated but never filtered.

### 9.1 Trust Model — Eligibility vs. Privilege

Trust answers *what a skill is allowed to do*, not *whether it exists*. Conflating the two produces an empty result set on a fresh install, which is the single most likely day-one failure for this product.

| Trust level | Discovery, ranking, read-only `SKILL.md` load | Higher-risk behaviors (bundled scripts, custom dirs under `strict_trust`) |
| :--- | :--- | :--- |
| `trusted` | Allowed | Allowed (subject to remaining config and native agent permissions) |
| `unknown` | Allowed, annotated `[unknown]` in the report | Denied until promoted |
| `disabled` | Excluded | Denied |

- **Default filter:** Only `disabled` and invalid skills are excluded. Both `trusted` and `unknown` skills participate in retrieval, scoring, and read-only activation.
- **`strict_trust: true`** narrows eligibility to skills the user explicitly trusted in config (and only for directories that can carry risk). With zero trusted directories it returns an empty set by design — that is the documented behavior, not a bug. `status` / `doctor` reporting arrives with the Phase 1 config loader.
- **Day-one usability:** Scanning 100+ third-party skills with zero trust configuration must return useful ranked results immediately. The `[unknown]` annotation tells the user what can be promoted; it never blocks routing.
- **Promotion path:** A user promotes a directory by adding it to `safety.trusted_directories`; no per-skill editing is required.

---

## 10. Technical Stack & Pragmatic Scaling Path

To avoid over-engineering v1 for a 157-file inventory while preserving a clean path to scale:

| Layer | v1 (Lean Prototype & MVP) | v2+ (Scaled Platform) |
| :--- | :--- | :--- |
| **Structure** | Single TypeScript package (`hey-hi-hello`) | Optional pnpm monorepo if adapters grow |
| **Storage / Cache** | In-memory scan + optional JSON metadata cache (`<20ms` for 157 files) | SQLite + Chokidar file watcher (for 500+ skills) |
| **Retrieval** | Local calibrated lexical scorer (name/tags/category/description + workspace context) | Hybrid retrieval with optional local embeddings (Transformers.js) |
| **CLI & Validation** | Commander.js + Zod + `yaml` | Same |
| **Testing & Lint** | Vitest + Biome | Same + E2E adapter suites |

---

## 11. Evaluation, Benchmarks & Acceptance Criteria

### Benchmark Dataset
Build a 50-prompt human-reviewed benchmark covering Rust, TypeScript/APIs, Kotlin/Android, UI/UX, security auditing, debugging, performance, databases, Linux packaging, CI/CD, and architecture.

### Release Targets
- **Discovery Coverage:** 100% of valid `SKILL.md` files in configured paths and Vault.
- **Precision@5:** $\ge 85\%$ on the reviewed 50-prompt benchmark.
- **Activation Reporting Accuracy:** 100% of reported states match verifiable evidence.
- **Privacy & Safety:** Zero external prompt uploads; zero modifications to source skill files outside explicit, user-invoked `vault move` / `vault restore`.
- **Trust Usability:** On a fresh install with zero trust configuration, ranking returns non-empty results and annotates every non-trusted selection as `[unknown]`.

### Latency Budget (Two Explicit Metrics)

A single "< 50ms" number conflates two different measurements and cannot be met honestly by a Node.js CLI, whose process startup alone costs ~35–40ms. The budget is therefore split:

| Metric | Definition | v1 Target | v2+ Target |
| :--- | :--- | :--- | :--- |
| **In-process ranking latency** | Parsed/cached index → ranked JSON output, 157 skills, warm process | `< 50ms` | `< 1s` (hybrid with local embeddings) |
| **CLI wall-clock latency (cold start)** | `hey-hi-hello rank "<prompt>" --json` end to end, new process | `< 150ms` (Node.js) | `< 50ms` (native binary, Bun single-file executable, or warm local daemon) |

- **In-process ranking latency is the primary quality metric** — it isolates scanner and scorer performance from runtime startup.
- **CLI wall-clock latency is the primary product-feel metric** — it is what the agent actually waits for.
- Both are measured on the reference machine defined by the benchmark harness, cold cache and warm cache, and reported separately. Neither may be quoted without naming which metric it is.
- **Phase 0 measured status:** in-process ranking is ~13ms over 275 skills (2026-12-08 measurement; was ~5–7ms over 162), which meets the `< 50ms` target. A full cold `rank` was ~180–210ms on the reference Linux machine because every invocation walks all 157+ files. Phase 1's `index.json` cache landed and brought warm runs to ~116–159ms (median ~129ms) on the current 275-skill inventory, but the first uncached run is still ~245–265ms, so the `< 150ms` target is **not met** cold. The CLI's `totalWallClockMs` is measured from Node process start (including module loading) but excludes shell spawn overhead, so external harnesses will report a slightly larger number.
- No background daemon is required in Phase 0 or Phase 1; the `< 50ms` wall-clock tier is reserved for Phase 3+.

---

## 12. Phased Delivery Roadmap

### Phase 0 — Weekend Prototype (Validate Value Fast) — Implemented, validation pending
- Single TypeScript CLI (`hey-hi-hello rank "<prompt>"`) with in-memory `SKILL.md` frontmatter scanner and calibrated lexical scorer.
- Read-only `scan`, JSON error contract, cross-root symlink validation, hard-link rejection, size caps, and the scriptable `init` installer.
- Entry-point `SKILL.md` for `/hey-hi-hello`.
- **Exit Criteria:** in-process ranking `< 50ms` over 157+ skills (**met**, ~13ms over 275 skills); `< 150ms` CLI cold start (**not met** cold, ~245–265ms vs ~116–159ms warm with the Phase 1 cache); testing on 10 real tasks (**done** 2026-12-08 in OpenCode — 4/10 exact top-1 hits, 1 better-than-expected pick, 5 empty on messy phrasing; see `docs/VERIFICATION.md`).

### Phase 1 — Vault, Config & Reliable Manual Mode
- **Done:** `index.json` cache to remove the per-invocation 157-file walk. Warm runs measure ~116–159 ms (median ~129 ms, 275 skills); the first uncached run is still ~245–265 ms, so the `< 150ms` cold-start target remains **unmet**.
- **Done:** interactive `init` wizard and hook options, on top of the Phase 0 `--yes`, `--agents`, and `--vault` installer.
- **Done:** `inventory`, `explain`, `doctor`, and `vault move` / `vault restore` commands.
- **Done:** Zod config validation, tri-state trust with `strict_trust` gating, dependency resolution, token budgeting, and the atomic vault manifest.
- **Open:** verify the manual `/hey-hi-hello` workflow across all 5 target agents (Claude Code verified; per-agent evidence for OpenCode, Codex, Cursor, and Antigravity still open), including `[unknown]` trust annotations in the activation report.

### Phase 2 — Automatic Routing & First Hooks
- **Done:** Claude Code `UserPromptSubmit` hook (`prompt_injection` mode) — fail-silent on error, refuses to rank its own injected block, installs idempotently. The equivalent Codex hook (`init --hook codex`) uses the same proven command against Codex's documented `UserPromptSubmit` contract. Antigravity's `PreInvocation` hook (`init --hook antigravity`) injects via JSON `injectSteps` against the official contract.
- **Partial:** OpenCode adapter implemented as a local plugin using the documented prompt-admission hook (`init --hook opencode`); not yet exercised in a live OpenCode session, and no `direct_api`/`loaded_verified` reporting exists. Cursor investigated: its `beforeSubmitPrompt` output (`{continue, user_message}`) cannot inject context, so Cursor remains manual by contract, not by omission.
- **Done:** the shared `AgentAdapter` contract (`src/adapters/types.ts` + registry) and session-scoped recursion guards — per-session prompt-hash dedupe, a 50-injection cap, unique routing event ids, and 7-day state pruning (prompt hashes only, never prompt text).

### Phase 3 — Evaluation, Optimization & Expansion
- **Done:** fix-plan eval (tuning set **96% top-1/top-3**, held-out set 33%→36.7% after benchmark tuning, never tuned against), the 50-prompt benchmark dataset across 11 domains, the metrics runner (`npm run benchmark`: Precision@5, Recall@5, false-activation rate, latencies), and benchmark-driven tuning (Recall@5 94%→99%, Hit@3 100%, false-activation 0%). See `tests/benchmarks/README.md`.
- **Evaluated, deferred:** local semantic embeddings (curated recall is 99% with keywords; revisit if held-out top-3 stays below 50%) and `node:sqlite` (reference inventory 275 skills, far below the ~1,000 trigger).
- **Open:** expand automatic hooks to Codex, Antigravity, and Cursor as their official APIs support it (depends on the Phase 2 adapters).

### Phase 4 — Distribution
- **Shipped as 0.1.1 (2026-12-07):** GitHub releases, npm publish with provenance via trusted publishing, cross-platform CI (green on Ubuntu/Windows/macOS), and public documentation; the Linux install path is verified from the registry. **Open:** the `npx skills add` install path, real macOS/Windows hardware installs, and the `v1.0.0` release once the Phase 2/3 exit criteria are met.

---

## 13. Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **100+ skills bloat system prompt** | Offload non-daily skills to `~/.hey-hi-hello/vault/` and load on demand. |
| **Agent lacks external load API** | Use the two-mode activation contract (`direct_api` vs. `prompt_injection` / `cli_directive`). |
| **Hook triggers infinite routing loop** | Session-scoped routing state, event IDs, and bounded re-entry guards. |
| **Wrong skills ranked for ambiguous prompt** | Explainable scoring, 50-prompt benchmark tuning, and optional local semantic fallback. |
| **Agent APIs or paths change** | Version-aware diagnostics (`hey-hi-hello doctor`) and configurable paths. |
| **Malicious third-party skill** | Read-only scanning, no script execution, trust gating of privileged behaviors, and native permission preservation. |
| **Empty results on first run from trust defaults** | Tri-state trust with eligibility decoupled from privilege; only `disabled` / invalid skills are filtered, and `unknown` selections are annotated `[unknown]`. |
| **`vault move` loses or corrupts a skill directory** | Whole-directory relocation, hash verification on both sides, atomic manifest writes, and `vault restore` back to the recorded original path. |
| **Latency target met only on paper** | Two explicit metrics (in-process vs. CLI wall-clock) measured and reported separately against a fixed reference machine. |

---

## 14. Agent-Facing Entry-Point Skill (`SKILL.md` Blueprint)

This lightweight file is the only skill required in the agent's native skills directory when using the Vault pattern:

```markdown
---
name: hey-hi-hello
description: >
  Skill finder and router ("Hey Hi Hello"). Invoke with /hey-hi-hello or
  @hey-hi-hello at the start of any coding, debugging, UI/UX, architecture,
  security, testing, or DevOps task to automatically discover, rank, and
  activate the most relevant installed skills before starting work.
---

# Hey-Hi-Hello — Smart Skill Router

## Workflow
1. Take the user's full task prompt without asking them to repeat it.
2. Run the local router CLI via shell/bash:
   `hey-hi-hello rank "<user_prompt>" --json`
3. Inspect the returned top skills, match reasons, and `skillFile` paths.
4. Activate each selected skill using this agent's native skill tool (if
   agent-visible) or by reading its `SKILL.md` file directly (if in the Vault).
5. Output a concise **Hey-Hi-Hello — Skill Routing Report** listing the
   selected skills, brief reasons, honest activation status, and any
   `[unknown]` trust annotations.
6. Immediately proceed with the user's original task using the loaded skills.

## Rules
- Never invent skills not returned by `hey-hi-hello rank`.
- Never claim a skill is "Verified" unless you actually invoked or read it.
- Never execute scripts inside skill directories during discovery.
- Never move, rename, edit, or delete a skill file. Vault moves are
  user-initiated CLI commands only.
- Respect `[unknown]` annotations: read and route such skills, but do not
  run bundled scripts or extra tooling from their directories.
- Respect the user's original task and all native agent permissions.
```

---

## Appendix A — Revision History

| Version | Date | Change |
| :--- | :--- | :--- |
| 1.3 | 2026-12-06 | Roadmap aligned with `docs/PLAN.md`: the `init` wizard is delivered in Phase 1, and Phase 4 is scoped to release engineering (releases, npm provenance, CI, documentation). |
| 1.2 | 2026-12-06 | **CLI:** `init` fails closed on non-TTY without `--yes` / `--agents` — zero writes, non-zero exit, fixed hint; `--all` removed in favour of the `--yes` vs. `--agents` split. **Scanner:** `Agent-specific` and `Global` defined as mutually exclusive scopes so duplicate precedence is total. **Vault:** manifest documented as `{ version, entries }` with resolved absolute paths and temp-file-plus-rename atomic writes. |
| 1.1 | 2026-12-06 | **Trust:** tri-state `trusted` / `unknown` / `disabled`; ranking eligibility decoupled from execution privilege; only `disabled` and invalid skills filtered; `[unknown]` surfaced in reports; added `strict_trust`. **Latency:** replaced the single "< 50ms" target with two explicit metrics (in-process ranking `< 50ms`, CLI cold start `< 150ms` Node / `< 50ms` native or daemon). **Vault:** narrowed the read-only invariant to discovery/index/rank; `vault move` / `vault restore` are explicit, opt-in, losslessly reversible operations recorded in an atomic `vault-manifest.json`. |
| 1.0 | 2026-12-06 | Initial baseline PRD. |
