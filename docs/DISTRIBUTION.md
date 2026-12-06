# Hey-Hi-Hello — Distribution, Installation & Tech Stack Specification

**Repository:** `https://github.com/zvirox/hey-hi-hello`

**Package Name:** `hey-hi-hello` (npm)

**Target Platforms:** Linux, macOS, Windows

**Distribution Model:** CLI-only, `npx`-compatible, zero-native-dependency TypeScript

## 1. Dual Installation Strategy

Because **Hey-Hi-Hello** consists of two parts—the lightweight `SKILL.md` entry point and the local BM25 ranking CLI—the repository is structured so both standard ecosystem installation and full interactive setup work from the same repo.

### Path A: Standard Ecosystem Install (Zero Friction)

Users familiar with the Agent Skills ecosystem (`skills.sh`) can install the skill directly:

```bash
npx skills add zvirox/hey-hi-hello -g
```

* Copies the root `SKILL.md` into the user's global agent skills directory.
* Inside `SKILL.md`, the agent is instructed to invoke `hey-hi-hello rank "<prompt>" --json` if installed globally, or fall back to `npx -y hey-hi-hello rank "<prompt>" --json`.

### Path B: Full Interactive Setup Wizard (Recommended)

Users who want automatic agent detection, optional hook wiring, and Skill Vault setup run:

```bash
npx hey-hi-hello init
```

Or install globally for faster cold-start execution:

```bash
npm install -g hey-hi-hello
hey-hi-hello init
```

Or run unattended — in CI, scripts, or agent-driven setup:

```bash
npx hey-hi-hello init --yes
```

**What `hey-hi-hello init` does:**

1. Scans the host OS for installed coding agent configuration directories.
2. Prompts the user (via `@clack/prompts`) to confirm which detected agents should receive the `hey-hi-hello` entry-point `SKILL.md`.
3. Optionally configures pre-execution hooks for supported agents (e.g., Claude Code `UserPromptSubmit`).
4. Optionally initializes the **Skill Vault** (`~/.hey-hi-hello/vault/`) to offload non-daily skills and eliminate system-prompt token bloat.
5. Runs a quick diagnostic check (`doctor`) to verify paths and permissions.

### Non-Interactive Contract (CI, Piped Shells, and Coding Agents)

Coding agents execute shell commands in non-TTY subshells, so a blocked prompt is a failed task, not a minor annoyance. The CLI must never wait for input it cannot receive.

| Rule | Behavior |
| :--- | :--- |
| **TTY auto-detection** | At startup, if `!process.stdin.isTTY || process.env.CI`, bypass `@clack/prompts` entirely. Never render an interactive prompt in a non-TTY process. |
| **Explicit flags imply non-interactive** | Passing `--yes`, `--agents`, `--no-hooks`, or `--vault` disables prompting for that run. Explicit flags always win over detection. |
| **Fail-closed fallback in non-TTY** | Without `--yes` or `--agents`, `init` is **fail-closed**: zero filesystem mutations, stable non-zero exit, and a single-line hint — `Non-interactive shell detected. Pass --yes for detected agents or --agents <list> to specify targets.` |
| **Scriptable wizard parity** | `--yes` / `-y` installs to all **detected** agents with default config; `--agents claude,opencode,cursor` targets explicitly and creates the target path even when the agent was not detected; `--no-hooks` skips hook wiring; `--vault` initializes the Skill Vault. |
| **Operational commands never prompt** | `rank`, `scan`, `explain`, `inventory`, `doctor`, and `vault` are plain text or `--json` only, in any TTY state. |

Silent fallback is deliberately rejected: a non-TTY run without explicit flags exits with a deterministic non-zero code and names the flag it needs, rather than writing into agent directories the caller did not select.

There is deliberately **no `--all` flag**. "All detected" and "all supported" are different intents, and one flag cannot express either unambiguously; `--yes` and `--agents` split the difference cleanly.

## 2. Cross-Platform Path Resolution (Windows, macOS, Linux)

Coding agents store skills in user-home (`~`) and project-root (`.`) dot-directories rather than OS-specific application bundles. Hey-Hi-Hello resolves all paths dynamically using Node's `os.homedir()` and `path.join()` (`~` on Linux/macOS, `C:\Users\<Name>` on Windows).

### Candidate Agent Directories

| Agent | Global Skills Path (`~` = `os.homedir()`) | Project Skills Path | Detection Signal |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `~/.claude/skills/` | `.claude/skills/` | `~/.claude` exists |
| **OpenAI Codex / Shared** | `~/.agents/skills/` | `.agents/skills/` | `~/.agents` exists |
| **OpenCode** | `~/.config/opencode/skills/` | `.opencode/skills/` | `~/.config/opencode` exists |
| **Cursor** | `~/.cursor/skills/` | `.cursor/skills/` | `~/.cursor` exists |
| **Google Antigravity** | Version-validated global path + `~/.agents/skills/` | Workspace skills dir | Installed config check |

### Cross-Platform Safety Rules

* **Detect Before Writing:** `init` never creates dot-folders for agents that are not installed unless the user names them explicitly via `--agents`.
* **Windows Symlink Avoidance:** Symlinks on Windows often require Administrator privileges or Developer Mode. On Windows, Hey-Hi-Hello copies `SKILL.md` directly during installation and uses standard directory moves for Vault operations. Symlinks are never required for core functionality.
* **Path Canonicalization:** All discovered paths and symlinks are resolved via `fs.realpathSync()` and validated to ensure they do not escape configured roots.

## 3. CLI-Only vs. Dedicated GUI

**Decision:** Ship **CLI-only** for v1.

