# Hey-Hi-Hello — Distribution, Installation & Tech Stack Specification

**Repository:** `https://github.com/zvirox/hey-hi-hello`

**Package Name:** `hey-hi-hello` (npm)

**Target Platforms:** Linux, macOS, Windows

**Distribution Model:** CLI-only, `npx`-compatible, zero-native-dependency TypeScript

## 1. Dual Installation Strategy

Because **Hey-Hi-Hello** consists of two parts—the lightweight `SKILL.md` entry point and the local keyword-ranking CLI—the repository is structured so both standard ecosystem installation and full interactive setup work from the same repo.

### Path A: Standard Ecosystem Install (Zero Friction)

Users familiar with the Agent Skills ecosystem (`skills.sh`) can install the skill directly:

```bash
npx skills add zvirox/hey-hi-hello -g
```

* Installs the root `SKILL.md` into the user's global agent skills directory.
* Inside `SKILL.md`, the agent is instructed to invoke
  `npx -y hey-hi-hello@<pinned version> rank --stdin --json --top 3` with
  the task fed through a quoted heredoc — that default works on a clean
  machine with no prior install (downloading the exact pinned version on
  first use), so a verbatim copy is runnable.
  `init` (Path B) replaces the default with the faster already-installed
  command (`hey-hi-hello` on PATH, else the absolute `dist/cli.js` path) so
  installed copies run offline. See the [clean Linux install check](VERIFICATION.md#clean-linux-installs-from-github-and-npm).
* Check the [skills CLI requirements](https://github.com/vercel-labs/skills#install-a-skill)
  for this route. It has its own Node.js version requirement.

### Path B: Setup Installer (Recommended)

Users who want automatic agent detection and Skill Vault setup run:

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

**What `hey-hi-hello init` does (current build):**

1. Scans the host OS for installed coding agent configuration directories.
2. In a TTY, presents the setup wizard. Scripted runs require `--yes` or `--agents`.
3. Installs the packaged root `SKILL.md` into the skill folders of the selected agents (see the paths below).
4. Optionally creates the **Skill Vault** (`~/.hey-hi-hello/vault/`).
5. Prints a machine-readable summary with `--json`.

Hook wiring is opt-in for Claude Code, Codex, OpenCode, and Antigravity. Run
`hey-hi-hello doctor` to diagnose the installation. See the
[CLI reference](CLI.md) for hook commands and the Codex trust step.

### Non-Interactive Contract (CI, Piped Shells, and Coding Agents)

Coding agents execute shell commands in non-TTY subshells, so a blocked prompt is a failed task, not a minor annoyance. The CLI must never wait for input it cannot receive.

| Rule | Behavior |
| :--- | :--- |
| **TTY auto-detection** | At startup, if `!process.stdin.isTTY || process.env.CI`, `init` never renders an interactive prompt. Any prompt machinery is bypassed entirely. |
| **Explicit flags imply non-interactive** | Passing `--yes`, `--agents`, or `--vault` disables prompting for that run. Explicit flags always win over detection. |
| **Fail-closed fallback in non-TTY** | Without `--yes` or `--agents`, `init` is **fail-closed**: zero filesystem mutations, non-zero exit, and a single-line hint — `Non-interactive shell detected. Pass --yes for detected agents or --agents <list> to specify targets.` |
| **Scriptable wizard parity** | `--yes` installs the entry point to all **detected** agents; `--agents claude,opencode,cursor` targets explicitly and creates the target path even when the agent was not detected; `--vault` creates the Vault directory. |
| **Operational commands never prompt** | `rank` and `scan` are plain text or JSON only, in any TTY state, and never block on input. |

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
| **Grok Build desktop** (formerly Cursor, ID `cursor`) | `~/.cursor/skills/` | `.cursor/skills/` | `~/.cursor` exists |
| **Google Antigravity** | `~/.gemini/config/skills/` | Workspace skills dir | `~/.gemini/config` exists |

### Cross-Platform Safety Rules

* **Detect Before Writing:** `init` never creates dot-folders for agents that are not installed unless the user names them explicitly via `--agents`.
* **Windows Symlink Avoidance:** Symlinks on Windows often require Administrator privileges or Developer Mode. On Windows, Hey-Hi-Hello copies `SKILL.md` directly during installation and uses standard directory moves for Vault operations. Symlinks are never required for core functionality.
* **Path Canonicalization:** All discovered paths and symlinks are resolved via `fs.realpathSync()` and validated to ensure they do not escape configured roots.

## 3. CLI-Only vs. Dedicated GUI

**Decision:** Ship **CLI-only** for v1.

* **Zero OS Gatekeeper Friction:** A native desktop GUI (Tauri/Electron) requires macOS notarization (Apple Developer Program), Windows SmartScreen code signing, and multi-format packaging (`.dmg`, `.msi`, `.deb`, `.rpm`, `.AppImage`). An npm CLI runs in seconds across all three OSes with zero signing overhead.
* **Native Developer Workflow:** Target users operate inside terminals and coding agents. The Phase 0 installer asks a single confirmation question over `node:readline/prompts`; the richer wizard UI arrives with Phase 1.
* **Future Visual Upgrade Path:** If a visual interface is later needed for browsing 150+ skills, toggling trust states, or managing the Vault, v2+ can add a `hey-hi-hello ui` command that launches a local web dashboard on `http://localhost:4321`—requiring no OS packaging or code signing.

## 4. Tech Stack (Zero-Native-Dependency)

Every dependency is chosen to keep `npx` downloads fast and guarantee zero C++ compilation failures on Windows, macOS, or Linux.

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Language** | TypeScript (strict mode) | Type-safe, portable, native to npm/`npx`. |
| **Runtime** | Node.js 20+ LTS | Standard across developer machines running coding agents. |
| **Bundler** | `tsup` | Bundles CLI into a single small ESM file (`dist/cli.js`) for fast cold starts. |
| **CLI Framework** | `commander` | Lightweight subcommand routing (`init`, `rank`, `scan`, `explain`, `vault`, `doctor`). |
| **Interactive Prompts** | `node:readline/prompts` | One confirmation question for `init`; `@clack/prompts` (Phase 1) for richer TTY flows. |
| **Parsing & Validation** | `yaml` + `zod` | Safe `SKILL.md` frontmatter parsing and strict config validation. |
| **Ranking Engine** | Pure TypeScript calibrated lexical scorer | Zero external dependencies; ranks 275 skills in ~13 ms in-process. |
| **Index Cache** | JSON (`~/.hey-hi-hello/index.json`) | **No `better-sqlite3` in v1.** Avoids native C++ build failures on Windows. Upgrade to Node's built-in `node:sqlite` only if inventories exceed 1,000+ skills. |
| **Testing & Lint** | `vitest` + `biome` | Fast, minimal configuration. |

### Performance Expectations

* **In-process ranking latency:** `< 50 ms` for 157+ skills (measured ~13 ms over 275 skills).
* **CLI wall-clock latency (cold start):** target `< 150 ms`. See the [measured cold and warm runs](VERIFICATION.md#cache-and-scanner-follow-up).

## 5. Repository Structure (`zvirox/hey-hi-hello`)

A single-package repository allows `npx skills add zvirox/hey-hi-hello` and `npx hey-hi-hello` to work from the exact same GitHub repo without monorepo overhead.

```text
hey-hi-hello/
├── SKILL.md                  # Root entry-point skill (enables `npx skills add zvirox/hey-hi-hello`)
├── package.json              # Exposes `bin: { "hey-hi-hello": "./dist/cli.js" }`
├── tsconfig.json             # Strict TypeScript config (src + tests)
├── biome.json                # Linting and formatting rules
├── vitest.config.ts          # Vitest configuration
├── tsup.config.ts            # ESM CLI bundle config (lazy wizard/update chunks)
├── .gitignore                # node_modules/, dist/, *.tgz
├── docs/
│   ├── PRD.md                # Product Requirements Document
│   ├── ARCHITECTURE.md       # System architecture reference
│   ├── DISTRIBUTION.md       # This document
│   └── PLAN.md               # Phased delivery plan & task checklist
├── src/
│   ├── cli.ts                # Commander entry point, flags, JSON error contract
│   ├── init.ts               # Entry-point installer + TTY confirmation
│   ├── scanner.ts            # Root resolution, symlink safety, duplicate precedence
│   ├── parser.ts             # YAML frontmatter parser, sanitizer, token estimator
│   ├── ranker.ts             # Calibrated lexical scorer + decision bands
│   ├── vault.ts              # Phase 1: reversible `vault move` / `vault restore` + manifest
│   ├── config.ts             # Phase 1: Zod schema & tri-state trust resolution
│   └── doctor.ts             # Phase 1: path, permission, symlink, and hook diagnostics
├── tests/
│   ├── helpers.ts            # Temp-home + SKILL.md fixtures
│   ├── parser.test.ts        # Frontmatter, BOM, caps, sanitizer, slugifier
│   ├── scanner.test.ts       # Symlink, hardlink, precedence, custom roots
│   ├── ranker.test.ts        # Score calibration, bands, strict trust
│   └── cli.test.ts           # JSON contract, exit codes, init fail-closed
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
* `prepack` runs `tsup`, and `prepublishOnly` runs typecheck, lint, and tests, so a clean checkout cannot publish a tarball without a working `dist/cli.js`.

## 6. Vault & Trust Safety Guarantees in Distribution

* **Tri-State Trust on First Run:** Newly discovered skills default to `unknown`. Only `disabled` and invalid skills are excluded from ranking, ensuring immediate out-of-the-box utility after `npx hey-hi-hello init`.
* **Lossless Reversible Vault:** Discovery and ranking are strictly read-only. Opt-in `hey-hi-hello vault move` operations record `{ skillId, originalPath, vaultPath, movedAt, contentHash }` in `~/.hey-hi-hello/vault-manifest.json`, guaranteeing that `hey-hi-hello vault restore --all` returns every skill to its exact original location untouched.

## 7. Release & Publishing Workflow

### Why there is no "create package" page

npmjs.com has no UI to create a package: **the first `npm publish` creates it**,
and a trusted publisher can only be attached to a package that already exists.
So the bootstrap is exactly two manual steps, and everything after that is OIDC.

### One-time setup (maintainer)

1. Log in locally and publish the first version yourself:

```sh
npm login                       # or: npm config set //registry.npmjs.org/:_authToken npm_xxx
npm run check
npm publish --access public     # creates hey-hi-hello@0.1.0
```

2. Attach the trusted publisher on npmjs.com:
   avatar menu → **Packages** → `hey-hi-hello` → **Settings** → **Trusted Publisher** →
   **Add trusted publisher** → **GitHub Actions**, with these exact values
   (all case-sensitive, `release.yml` is the *filename*, not the path):

   | Field | Value |
   | :--- | :--- |
   | Organization or user | `zvirox` |
   | Repository | `hey-hi-hello` |
   | Workflow filename | `release.yml` |
   | Environment name | `release` (leave empty if you later drop the environment from the job) |
   | Allowed actions | **Allow `npm publish`** — created configs allow only `npm stage publish` by default, and `release.yml` uses `npm publish` |

3. Recommended hardening on the same Settings page: **Publishing access** →
   "Require two-factor authentication and disallow tokens", then revoke any
   token you used for step 1. Trusted publishers keep working after that.

### Recurring release

```sh
git tag v0.1.1 && git push origin v0.1.1      # package.json version must match
# publish a GitHub Release for that tag; .github/workflows/release.yml does the rest
```

The workflow re-runs `npm run check`, prints the tarball, and runs
`npm publish --provenance --access public` with only `id-token: write` as its
credential. npm attaches provenance automatically for OIDC publishes from a
public repository.

### Gotchas that will bite

- **A new trusted publisher must complete its first real publish within 2 days**,
  or npm expires that configuration and you have to delete and recreate it. Do
  step 1, then tag a patch release within the same day.
- **`repository.url` in `package.json`** must exactly match the GitHub repo,
  or provenance and trusted publishing both fail: currently
  `https://github.com/zvirox/hey-hi-hello.git`.
- **GitHub-hosted runners only.** Self-hosted runners are unsupported.
- npm does not validate the publisher config when you save it; a wrong
  workflow filename only shows up as `ENEEDAUTH` at publish time.
- **Version guards (V2-P0):** the release workflow refuses a stable publish
  that is not greater than the current npm `latest`, and verifies the
  `SKILL.md` npx pin and version stamp equal `package.json`. Mark a GitHub
  Release as prerelease to publish to the npm `next` tag instead; prereleases
  never touch `latest`.

### CI Pipeline (GitHub Actions)

`.github/workflows/ci.yml` runs `biome check`, `tsc --noEmit`, and `vitest run`
on Ubuntu and Windows against Node 20.x and 22.x, and on macOS against 22.x,
plus a job that asserts the tarball contains `dist/cli.js` and nothing from
`docs/` or `tests/` and audits the runtime dependencies. macOS pins the Intel
image (`macos-15-intel`) because `macos-latest` is macOS 26 arm64, whose hosted
runners queue long enough that GitHub cancels the job before it starts. The
local equivalents of these gates are `npm run check` and `npm pack --dry-run`.
