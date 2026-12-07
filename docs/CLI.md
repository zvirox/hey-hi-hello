# CLI reference

`hey-hi-hello` has four commands today: `scan`, `rank`, `hook`, and `init`.
The `vault`, `status`, `explain`, `inventory`, `config`, and `doctor` commands
are on the roadmap — see [PLAN.md](PLAN.md).

All commands are read-only except `init` and (later) the vault commands.
`init` writes the entry skill into your agent skill directories, can merge a
hook into `~/.claude/settings.json`, and with `--vault` creates the vault
directory.

## Commands

| Command | What it does |
| :--- | :--- |
| `scan` | Discovers and validates every `SKILL.md` across configured roots, then reports issues, duplicate collisions, and per-skill scope and trust. Read-only. |
| `rank "<prompt>"` | Ranks the discovered inventory against a task prompt and returns scored, banded selections with match reasons and absolute file paths. |
| `hook` | Reads a Claude Code `UserPromptSubmit` event as JSON on stdin and prints the matching skill files. Wired automatically by `init --hook claude`; not meant to be run by hand. Always exits `0` and prints nothing on error. |
| `init` | Installs the `hey-hi-hello` entry-point `SKILL.md` into the agents it detects (`claude`, `codex`, `opencode`, `cursor`), optionally wires the Claude Code hook, and optionally creates the vault directory. |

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
| `--hook <agent>` | `init` | none | Wire the automatic prompt hook; only `claude` is supported. Implies `--agents claude` when neither `--yes` nor `--agents` is given |
| `--remove` | `init` | off | Remove the hook instead of installing it; requires `--hook` and skips skill installation |
| `--no-hooks` | `init` | hooks on | Refuse hook wiring; cannot be combined with `--hook` |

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
hey-hi-hello init --hook claude              # entry skill + automatic Claude Code hook
hey-hi-hello init --hook claude --remove     # remove the hook again
```

In a non-interactive shell without `--yes` or `--agents`, `init` fails closed:
no filesystem changes, exit code `2`, and one line naming the flag it needs.
`--hook claude` counts as an explicit target, so it works non-interactively.

## Automatic mode (the Claude Code hook)

`init --hook claude` adds one `UserPromptSubmit` hook to
`~/.claude/settings.json` (creating the file if needed). Before editing it:

- The existing file is backed up next to itself as
  `settings.json.bak-<timestamp>` (mode `0600`).
- The hook is **merged** into the existing `hooks.UserPromptSubmit` array;
  every other setting, event, and hook is preserved.
- An invalid JSON or malformed `hooks` section is left untouched and reported
  as a warning, never replaced.

Running it again is a no-op (`unchanged`), and a stale command from a moved
checkout is updated in place rather than duplicated. `--remove` deletes only
our entry and keeps everything else; it does not reinstall the entry skill.

Claude Code passes each submitted prompt to the hook as JSON on stdin. The
hook prints a short block, at most three skills:

```text
Relevant skills for this task (read before starting):
- frontend-ui — /home/user/.agents/skills/frontend-ui/SKILL.md
- refero-design — /home/user/.agents/skills/refero-design/SKILL.md
```

Plain stdout at exit `0` is added to Claude's context. The hook skips
greetings and one-word prompts, skips prompts with no result above
`ranking.minimum_score`, is guarded against ranking its own output, and on any
error prints nothing and exits `0` so it can never block a prompt.

## The command inside the installed entry skill

`init` detects how the CLI is runnable on your machine and writes that into the
installed `SKILL.md`: the `hey-hi-hello` binary when it is on `PATH`, otherwise
`node <absolute path to dist/cli.js>`. The hook uses the same resolved command
plus ` hook`. There is no `npx` fallback until the package is published — a
pinned `npx` command would 404 today.
