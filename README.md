<p align="center">
  <a href="https://github.com/zvirox/hey-hi-hello">
    <img src=".github/assets/logo.png" alt="hey-hi-hello logo: a white cat waving a sign that reads Hi!" width="500" />
  </a>
</p>

<h1 align="center">hey-hi-hello</h1>

<p align="center"><strong>Finds the right AI skill for your task, automatically.</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="License: MIT" /></a>
  <a href="#install"><img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Requires Node.js 20 or newer" /></a>
  <a href="https://github.com/zvirox/hey-hi-hello/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/zvirox/hey-hi-hello/ci.yml?branch=main&style=flat-square&label=CI&labelColor=0F172A" alt="CI status" /></a>
  <a href="https://www.npmjs.com/package/hey-hi-hello"><img src="https://img.shields.io/npm/v/hey-hi-hello?style=flat-square&logo=npm&logoColor=white&labelColor=0F172A&color=22C55E" alt="npm version" /></a>
</p>

<a id="top"></a>

Too many AI skills to remember? Just describe your task. hey-hi-hello looks at
the skills already on your computer, picks the few that fit, and hands them to
your coding agent.

Everything runs on your computer. No account, no internet, and no changes to
your files unless you ask.

## The problem

- You install dozens of skills and forget most of them, so the right one never
  gets used.
- Every installed skill adds cost to every chat, even when it is not needed.

## The fix

hey-hi-hello reads the skills you already have, picks the best matches for
your task, and tells you why. It marks skills from folders you trust as
trusted, and it never changes your files unless you tell it to.

The optional vault moves unused skills out of your agent's skill folders, so
your agent stops paying for them on every turn. Nothing is deleted, and one
command puts everything back.

## Try it

In your coding agent, start with `/hey-hi-hello` and describe the task:

```
/hey-hi-hello design an accessible settings dashboard
```

hey-hi-hello checks all your installed skills and answers (abridged — `--json`
prints the full scored detail):

```text
Task: design an accessible settings dashboard
Checked 163 skills, picked 2:

  • frontend-ui      (best match)   matched: design, accessible, settings, dashboard
  • refero-design    (also useful)  matched: design, dashboard
```

Your agent now reads just those two skills instead of all 163.

## How it saves tokens

Your agent reads every installed skill's name and description on every turn,
needed or not.

The vault moves the skills you are not using out of your agent's folders. They
stay on your machine, and one command puts everything back exactly where it
was:

```sh
hey-hi-hello vault move --all      # dry run: shows exactly what would move
hey-hi-hello vault move --all --yes
hey-hi-hello vault restore --all --yes
```

The `status` command shows your own before-and-after numbers — we do not
quote a saving figure in this README.

## Install

Requires **Node.js 20.12 or newer**. Install the published package:

```sh
npm install -g hey-hi-hello && hey-hi-hello --version
```

Or run it once without installing: `npx hey-hi-hello rank "<your task>"`.

## Turn on automatic mode

Run once:

```sh
hey-hi-hello init --yes
```

That installs a small entry skill into every coding agent it finds (Claude
Code, Codex, OpenCode, Cursor). After that, start a task with
`/hey-hi-hello` and the agent routes it for you — you never have to remember a
skill name.

On Claude Code you can go one step further and route every prompt with no
command typed at all:

```sh
hey-hi-hello init --hook claude
```

The hook prints the matching skill files just before Claude answers. It fails
silent on any error, so a broken install can never block your prompt. The
command merges into `~/.claude/settings.json` after backing it up; remove it
with `hey-hi-hello init --hook claude --remove`. If you move or delete the
folder this was installed from, run `hey-hi-hello doctor` — it checks that
the wired command still runs.

Codex gets the same treatment: `hey-hi-hello init --hook codex` merges a
`UserPromptSubmit` command hook into `~/.codex/hooks.json` (Codex then asks
you to review and trust it via `/hooks`). `hey-hi-hello init --hook opencode`
installs a small local OpenCode plugin that appends the same hint block to
admitted prompts. Cursor's prompt hook can block a submission but cannot add
context, so Cursor stays on the entry skill below.

After `hey-hi-hello init --hook claude`, just type your task normally:

```
the pod keeps crash looping with OOMKilled
```

hey-hi-hello quietly adds a short hint for Claude before it answers (actual
output, captured from `hey-hi-hello hook` against a test skill set; the home
path is shortened):

```
Relevant skills for this task (read before starting):
- kubernetes-ops — /home/you/.agents/skills/kubernetes-ops/SKILL.md
```

You never typed a skill name. Results depend on which skills you have
installed.

| Agent | Install | Automatic routing |
| :--- | :--- | :--- |
| Claude Code | `init --yes` / `init --hook claude` | Yes, via its `UserPromptSubmit` hook |
| Codex | `init --yes` | Yes, via its `UserPromptSubmit` hook (`init --hook codex`; trust it via `/hooks` in Codex) |
| OpenCode | `init --yes` | Yes, via a local plugin (`init --hook opencode`; live-session check pending — see [Verification](docs/VERIFICATION.md)) |
| Cursor | `init --yes` | Not yet — use `/hey-hi-hello` in a prompt |
| Antigravity | `npx skills add zvirox/hey-hi-hello` | Not yet, and its paths are unverified |

## Commands

