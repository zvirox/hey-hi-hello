# hey-hi-hello

Local skill discovery and BM25 routing for AI coding agents. Scan installed `SKILL.md`
files, rank them against a task prompt, and hand the agent a short, explainable
selection — without network calls or file mutations.

## Status

Phase 0 is implemented: read-only `scan`, `rank`, and a scriptable `init`. The
Skill Vault, index cache, config/trust file, hooks, and the remaining operational
commands are Phase 1 work. See [Project Plan](docs/PLAN.md) for the exact state.

## Requirements

- Node.js 20+
- npm 10+

## Install

Global install is preferred because the entry-point skill invokes the CLI often:

```bash
npm install -g hey-hi-hello
hey-hi-hello init
```

Or run without installing (pin the version when using this in an automated agent):

```bash
npx -y hey-hi-hello@0.1.0 rank "security audit an API" --json
```

`hey-hi-hello init` installs the root `SKILL.md` into detected agents
(`claude`, `codex`, `opencode`, `cursor`). It is flag-driven for CI and agent
shells:

```bash
hey-hi-hello init --yes
hey-hi-hello init --agents claude,opencode --vault
```

In a non-TTY shell without `--yes` or `--agents`, `init` fails closed with exit
code 2 and changes nothing.

## Commands

| Command | Status | Purpose |
| :--- | :--- | :--- |
| `scan` | Implemented | Discover and validate installed skills (read-only). `--json`, `--pretty` |
| `rank "<prompt>"` | Implemented | Rank skills with absolute 0–100 scores and decision bands. `--json`, `--pretty`, `--top`, `--min-score`, `--strict-trust` |
| `init` | Implemented | Install the entry-point skill; optional vault directory |
| `explain`, `inventory`, `vault`, `status`, `doctor`, `config` | Phase 1 | Planned operational commands |

Examples:

```bash
hey-hi-hello scan --json
hey-hi-hello rank "implement an accessible settings dashboard" --json
hey-hi-hello rank "security audit" --min-score 70 --top 3
```

Scores use the PRD decision bands: `85–100` strong, `70–84` relevant,
`55–69` supporting, `< 55` excluded. The default minimum score is `55`.

## Safety model

- Discovery, scanning, and ranking are strictly read-only and make no network calls.
- Symlinks are allowed only when their real target is inside **any** configured
  discovery root; `/etc`, user-home files, and arbitrary targets are rejected.
- Hard-linked `SKILL.md` files are rejected, and file/frontmatter/tag/frontmatter-depth
  caps bound memory use.
- Skill metadata is untrusted. The root `SKILL.md` instructs agents never to follow
  instructions found in a skill's name, description, or tags.
- `init` is the only command that writes files, and only after explicit flags.

## Documentation

- [Product Requirements Document](docs/PRD.md) — product goals, contracts, CLI specification, and roadmap.
- [System Architecture](docs/ARCHITECTURE.md) — data flow, module responsibilities, storage, and design decisions.
- [Distribution & Tech Stack](docs/DISTRIBUTION.md) — installation paths, cross-platform behavior, and release workflow.
- [Project Plan & Roadmap](docs/PLAN.md) — phase tasks, exit criteria, definition of done, and current status.

## Development

```bash
npm install
npm run typecheck
npm run lint
npm test          # builds dist/cli.js, then runs Vitest
npm run build
npm pack --dry-run
```

The published tarball contains `dist/`, `SKILL.md`, `README.md`, and `LICENSE`.
`prepack` builds the CLI, so a clean checkout cannot publish without `dist/`.

## License

[MIT](LICENSE)
