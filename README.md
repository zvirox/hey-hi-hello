<p align="center">
  <a href="https://github.com/zvirox/hey-hi-hello">
    <img src=".github/assets/logo.png" alt="hey-hi-hello logo: a white cat waving a sign that reads Hi!" width="176" />
  </a>
</p>

<h1 align="center">hey-hi-hello</h1>

<p align="center"><strong>Local skill discovery and routing for AI coding agents</strong></p>

<p align="center">
  Scans the agent skills already installed on your machine and routes each task
  to the few that matter — offline, read-only, and without any config on the
  first run.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="License: MIT" /></a>
  <a href="#quickstart"><img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Requires Node.js 20 or newer" /></a>
  <a href="https://zvirox.in"><img src="https://img.shields.io/badge/website-zvirox.in-38BDF8?style=flat-square&labelColor=0F172A" alt="Website: zvirox.in" /></a>
</p>

<p align="center">
  <a href="https://github.com/zvirox/hey-hi-hello">GitHub</a> ·
  <a href="https://zvirox.in">Website</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#commands">Commands</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#status">Status</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#maintainer">Maintainer</a>
</p>

<p align="center">
  <table>
    <tr>
      <td align="right"><b>Start</b></td>
      <td align="center"><a href="#what-is-hey-hi-hello">What It Is</a></td>
      <td align="center"><a href="#quickstart">Quickstart</a></td>
      <td align="center"><a href="#commands">Commands</a></td>
    </tr>
    <tr>
      <td align="right"><b>Setup</b></td>
      <td align="center"><a href="#configuration">Configuration</a></td>
      <td align="center"><a href="#how-it-works">How It Works</a></td>
      <td align="center"><a href="#tech-stack">Tech Stack</a></td>
    </tr>
    <tr>
      <td align="right"><b>Project</b></td>
      <td align="center"><a href="#status">Status</a></td>
      <td align="center"><a href="#documentation">Documentation</a></td>
      <td align="center"><a href="#development">Development</a></td>
    </tr>
    <tr>
      <td align="right"><b>Community</b></td>
      <td align="center"><a href="#maintainer">Maintainer</a></td>
      <td align="center"><a href="#license">License</a></td>
    </tr>
  </table>
</p>

<p align="center"><a id="top"></a></p>

---

## What is hey-hi-hello?

Anyone who runs a coding agent accumulates skills: dozens, then hundreds of
`SKILL.md` files spread across `~/.claude/skills/`, `~/.agents/skills/`,
`~/.cursor/skills/`, `~/.config/opencode/skills/`, and project directories. Two
things go wrong at that size.

First, **recall friction** — you cannot remember which of 100+ skills is called
`web-motion` or `better-accessibility`, so the right skill simply never fires.
Second, the **token tax** — keeping every skill in a native agent directory
makes the agent inject every name and description into the system prompt on
every turn.

hey-hi-hello is one entry point that fixes the first problem and reports on the
second. You start a prompt with `/hey-hi-hello` (or `@hey-hi-hello`, or call the
CLI directly), describe the task in plain language, and the agent gets back a
short, scored, explainable list of the skills that actually match — with the
absolute path to each `SKILL.md` so it can be read or natively loaded.

Everything runs on your machine. There is no network call, no API key, no
account, and no daemon.

**What it is not:** it does not replace your coding agent, rewrite your skill
files, run scripts bundled inside skills, or force-load anything into a session.
Discovery, indexing, and ranking are strictly read-only.

---

## Quickstart

