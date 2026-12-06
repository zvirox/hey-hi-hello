# Hey-Hi-Hello — System Architecture

**Repository:** `https://github.com/zvirox/hey-hi-hello`  
**Package:** `hey-hi-hello` (TypeScript / Node.js 20+ LTS)  
**Document Purpose:** Technical architecture reference for contributors, maintainers, and coding agents working on this repository.

---

## 1. Architectural Overview

**Hey-Hi-Hello** is a local-first, zero-native-dependency skill router for AI coding agents. It bridges a user's natural-language task prompt and a large local library of `SKILL.md` files (100+ skills) without requiring cloud LLM calls or bloating the agent's system prompt.

The system is built around four core architectural pillars:

1. **Single-Package, Zero-Native-Dependency Core:** One TypeScript package bundled via `tsup` into a fast ESM CLI (`dist/cli.js`), avoiding monorepo overhead and native C++ addons (such as `better-sqlite3`) that break `npx` on Windows.
2. **The Skill Vault Pattern:** Separates a minimal native agent directory (containing only `hey-hi-hello` and a few pinned daily skills) from a local Vault (`~/.hey-hi-hello/vault/`) holding the rest of the library, eliminating the 134-skill system-prompt token tax.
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
                   (Cached index.json or
                    live read-only scan)
                            |
                   [4. Filter & Ranker]
                   (Exclude disabled/invalid ->
                    Pure-TS BM25 + Tag/Tech Score)
                            |
                   [5. Policy & Budgeting]
                   (Dependency resolution +
                    Max skills & Token cap)
                            |
                   [6. Adapter Activation]
                   (direct_api | prompt_injection |
                    cli_directive)
                            |
                   [7. Transparent Report]
                   (JSON / Plain-text output)
                            |
                   HOST AGENT EXECUTES TASK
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
│   ├── DISTRIBUTION.md       # Cross-platform installation & tech stack
│   └── ARCHITECTURE.md       # This document
├── src/
│   ├── cli.ts                # Commander entry point & non-TTY guard
│   ├── init.ts               # Cross-platform setup wizard (@clack/prompts + --yes)
│   ├── scanner.ts            # OS-aware skill & agent directory scanner
│   ├── parser.ts             # YAML frontmatter parser & token estimator
│   ├── ranker.ts             # Pure-TS BM25 + weighted signal scorer
│   ├── vault.ts              # Reversible vault move/restore + manifest manager
│   ├── config.ts             # Zod schema & tri-state trust resolution
│   ├── doctor.ts             # Diagnostics for paths, symlinks, and hooks
│   └── adapters/             # Per-agent capability & hook integrations
│       ├── types.ts          # Shared AgentAdapter & ActivationResult contracts
│       ├── claude.ts         # Claude Code paths & UserPromptSubmit hook
│       ├── opencode.ts       # OpenCode paths & native skill tool integration
│       ├── codex.ts          # Codex / shared ~/.agents/skills/ support
│       ├── cursor.ts         # Cursor paths & capability reporting
│       └── antigravity.ts    # Antigravity version-validated paths
├── tests/
│   ├── fixtures/             # Valid, malformed, and symlink test skills
│   └── *.test.ts             # Vitest unit & integration suites
└── README.md                 # Project overview & documentation links
```

**Packaging Rule:** `package.json` defines `"files": ["dist", "SKILL.md", "README.md", "LICENSE"]`. This keeps `docs/` and `tests/` out of the published npm tarball so `npx hey-hi-hello` downloads quickly.

---

## 4. Core Module Responsibilities

### 4.1 `cli.ts` & Non-Interactive Safety
* Routes subcommands (`init`, `rank`, `scan`, `explain`, `inventory`, `vault`, `status`, `doctor`, `config`).
* **Non-TTY / CI Guard:** Checks `if (!process.stdin.isTTY || process.env.CI)` before invoking `@clack/prompts`. With no `--yes` / `--agents` flag it fails closed: zero filesystem mutations, non-zero exit, and a one-line hint naming the required flag.
* Operational commands (`rank`, `scan`, `explain`, `inventory`, `doctor`, `vault`) are **100% non-interactive** and support `--json` output, because coding agents execute them inside non-TTY subshells.
* `init` provides scriptable flags (`--yes`, `--agents`, `--vault`, `--no-hooks`) so every wizard choice works without arrow-key prompts. These flags are also the accessible path for screen-reader users, since prompts are never the only way to complete setup.

### 4.2 `scanner.ts` & `parser.ts` (Read-Only Discovery)
* Resolves paths across Linux, macOS, and Windows using `os.homedir()` and `path.join()`.
* Separates three distinct inventory scopes:
  * **Discovered Inventory:** All valid `SKILL.md` files across configured roots.
  * **Agent-Visible Inventory:** Skills inside the active agent's native directory.
  * **Vault Inventory:** Skills stored in `~/.hey-hi-hello/vault/`.
* **Security Invariants:**
  * Canonicalizes paths via `fs.realpathSync()` and rejects symlinks escaping configured roots.
  * Never executes scripts bundled inside skill folders.
  * Never modifies or rewrites `SKILL.md` files.
  * Applies deterministic duplicate precedence: `Project > Agent-specific > Global > Shared > Vault`.
  * **Scope classifier boundary:** `Agent-specific` and `Global` must be mutually exclusive in the path classifier — `Agent-specific` means an agent-scoped directory (e.g. `~/.claude/skills/`), `Global` means a user-configured custom global directory. A directory that can match both labels makes the tie-breaker order-dependent, so the classifier must reject overlapping matches rather than resolve them silently.

### 4.3 `config.ts` & Tri-State Trust Model
* Validates `~/.config/hey-hi-hello/config.yaml` with `zod`.
* Implements a **tri-state trust model** (`trusted` | `unknown` | `disabled`):
  * Newly discovered skills default to `unknown`.
  * **Default Ranking Filter:** Excludes only `disabled` and malformed skills. Both `trusted` and `unknown` skills are eligible for ranking and read-only `SKILL.md` loading so first-run UX works immediately.
  * `unknown` skills are labeled transparently in output; `trusted` status is reserved for gating higher-risk behaviors (e.g., strict-trust mode).

### 4.4 `ranker.ts` (Pure-TS BM25 + Weighted Scoring)
* Runs entirely in-process with zero external API calls.
* Combines BM25 lexical matching over `name`, `description`, `tags`, and `category` with lightweight technology/framework extraction and optional workspace signals (e.g., `Cargo.toml`, `package.json`).
* Enforces selection guardrails:
  * Decision bands (`85–100` strong, `70–84` relevant, `55–69` supporting, `< 55` exclude).
  * Dependency resolution with cycle detection and deduplication.
  * Hard skill count cap (default max 8) and estimated token budget cap (default 12,000 tokens), marking overflow skills as `deferred_budget`.

### 4.5 `vault.ts` (Opt-In Reversible Mutations)
* Discovery and ranking are strictly read-only.
* `vault move` and `vault restore` are explicit, opt-in commands that move skill directories between native agent paths and `~/.hey-hi-hello/vault/` without modifying file contents.
* Every move is recorded atomically in `~/.hey-hi-hello/vault-manifest.json`:

```json
{
  "version": 1,
  "entries": [
    {
      "skillId": "rust-development",
      "originalPath": "/home/user/.claude/skills/rust-development",
      "vaultPath": "/home/user/.hey-hi-hello/vault/rust-development",
      "movedAt": "2026-12-06T10:00:00.000Z",
      "contentHash": "sha256:..."
    }
  ]
}
```

* Manifest writes are atomic: the new document is written to `vault-manifest.json.tmp` and renamed into place, so an interrupted move leaves either the previous manifest or the complete new one — never a half-written file.
* `hey-hi-hello vault restore --all` losslessly returns every skill to its exact `originalPath` and verifies `contentHash`.

### 4.6 `adapters/` (Two-Mode Activation Contract)
Each coding agent adapter implements a shared contract:

```typescript
export type ActivationMechanism =
  | "direct_api"        // Programmatic load via agent plugin/tool API (e.g., OpenCode)
  | "prompt_injection"  // Hook stdout directive injected before model turn (e.g., Claude Code)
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