* **Zero OS Gatekeeper Friction:** A native desktop GUI (Tauri/Electron) requires macOS notarization (Apple Developer Program), Windows SmartScreen code signing, and multi-format packaging (`.dmg`, `.msi`, `.deb`, `.rpm`, `.AppImage`). An npm CLI runs in seconds across all three OSes with zero signing overhead.
* **Native Developer Workflow:** Target users operate inside terminals and coding agents. An interactive terminal wizard (`@clack/prompts`) fits naturally into their environment.
* **Future Visual Upgrade Path:** If a visual interface is later needed for browsing 134+ skills, toggling trust states, or managing the Vault, v2+ can add a `hey-hi-hello ui` command that launches a local web dashboard on `http://localhost:4321`—requiring no OS packaging or code signing.

## 4. Tech Stack (Zero-Native-Dependency)

Every dependency is chosen to keep `npx` downloads fast and guarantee zero C++ compilation failures on Windows, macOS, or Linux.

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Language** | TypeScript (strict mode) | Type-safe, portable, native to npm/`npx`. |
| **Runtime** | Node.js 20+ LTS | Standard across developer machines running coding agents. |
| **Bundler** | `tsup` | Bundles CLI into a single small ESM file (`dist/cli.js`) for fast cold starts. |
| **CLI Framework** | `commander` | Lightweight subcommand routing (`init`, `rank`, `scan`, `explain`, `vault`, `doctor`). |
| **Interactive Prompts** | `@clack/prompts` | Clean, accessible terminal UI for `init` and `vault` workflows. |
| **Parsing & Validation** | `yaml` + `zod` | Safe `SKILL.md` frontmatter parsing and strict config validation. |
| **Ranking Engine** | Pure TypeScript BM25 | Zero external dependencies; ranks 134 skills in `< 50 ms` in-process. |
| **Index Cache** | JSON (`~/.hey-hi-hello/index.json`) | **No `better-sqlite3` in v1.** Avoids native C++ build failures on Windows. Upgrade to Node's built-in `node:sqlite` only if inventories exceed 1,000+ skills. |
| **Testing & Lint** | `vitest` + `biome` | Fast, minimal configuration. |

### Performance Expectations

* **In-process ranking latency:** `< 50 ms` for 134 skills (from parsed/cached index to ranked JSON).
* **CLI wall-clock latency (cold start):** `< 150 ms` via Node.js global install.

## 5. Repository Structure (`zvirox/hey-hi-hello`)

A single-package repository allows `npx skills add zvirox/hey-hi-hello` and `npx hey-hi-hello` to work from the exact same GitHub repo without monorepo overhead.

```text
hey-hi-hello/
├── SKILL.md                  # Root entry-point skill (enables `npx skills add zvirox/hey-hi-hello`)
├── package.json              # Exposes `bin: { "hey-hi-hello": "./dist/cli.js" }`
├── tsconfig.json             # Strict TypeScript config
├── biome.json                # Linting and formatting rules
├── tsup.config.ts            # Single-file ESM CLI bundle config
├── docs/
│   ├── PRD.md                # Product Requirements Document
│   ├── DISTRIBUTION.md       # This document
│   └── ARCHITECTURE.md       # System architecture reference
├── src/
│   ├── cli.ts                # Entry point & Commander subcommands
│   ├── init.ts               # Interactive cross-platform setup wizard
│   ├── scanner.ts            # OS-aware agent & SKILL.md discovery
│   ├── parser.ts             # YAML frontmatter parser & token estimator
│   ├── ranker.ts             # Pure-TS BM25 + tag/technology scorer
│   ├── vault.ts              # Reversible `vault move` / `vault restore` + manifest
│   ├── config.ts             # Zod schema & tri-state trust (trusted | unknown | disabled)
│   └── doctor.ts             # Path, permission, symlink, and hook diagnostics
├── tests/
│   ├── fixtures/             # Sample SKILL.md files (valid, malformed, symlinks)
│   ├── scanner.test.ts
│   ├── ranker.test.ts
│   └── vault.test.ts
└── README.md
```

### Published Package Contents

`package.json` pins the tarball explicitly so contributor and planning artifacts never ship to users:

```json
{
  "files": ["dist", "SKILL.md", "README.md", "LICENSE"]
}
```

* `docs/` is excluded, keeping `npx hey-hi-hello` downloads minimal.
* `SKILL.md` **must** ship: `init` copies it from the installed package into each selected agent's skills directory, so a global install without it would produce a broken setup.
* `LICENSE` travels with the published artifact so the MIT terms follow the code.

## 6. Vault & Trust Safety Guarantees in Distribution

* **Tri-State Trust on First Run:** Newly discovered skills default to `unknown`. Only `disabled` and invalid skills are excluded from ranking, ensuring immediate out-of-the-box utility after `npx hey-hi-hello init`.
* **Lossless Reversible Vault:** Discovery and ranking are strictly read-only. Opt-in `hey-hi-hello vault move` operations record `{ skillId, originalPath, vaultPath, movedAt, contentHash }` in `~/.hey-hi-hello/vault-manifest.json`, guaranteeing that `hey-hi-hello vault restore --all` returns every skill to its exact original location untouched.

## 7. Release & Publishing Workflow

1. **Versioning:** Semantic Versioning (`semver`) managed via GitHub Releases.
2. **CI Pipeline (GitHub Actions):**
   * Run `biome check`, `tsc --noEmit`, and `vitest run` on a matrix of `ubuntu-latest`, `macos-latest`, and `windows-latest`.
   * Verify `npx` execution and `SKILL.md` frontmatter validity.
3. **Publish:** Automated `npm publish --provenance` on tagged releases (`v*.*.*`).