| Command | What it does |
| :--- | :--- |
| `hey-hi-hello rank "<task>"` | Picks the best few skills for what you asked, with the reasons. |
| `hey-hi-hello scan` | Lists every skill it found, plus any problems. Read-only. |
| `hey-hi-hello init --yes` | Installs the entry skill into your agents. |
| `hey-hi-hello init --hook claude` | Wires automatic routing into Claude Code, Codex, or OpenCode (`--hook claude|codex|opencode`). |
| `hey-hi-hello vault move --all` | Moves unused skills into the vault (dry run; `--yes` applies). |
| `hey-hi-hello status` | Shows the estimated tokens saved per turn. |
| `hey-hi-hello inventory` | Lists every skill, where it lives, and its trust. |
| `hey-hi-hello explain <skill> "<task>"` | Says why one skill matched or did not. |
| `hey-hi-hello config` | Shows the resolved configuration and where it came from. |
| `hey-hi-hello doctor` | Checks the install: config, entry skill, hook, vault, cache. |

Every command except `hook` takes `--json` for machine-readable output. Every flag
and exit code is in [docs/CLI.md](docs/CLI.md).

## Updating

```sh
hey-hi-hello update          # checks npm, upgrades, refreshes your agents
hey-hi-hello update --check  # just look, change nothing
hey-hi-hello init --refresh  # refresh the installed skill only (works offline)
```

Using `npx`? You always get the newest version. Installed from a clone?
`git pull && npm ci && npm run build`, then `hey-hi-hello init --refresh`.

hey-hi-hello never uses the network on its own. Only `hey-hi-hello update`
talks to npm, and only when you run it.

## Status

Working today, verified on Linux:

- Finds and ranks every installed skill. Repeat runs are cached: measured
  ~150 ms per run including startup on the 170-skill reference machine, vs
  ~216 ms for the first uncached run when every skill is read once (the
  `< 150 ms` cold-start target is still open — see
  [docs/VERIFICATION.md](docs/VERIFICATION.md)).
- Installs the entry skill into all four agents, with a command inside it that
  actually runs on your machine.
- Wires Claude Code's `UserPromptSubmit` hook on request (`init --hook
  claude`), confirmed by the maintainer in a real headless Claude Code
  session on 2026-12-07 (Linux; see [docs/VERIFICATION.md](docs/VERIFICATION.md)).
  The equivalent Codex hook (`init --hook codex`, same proven command,
  Codex-shaped event tested) and an OpenCode plugin built against the
  documented prompt-admission API (`init --hook opencode`) are implemented;
  the OpenCode plugin has not yet been exercised in a live OpenCode session.
- Moves skills into the vault and restores them losslessly
  (`vault move/restore`, dry run by default, hash-verified), and `status`
  reports the estimated per-turn token saving. Verified by the maintainer
  end to end on a real 442-skill inventory on 2026-12-07 (Linux; details in
  [docs/VERIFICATION.md](docs/VERIFICATION.md)): only the entry skills remained after `move --all`,
  routing still found vaulted skills, and `restore --all` left the tree
  byte-identical.
- `inventory` lists every skill with its location and trust, `explain`
  shows why one skill did or did not match a prompt, and `doctor` checks the
  whole install.
- 280 automated tests; `scan` and `rank` never write to your files.
- Ranking quality is measured, not assumed — and reported in two numbers:
  `npm run eval` scores **96% top-3** on its 50-prompt tuning set, but only
  **33%** on a separate 30-prompt held-out set written blind (below our 85%
  target; the misses are mostly empty results, where messy real-world
  phrasing scores under the selection floor). We tune against the tuning
  set only and never against the held-out set; `rank --json` and `explain`
  report the near misses so those empties are diagnosable instead of silent.

Still manual: Cursor keeps using the entry skill — its `beforeSubmitPrompt`
hook can block a prompt but cannot inject context (see
[docs/VERIFICATION.md](docs/VERIFICATION.md)).

Known limitations: Windows and macOS are implemented and CI runs on both, but
nobody has installed on a real Mac or Windows box yet.

## Docs

- [CLI reference](docs/CLI.md) — every command and flag
- [Configuration](docs/CONFIGURATION.md) — the optional config file and trust rules
- [Architecture](docs/ARCHITECTURE.md) — how discovery, trust, and scoring work
- [Verification](docs/VERIFICATION.md) — real-machine checks, dates, and how to repeat them
- [Distribution](docs/DISTRIBUTION.md) · [Plan](docs/PLAN.md) · [PRD](docs/PRD.md) —
  install paths, the roadmap, and the product spec
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) ·
  [Security](SECURITY.md) — what changed, how to work on it, how to report a bug

## Development

```sh
npm ci             # install from the committed lockfile
npm run build      # bundle src/cli.ts -> dist/cli.js
npm run check      # typecheck, lint, and the test suite
```

Test fixtures build a throwaway `HOME`, so the suite never touches your real
skill directories. [CONTRIBUTING.md](CONTRIBUTING.md) covers the invariants —
read-only scanning, no deleted skills, hooks that fail silent, measured numbers
only — and the conventions for tests and commits.

## Maintainer

Built by **Prakashpuri Gauswami** ([@zvirox](https://github.com/zvirox)) —
Cybersecurity Analyst & Agentic AI Builder, Gujarat, India.

Website: [zvirox.in](https://zvirox.in) · Email: [info@zvirox.in](mailto:info@zvirox.in)

## License

Released under the [MIT License](LICENSE) — SPDX `MIT`, copyright (c) 2026
Zvirox.
