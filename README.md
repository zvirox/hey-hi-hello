<p align="center">
  <a href="https://github.com/zvirox/hey-hi-hello">
    <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/logo.png" alt="hey-hi-hello logo" width="140" height="140" />
  </a>
</p>

<h1 align="center">hey-hi-hello</h1>

<p align="center"><em><strong>Finds the right AI skill for your task, automatically.</strong></em></p>

<p align="center">
  <a href="https://github.com/zvirox/hey-hi-hello/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="License: MIT" /></a>
  <a href="#installation"><img src="https://img.shields.io/badge/node-%3E%3D20.12-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Requires Node.js 20.12 or newer" /></a>
  <a href="https://github.com/zvirox/hey-hi-hello/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/zvirox/hey-hi-hello/ci.yml?branch=main&style=flat-square&label=CI&labelColor=0F172A" alt="CI status" /></a>
  <a href="https://www.npmjs.com/package/hey-hi-hello"><img src="https://img.shields.io/npm/v/hey-hi-hello?style=flat-square&logo=npm&logoColor=white&labelColor=0F172A&color=22C55E" alt="npm version" /></a>
  <a href="https://hol.org/guard/extensions/command.hey-hi-hello"><img src="https://img.shields.io/badge/HOL_Guard-hey_hi_hello-2E5AAC?style=flat-square&labelColor=0F172A&logo=shield&logoColor=white" alt="Reviewed by HOL Guard" /></a>
</p>

<a id="top"></a>

<p align="center">
  <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/hero.svg" alt="Example routing 163 installed skills to 2 matches. Separate benchmark on 28 skills measured 1.61 ms lexical p95." width="880" />
</p>

<p align="center">
<!-- timing:start -->
  <strong>1.61 ms</strong> lexical p95 · <strong>88.0 ms</strong> cold CLI median · <strong>5 agents</strong> (4 auto hooks + manual) · <strong>0 network calls</strong> during routing
<!-- timing:end -->
</p>

Too many AI skills to remember? Just describe your task. hey-hi-hello looks at
the skills already on your computer, picks the few that fit, and hands them to
your coding agent.

Routing runs on your computer. No account, no internet, and no changes to
your files unless you ask.

## The problem

- You install dozens of skills and forget most of them, so the right one never
  gets used.
- Every installed skill adds cost to every chat, even when it is not needed.

## The fix

hey-hi-hello scores the skills you already have against your task and tells you
why each one matched. Skills from folders you trust are marked as trusted.

The optional vault moves unused skills out of your agent's skill folders so they
stop taking up context on every turn. Nothing is deleted, and one command puts
everything back.

## Try it

In your coding agent, start with `/hey-hi-hello` and describe the task:

```
/hey-hi-hello design an accessible settings dashboard
```

hey-hi-hello checks your installed skills and replies (shortened here, pass `--json` for full scores):

```text
Task: design an accessible settings dashboard
Checked 163 skills, picked 2:

  • frontend-ui      (best match)   matched: design, accessible, settings, dashboard
  • refero-design    (also useful)  matched: design, dashboard
```

Your agent now reads just those two skills instead of all 163.

## Numbers

<p align="center">
  <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/evaluation.svg" alt="Hit@3 across curated (50/50), tuning (48/50), historical validation (15/30), baseline (31/80), enhanced (33/80) and experimental hybrid (38/80)" width="880" />
</p>