* **Recursion Prevention (Automatic Hooks):** Hook adapters attach a session-scoped routing state and event ID guard so injected directives never re-trigger the router in an infinite loop.

---

## 5. Storage & Performance Architecture

### Local State Files (`~/.hey-hi-hello/`)
* `index.json` — Cached parsed metadata, content hashes, and token estimates. Invalidated by file `mtime`/hash comparison.
* `vault-manifest.json` — Atomic record of all Vault moves for lossless restoration.
* `vault/` — Optional directory holding offloaded skill folders.

### Explicit Latency Budgets
Because Node.js CLI cold start takes ~35–40 ms before application code runs, latency is tracked as two distinct metrics:
* **In-Process Ranking Latency:** `< 50 ms` (from cached index to ranked JSON output for 134 skills).
* **CLI Wall-Clock Latency (Cold Start):** `< 150 ms` via global Node.js install.

### Scaling Path (v2+)
* **Storage:** Upgrade `index.json` to Node's built-in `node:sqlite` only if user inventories exceed ~1,000 skills (preserving the zero-native-dependency guarantee).
* **Retrieval:** Add optional local semantic embeddings behind a feature flag if 50-prompt benchmark testing reveals BM25 recall gaps.
* **UI:** Add an optional `hey-hi-hello ui` local web server (`localhost`) if users request a visual browser—avoiding OS-signed desktop binaries.

---

## 6. Key Architectural Decisions (Summary)

| Decision | Choice | Why |
| :--- | :--- | :--- |
| **Package Layout** | Single TypeScript package | Enables both `npx skills add` and `npx hey-hi-hello` from one repo without monorepo friction. |
| **Cache Engine** | JSON (`index.json`) in v1 | Avoids `better-sqlite3` C++ build failures on Windows during `npx` installs. |
| **Trust Model** | Tri-state (`trusted` / `unknown` / `disabled`) | Prevents empty results on first run while keeping trust status visible. |
| **Vault Design** | Opt-in moves + `vault-manifest.json` | Solves the 134-skill system-prompt token tax while keeping every move 100% reversible. |
| **Activation Model** | `direct_api` vs. `prompt_injection` / `cli_directive` | Matches real-world agent APIs and prevents false "Verified" claims. |
| **CLI Ergonomics** | Non-TTY detection + `--yes` flags | Guarantees reliability in coding-agent subshells, CI pipelines, and accessibility-conscious setups. |
