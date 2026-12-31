# Contributing

Thanks for caring about how a skill router should behave. This file covers how
to work on the codebase; [README.md](README.md) explains what the tool does and
[docs/PRD.md](docs/PRD.md) says what it must never do.

## Ground rules

These are load-bearing. A PR that breaks one of them will be asked to change,
not argued about.

1. **`scan` and `rank` are read-only.** They must never write inside a skill
   directory, a project directory, or an agent's config directory. The only
   writable state they own is `~/.hey-hi-hello/index.json` (the discovery cache)
   and, on request, the config file.
2. **No skill file is ever deleted.** The only mutation in the codebase is the
   opt-in `vault move` / `vault restore` pair, which is dry-run by default, hash
   verified, and individually reversible.
3. **Hooks fail silent.** `hey-hi-hello hook` always exits `0` and prints nothing
   on error, so a bug in ranking can never break a user's coding session.
4. **Numbers are measured, not asserted.** No latency, accuracy, or token figure
   enters a doc (including the README) without naming how and where it was
   measured. Token counts are always labeled as estimates — they are
   `(name + description) characters / 4`.
5. **Dependencies stay minimal.** Four runtime dependencies today:
   `commander` (CLI parsing), `yaml` (frontmatter/config), `zod` (config
   validation), and `@clack/prompts` (the interactive `init` wizard only —
   loaded lazily via dynamic `import()`, so `hook`, `rank`, `scan`, `status`,
   `doctor`, and non-interactive `init` never load it). A new one needs a
   reason that a few hundred lines do not cover.
6. **Never claim an unverified capability.** Adapters report
   `loaded_verified` / `invocation_requested` honestly; unknown support is
   reported as manual fallback rather than assumed.
7. **Manifest migrations are forever.** Any change to the vault manifest
   format ships with a migration step in `MANIFEST_MIGRATIONS`
   (`src/vault.ts`) and a test fixture of the previous version. Older
   manifests migrate (backed up first); newer ones are refused with an
   update hint — never strand a user's vault.

## Setup

```sh
npm ci             # use Node 24 and the committed lockfile
npm run build      # bundle src/cli.ts -> dist/cli.js
npm run check      # typecheck + Biome lint + the vitest suite
```

The installed CLI requires Node >=20.12.0. Vitest 5 requires Node
`^22.12.0 || ^24.0.0 || >=26.0.0` for development. See the
[release guide](docs/RELEASE.md) for installed CLI coverage.

`npm run check` is the gate. Nothing is committed with it red.

## Useful scripts

| Script or command | What it does |
| :--- | :--- |
| `npm run dev` | Run the CLI straight from TypeScript via `tsx` |
| `npm test` | Builds `dist`, then runs the vitest suite |
| `npm run eval` | Ranking quality on 50 synthetic prompts (top-1 / top-3) |
| `npm run check` | Typecheck, Biome, README metric drift and Vitest |
| `npm run format` | Biome in-place fixes; run it before committing |
| `npm run benchmark:record` | Record a curated run and regenerate README metrics |
| `npm run metrics:check` | Compare published metrics with committed results |
| `npm run release:verify` | Build twice, verify the package and exercise install through rollback in a disposable profile |
| `npm pack --dry-run` | Verifies what ships in the npm tarball |
| `npm audit --omit=dev` | Dependency audit for the runtime tree |

While iterating, `npx vitest run tests/scanner.test.ts` runs a single file;
`tests/cli.test.ts` spawns the real `dist/cli.js`, so rebuild (`npm run build`)
after changing `src/` before running CLI-level tests. `npm test` does that for
you via `pretest`.

## Code layout

| Module | Responsibility |
| :--- | :--- |
| `src/cli.ts` | Every command, flag, output format, and the JSON error contract |
| `src/scanner.ts` + `src/parser.ts` | Read-only discovery, validation, scope/collision handling, cache |
| `src/config.ts` | Zod schema, config-path resolution, `~` expansion, trust resolution |
| `src/ranker.ts` | Coverage scoring (weighted keyword coverage, phrase/name signals), banding, budget and dependency selection, deferral reasons |
| `src/dependencies.ts` | Dependency-closure resolution (missing / disabled / untrusted / cycles) |
| `src/wizard.ts` | `@clack/prompts` install flow, injected prompter for tests |
| `src/vault.ts`, `src/vault-transaction.ts` | Vault planning, locked transfers, integrity checks and recovery |
| `src/status.ts`, `src/doctor.ts` | Reporting and install health checks |
| `src/hook.ts`, `src/hook-settings.ts` | Claude Code `UserPromptSubmit` hook and its settings merge |
| `src/types.ts` | Shared types for every JSON document |

Docs: [CLI reference](docs/CLI.md), [Configuration](docs/CONFIGURATION.md),
[Architecture](docs/ARCHITECTURE.md), [Distribution](docs/DISTRIBUTION.md),
[Plan](docs/PLAN.md), [PRD](docs/PRD.md).

## Testing conventions

- Fixtures build a throwaway `HOME` in a temp dir (see `tests/helpers.ts`), and
  CLI tests clear `VITEST` from the child environment so the real entrypoint
  runs. Nothing in the suite touches your machine's skill directories.
- **Non-TTY and CI behavior is tested explicitly.** Every interactive path needs
  a non-interactive counterpart that fails closed.
- Prompt-driven logic takes an injected interface rather than reading stdin.
  `src/wizard.ts` is the example: the flow is unit-tested with a scripted
  prompter, the real `@clack/prompts` wiring is verified manually in a terminal.
- `exactOptionalPropertyTypes` is on, and Biome's `noDelete` is enforced; both
  are intentional. Use conditional object spreads for optional fields.
- Prefer a real end-to-end check over a mock where it is cheap. The vault work,
  for example, is trusted because a 442-skill real inventory round-tripped
  byte-identically, not because a unit test moved two fixtures.

## Commits and PRs

- One task per commit, `npm run check` green before it lands, docs updated in the
  same commit as the change they describe.
- Subject style: `feat(rank): ...`, `fix(vault): ...`, `docs: ...`, matching the
  history in `git log --oneline`.
- A PR description states what was measured. If you changed ranking, include the
  `npm run eval` output. If you touched latency, include cold and warm numbers.
- Keep `docs/PLAN.md` checkboxes honest: a box is checked when the work is done
  and verified, not when it is written.

## Reporting bugs

Use [SECURITY.md](SECURITY.md) for anything security-sensitive (paths escaping
configured roots, config values touching the prototype, a hook that does not fail
silent). Everything else goes through a normal GitHub issue.