Requires **Node.js 20 or newer** and npm. The package is not on npm yet, so the
supported path today is a clone (see [Status](#status)).

```sh
git clone https://github.com/zvirox/hey-hi-hello.git
cd hey-hi-hello
npm ci
npm run build
```

Then route a task:

```sh
node dist/cli.js rank "design an accessible settings dashboard"
```

You should see a routing report similar to this one, from a machine with 163
installed skills:

```text
Hey-Hi-Hello — Skill Routing Report

Task: design an accessible settings dashboard
Discovered: 163 | Eligible: 162 | Selected: 2
Scan warnings: 0 issue(s), 9 collision(s)
Timing: scan 30.54 ms | rank 6.96 ms | process 142.64 ms

  • frontend-ui                score= 76 (relevant) [unknown]
    Matched design, accessible, settings, dashboard in description (/home/user/.agents/skills/frontend-ui/SKILL.md)
  • refero-design              score= 59 (supporting) [unknown]
    Matched design, dashboard in name, description (/home/user/.agents/skills/refero-design/SKILL.md)
```

Every line is traceable: the score, the band, the terms that matched, and the
file the agent should read next.

To run it as a command instead of through `node`, install the clone globally:

```sh
npm install -g .
hey-hi-hello --version
```

Machine-readable output for agents and scripts, with compact JSON by default and
`--pretty` for humans:

```sh
hey-hi-hello rank "security audit an API" --json
hey-hi-hello scan --json --pretty
```

---

## Commands

| Command | What it does |
| :--- | :--- |
| `scan` | Discovers and validates every `SKILL.md` across configured roots, then reports issues, collisions, and per-skill scope and trust. Read-only. |
| `rank "<prompt>"` | Ranks the discovered inventory against a task prompt and returns scored, banded selections with match reasons and absolute file paths. |
| `init` | Installs the `hey-hi-hello` entry-point `SKILL.md` into the agents it detects (`claude`, `codex`, `opencode`, `cursor`), and optionally creates the vault directory. |

`explain`, `inventory`, `vault`, `status`, `doctor`, and `config` are Phase 1
work and are not implemented yet — see [Status](#status).

### Flags

| Flag | Applies to | Default | Notes |
| :--- | :--- | :--- | :--- |
| `--json` | `scan`, `rank`, `init` | off | One compact JSON document on stdout, `ok: true` on success |
| `--pretty` | `scan`, `rank`, `init` | off | Indented JSON for humans |
| `--cwd <dir>` | `scan`, `rank` | working directory | Also the base for relative `--custom` paths |
| `--custom <paths...>` | `scan`, `rank` | none | Extra global skill directories, resolved against `--cwd` |
| `--config <file>` | `scan`, `rank` | platform config path | Overrides the config location for this run |
| `--top <n>` | `rank` | `ranking.primary_limit` (5) | Explicit flag beats config |
| `--min-score <0-100>` | `rank` | `ranking.minimum_score` (55) | Explicit flag beats config |
| `--strict-trust` | `rank` | `safety.strict_trust` | Keep only explicitly trusted skills |
| `--yes` | `init` | off | Install to all detected agents |
| `--agents <list>` | `init` | none | Comma-separated explicit targets |
| `--vault` | `init` | off | Create `~/.hey-hi-hello/vault/` |

Exit codes are `0` (success), `2` (usage or config), and `3` (internal). In
`--json` mode a failure prints `{"ok":false,"error":{"code":...,"message":...}}`
instead of a stack trace, so an agent never has to scrape stderr.

```sh
hey-hi-hello init --yes                      # detected agents
hey-hi-hello init --agents claude,opencode   # explicit targets
hey-hi-hello init --yes --vault              # also create the vault directory
```

In a non-interactive shell without `--yes` or `--agents`, `init` fails closed:
no filesystem changes, exit code `2`, and one line naming the flag it needs.

---

## Configuration

Optional. A missing config file is not an error — every default below comes from
`src/config.ts`.

`scan` and `rank` read, in order: `--config <file>`, then
`HEY_HI_HELLO_CONFIG`, then the platform default
(`$XDG_CONFIG_HOME/hey-hi-hello/config.yaml` on Linux,
`~/Library/Application Support/hey-hi-hello/config.yaml` on macOS,
`%APPDATA%\hey-hi-hello\config.yaml` on Windows).

```yaml
safety:
  default_trust: unknown      # trusted | unknown | disabled
  strict_trust: false         # keep only trusted skills when ranking
  trusted_directories:        # nested skills inherit trust from the entry
    - ~/.agents/skills
  disabled_directories: []    # wins over trusted_directories
ranking:
  minimum_score: 55
  primary_limit: 5
```

| Key | Default | Enforced? | What it changes |
| :--- | :--- | :---: | :--- |
| `safety.default_trust` | `unknown` | Yes | Trust assigned to skills outside every listed directory |
| `safety.strict_trust` | `false` | Yes | When true, ranking keeps only explicitly trusted skills |
| `safety.trusted_directories` | `[]` | Yes | Directories (and everything nested under them) marked trusted |
| `safety.disabled_directories` | `[]` | Yes | Directories excluded from ranking; beats `trusted_directories` |
| `ranking.minimum_score` | `55` | Yes | Score floor for a selection |
| `ranking.primary_limit` | `5` | Yes | Default `--top` |
| `ranking.supporting_limit` | `3` | Parsed only | Phase 3 supporting-skill budget |
| `ranking.max_activated` | `8` | Parsed only | Phase 3 skill-count cap |
| `ranking.max_context_tokens` | `12000` | Parsed only | Phase 3 token budget |
| `ranking.strategy` | `bm25` | Parsed only | Reserved for Phase 3 hybrid retrieval |
| `vault.enabled` / `vault.path` | `false` / `~/.hey-hi-hello/vault` | Parsed only | Phase 1 vault |
| `mode` | `manual` | Parsed only | Phase 2 automatic routing |
| `visibility.*` | see `src/config.ts` | Parsed only | Phase 1 reporting verbosity |
| `privacy.*` | `false` | Parsed only | Phase 1 local debugging options |

An invalid config exits `2` with a `CONFIG` error that names the offending key,
so a typo in `minimum_score` cannot silently disable your settings.

---

## How It Works

Discovery, scoring, and reporting are three separate passes. Nothing in the
chain writes to disk.

```mermaid
flowchart LR
    subgraph Discovery
        Roots["Configured roots<br/>project · agent · global · shared · vault"]
        Scanner["scanner.ts<br/>realpath, caps, precedence"]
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

**Discovery.** All configured roots are canonicalized with `realpath` before
anything is classified, so a symlink from `~/.claude/skills/foo` into
`~/.agents/skills/foo` resolves as the same physical file instead of a phantom
duplicate. Symlinks are accepted only when their target lands inside **any**
configured root, which keeps `~/.agents/skills` reachable while `/etc` and
arbitrary paths are rejected. Hard links are refused, and file, frontmatter, tag,
and depth caps bound what a hostile `SKILL.md` can make the process allocate.

**Trust.** `trust` is decided by directory provenance, not by scope. A
`trusted_directories` entry matches the directory itself and every skill nested
beneath it, with both sides canonicalized so symlinked skill directories
resolve. `disabled_directories` wins over `trusted_directories`, and everything
unmatched falls back to `safety.default_trust` — `unknown` on a fresh install,
which is annotated in the output but never filtered out. Trust gates
higher-risk behavior, never visibility.

**Scoring.** Each query term takes the strongest field it appears in, weighted by
field quality and dampened by how common the term is across a fixed 200-skill
reference corpus, so adding unrelated skills to your inventory does not quietly
move existing scores.

| Signal | Field quality | Weight rationale |
| :--- | :---: | :--- |
| `name` | 1.00 | Direct statement of what the skill is |
| `tags` | 0.92 | Author-curated keywords |
| `category` | 0.85 | Structured but often absent |
| `description` | 0.78 | Free text; the only field most real skills carry |
| Project context | 0.70 | Weak corroboration from `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod` |

Coverage is expanded with a square root and a small multi-field bonus, which is
what stops a single weak description match from looking like a perfect one.
Decision bands are exactly the PRD's: `85–100` strong, `70–84` relevant,
`55–69` supporting, below `55` excluded.

**Precedence.** Duplicate ids resolve by scope first — project, then
agent-specific, then global, then shared, then vault — then by trust, then by
path. Scope stays authoritative; trust only breaks ties inside one scope.

---

## Status

Implemented and tested:

- `scan`, `rank`, `init` commands, JSON error contract, exit codes.
- Config loading and directory-provenance trust (`--config`, `HEY_HI_HELLO_CONFIG`).
- 76 automated tests, green `typecheck`, `lint`, `test`, and `pack` gates.

Phase 1, not yet delivered:

- `index.json` cache, the Skill Vault (`vault move` / `vault restore`), and the
  `explain`, `inventory`, `config`, `status`, and `doctor` commands.
- Budget enforcement for `max_activated` / `max_context_tokens`, dependency
  resolution, and `visibility` / `privacy` config.

Two honest caveats:

- **Cold start is ~200 ms, not the 150 ms target.** A full invocation re-reads
  every `SKILL.md` on every run; the `index.json` cache is what closes that gap.
  In-process ranking itself is ~7 ms. Timing is reported separately because
  conflating the two hides the number that matters.
- **npm publishing is Phase 4.** Until a release is tagged there is no
  `npx hey-hi-hello`. The entry skill avoids this entirely: `init` writes the
  command that actually runs on your machine — the `hey-hi-hello` binary when
  it is on PATH, otherwise `node <absolute path to dist/cli.js>`. An `npx`
  fallback is added only once the package is published.
- Runtime behavior is verified on Linux only; Windows and macOS paths are
  implemented and spec'd but untested.

---

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| Language | TypeScript (`strict`) | End-to-end type safety across src and tests |
| Runtime | Node.js 20+ | No native addons, so `npx` never triggers a C++ build |
| Bundler | `tsup` | One small ESM file, `dist/cli.js`, for fast cold starts |
| CLI framework | `commander` 13 | Subcommands, flags, and structured usage errors |
| Parsing and validation | `yaml` 2 + `zod` 4 | Frontmatter parsing and config validation |
| Lint and format | Biome | One command for both, configured in `biome.json` |
| Tests | Vitest 5 | 76 unit and CLI tests over temp-`HOME` fixtures |
| Runtime dependencies | 3 | `commander`, `yaml`, `zod` |

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [PRD](docs/PRD.md) | Product requirements, contracts, CLI spec, roadmap |
| [Architecture](docs/ARCHITECTURE.md) | Data flow, module responsibilities, storage, decisions |
| [Distribution](docs/DISTRIBUTION.md) | Install paths, cross-platform behavior, release workflow |
| [Plan](docs/PLAN.md) | Phase tasks, exit criteria, definition of done |

---

## Development

```sh
npm ci            # install from the committed lockfile
npm run build     # bundle src/cli.ts -> dist/cli.js
npm run typecheck # tsc --noEmit
npm run lint      # biome check .
npm test          # builds, then runs the Vitest suite
```

`npm run check` runs typecheck, lint, and tests together. `npm pack --dry-run`
shows the tarball, which `prepack` guarantees contains a built `dist/cli.js`.

Test fixtures build a throwaway `HOME` under the OS temp directory, so the suite
never touches your real skill directories, and a scan/rank pass is asserted to
leave every installed file untouched.

---

## Maintainer

<p align="center">
  <a href="https://www.zvirox.in">
    <img src=".github/assets/logo.png" alt="Zvirox logo: a white cat waving a sign that reads Hi!" width="128" />
  </a>
</p>

<p align="center">
  <strong>Prakashpuri Gauswami (<a href="https://github.com/zvirox">@zvirox</a>)</strong><br />
  Cybersecurity Analyst & SOC Practitioner · Agentic AI Builder · Gujarat, India
</p>

<p align="center">
  <a href="https://github.com/sponsors/zvirox">
    <img src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub Sponsors" />
  </a>
  <a href="https://ko-fi.com/zvirox">
    <img src="https://img.shields.io/badge/Support-Ko--fi-ff5e5b?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
  </a>
</p>

I build local-first, zero-telemetry tools under **Zvirox**, and use the work to
study system boundaries and security architecture hands-on. hey-hi-hello exists
because a coding agent that cannot find the right skill is worse than one with
no skills at all.

| Contact | |
| :--- | :--- |
| Website | [zvirox.in](https://zvirox.in) |
| GitHub | [github.com/zvirox](https://github.com/zvirox) |
| Project and general email | [info@zvirox.in](mailto:info@zvirox.in) |
| Security and confidential | [zvirox@proton.me](mailto:zvirox@proton.me) |
| LinkedIn | [in/plgsevala](https://www.linkedin.com/in/plgsevala) |
| YouTube | [@zvirox_in](https://www.youtube.com/@zvirox_in) |

Other Zvirox projects are listed on the [website](https://zvirox.in).

---

## Star History

<p align="center">
  <a href="https://www.star-history.com/#zvirox/hey-hi-hello&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=zvirox/hey-hi-hello&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=zvirox/hey-hi-hello&type=Date" />
      <img alt="Star History chart for zvirox/hey-hi-hello" src="https://api.star-history.com/svg?repos=zvirox/hey-hi-hello&type=Date" width="100%" />
    </picture>
  </a>
</p>

---

## License

Released under the [MIT License](LICENSE) — SPDX identifier `MIT`, copyright
(c) 2026 Zvirox.

<p align="center"><br /><a href="#top"><strong>Back to top</strong></a> · Built in public by <a href="https://www.zvirox.in">Zvirox</a></p>