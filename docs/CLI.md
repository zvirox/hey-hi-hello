# CLI reference

This reference covers v1.3.1, including [activation commands](ACTIVATION.md)
and [project profiles](PROFILES.md). The idle archive, usage, undo and
catalog commands require the unreleased source build.

Discovery and ranking leave skill files unchanged. They may write local caches and opt-in selection counters.
`update` can upgrade the CLI. `model` manages the optional local encoder. `vault` moves skills only
with `--yes` and records every move in a manifest; `init` writes the entry skill
into your agent skill directories, can merge a hook into
`~/.claude/settings.json`, and with `--vault` creates the vault directory.

## Commands

| Command | What it does |
| :--- | :--- |
| `scan` | Discovers and validates every `SKILL.md` across configured roots, then reports issues, duplicate collisions, and per-skill scope and trust. Read-only. |
| `config` | Shows the resolved configuration (defaults plus your file), the path it was read from, and the expanded vault path. Read-only. |
| `rank "<prompt>"` | Ranks the discovered inventory against a task prompt and returns scored, banded selections with match reasons and absolute file paths. Required dependencies are included; skills that clear the score floor but not a budget or dependency are returned as `deferred` with a reason. Prefer `--stdin` (below) for agent-driven calls: a positional prompt is shell-quoted by the caller, so `$(...)` and friends in task text can be interpreted by that shell before we ever see it. |
| `vault plan [skill]` | Preview moves, defaulting to all. Rejects `--yes`. See [V2-P6 source commands](VAULT.md). |
| `vault verify` | Check the manifest, content hashes, conflicting paths and lock state. |
| `vault recover` | Preview interrupted transfer recovery. Use `--yes` after reviewing both paths. |
| `inventory --profile` | Apply the approved project scope filters to the inventory. |
| `inventory --duplicates` | Include advisory scanner collisions with retained and shadowed paths. |
| `vault usage` | Inspect opt-in local selection history. |
| `vault archive [--agent <list>]` | Preview idle folders. Requires both [opt-ins](VAULT.md#idle-archival). Add `--yes` to apply and return the batch ID. |
| `vault undo <archiveId>` | Preview the exact archive batch. Add `--yes` to restore eligible entries. |
| `catalog preview`, `catalog status` | OpenCode estimate and last plugin observation. Both require `--agent opencode --cwd <dir>`. |
| `catalog enable`, `catalog disable` | Change the Mothership Vibe pilot with the same flags and `--yes`. |
| `vault move <skill> \| --all` | Moves skill folders from the native agent directories into the configured vault (default `~/.hey-hi-hello/vault/`), recording each move in `vault/manifest.json`. Dry run unless `--yes`. |
| `vault restore <skill> \| --all` | Puts vaulted skills back exactly where they were after verifying their content hashes. Dry run unless `--yes`. |
| `profile list`, `profile preview`, `profile validate`, `profile explain` | Inspect the current checkout, approval, effective limits and bounded technology signals. |
| `profile trust`, `profile revoke` | Approve the exact profile for this canonical project or remove that local approval. |
| `status` | Native and vaulted skill counts, estimated tokens per turn, per-agent routing capabilities and hook configuration, and resolved settings. Read-only. |
| `agents` | Five host capability records with local hook registration and trust requirements. |
| `inventory --vault-id <id>` | Look up a unique vaulted ID and return its complete eligible group in order. A miss or blocked group returns an empty list. |
| `inventory` | Every discovered skill with scope, trust, agent, and whether it lives natively or in the vault. Read-only. |
| `explain <skill> "<prompt>"` | Why one skill was or was not selected for a prompt: score, band, matched terms and fields, or the reason it was excluded (disabled, strict trust, no match, below minimum). |
| `doctor` | Health check: config validity, entry skill installed and its command runnable, hook installed and actually executed, vault manifest consistent with disk, privacy switches, index cache readable. Read-only. |
| `hook` | Reads a prompt-submit event as JSON on stdin (Claude Code and Codex `UserPromptSubmit` shape; the OpenCode plugin drives it the same way; `--agent antigravity` speaks Antigravity's `PreInvocation` JSON in/out) and prints the matching skill files. Wired automatically by `init --hook claude|codex|opencode|antigravity`; not meant to be run by hand. Always exits `0` and prints nothing on error. With a session id in the event, identical prompts are deduplicated per session and injections are capped (see `docs/VERIFICATION.md`). |
| `init` | Installs the `hey-hi-hello` entry-point `SKILL.md` into the agents you choose (`claude`, `codex`, `opencode`, `cursor`, `antigravity`), optionally creates the vault directory, and optionally wires an automatic-routing hook (`claude`, `codex`, `opencode`, or `antigravity`). With `--refresh`, re-renders already-installed entry skills and refreshes already-wired hooks instead (offline; installs nothing new). |
| `update` | Checks npm for a newer hey-hi-hello and upgrades in place: exact-version install, verification with the new binary, then `init --refresh` from the new binary, plus a rollback line. npm-global installs auto-upgrade; the `npx` cache refreshes in place; git checkouts and pnpm/yarn/bun globals get their exact manual command instead. |
| `model install` | Preview the download. Apply with `--yes`. |
| `model status` | Verify local files offline and show version, size and licenses. |
| `model remove` | Preview removal. Apply with `--yes` to delete the model and vector cache. |
| `index rebuild` | Re-embed eligible metadata and save a fresh vector index. Requires a verified model. |

## OpenCode preview

In the source checkout, build once with `npm run build`. Replace `.`
with the project directory to inspect.

```sh
node dist/cli.js catalog status --agent opencode --cwd . --json
node dist/cli.js catalog preview --agent opencode --cwd . --request "use ux ui pro max skill to polish UI" --json
node dist/cli.js catalog preview --agent opencode --cwd . --request "load all UI related skills for apps/web" --json
```

Both commands read local OpenCode, Claude and shared skill directories
under the home and specified directory. The JSON contains the canonical
location, affected agents, `enabled`, `observed` and a local projection.
Source counts in `plan` exclude host-only registrations. Missing essentials,
conflicts or scan issues leave `plan.hide` empty. `observed` starts null.
After a successful transform it describes the host editor's last catalog
before agent permissions. The provider may receive fewer entries.
Neither command changes visibility.

Only preview accepts `--request`. It reports local candidates,
blocked names, deferrals and estimated cost. It never attaches a body,
uses a vaulted copy or claims that OpenCode authorized a request.
Case-sensitive folder IDs take precedence over unique display names
and the reviewed UI/UX Pro Max aliases. Use semicolons between requests.
Where copies differ in content or trust, resolve the conflict first.

UI requests inspect dependency names in package.json and simple npm or
pnpm workspace declarations. Real directories only, at most 12 files,
64 KiB per file and 256 KiB total. Use a path such as `apps/web` for a
mixed repository. A reviewed list prioritizes the relevant platform.
A related preview fits at most three entries and 8,000 estimated tokens,
including dependencies, overhead and the 10% margin. Named previews
use at most three entries and 12,000 tokens. Lower configured limits
apply. Unclear scope and “load the rest” require clarification. The
preview has no live session state.

### Temporary OpenCode pilot

Only the canonical `~/Projects/Mother Ship/Mothership Vibe` location
can opt in. All OpenCode agents there, including Build and Plan, share
visibility. The feature is unreleased and the desktop meter check is open.
Use the same built CLI for both the plugin and entry. With a reviewed
local installation, `node dist/cli.js init --hook opencode` installs both
and backs up replaced files. Restart OpenCode after installing.

```sh
pilot="$HOME/Projects/Mother Ship/Mothership Vibe"
node dist/cli.js catalog preview --agent opencode --cwd "$pilot"
node dist/cli.js catalog enable --agent opencode --cwd "$pilot" --yes
# Start a new session there, send a short first prompt, then inspect the observation.
node dist/cli.js catalog status --agent opencode --cwd "$pilot" --json
node dist/cli.js catalog disable --agent opencode --cwd "$pilot" --yes
```

The plugin applies changes at the next prompt. After disabling, open a
fresh session and check that specialist descriptions returned. Restart
OpenCode if needed. Disable leaves the regular hook installed. Restore
any pre-pilot plugin and entry backups separately if replacing an older
installation.

While enabled, `rank` and `explain` in this directory use the local pilot
resolver. Only the OpenCode host can authorize and deliver attachments.
Use `load the rest` in the same live session for a deferred UI batch.
A changed workspace or stale inventory requires a fresh request.
`continue` alone never loads another batch. See [delivery rules](ACTIVATION.md#opencode-skills-on-demand).

## Flags

| Flag | Applies to | Default | Notes |
| :--- | :--- | :--- | :--- |
| `--json` | `scan`, `config`, `rank`, `vault`, `catalog`, `status`, `agents`, `inventory`, `explain`, `doctor`, `init`, `model`, `index rebuild` | off | One compact JSON document on stdout, `ok: true` on success |
| `--pretty` | `scan`, `config`, `rank`, `vault`, `catalog`, `status`, `agents`, `inventory`, `explain`, `doctor`, `init`, `model` | off | Indented JSON for humans |
| `--request <text>` | `catalog preview` | omitted | Preview a named or UI request |
| `--cwd <dir>` | `catalog` (required), `scan`, `rank`, `explain`, `index rebuild` | working directory | Also the base for relative `--custom` paths |
| `--custom <paths...>` | `scan`, `rank` | none | Extra global skill directories, resolved against `--cwd` |
| `--config <file>` | `scan`, `config`, `rank`, `explain`, `inventory`, `status`, `doctor`, `vault`, `index rebuild` | platform config path | Overrides the config location for this run |
| `--strategy <name>` | `rank`, `explain` | `ranking.strategy` | `lexical` or experimental `hybrid` |
| `--offline` | `model install` | off | Forbid downloads. Combining with `--yes` returns a usage error |
| `--yes` | `model install`, `model remove`, vault transfers and recovery | off | Apply the operation |
| `--no-cache` | `scan`, `rank` | cache on | Read the files and tokenize metadata directly. Skip lexical index reads and writes |
| `--with-references <id>` | `rank`, `explain` | off | Estimate declared optional references for one selected skill after reserving mandatory groups. |
| `--top <n>` | `rank` | `ranking.primary_limit` (5) | Overrides the count budgets (`primary_limit`, `supporting_limit`, `max_activated`) for this run; the token budget still applies |
| `--stdin` | `rank` | off | Read the task prompt from stdin instead of a positional argument (max 1 MiB; exactly one trailing newline stripped). Feed it with a quoted heredoc so shell metacharacters in the task are never executed: `hey-hi-hello rank --stdin --json --top 3 <<'HEYHIHELLO_TASK'` … `HEYHIHELLO_TASK`. Cannot be combined with a positional prompt. The heredoc form needs a POSIX shell (Git Bash on Windows); PowerShell users can pipe a here-string instead |
| `--min-score <0-100>` | `rank` | `ranking.minimum_score` (55) | Explicit flag beats config |
| `--strict-trust` | `rank` | `safety.strict_trust` | Keep only explicitly trusted skills |
| `--yes` | `init`, `vault`, `catalog` | off | Install to detected agents, apply a vault plan or confirm a pilot change |
| `--agents <list>` | `init` | none | Comma-separated explicit targets |
| `--vault` | `init` | off | Create `~/.hey-hi-hello/vault/` |
| `--all` | `vault` | off | Every skill (move skips the entry skill and `--keep`) |
| `--group <name>` | `vault plan`, `move`, `restore` | none | Select a configured vault group in place of a skill ID or `--all` |
| `--keep <ids...>` | `vault move --all`, `vault plan --all` | none | Skill ids that are never moved |
| `--agent <list>` | `vault`, `catalog` (requires opencode) | all | Restrict to agents: claude,codex,opencode,cursor,antigravity |
| `--hook <agent>` | `init` | none | Wire the automatic prompt hook (`claude`, `codex`, `opencode`, or `antigravity`). Implies `--agents <agent>` when neither `--yes` nor `--agents` is given. Codex additionally requires trusting the hook via `/hooks` in Codex |
| `--remove` | `init` | off | Remove the hook instead of installing it; requires `--hook` and skips skill installation |
| `--no-hooks` | `init` | hooks on | Refuse hook wiring; cannot be combined with `--hook` |
| `--refresh` | `init` | off | Re-render entry skills that are already installed and refresh already-wired hook commands, from the packaged template. Offline; installs nothing new and never adds a hook. Cannot be combined with `--yes`, `--agents`, `--vault`, `--hook`, or `--no-hooks` |
| `--check` | `update` | off | Report current vs latest version only; change nothing |
| `-y, --yes` | `update` | off | Skip the confirmation prompt. Required for major upgrades and for non-interactive runs |
| `--dry-run` | `update` | off | Show the exact commands that would run; run none of them (the version lookup still happens) |
| `--tag <name>` | `update` | `latest` | npm dist-tag or version to resolve instead of `latest` |

## Machine-readable output

Agents and scripts should pass `--json`: one compact JSON document on stdout,
`ok: true` on success. `--pretty` indents it for humans.

```sh
hey-hi-hello rank "security audit an API" --json
hey-hi-hello scan --json --pretty
```

## Lexical ranking modes

`ranking.strategy: lexical` names the built-in scorer. Existing `bm25` values
are read as `lexical`. Set `ranking.lexical_mode: enhanced` in your user config
to try richer task analysis in `rank`, `explain`, and supported hooks. The
default is `baseline`. See the [evaluation results](VERIFICATION.md#adaptive-routing-p1-and-p2).

In the unreleased source build, enhanced mode can recognize two related
technical terms in a single task when ordinary keyword scores are too low.
For example, “pods” and “probe” together can suggest Kubernetes. A unique
match in eligible names, tags or descriptions can earn a supporting score
of 55. Look for `Related terms` or `Requested operation` in the reason.
When several skills share a product, look for
`shared product without the requested workflow` on a competing result.
For example, a request to compare pages can favor research over saving
notes. To request both operations, separate them with a semicolon. A reason such as `Requested retry post supported by tags and description`
means an operation matched both a skill label and a capability.
A weak lexical match based only on a timing clause or commit contents
can appear as a near miss with `matched only incidental context`.
For an otherwise empty request, the router can also match a specialty
and two related terms in a description. Conflicting tags or equally
plausible specialists prevent this fallback. A named deployment provider
can break a tie with a generic publisher. Look for
`requested deployment destination` in the reason.
See [configuration and limits](CONFIGURATION.md#trying-enhanced-lexical-ranking-in-the-source-build).

Baseline and enhanced modes recognize standalone `use skill <id>` and
`do not use skill <id>` clauses. Separate them with newlines or semicolons.
An exact request takes priority over score ties and project preferences.
Eligibility, exclusions, dependency checks and limits still apply. An
exclusion wins even for a required dependency. Enhanced mode also checks
up to eight literal `negative_triggers` from skill metadata.

```sh
hey-hi-hello rank 'use skill frontend-design; review this dashboard; skip skill animate' --json
```

## Experimental hybrid ranking

Available in the development build. Only `model install --yes` downloads the
[optional encoder](MODEL.md). Preview the licenses and size first. Routing
never installs missing files. To try it on a source checkout after building, run

```sh
node dist/cli.js model install
node dist/cli.js model install --yes
node dist/cli.js model status --json
node dist/cli.js index rebuild
node dist/cli.js rank "audit WCAG keyboard focus" --strategy hybrid --json
node dist/cli.js explain accessibility-audit "audit WCAG keyboard focus" --strategy hybrid
```

Use an installed skill ID with `explain`. The strategy flag overrides config.
Hybrid runs enhanced lexical analysis and cosine search on name, category,
tags and description. It combines up to 30 results per channel. Explicit
requests still require eligibility. The maximum is three primary and eight
total selections including dependencies, even with a larger `--top`. Supporting
skills must cover an additional task facet. The token budget still applies.
The effective minimum is at least 55, the lowest selectable score band.

For a direct English text edit such as `Count the words in “machine learning”`,
hybrid omits the quoted input from keyword and embedding scores. The original
prompt stays visible in the result. JSON reports `retrieval.quotedTextMasked`
when this happens. The same handling applies during hybrid fallback. A
separate clause such as `use skill guide` still works, and negative triggers
can still match the original text. Enhanced lexical ranking and hooks
configured for enhanced mode share the writing filters. Baseline is unchanged.

For some English creative requests, hybrid scores the writing task and
omits the audience, subject or personal background. For example, it scores
`Write a haiku about SQL` as `Write a haiku`. A request to write SQL queries
keeps its technical context. JSON reports `retrieval.writingContextMasked`
when the text changes, including during offline fallback. The full prompt
remains visible and negative triggers still apply. The patterns can miss
mixed requests. For conversions such as “Turn my notes into a setup
guide”, ranking focuses on the requested guide. Separate independent
tasks with a semicolon or newline.

For example, `Review the diff, do not deploy the app` lets the enhanced
and hybrid scorers focus on the review. A separate clause such as
`skip skill deploy` excludes that exact ID. Use that control for a
required exclusion. Natural language filtering is a ranking heuristic.
If a request contains only declined work, hybrid can skip model startup.

Hybrid JSON adds `retrieval` with the strategy used, threshold, model revision
and vector counts when available. `evidence` includes channel ranks, cosine
similarity, lexical score, reciprocal rank score, facet indices and ordering
adjustment. The [selection rule](adr/0006-calibrated-abstention.md) keeps the
score floor independent of ordering. Empty results report `no_evidence`,
`below_threshold` or `selection_limits`.

When only explicit skill controls remain, a follow-up has no task text, or
no skills pass eligibility, the CLI skips the encoder. JSON then reports
`requested: "hybrid"` and `used: "lexical"` without a fallback error.

A missing or unusable model, inference failure or 10-second worker deadline
returns enhanced lexical results with `model_unavailable`, `inference_error`
or `timeout` in `retrieval.fallback`. A large first index can exceed this
deadline. Use `index rebuild` outside the deadline, then retry without
`--no-cache`. Rebuild reports an error if the index cannot be saved.
Hooks always follow `ranking.lexical_mode`. Switch back with `--strategy lexical`
or set `ranking.strategy: lexical`. Run `model remove --yes` to free the disk space.

## Human output and visibility

Human output (`rank`, `explain`, `inventory`) follows `visibility`:

- `level: minimal` prints only the selected skill ids and paths.
- `level: transparent` (default) honors `show_scores`, `show_reasons`,
  `show_activation_status`, and `show_trust`. Defaults: scores off, reasons,
  activation status, and the `[unknown]` trust tag on.
- `level: verbose` shows all of it.

`--json` is never trimmed: scripts always receive scores, reasons, trust, and
deferred entries regardless of the visibility level.

## Exit codes

| Code | Meaning |
| :--- | :--- |
| `0` | Success |
| `1` | Update failed (`update`: registry unreachable, install/verify/refresh failure) |
| `2` | Usage or config error (bad flag, missing prompt, invalid config); also a refused `update` (major upgrade or non-interactive run without `--yes`) |
| `3` | Internal error, failed vault transfer, failed verification or unresolved recovery |

Vault results with `ok: false` retain the structured [operation report](VAULT.md#command-contract).
Skipped restores retain the manifest entry. Check each item's reason.

In `--json` mode other errors print
`{"ok":false,"error":{"code":"USAGE|CONFIG|INTERNAL","message":"..."}}` instead
of a stack trace, so an agent never has to scrape stderr.

`update --check --json` returns
`{"ok":true,"current":"…","latest":"…","updateAvailable":true,"installMethod":"npm-global"}`
(`installMethod` is the detected install kind). A full `update --json`
reports `{ok:true,action,current,latest,tag,installMethod,updateAvailable,refresh,rollbackCommands}`.
`init --refresh --json` returns per-agent `updated|unchanged|skipped`
results plus any already-wired hooks it refreshed.

Both `init` and `init --refresh` skip unrecognized entries and paths that
contain symbolic links. They also skip hard-linked or non-regular entry files.
Check `warnings` for the reason. When a recognized entry changes, the command
saves its previous contents beside it and reports `backupPath`.

## init examples

```sh
hey-hi-hello init --yes                      # detected agents
hey-hi-hello init --agents claude,opencode   # explicit targets
hey-hi-hello init --yes --vault              # also create the vault directory
hey-hi-hello init --hook claude              # entry skill + automatic Claude Code hook
hey-hi-hello init --hook codex --remove      # remove the Codex hook again
hey-hi-hello init --hook opencode            # entry skill + local OpenCode plugin
hey-hi-hello init --hook antigravity         # Antigravity entry skill and PreInvocation hook
hey-hi-hello init --hook claude --remove     # remove the hook again
hey-hi-hello init --refresh                  # refresh installed entry skills/hooks (offline)
hey-hi-hello update --check                  # report current vs latest, change nothing
hey-hi-hello update --yes                    # upgrade, refresh agents, print rollback line
```

In v1.3.1, `update --yes --json` captures npm output so stdout
contains one JSON response. A first install writes a complete temporary
entry in the destination folder and publishes it with an exclusive hard
link. This requires a filesystem that supports hard links. A failed write
leaves the final name free for a retry.

In a non-interactive shell without `--yes` or `--agents` — including `--json`
mode — `init` fails closed: no filesystem changes, exit code `2`, and one line
naming the flag it needs. `--hook claude` counts as an explicit target, so it
works non-interactively.

Run `init` with no flags in a terminal and you get the setup wizard
(`@clack/prompts`): a multi-select of agents with the detected ones
pre-selected, a vault creation question, a hook wiring question when Claude is
selected, a plan summary, and a final confirmation. Cancelling at any prompt
(`Esc` or `Ctrl-C`) installs nothing.

## The vault

Agents load every installed skill's name and description on every turn. The
vault moves the skills you are not using out of the native folders, so the
agent stops paying for them. Nothing is deleted: files move into the vault
(`~/.hey-hi-hello/vault/` unless `vault.path` says otherwise) and every move is
recorded.

If routing finds no match for a task it returns nothing, and a vaulted skill
is then **not visible to the agent** — vaulting trades a small chance of a
routing miss for the token saving. Protect skills you depend on with
`--keep <ids...>`, and bring one back any time with `vault restore <id>`.
Move dry runs print this notice as a one-line warning.

```sh
hey-hi-hello vault move --all                 # dry run: prints exactly what would move
hey-hi-hello vault move --all --keep brag --yes
hey-hi-hello vault restore --all              # dry run
hey-hi-hello vault restore --all --yes
```

- The manifest (`manifest.json` inside the vault) records the original path,
  vault path, content hash, timestamp, agent, and link target for each skill.
- `vault.path` is honored by discovery and by both vault actions. With
  `vault.enabled: false`, discovery skips the vault entirely (and `doctor`
  warns), so moved skills stop being routed as well as injected.
- The `hey-hi-hello` entry skill is never moved.
- A move is refused when the vault destination already exists. A restore is
  refused when the content hash no longer matches or the original path exists
  again.
- Symlinked skills are moved as links (the target is recorded, not copied
  through). Across filesystems the move copies, verifies the hash, and only
  then deletes the original.

`hey-hi-hello status` then shows the result per agent: native vs vaulted
skills and the estimated tokens injected per turn, before and after. The
estimate is `(name + description) characters / 4` and is labeled as an
estimate everywhere; actual token counts vary by model.

Each agent's `routing` entry in `status --json` describes its automatic
delivery mechanism, manual fallback, whether a trust step is required, and
the local hook configuration (`configured`, `not_configured`, `unsupported`,
or `config_error`). `configured` means the hook was registered. Confirm hook
trust and live delivery in the host agent.

In `agents --json`, `checkedClient`, `checkedVersion` and `checkedEvidence`
describe the controlled host tests. For Grok Build desktop (formerly
Cursor), `file_discovery` records startup reads. A [separate manual
run](VERIFICATION.md#grok-build-manual-entry) confirmed entry invocation.
Antigravity CLI's `model_request` records native body
expansion. Neither confirms a load for the current prompt.

`hook --agent cursor` and other explicitly unsupported hosts exit silently
without reserving a session slot. Omitting `--agent` preserves the legacy
prompt hook. To install the Grok Build desktop entry, use `init --agents cursor`.
The agent ID and `~/.cursor/skills/` path are unchanged.

The [activation contract](ACTIVATION.md) describes `rank --json` events,
OpenCode tool evidence, Codex trust and named vault lookup. Ordinary
`inventory` still reports disabled entries for inspection. The exact lookup
excludes them and honors `safety.strict_trust`. A successful exact lookup
places the named vault file first, then mandatory dependencies. The group
must fit the approved profile, user limits and a maximum of three skills.
Use fallback only for `no_match`. Never retry a deferral or refusal.

The Codex hook recognizes a leading `$hey-hi-hello` and the Markdown form
`[$hey-hi-hello](/path/hey-hi-hello/SKILL.md)`. Both leave routing to the
entry skill. A matching native skill mention suppresses its redundant hint.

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
greetings, vague replies, shell and slash commands, and its own output.
Standalone actions such as `review` can route when a skill matches. The hook
honors `ranking.minimum_score`, `ranking.lexical_mode`, and `safety.strict_trust`. Errors leave the
host's prompt submission intact.

Hooks deduplicate admissions and cap hints within the host, workspace, and
session. Working directories in the same Git checkout share one workspace.
`hooks.session_max_injections` defaults to 50. For an
explicit rerun, pass `--retry` when invoking the hook with an event on stdin.
The retry still counts toward the cap. `init --refresh` adds the host name to
existing hook commands. Older commands without `--agent` use an `unknown`
host namespace. Codex may ask you to trust the refreshed command via `/hooks`.
If session state cannot be read or reserved, the hook emits no hint and the
host continues. An interruption during a state write can leave that session
locked. A fresh host session has its own state.

Set `hooks.diagnostics: true` to save the latest outcome to
`~/.hey-hi-hello/hook-diagnostics.json`. The file records elapsed milliseconds,
skill IDs, timestamped activation events and an error category when applicable. Prompt text, session IDs,
and workspace paths are excluded. POSIX permissions are `0600`.

## The command inside the installed entry skill

`init` writes the absolute paths to the running Node executable and the local
`hey-hi-hello` CLI into installed entry skills and hooks. The root `SKILL.md`
keeps an exact version of `npx` for manual installation from the repository.
Running `init --refresh` updates previously generated commands to the local
paths. If you move the Node installation or the package, `doctor` can report
the stale paths and `init --refresh` can repair them.

`doctor` checks registered commands against the local runtime and recognized
package entry points. It starts a verified hook with literal arguments.
`update` invokes the verified npm JavaScript entry point the same way, including
for supported Windows npm shims. Relative and project-local `PATH` entries
are excluded from executable discovery.
