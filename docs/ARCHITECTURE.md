# Hey-Hi-Hello — System Architecture

**Repository:** `https://github.com/zvirox/hey-hi-hello`  
**Package:** `hey-hi-hello` (TypeScript / Node.js 20+ LTS)  
**Document Purpose:** Technical architecture reference for contributors, maintainers, and coding agents working on this repository.

---

## 1. Architectural Overview

**Hey-Hi-Hello** is a local-first, zero-native-dependency skill router for AI coding agents. It bridges a user's natural-language task prompt and a large local library of `SKILL.md` files (100+ skills) without requiring cloud LLM calls or bloating the agent's system prompt. Network use requires explicit `update` (npm) or `model install --yes` (Hugging Face and jsDelivr).

The system is built around four core architectural pillars:

1. **Single-Package, Zero-Native-Dependency Core:** One TypeScript package bundled via `tsup` into a fast ESM CLI (`dist/cli.js`), avoiding monorepo overhead and native C++ addons (such as `better-sqlite3`) that break `npx` on Windows.
2. **The Skill Vault Pattern:** Moves selected native entries into a local vault. A shared copy may still appear in the host catalog. The [approved OpenCode pilot](PLAN.md#opencode-skills-on-demand) uses a location-scoped plugin transform and a [host permission check](VERIFICATION.md#opencode-permission-and-rollback-checks) before native attachment.
3. **Two-Mode Activation Contract:** Explicitly distinguishes between agents that support programmatic skill loading (`direct_api`) and agents that require injected instructions or CLI directives (`prompt_injection` / `cli_directive`).
4. **Honest, Read-Only-by-Default Execution:** Discovery and ranking never mutate skill files or execute bundled scripts. Activation reports never claim a skill is "Verified" without evidence.

---

## 2. High-Level Data Flow

```text
                       USER PROMPT
                            |
            +---------------+---------------+
            |                               |
   Manual Invocation                Automatic Integration
   (/hey-hi-hello or                (Agent Lifecycle Hook,
    @hey-hi-hello)                   e.g. UserPromptSubmit)
            |                               |
            +---------------+---------------+
                            |
                   [1. Recursion Guard]
                   (Session ID / Event ID)
                            |
                   [2. Prompt Analyzer]
                   (Tokens, tech, intent)
                            |
                   [3. Inventory Loader]
                   (Phase 1: cached index.json;
                    Phase 0: live read-only scan)
                            |
                   [4. Filter & Ranker]
                   (Exclude disabled/invalid ->
                    Calibrated lexical scorer)
                            |
                   [5. Policy & Budgeting]
                   (Phase 3: dependency resolution +
                    Max skills & Token cap)
                            |
                   [6. Adapter Activation]
                   (Phase 2: direct_api | prompt_injection |
                    cli_directive)
                            |
                   [7. Transparent Report]
                   (JSON / Plain-text output)
                            |
                   HOST AGENT EXECUTES TASK
```

Module view of a single `rank` run:

```mermaid
flowchart LR
    subgraph Discovery
        Roots["Configured roots<br/>project · agent · global · shared · vault"]
        Scanner["scanner.ts<br/>canonical paths, caps, precedence"]
        Parser["parser.ts<br/>frontmatter, BOM, tags, slug id"]
    end
    Config["config.ts<br/>trust from directory provenance"]
    Ranker["ranker.ts<br/>coverage scorer + decision bands"]
    Agent["Coding agent"]

    Roots --> Scanner
    Scanner --> Parser
    Parser --> Ranker
    Config --> Parser
    Ranker -->|"ok: true, selected[]"| Agent
```

---

## 3. Repository & Packaging Architecture

The repository uses a deliberate asymmetry between **runtime discovery artifacts** and **contributor documentation**:

```text
hey-hi-hello/
├── SKILL.md                  # Root entry-point skill (required at root for `npx skills add zvirox/hey-hi-hello`)
├── package.json              # Exposes `bin: { "hey-hi-hello": "./dist/cli.js" }`
├── tsconfig.json             # Strict TypeScript configuration
├── biome.json                # Linter & formatter
├── tsup.config.ts            # Single-file ESM bundle configuration
├── docs/
│   ├── PRD.md                # Product requirements & roadmap
│   ├── ARCHITECTURE.md       # This document
│   ├── DISTRIBUTION.md       # Cross-platform installation & tech stack
│   └── PLAN.md               # Phased delivery plan & task checklist
├── src/
│   ├── cli.ts                # Commander entry point, flags, JSON error contract
│   ├── init.ts               # Scriptable entry-point installer + confirm prompt
│   ├── hook.ts               # Prompt-submit hook command (Claude Code/Codex events; fail-silent context injection)
│   ├── hook-settings.ts      # Merge/remove command hooks in ~/.claude/settings.json or ~/.codex/hooks.json, with backups
│   ├── opencode-hook.ts      # Install/remove the local OpenCode plugin package (prompt-admission hook)
│   ├── adapters/             # Host adapters and registry
│   │   ├── opencode-catalog.ts    # Local resolver and budgeted batches
│   │   ├── opencode-policy.ts     # Private opt-in and counts
│   │   ├── opencode-projection.ts # Shared catalog visibility rules
│   │   ├── opencode-runtime.ts    # Standalone plugin bundle and host checks
│   │   └── opencode-session.ts    # In-memory session reservations
│   ├── update.ts             # Lazy-loaded update command (detect/install/verify/refresh)
│   ├── text.ts               # Control-character sanitizer shared by CLI and hook output
│   ├── scanner.ts            # Root resolution, symlink safety, duplicate precedence
│   ├── parser.ts             # YAML frontmatter parser, sanitizer, token estimator
│   ├── ranker.ts             # Calibrated lexical scorer + decision bands
│   ├── usage.ts              # Private selection counts and idle filter
│   ├── skill-request.ts      # Explicit names and exclusions for OpenCode
│   ├── related-skills.ts     # Bounded UI workspace selection
│   ├── vault.ts              # Reversible vault move/restore + atomic manifest
│   ├── status.ts             # Native vs vaulted skills and the estimated token saving
│   ├── config.ts             # Zod schema & tri-state trust resolution
│   └── doctor.ts             # Read-only health check: config, entry skill, hook, vault, cache
├── tests/
│   ├── helpers.ts            # Temp-home + SKILL.md fixtures
│   ├── parser.test.ts        # Frontmatter, BOM, caps, sanitizer, slugifier
│   ├── scanner.test.ts       # Symlink, hardlink, precedence, custom roots
│   ├── ranker.test.ts        # Score calibration, bands, strict trust
│   ├── hook-settings.test.ts # Settings merge/backup/remove safety
│   ├── opencode-hook.test.ts # OpenCode plugin render/install/remove safety
│   └── cli.test.ts           # JSON contract, exit codes, init fail-closed, hook wiring
└── README.md                 # Project overview & documentation links
```

**Packaging Rule:** `package.json` defines `"files": ["dist", "SKILL.md", "README.md", "LICENSE"]`. This keeps `docs/` and `tests/` out of the published npm tarball so `npx hey-hi-hello` downloads quickly. `prepack` runs `tsup`, so a clean checkout cannot publish without `dist/cli.js`.

The full dependency table and its rationale live in [DISTRIBUTION.md §4](DISTRIBUTION.md#4-tech-stack-zero-native-dependency).

---

## 4. Core Module Responsibilities

### 4.1 `cli.ts` & Non-Interactive Safety
* Routes subcommands (`init`, `rank`, `scan`, `hook`, `explain`, `inventory`, `vault`, `status`, `doctor`, `config`).
* **Non-TTY / CI Guard:** Checks `if (!process.stdin.isTTY || process.env.CI)` before asking anything. With no `--yes` / `--agents` flag it fails closed: zero filesystem mutations, non-zero exit, and a one-line hint naming the required flag.
* Operational commands (`rank`, `scan`, `hook`, `explain`, `inventory`, `doctor`, `vault`) are **100% non-interactive** and support `--json` output, because coding agents execute them inside non-TTY subshells. (`hook` is the exception: it speaks Claude Code's stdin/stdout hook protocol, not JSON output.)
* `init` provides scriptable flags (`--yes`, `--agents`, `--vault`, `--hook`, `--remove`, `--no-hooks`) so every wizard choice works without arrow-key prompts. These flags are also the accessible path for screen-reader users, since prompts are never the only way to complete setup.

### 4.2 `scanner.ts` & `parser.ts` (Read-Only Discovery)
* Resolves paths across Linux, macOS, and Windows using `os.homedir()` and `path.join()`.
* Separates three distinct inventory scopes:
  * **Discovered Inventory:** All valid `SKILL.md` files across configured roots.
  * **Agent-Visible Inventory:** Skills inside the active agent's native directory.
  * **Vault Inventory:** Skills stored in `~/.hey-hi-hello/vault/`.
* **Security Invariants:**
  * Canonicalizes paths via `fs.realpathSync()`. A symlink is accepted only when its real target is inside **any** configured root, so an agent directory that symlinks into the shared `~/.agents/skills` resolves cleanly while `/etc` and arbitrary targets are still rejected. Hard-linked `SKILL.md` files are rejected, and single-file size, frontmatter size, tag count, and frontmatter depth are all capped so an oversized or hostile skill cannot exhaust memory.
  * Never executes scripts bundled inside skill folders.
  * Never modifies or rewrites `SKILL.md` files.
  * Applies deterministic duplicate precedence: `Project > Agent-specific > Global > Shared > Vault`, then trust state, then lexicographic `skillFile` as the tie-breaker. Roots are resolved to canonical paths before classification, and a physical `SKILL.md` reached through multiple roots is scanned once from its highest-priority canonical path.
  * **Scope classifier boundary:** `Agent-specific` and `Global` must be mutually exclusive in the path classifier — `Agent-specific` means an agent-scoped directory (e.g. `~/.claude/skills/`), `Global` means a user-configured custom global directory. A directory that can match both labels makes the tie-breaker order-dependent, so the classifier must reject overlapping matches rather than resolve them silently.

### 4.3 `config.ts` & Tri-State Trust Model
> **Status:** Phase 1, partially delivered. `loadConfig`, the Zod schema, `resolveTrust`, and `createTrustResolver` are implemented; `scanner.ts` calls them; `ranker.ts` uses the result. The `status`, `doctor`, and `config` commands that report the resolved trust are still outstanding.
* Resolves the config path per platform: `$XDG_CONFIG_HOME` or `~/.config` on Linux, `~/Library/Application Support` on macOS, `%APPDATA%` on Windows. `HEY_HI_HELLO_CONFIG` or `--config <file>` overrides it.
* Validates the file with `zod`, filling every section default, and raises a `ConfigError` that the CLI reports as a `CONFIG` error with exit code `2`.
* Implements a **tri-state trust model** (`trusted` | `unknown` | `disabled`) from **directory provenance**:
  * Newly discovered skills default to `unknown`.
  * A `trusted_directories` entry matches the directory itself and every skill nested below it; `disabled_directories` wins over `trusted_directories`.
  * **Default Ranking Filter:** Excludes only `disabled` and malformed skills. Both `trusted` and `unknown` skills are eligible for ranking and read-only `SKILL.md` loading so first-run UX works immediately.
  * `unknown` skills are labeled transparently in output; `trusted` status is reserved for gating higher-risk behaviors (strict-trust mode).
* Precedence is applied in this order: scope → trust → `skillFile` path. Scope is total and comes first; trust only breaks ties inside one scope.

### 4.4 Lexical ranking
* Runs entirely in-process with zero external API calls.
* Tokenizes with Unicode awareness, stop words, light stemming, and canonical synonyms over `name`, `description`, `tags`, and `category`, with a small project-context bonus from `package.json`, `Cargo.toml`, `pyproject.toml`, and `go.mod` when `--cwd` points at a workspace.
* Produces an absolute 0–100 score from the PRD signals (`name`, `tags`, `category`, `description`, project context) using per-term field quality and `sqrt` coverage expansion. Document-frequency smoothing uses a fixed 200-skill reference corpus so inventory growth does not move existing scores.
* Adds two capped relevance bonuses on top of coverage: an adjacent two-word phrase (`crash looping` against `crash loops`) and a query term in the skill's own name. `explain` shows the matched phrase and fields behind the score.
* `ranker.ts` applies trust and exclusions before scoring, then enforces selection guardrails.
  * Decision bands (`85–100` strong, `70–84` relevant, `55–69` supporting, `< 55` exclude).
  * Default minimum score `55`, configurable via `--min-score`.
  * Manual ranking and hooks share [project restrictions and group budgets](PROFILES.md). Hooks cap the total at three. `profile.ts` filters existing locations before scoring, `dependencies.ts` resolves the closure and `context-budget.ts` reserves complete groups. Only manual commands may request optional references.

Relative signal quality — the weight each frontmatter field carries:

| Signal | Field quality | Weight rationale |
| :--- | :---: | :--- |
| `name` | 1.00 | Direct statement of what the skill is |
| `tags` | 0.92 | Author-curated keywords |
| `category` | 0.85 | Structured but often absent |
| `description` | 0.78 | Free text; the only field most real skills carry |


Coverage is expanded with a square root and a small multi-field bonus, which is
what stops a single weak description match from looking like a perfect one.

The provider in `lexical-provider.ts` produces scored candidates before the
configured floor and budget checks. The default baseline preserves the v1
coverage scorer. Enhanced mode scores up to four facets independently and
uses each skill's strongest facet score. It normalizes camelCase and Unicode
identifiers, preserves C++ and C# tokens, and considers unambiguous one-edit
typos in name or tag vocabulary only when the same candidate has exact
evidence. Known technologies from small, top-level manifest files can add at
most four points to a candidate that already matches the prompt. Manifest
reads skip symbolic links and oversized files.

`task-envelope.ts` carries the prompt, cwd, host when known, explicit skill
requests, technology identifiers, exclusions, and facets in memory. The
envelope isn't stored. Explicit requests and negative triggers run within the
existing activation policy. A context-free follow-up has no lexical query in
enhanced mode.

Enhanced and hybrid ranking share writing filters. They mask literal text
operands and focus some English requests on the deliverable. For example,
a room request can mention a meeting without asking for meeting notes.
Negative triggers still see the original text. In enhanced mode a lone
description word in a multi-term query stays below 55 unless corroborated.

When a facet has no supporting result, the provider checks product and topic evidence first.

1. A named product must follow a target phrase such as “using” or “to”.
   The product must occur in a name or tag and with capitalization in
   the description. The requested operation must also occur in the
   description. The rule abstains if another eligible skill covers the
   product or if the request appears to be about the word itself.
2. Two distinct terms within the first 192 tokens can support a topic
   in `technical-topics.ts`. Each topic has two groups of request terms
   and a list of metadata labels. A candidate needs the primary label or
   at least two labels. A single label in a description requires two
   direct matches. Without direct overlap, description-only matches need
   three labels. For the additional description topics, a tagged skill
   must have the subject in its tags and the context in its description.
   Direct term overlap takes priority over synonym count. Ties and
   conflicting topic winners leave the scores unchanged.

The opt-in intent check then looks for a requested operation supported
by both a name or tag and a separate capability in the description. For
other subject areas, an opening action must occur in the description and
a nearby subject must occur both there and in a unique name or tag.
Ambiguous names, conflicting matches and truncated facets get no boost.
These checks use normalized words without typo corrections.

For operations with an explicit context boundary, a single supporting
rival can drop to 54 if all its evidence comes from the contextual span.
A second instruction, multiple qualifying candidates or a score of 70 or higher prevents that adjustment. These rules give
the specialist at most 55 points. They run before explicit ID priority
and normal selection. They cannot change
trust, exclusions, configured minimums or budgets. Hybrid can still add
independent semantic evidence to these candidates.

Shared products require a separate check. Among untagged descriptions
that name the same product, look for one requested operation and exactly
one description supporting its action and object. Notes or pages can
be sources for a comparison. They do not imply a request to save notes.
Give the matching skill at least 55 points and cap recognized competing
workflows missing the requested object at 54. For a single facet, hybrid
keeps that cap even when the product names make the vectors similar.
Explicit IDs retain priority and other facets can supply independent
evidence. A lower configured minimum can still admit a competing skill.
See [ADR 0006](adr/0006-calibrated-abstention.md).

### 4.5 `vault.ts` (Opt-In Reversible Mutations)
> V2-P6 adds [planning, integrity checks and recovery](VAULT.md) in v1.3.0, with bulk checkpoints in v1.3.1.
* `vault-transaction.ts` coordinates one writer per vault. The writer checkpoints the first transfer alone and subsequent groups of up to 32. Each group has a private v2 journal with per-item IDs. The v1 manifest is saved after verification, then the journal is removed. A failure stops the batch.
* Recovery accepts v1 and v2 journals, checks both paths and hashes for every item and verifies the digest of unrelated entries. It reconciles only the completed transfers at the start of a group. Ambiguous copies require manual review.
* Discovery and ranking leave skill files unchanged. The source build can record private selection counters. The standalone `vault archive` command filters idle native directories and uses the same journal. `vault undo` filters restore candidates by archive UUID.
* `vault move` and `vault restore` are explicit, opt-in commands that move skill directories between native agent paths and `~/.hey-hi-hello/vault/` without modifying file contents. The `hey-hi-hello` entry skill is never moved.
* Every move is recorded atomically in `~/.hey-hi-hello/vault/manifest.json`:

```json
{
  "version": 1,
  "entries": [
    {
      "skillId": "rust-development",
      "agent": "claude",
      "originalPath": "/home/user/.claude/skills/rust-development",
      "vaultPath": "/home/user/.hey-hi-hello/vault/claude/rust-development",
      "movedAt": "2026-12-06T10:00:00.000Z",
      "contentHash": "sha256:...",
      "kind": "directory"
    }
  ]
}
```

* Manifest writes are atomic: the new document is written to a temporary file and renamed into place, so an interrupted move leaves either the previous manifest or the complete new one — never a half-written file.
* `hey-hi-hello vault restore --all` losslessly returns every skill to its exact `originalPath` and verifies `contentHash`. A restore is refused when the vault content changed or the original path exists again.
* Symlinked skills are moved as links (the target is recorded, never copied through). Across devices the move copies, verifies the hash, and only then removes the original.

### 4.6 Automatic Activation Hooks
> In V2-P4, Claude Code, Codex, OpenCode and Antigravity retain prompt hints. An [OpenCode observer](ACTIVATION.md) can separately report a verified native tool load. No adapter forces activation.

Each coding agent adapter implements the shared contract in `src/adapters/types.ts`, registered in `src/adapters/index.ts`:

```typescript
export type ActivationMode = "direct_api" | "prompt_injection" | "cli_directive";

export interface ActivationResult {
  mode: ActivationMode;
  text?: string;      // injected hint block (prompt_injection)
  skillIds: string[]; // ranked skills the hint points at
  events: ActivationEvent[];
  candidates?: { id: string; path: string }[]; // OpenCode only
}

export interface AgentAdapter {
  id: HookAgent; // "claude" | "codex" | "opencode" | "antigravity"
  label: string;
  capabilities: AgentCapabilities; // automatic delivery mode, trust step, manual fallback
  hookPath(homeDir, options?): string;
  install(homeDir, invocation, invocationArgv, options?): HookChange;
  remove(homeDir, options?): HookChange;
  // + listCommands / isInstalled / hasExistingHook for doctor + refresh
}
```

* **Claude Code implementation (`hook.ts` + `hook-settings.ts`):** `init --hook claude` merges a single `UserPromptSubmit` command into `~/.claude/settings.json` after backing the file up as `settings.json.bak-<timestamp>` (mode `0600`). The merge is idempotent, updates a stale command in place, and `--remove` deletes only our entry. The command reads the event JSON from stdin, ranks the prompt against the cached inventory, and prints at most three `- <skill> — <absolute SKILL.md>` lines under a fixed marker line; plain stdout at exit `0` is added to Claude's context. It skips trivial prompts and empty results, and is fail-silent: every error path prints nothing and exits `0`, so it can never block a prompt.
* **Codex:** the identical command contract against `~/.codex/hooks.json`, plus Codex's mandatory `/hooks` trust step (declared in capabilities).
* **OpenCode:** a local server plugin (`ctx.session.hook("prompt", …)`) runs the fail-silent `hook` command with the session's workspace and ID, then appends the hint block to the admitted prompt text.
* **Antigravity:** a `PreInvocation` command hook in `~/.gemini/config/hooks.json` (`hey-hi-hello hook --agent antigravity`) speaking JSON in/out: `lastUserInput`/`conversationId` in, `injectSteps` system message out — capabilities declare `command-json`.
* **Grok Build desktop (formerly Cursor):** `init --agents cursor` installs the [verified manual entry](VERIFICATION.md#grok-build-manual-entry) under `~/.cursor/skills/`. The `beforeSubmitPrompt` event cannot inject a hint.
* **Recursion and concurrency:** The marker prevents a hook from ranking its own output. When the event includes a session ID, storage is keyed by a hash of the host, canonical workspace, and session ID. A per-session lock serializes admission and expiry. The hook checks the cap and duplicate fingerprint while holding the lock, then atomically replaces the session record. Each admission stores a keyed prompt fingerprint, event ID, and timestamp. The fingerprint key is stored separately from the records. Sessions expire after seven days of inactivity, and later writes prune expired records. If session state is unavailable, the host gets an empty hint response and continues normally.
* **Diagnostics:** The user can enable `hooks.diagnostics` to replace a single private JSON file after each hook run. Diagnostics contain the host, outcome, duration, selected skill IDs, timestamped routing events and an error category when applicable.

---

Every scan walks the configured roots again so additions, removals, and
renames are visible on every platform. The parser reuses metadata only when
the canonical file path, size, timestamps, device, and inode still match.
Older entries without the full signature are reparsed on first use. The index
envelope stays at version 2 for compatibility with older installed hooks.

For a cache miss, the parser first recognizes a small subset of YAML.
It accepts up to four distinct keys from `name`, `description`, `category`
and `tags`, one per line. Values can be plain unambiguous strings,
unescaped double-quoted strings or simple tag lists. Any uncertainty
falls back to the existing strict parser, including duplicate keys, YAML
types, escapes, comments, aliases, unknown keys and nested metadata.
Both paths share size limits, schema validation, hashing and sanitization.

The optional `lexical` field holds ordered stems for name, tags, category
and description. Store a second sequence only when enhanced tokenization
differs. A digest binds both representations to the tokenizer revision,
content hash and current input fields. Missing or invalid data rebuilds
per entry. The digest detects accidental changes and does not establish
trust. If the index would exceed 8 MiB, the scanner tries a metadata-only
snapshot and computes stems in memory. An uncacheable scan still ranks.

Tokenizer revision 2 keeps selected compound names such as GitHub together
in enhanced mode. Revision 1 entries regenerate their stems on the next
cached scan. The outer index schema stays at version 2.

For baseline queries with at most 32 distinct stems and at least 64 skills,
a missing substring in every field rules out a match. The scorer skips
unpacking only if *all* query stems are absent from the validated basic
representation. A substring hit still requires ordinary token matching.
Zero-score records stay available for explanations and explicit controls.
Enhanced scoring uses the full inventory because it can infer related terms.

For simple lowercase ASCII IDs and flat sibling paths in English or C
locales, the scanner compares strings directly. Mixed inventories use
locale comparison for the whole sort. Collision preference and canonical
path checks remain unchanged.

A weak map associates the derived data with a scanned record. Fresh or
edited records use current fields. Discovery, collision resolution, trust,
exclusions and budget checks still run for each request. No prompt,
selection or trust decision is added to the index. Baseline and enhanced
scoring use sets for term presence and retain repetitions for phrases.
For the common JSON forms of `rank`, the CLI calls the shared rank action
directly. It accepts one positional prompt without a leading dash or
`--stdin`, followed by `--json` and optionally `--top` with decimal digits.
All other forms load Commander. Both paths validate options, read
configuration and apply the same routing policy inside the action. Baseline ranking skips
compilation of the optional topic and operation vocabularies.

## 5. Storage & Performance Architecture

### Local State Files (`~/.hey-hi-hello/`)
> **Status:** Phase 1. Phase 0 keeps no durable state beyond the optional `vault/` directory.
* `profile-trust/` — Private per-project approval records keyed by canonical path.
* `index.json` — Parsed metadata, content hashes, token estimates, file signatures and optional lexical stems.
* `models/all-MiniLM-L6-v2/` — Optional verified runtime, tokenizer and weights.
* `vectors.json` — Atomic snapshot of metadata embeddings keyed by ID, source hash, metadata, model revision, tokenizer, pooling, dimensions and schema. Exact cosine search runs locally.
* `vault/manifest.json` — Atomic record of all Vault moves for lossless restoration.
* `vault/` — Optional directory holding offloaded skill folders.

### Explicit Latency Budgets
Because Node.js CLI cold start takes ~35–40 ms before application code runs, latency is tracked as two distinct metrics:
* **In-Process Ranking Latency:** `< 50 ms` (from cached index to ranked JSON output for 157+ skills).
* **CLI Wall-Clock Latency (Cold Start):** `< 150 ms` via global Node.js install.

See the [measured cold and warm runs](VERIFICATION.md#latency-figures-quoted-in-the-docs).
The CLI reports `totalWallClockMs` from Node process start, so it includes module
loading but not shell spawn overhead.

### Scaling Path (v2+)
* **Storage:** Upgrade `index.json` to Node's built-in `node:sqlite` only if user inventories exceed ~1,000 skills (preserving the zero-native-dependency guarantee).
* **Retrieval:** For manual [hybrid ranking](CLI.md#experimental-hybrid-ranking), the parent filters eligibility, starts a disposable encoder worker and scores lexical candidates while the worker verifies and loads MiniLM. The parent validates cached vectors against the pinned model identity and waits for worker readiness before using or publishing a snapshot. The worker receives a home directory followed by batches of metadata strings for cache misses and query facets over IPC. It returns vectors. The parent handles selection and falls back to enhanced lexical ranking on failure or a 10-second worker timeout. Hooks stay lexical.
* **UI:** Add an optional `hey-hi-hello ui` local web server (`localhost`) if users request a visual browser—avoiding OS-signed desktop binaries.

---

## 6. Key Architectural Decisions (Summary)

| Decision | Choice | Why |
| :--- | :--- | :--- |
| **Package Layout** | Single TypeScript package | Enables both `npx skills add` and `npx hey-hi-hello` from one repo without monorepo friction. |
| **Cache Engine** | JSON (`index.json`) in v1 | Avoids `better-sqlite3` C++ build failures on Windows during `npx` installs. |
| **Trust Model** | Tri-state (`trusted` / `unknown` / `disabled`) | Prevents empty results on first run while keeping trust status visible. |
| **Vault Design** | Opt-in moves + `vault/manifest.json` | Solves the 100+ skill system-prompt token tax while keeping every move 100% reversible. |
| **Activation Model** | `direct_api` vs. `prompt_injection` / `cli_directive` | Matches real-world agent APIs and prevents false "Verified" claims. |
| **CLI Ergonomics** | Non-TTY detection + `--yes` flags | Guarantees reliability in coding-agent subshells, CI pipelines, and accessibility-conscious setups. |
