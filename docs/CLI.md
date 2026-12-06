# CLI reference

`hey-hi-hello` has three commands today: `scan`, `rank`, and `init`. The
`vault`, `status`, `explain`, `inventory`, `config`, and `doctor` commands are
on the roadmap — see [PLAN.md](PLAN.md).

All commands are read-only except `init` and (later) the vault commands.
`init` only writes the entry skill into your agent skill directories and,
with `--vault`, creates the vault directory.

## Commands

| Command | What it does |
| :--- | :--- |
| `scan` | Discovers and validates every `SKILL.md` across configured roots, then reports issues, duplicate collisions, and per-skill scope and trust. Read-only. |
| `rank "<prompt>"` | Ranks the discovered inventory against a task prompt and returns scored, banded selections with match reasons and absolute file paths. |
| `init` | Installs the `hey-hi-hello` entry-point `SKILL.md` into the agents it detects (`claude`, `codex`, `opencode`, `cursor`), and optionally creates the vault directory. |

## Flags

| Flag | Applies to | Default | Notes |
| :--- | :--- | :--- | :--- |
| `--json` | `scan`, `rank`, `init` | off | One compact JSON document on stdout, `ok: true` on success |
| `--pretty` | `scan`, `rank`, `init` | off | Indented JSON for humans |
| `--cwd <dir>` | `scan`, `rank` | working directory | Also the base for relative `--custom` paths |
| `--custom <paths...>` | `scan`, `rank` | none | Extra global skill directories, resolved against `--cwd` |
| `--config <file>` | `scan`, `rank` | platform config path | Overrides the config location for this run |
| `--no-cache` | `scan`, `rank` | cache on | Ignore and rebuild the local index cache for this run |
| `--top <n>` | `rank` | `ranking.primary_limit` (5) | Explicit flag beats config |
| `--min-score <0-100>` | `rank` | `ranking.minimum_score` (55) | Explicit flag beats config |
| `--strict-trust` | `rank` | `safety.strict_trust` | Keep only explicitly trusted skills |
| `--yes` | `init` | off | Install to all detected agents |
| `--agents <list>` | `init` | none | Comma-separated explicit targets |
| `--vault` | `init` | off | Create `~/.hey-hi-hello/vault/` |
| `--no-hooks` | `init` | hooks on | Skip agent hook wiring (hooks are not implemented yet) |

## Machine-readable output

Agents and scripts should pass `--json`: one compact JSON document on stdout,
`ok: true` on success. `--pretty` indents it for humans.

```sh
hey-hi-hello rank "security audit an API" --json
hey-hi-hello scan --json --pretty
```

## Exit codes

| Code | Meaning |
| :--- | :--- |
| `0` | Success |
| `2` | Usage or config error (bad flag, missing prompt, invalid config) |
| `3` | Internal error |

In `--json` mode a failure prints
`{"ok":false,"error":{"code":"USAGE|CONFIG|INTERNAL","message":"..."}}` instead
of a stack trace, so an agent never has to scrape stderr.

## init examples

```sh
hey-hi-hello init --yes                      # detected agents
hey-hi-hello init --agents claude,opencode   # explicit targets
hey-hi-hello init --yes --vault              # also create the vault directory
```

In a non-interactive shell without `--yes` or `--agents`, `init` fails closed:
no filesystem changes, exit code `2`, and one line naming the flag it needs.

## The command inside the installed entry skill

`init` detects how the CLI is runnable on your machine and writes that into the
installed `SKILL.md`: the `hey-hi-hello` binary when it is on `PATH`, otherwise
`node <absolute path to dist/cli.js>`. There is no `npx` fallback until the
package is published — a pinned `npx` command would 404 today.