<!-- evaluation:start -->
The [recorded run](https://github.com/zvirox/hey-hi-hello/blob/main/tests/benchmarks/results/curated-v1.json) measured lexical ranking on 28 synthetic skills. The in-sample curated benchmark reached 50/50 Hit@3 at a zero score floor. At the production floor, 14 prompts returned no matches. In-sample tuning reached 48/50 Hit@3 (1 empty) and historical validation reached 15/30 (15 empty).

On V2-P2 validation, default `baseline` reached 31/80 Hit@3 and opt-in `enhanced` reached 33/80. Experimental `hybrid` reached 38/80 and left 80/80 supplemental negatives empty. It missed the selection and false activation targets. See [methodology and historical results](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md).
<!-- evaluation:end -->

**Unreleased V2-P8 results.** On the repeated release set, hybrid reached
24/27 Hit@3 and required recall (88.9%) with 24/25 precision. Enhanced
lexical reached 23/27 (85.2%) with 23/25 precision. Both removed the two
prohibited selections and left all five negatives empty.

**Release remains on hold.** Hybrid validation reached 55/80 Hit@3,
46/78 required recall and 55/64 precision. It had one negative activation,
zero prohibited selections and 48/112 empty results. Baseline remains the
default. In 250 paired baseline CLI runs, median startup improved by
5.49–8.86 ms across five catalogs. See the
[quality and startup measurements](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#workflow-selection-and-json-startup).

**Blood experiment.** The [project intelligence plan](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PLAN.md#blood-project-intelligence)
starts with grouped evaluation and a test-only scorer. The CLI still uses
TypeScript. No Blood installation, background service or personal learning
is required. See the [measurements](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#blood-intelligence-controls-and-parity).

## How it saves tokens

<p align="center">
  <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/before-after.svg" alt="Before and after comparison showing 435 skill descriptions loaded in one OpenCode baseline session versus selecting only matching skills and moving unused skills into a SHA-256 verified vault" width="880" />
</p>

Agents spend context listing skill descriptions before loading any instructions. The optional vault moves selected skills out of native folders and saves their original paths so you can restore them later.

```sh
hey-hi-hello vault move --all      # dry run: shows what would move
hey-hi-hello vault move --all --yes
hey-hi-hello vault restore --all --yes
```

If routing finds no match, a vaulted skill can be missed. A shared copy can also still show up in OpenCode's catalog after you vault an agent-specific link. The [OpenCode on-demand pilot](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PLAN.md#opencode-skills-on-demand) is approved for development and has not shipped yet.

Keep skills you need in place with `vault move --all --keep <ids...>`. Bring one back with `vault restore <id>`. Results depend on how clearly your skills are described.

Run `status` to check your own before-and-after estimate. Results depend on
your skill set, so this README quotes no guaranteed saving figure.

## How it works

<p align="center">
  <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/routing-flow.svg" alt="Routing pipeline diagram showing task prompt entering the scanner, index.json cache, lexical or optional hybrid ranker, trust and profile group budget check, and final agent hint output" width="880" />
</p>

Every prompt goes through the local scanner (backed by a stat-checked `index.json` cache), lexical ranking (`baseline` by default, opt-in `enhanced`, or experimental offline `hybrid` with `vectors.json`), and trust, dependency, and project profile budget checks. Automatic hooks stay lexical and fail silent on any error. See [docs/ARCHITECTURE.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/ARCHITECTURE.md) for the full design.

## Installation

Requires **Node.js 20.12 or newer**. Have your coding agent run the setup with
a prompt, run the commands yourself, or install the entry skill through
`skills.sh`.

### Automatic installation

Paste one of these prompts into your coding agent.

#### 1. Install

```text
Install hey-hi-hello globally on this machine. First check that Node.js is 20.12 or newer. Then run `npm install -g hey-hi-hello`, verify it with `hey-hi-hello --version`, and run `hey-hi-hello init --yes`. Ask me which automatic hook I want to wire (`claude`, `codex`, `opencode`, or `antigravity`), or skip hooks if I prefer manual mode. For Grok Build (formerly Cursor), run `hey-hi-hello init --agents cursor` and remind me to attach it manually. Finish with `hey-hi-hello doctor` and summarize what changed.
```

If you wire Codex, open `/hooks` inside Codex afterward and approve the command.

#### 2. Update

```text
Update hey-hi-hello to the latest version. Run `hey-hi-hello update --check` first and show me the current and latest versions. After I confirm, run `hey-hi-hello update --yes` (or if this copy is a git clone, pull the latest commits, run `npm ci && npm run build && npm install -g .`, then run `hey-hi-hello init --refresh`). Finish with `hey-hi-hello doctor` and tell me if any entry skill or hook changed.
```

#### 3. Rollback

Replace `<previous-version>` with the npm version you want back before sending the prompt.

```text
Roll back hey-hi-hello to version <previous-version>. Install `hey-hi-hello@<previous-version>` globally with npm, verify `hey-hi-hello --version`, and run `hey-hi-hello init --refresh`. If a vault move was interrupted or needs undoing, preview `hey-hi-hello vault recover` first and ask before applying anything. Run `hey-hi-hello doctor` at the end and report any `.bak-*` backup files left in place.
```

#### 4. Uninstall

```text
Uninstall hey-hi-hello safely. First run `hey-hi-hello vault restore --all --yes` so no skills stay parked in the vault, and verify with `hey-hi-hello vault verify`. Next remove any wired hooks for claude, codex, opencode, and antigravity using `init --hook <agent> --remove`. Show me every installed `hey-hi-hello` entry skill folder and config or state folder you plan to delete, wait for my okay, remove them, and finish with `npm uninstall -g hey-hi-hello`.
```

### Manual installation

#### 1. Install

Install the package from npm and check the version:

```sh
npm install -g hey-hi-hello
hey-hi-hello --version
```

Set up the entry skill for every detected agent (Claude Code, Codex, OpenCode, Grok Build, and Antigravity):

```sh
hey-hi-hello init --yes
```

Optionally, wire an automatic prompt hook for the agent you use:

```sh
hey-hi-hello init --hook claude
hey-hi-hello init --hook codex
hey-hi-hello init --hook opencode
hey-hi-hello init --hook antigravity
```

For Grok Build (formerly Cursor), run `hey-hi-hello init --agents cursor` and attach the skill manually. Codex also asks you to review and trust its hook via `/hooks`.

Run a health check when you are done:

```sh
hey-hi-hello doctor
```

Want to try it once without installing? Replace `<your task>` with a short task description:

```sh
npx hey-hi-hello rank "<your task>"
```

#### 2. Update

Check npm, upgrade in place, and refresh installed entry skills and hooks:

```sh
hey-hi-hello update --check
hey-hi-hello update
```

Use `hey-hi-hello update --yes` for non-interactive shells or major upgrades. To refresh installed files offline without checking npm:

```sh
hey-hi-hello init --refresh
```

If you installed from a git clone:

```sh
git pull
npm ci
npm run build
npm install -g .
hey-hi-hello init --refresh
```

Routing runs offline. Only `update` and `model install --yes` contact the network, and both require you to run them directly. If you copy the root `SKILL.md` to a machine without hey-hi-hello installed, it falls back to a pinned `npx -y hey-hi-hello@<version>` command that downloads that version on first use.

#### 3. Rollback

Replace `<previous-version>` with the version you want to return to (for example `1.2.0`):

```sh
npm install -g hey-hi-hello@<previous-version>
hey-hi-hello init --refresh
hey-hi-hello doctor
```

Before editing your files, `init` and hook installers save timestamped backups:

- Entry skill backups sit next to each `SKILL.md` as `SKILL.md.bak-*` (the newest 3 are kept).
- Hook settings backups sit next to `~/.claude/settings.json.bak-*`, `~/.codex/hooks.json.bak-*`, and `~/.gemini/config/hooks.json.bak-*`.
- OpenCode plugin backups go in `~/.config/opencode/hey-hi-hello-backups/`.

If a vault transfer was interrupted, preview recovery before applying it, or put all vaulted skills back:

```sh
hey-hi-hello vault recover
hey-hi-hello vault recover --yes
hey-hi-hello vault restore --all --yes
```

#### 4. Uninstall

Restore any vaulted skills first so nothing stays hidden from your agents:

```sh
hey-hi-hello vault restore --all --yes
hey-hi-hello vault verify
```

Remove the hooks you wired (skip any agent you did not configure):

```sh
hey-hi-hello init --hook claude --remove
hey-hi-hello init --hook codex --remove
hey-hi-hello init --hook opencode --remove
hey-hi-hello init --hook antigravity --remove
```

Delete the entry skill folders and local state/config if you want a clean slate. On macOS the config folder is `~/Library/Application Support/hey-hi-hello`. On Windows it is `%APPDATA%\hey-hi-hello`.

```sh
rm -rf ~/.claude/skills/hey-hi-hello
rm -rf ~/.agents/skills/hey-hi-hello
rm -rf ~/.config/opencode/skills/hey-hi-hello
rm -rf ~/.cursor/skills/hey-hi-hello
rm -rf ~/.gemini/config/skills/hey-hi-hello
rm -rf ~/.hey-hi-hello
rm -rf ~/.config/hey-hi-hello
```

Uninstall the global package last:

```sh
npm uninstall -g hey-hi-hello
```

### Install via skills.sh

You can also add the entry skill from the [skills.sh](https://skills.sh)
directory (`vercel-labs/skills`).

> **Note about the router:** `npx skills add zvirox/hey-hi-hello` installs only
> the root `SKILL.md` entry skill. It does not install the global `hey-hi-hello`
> CLI, wire automatic prompt hooks, or set up the vault. On each task, the
> entry skill runs `npx -y hey-hi-hello@1.5.0` as a fallback, which downloads
> that pinned package from npm on first use. If you want offline routing, faster
> repeat runs, the vault, or automatic hooks, install the router CLI with
> `npm install -g hey-hi-hello` and run `hey-hi-hello init --yes` (then
> `hey-hi-hello init --hook <agent>` for automatic mode).

Check what is available in the repo:

```sh
npx skills add zvirox/hey-hi-hello --list
```

Install the entry skill:

```sh
npx skills add zvirox/hey-hi-hello --skill hey-hi-hello
```

To remove it later, delete the installed `hey-hi-hello` skill folder from your
agent's skills directory.

## Turn on automatic mode

After installing, in Codex mention `$hey-hi-hello` or use `/skills`. In OpenCode, attach `@hey-hi-hello` through the skill picker. In Claude Code and Antigravity CLI, use `/hey-hi-hello`.

With `hey-hi-hello init --hook claude`, the hook prints matching skill files just before Claude answers. It fails silent on any error, so a broken install never blocks your prompt. The command merges into `~/.claude/settings.json` after backing it up. If you move or delete the folder it was installed from, run `hey-hi-hello doctor` to check that the wired command still runs.

Codex merges a `UserPromptSubmit` hook into `~/.codex/hooks.json` (approve it via `/hooks`). OpenCode installs a local plugin that appends the same hint block to admitted prompts. Antigravity uses a `PreInvocation` hook that injects through JSON steps.

In [Grok Build (formerly Cursor)](https://grok.com/news/cursor-is-now-grok-build?full=1),
attach **Hey Hi Hello** to your message in the desktop Agents Window.
To find it, [type `/` and search for `hey-hi-hello`](https://docs.grok.com/build/agents-window/skills).
The installer still uses `cursor` and writes to `~/.cursor/skills/`.

After `hey-hi-hello init --hook claude`, just type your task normally:

```
the pod keeps crash looping with OOMKilled
```

hey-hi-hello adds a short hint for Claude before it answers (captured from
`hey-hi-hello hook` on a test skill set, with the home path shortened):

```
Relevant skills for this task (read before starting):
- kubernetes-ops — /home/you/.agents/skills/kubernetes-ops/SKILL.md
```

Results depend on which skills you have installed.

| Agent | Install | Automatic routing |
| :--- | :--- | :--- |
| Claude Code | `init --yes` / `init --hook claude` | Yes, via its `UserPromptSubmit` hook |
| Codex | `init --yes` | Yes, via its `UserPromptSubmit` hook (`init --hook codex`, trust it via `/hooks` in Codex) |
| OpenCode | `init --yes` | Yes, via a local plugin (`init --hook opencode`) |
| Grok Build (formerly Cursor) | `init --agents cursor` | Manual only. [Desktop attachment and ranking verified](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#grok-build-manual-entry). |
| Antigravity | `init --yes` | Yes, via its `PreInvocation` hook (`init --hook antigravity`) |

## Commands

| Command | What it does |
| :--- | :--- |
| `hey-hi-hello rank "<task>"` | Picks the best few skills for what you asked, with the reasons. |
| `hey-hi-hello scan` | Lists every skill it found, plus any problems. Read-only. |
| `hey-hi-hello init --yes` | Installs the entry skill into your agents. |
| `hey-hi-hello init --hook claude` | Wires automatic routing into Claude Code, Codex, OpenCode, or Antigravity (`--hook claude|codex|opencode|antigravity`). |
| `hey-hi-hello vault move --all` | Moves unused skills into the vault (dry run, pass `--yes` to apply). |
| `hey-hi-hello status` | Shows the estimated tokens saved per turn. |
| `hey-hi-hello inventory` | Lists every skill, where it lives, and its trust. |
| `hey-hi-hello explain <skill> "<task>"` | Says why one skill matched or did not. |
| `hey-hi-hello config` | Shows the resolved configuration and where it came from. |
| `hey-hi-hello doctor` | Checks the install: config, entry skill, hook, vault, cache. |

Every command except `hook` takes `--json` for machine-readable output. Every flag
and exit code is in [docs/CLI.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/CLI.md).

## Experimental offline ranking (source checkout)

After building the development branch, preview the [optional model](https://github.com/zvirox/hey-hi-hello/blob/main/docs/MODEL.md)
and its licenses. Installation downloads about 102 MB. Large inventories can
take minutes to index, so build the cache before the first query.

```sh
node dist/cli.js model install
node dist/cli.js model install --yes
node dist/cli.js index rebuild
node dist/cli.js rank "audit keyboard focus" --strategy hybrid --json
node dist/cli.js model remove --yes  # remove model and cached vectors
```

Automatic hooks and the default strategy stay lexical. The experimental
strategy improved retrieval on the [validation set](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#v2-p3-writing-and-technical-requests)
but missed the selection and false activation targets. See the
[CLI guide](https://github.com/zvirox/hey-hi-hello/blob/main/docs/CLI.md#experimental-hybrid-ranking) for fallback behavior.

## Request a specific skill (v1.3.1)

Use the exact installed ID on its own line. For example, if you have
`ui-ux-pro-max` installed, try this prompt.

```text
use skill ui-ux-pro-max
Review and polish the settings dashboard.
do not use skill animate
```

Both lexical modes give an eligible named skill priority over a tied score
or a project pin. Exclusions also apply to required dependencies. Check
`rank --json` for the reason when a group cannot fit. The
[OpenCode pilot](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PLAN.md#opencode-skills-on-demand)
is available in the source checkout and starts disabled. In a temporary
Mothership Vibe test, OpenCode sent 8 descriptions instead of 475,
including all six essentials. The named request loaded only
`ui-ux-pro-max`. Restart preserved the smaller catalog and disabling
restored the original. See [measurements and limits](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#opencode-permission-and-rollback-checks)
for the provider test and the outstanding desktop check.

```sh
npm run build
node dist/cli.js catalog preview --agent opencode --cwd . --request "use ux ui pro max skill"
node dist/cli.js catalog preview --agent opencode --cwd . --request "load all UI related skills"
```

The source build also includes optional [idle archival](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VAULT.md#idle-archival).
Both local counting and archival start off. Routing never moves a skill.

## Status

Tested and working on Linux:

- Discovers and ranks installed skills, caching file metadata and parsed skills for repeat runs. See [latency measurements](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#latency-figures-quoted-in-the-docs) for cold and warm numbers.
- Installs the entry skill into all five supported agents with a runnable local command.
- Automatic skill hints are verified in live Claude Code, Codex CLI, Antigravity, and OpenCode sessions (the OpenCode check used a local model stub). Routing deduplicates repeated prompts per session and caps injections. See [Verification](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md).
- `vault move` and `vault restore` are dry runs by default and hash-check every skill. `status` estimates per-turn token savings. On 2026-12-07 (Linux, 442 skills), only the entry skills stayed after `move --all`, routing still found vaulted skills, and `restore --all` left the tree byte-identical. Details live in [docs/VERIFICATION.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md).
- `inventory` lists skills with locations and trust. `explain` shows why a skill matched or missed. `doctor` checks the install, and `status` shows routing capabilities and hooks per agent.
- `scan` and `rank` leave skill files and agent settings untouched.
- See [benchmark results](#numbers) for the in-sample and validation scores. The separate OpenCode field test had **4/10 exact top-1 hits** with five empty results. See [verification and methodology](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md).
- v1.3.0 ships native activation reporting (`agents`, OpenCode verification, `inventory --vault-id`), local project profiles, group context budgeting, journaled vault transfers and recovery (`vault plan`, `vault verify`, `vault recover`), and CLI/hook/Windows hardening. Default ranking stays `baseline` lexical, with opt-in `enhanced` and experimental `hybrid` available.
- On V2-P2 validation, baseline returned 71/112 empty results and `enhanced` returned 69/112, with the same three prohibited selections. See [the release evaluation](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md#v2-p2-lexical-evaluation-on-linux).

### Project profiles (v1.3.0)

Run `hey-hi-hello profile preview --json` to inspect `.hey-hi-hello.json`. Preferences apply only after local `profile trust` approval, and any edit invalidates approval. Run `profile revoke` to clear it.

Ranking and hooks budget complete skill groups. If a group does not fit, it is deferred with its dependencies so smaller matches can still fit. Examples live in [docs/PROFILES.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PROFILES.md).

### Vault recovery (v1.3.0)

<p align="center">
  <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/vault-safety.svg" alt="Five-step journaled vault transfer diagram showing writer lock, transaction journal, SHA-256 verification and move, atomic manifest save, journal cleanup, and safe vault recover path" width="880" />
</p>

Run `hey-hi-hello vault plan` to preview moves and `hey-hi-hello vault verify` to check the manifest against disk. After an interruption, preview `hey-hi-hello vault recover` before passing `--yes`. v1.3.1 saves bulk moves in checkpoints. A shortcut whose target is still vaulted stays in the vault until you restore its target too. See [docs/VAULT.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VAULT.md) for pins, groups, duplicate reports, conflicts, and rollback.

### Native activation (v1.3.0)

Run `hey-hi-hello agents --json` to see host capabilities, client-check evidence, and local hook registration. Only a matching OpenCode skill tool result can verify loading. Ranking or a hint alone cannot. In v1.3.1, use `hey-hi-hello inventory --vault-id <id> --json` only after a genuine miss for a named vaulted skill. It returns the skill and its required dependencies together when allowed. Never retry a refused or deferred group. See [docs/ACTIVATION.md](https://github.com/zvirox/hey-hi-hello/blob/main/docs/ACTIVATION.md).

CI runs on Windows and macOS. Clean installs on physical Windows and macOS machines were deferred past v1.0.0.

## Docs

- [CLI reference](https://github.com/zvirox/hey-hi-hello/blob/main/docs/CLI.md): every command and flag
- [Configuration](https://github.com/zvirox/hey-hi-hello/blob/main/docs/CONFIGURATION.md): optional config file and trust rules
- [Architecture](https://github.com/zvirox/hey-hi-hello/blob/main/docs/ARCHITECTURE.md): discovery, trust, and scoring
- [Verification](https://github.com/zvirox/hey-hi-hello/blob/main/docs/VERIFICATION.md): real-machine checks, dates, and steps to repeat
- [Release checks, migration and rollback](https://github.com/zvirox/hey-hi-hello/blob/main/docs/RELEASE.md)
- [Distribution](https://github.com/zvirox/hey-hi-hello/blob/main/docs/DISTRIBUTION.md) · [Plan](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PLAN.md) · [PRD](https://github.com/zvirox/hey-hi-hello/blob/main/docs/PRD.md): install paths, roadmap, and product spec
- [Changelog](https://github.com/zvirox/hey-hi-hello/blob/main/CHANGELOG.md) · [Contributing](https://github.com/zvirox/hey-hi-hello/blob/main/CONTRIBUTING.md) · [Security](https://github.com/zvirox/hey-hi-hello/blob/main/SECURITY.md): history, workflow, and reporting bugs

## Development

```sh
npm ci             # use Node 24 for development, CLI requires >=20.12.0
npm run build      # bundle src/cli.ts -> dist/cli.js
npm run check      # typecheck, lint, and the test suite
```

Test fixtures use a throwaway `HOME`, so tests never touch your real skill folders. [CONTRIBUTING.md](https://github.com/zvirox/hey-hi-hello/blob/main/CONTRIBUTING.md) covers the invariants (read-only scanning, no deleted skills, fail-silent hooks, measured numbers only) plus test and commit rules.

## Maintainer and Ecosystem

<p align="center">
  <a href="https://www.zvirox.in">
    <img src="https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/.github/assets/zvirox-logo.png" alt="Zvirox Logo" width="220" />
  </a>
</p>

<p align="center">
  <strong>Prakashpuri Gauswami (<a href="https://github.com/zvirox">@zvirox</a>)</strong><br />
  Cybersecurity Analyst &amp; SOC Practitioner · Agentic AI Builder · Blue Team &amp; SIEM · Patan, Gujarat, India
</p>

<p align="center">
  <a href="https://github.com/sponsors/zvirox">
    <img src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub Sponsors" />
  </a>
  <a href="https://ko-fi.com/zvirox">
    <img src="https://img.shields.io/badge/Support-Ko--fi-ff5e5b?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
  </a>
</p>

I build local-first open-source Linux and Android tools under **Zvirox**. It lets me test system boundaries and security architecture hands-on while keeping desktop tools free from subscriptions and telemetry. Releases happen at my discretion with no fixed schedule.

### Connect and Support

- **GitHub Profile**: [github.com/zvirox](https://github.com/zvirox)
- **Website**: [www.zvirox.in](https://www.zvirox.in)
- **Email**: [info@zvirox.in](mailto:info@zvirox.in)
- **Sponsor**: [GitHub Sponsors](https://github.com/sponsors/zvirox) · [Ko-fi](https://ko-fi.com/zvirox)
- **Socials**: [LinkedIn (`in/plgsevala`)](https://www.linkedin.com/in/plgsevala) · [YouTube (`@zvirox_in`)](https://www.youtube.com/@zvirox_in) · [Instagram (`plg.sevala`)](https://www.instagram.com/plg.sevala) · [Facebook (`plg.sevala`)](https://www.facebook.com/plg.sevala)

### Zvirox App Suite (Open-Source Project List)

All six desktop applications in the Zvirox suite work standalone and connect together through Starship Control:

| Logo | Application | Purpose | Repository | Download & Project |
| :---: | :--- | :--- | :--- | :--- |
| <img src="https://raw.githubusercontent.com/zvirox/starship-control/main/assets/logo.png" alt="Starship Control logo" width="32" height="32" /> | **[Starship Control](https://zvirox.in/projects/sc/)** | Local-first AI desktop cockpit and floating HUD | [github.com/zvirox/starship-control](https://github.com/zvirox/starship-control) | [Download](https://zvirox.in/downloads/sc/) · [Releases](https://github.com/zvirox/starship-control/releases) |
| <img src="https://raw.githubusercontent.com/zvirox/screen-studio-pro/main/src/assets/screen-studio-pro-logo.png" alt="Screen Studio Pro logo" width="32" height="32" /> | **[Screen Studio Pro](https://zvirox.in/projects/ssp/)** | Wayland and X11 screen recorder with PipeWire · **MOCK-ONLY** | [github.com/zvirox/screen-studio-pro](https://github.com/zvirox/screen-studio-pro) | [Download](https://zvirox.in/downloads/ssp/) · [Releases](https://github.com/zvirox/screen-studio-pro/releases) |
| <img src="https://raw.githubusercontent.com/zvirox/easy-edits-pro/main/docs/assets/easy-edits-pro-logo.png" alt="Easy Edits Pro logo" width="32" height="32" /> | **[Easy Edits Pro](https://zvirox.in/projects/eep/)** | Non-destructive multitrack video editor · **MOCK-ONLY** | [github.com/zvirox/easy-edits-pro](https://github.com/zvirox/easy-edits-pro) | [Download](https://zvirox.in/downloads/eep/) · [Releases](https://github.com/zvirox/easy-edits-pro/releases) |
| <img src="https://raw.githubusercontent.com/zvirox/audio-labs-pro/main/packaging/branding/audio-labs-pro-logo.png" alt="Audio Labs Pro logo" width="32" height="32" /> | **[Audio Labs Pro](https://zvirox.in/projects/alp/)** | Offline voice studio and multitrack audio editor · **MOCK-ONLY** | [github.com/zvirox/audio-labs-pro](https://github.com/zvirox/audio-labs-pro) | [Download](https://zvirox.in/downloads/alp/) · [Releases](https://github.com/zvirox/audio-labs-pro/releases) |
| <img src="https://raw.githubusercontent.com/zvirox/agentic-tuneup-pro/main/.github/assets/logo.png" alt="Agentic Tuneup Pro logo" width="32" height="32" /> | **[Agentic Tuneup Pro](https://zvirox.in/projects/atp/)** | Safety-first disk cleaner and system optimizer · **REAL** | [github.com/zvirox/agentic-tuneup-pro](https://github.com/zvirox/agentic-tuneup-pro) | [Download](https://zvirox.in/downloads/atp/) · [Releases](https://github.com/zvirox/agentic-tuneup-pro/releases) |
| <img src="https://raw.githubusercontent.com/zvirox/net-watch-pro/main/docs/assets/net-watch-pro-logo.png" alt="Net Watch Pro logo" width="32" height="32" /> | **[Net Watch Pro](https://zvirox.in/projects/nwp/)** | Real-time network speed and per-app data tracker · **MOCK-ONLY** | [github.com/zvirox/net-watch-pro](https://github.com/zvirox/net-watch-pro) | [Download](https://zvirox.in/downloads/nwp/) · [Releases](https://github.com/zvirox/net-watch-pro/releases) |
| - | **[Your TV Friend](https://zvirox.in/projects/ytf/)** | Native Android TV & Google TV launcher in 5 looks (Your UI) | [github.com/zvirox/your-tv-friend](https://github.com/zvirox/your-tv-friend) | [Download APK](https://zvirox.in/downloads/ytf/) · [Releases](https://github.com/zvirox/your-tv-friend/releases) |

## License

Released under the [MIT License](https://github.com/zvirox/hey-hi-hello/blob/main/LICENSE) (SPDX `MIT`), copyright (c) 2026 Zvirox.
