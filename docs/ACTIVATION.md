# V2-P4 activation contract

## Implementation and acceptance plan

- Add five host records in `src/adapters` and reuse hook registration checks
  from `src/status.ts`. Exercise all five hosts in `tests/cli.test.ts`.
- Add routing events to `src/hook.ts` and `src/cli.ts`. Exercise skipped,
  failed and hinted paths in `tests/hook.test.ts`. Test native evidence and
  mismatched calls in `tests/opencode-hook.test.ts` and a local OpenCode session.
- Use the scanner in `src/scanner.ts` for exact vault lookup. Test trust,
  duplicate names, disabled vaults and unchanged files. Update `SKILL.md`.
- Recheck Antigravity and Grok Build (formerly Cursor) in temporary profiles. Pin the observed
  versions and evidence levels in `src/adapters/capabilities.ts`. Cover
  manual Grok Build installation, unsupported hook behavior and Antigravity
  slash commands in `tests/cli.test.ts`. Keep the real Antigravity restart
  smoke in `tests/hosts/antigravity.ts` outside the default test run.
- Run `npm run check` and record host limitations in VERIFICATION.md.

## Commands

- `agents [--json] [--pretty]` reads local hook registration for all five
  hosts. JSON returns `{ok:true, agents:[{agent, routing, capabilities}]}`.
  Capability records describe documented mechanisms, version checks and
  what this adapter can observe. They never run executables from PATH.
- `inventory --vault-id <id> [--config <file>] [--json] [--pretty]` looks up
  one exact canonical skill ID in the enabled vault, irrespective of native
  name collisions. In v1.3.1, `{ok:true, skills:[...]}` holds
  the exact skill first, then each required dependency once. A missing
  dependency or insufficient budget blocks the group. A miss, disabled vault,
  ambiguous vault ID, disabled skill, router itself or strict-trust rejection
  returns an empty list. No skill is moved or activated.
- Neither command reads stdin. Successful commands exit 0. Invalid flags,
  invalid IDs or invalid configuration exit 2. Unexpected errors exit 3.
- `rank --json` and opt-in hook diagnostics add an ordered `activation` array
  for the selection as a whole. Each event has `state`, `evidence` and
  `timestamp` (UTC ISO 8601). An empty selection ends in `skipped`.
  Hook failures use `failed`. Neither path verifies loading.
- The generated OpenCode plugin uses `hook --agent opencode --plugin-json`
  with the existing prompt JSON on stdin. Outside the pilot, a match returns
  `{text, candidates:[{id,path}]}` with non-vault candidates only.
  The enabled plugin adds an `on_demand` request with the policy generation,
  registered IDs, existing choices, workspace hints and remaining allowance.
  The version 2 response separates selections, reasons and deferrals.
  Ordinary hook stdout is unchanged.
  Native load evidence belongs to the host tool result and never comes
  from CLI input.

## Host support

The controlled Linux checks ran on 2026-12-20. `capabilities.checkedClient` and
`checkedVersion` identify the client tested. `checkedEvidence` describes
the strongest observation from that check. `file_discovery` means the host
read the skill file, `model_request` means a fixture saw the body in an
outgoing request, and `skill_tool_result` means the host returned content
from its native skill tool. These historical checks never confirm a load
in the current session. `routing.hook` is the registration observed on the
machine running `agents`. A configured hook can still require trust, a
restart or an upgrade. Tool-event support in a host does not mean that
the installed adapter consumes those events.

The [December 31 follow-up](VERIFICATION.md#package-vault-and-clients)
rechecked discovery and restoration on all five clients, including Grok
Build 3.36.4. The table below retains the versions used to establish the
original activation capabilities.

| Host and references | Discovery and native invocation | Automatic context | Tool observation and verification |
| --- | --- | --- | --- |
| Claude Code 2.1.353 · [skills](https://code.claude.com/docs/en/skills) · [hooks](https://code.claude.com/docs/en/hooks) | `SKILL.md`, `/skill-name` | `UserPromptSubmit` stdout | Host supports `PostToolUse`. Router reports `not_verifiable`. |
| Codex CLI 0.179.0-alpha.5.1 · [skills](https://developers.openai.com/codex/skills/) · [hooks](https://developers.openai.com/codex/hooks/) | `SKILL.md`, `$skill-name` or `/skills` | Review the command in `/hooks` before relying on `UserPromptSubmit` stdout | Host supports `PostToolUse`. Router reports `not_verifiable`. |
| OpenCode 2.6.4 · [skills](https://opencode.ai/docs/skills/) · [server plugin](https://opencode.ai/docs/build/plugins/server) | `SKILL.md`, `@skill-id` or native `skill` tool with `id` | Session prompt hook appends a hint and suggests exact native matches | Paired `execute.before` and `execute.after` callbacks can confirm a load. |
| Antigravity CLI 1.6.1 · [skills](https://antigravity.google/docs/skills/) · [hooks](https://antigravity.google/docs/hooks/) | `SKILL.md`, `/skill-name` expanded into the model request | `PreInvocation` JSON and `injectSteps` | Host documents `PostToolUse`. The prompt adapter reports `not_verifiable`. |
| Grok Build desktop 3.35.11 (formerly Cursor) · [skills](https://docs.grok.com/build/agents-window/skills) · [hooks](https://docs.grok.com/build/agents-window/hooks) | Startup read global and workspace files. A [live v1.2.0 run](VERIFICATION.md#grok-build-manual-entry) confirmed manual attachment and ranking. | `beforeSubmitPrompt` can block submission or display a message. No hint injection through this event. | Host documents `postToolUse`. Manual only with `not_verifiable`. |

### Repeat the Antigravity smoke test

Build the CLI, then pass the paths to an existing Linux `agy` executable
and a separate installation of hey-hi-hello v1.2.0. Run from the repo root.

```sh
npm run build
node --import tsx tests/hosts/antigravity.ts /path/to/agy /path/to/v1.2.0/dist/cli.js
```

The [smoke test](../tests/hosts/antigravity.ts) creates a temporary home
and project, sets the [custom Gemini endpoint](https://antigravity.google/docs/install/?tab=cli)
to a loopback fixture and supplies a dummy key. Each prompt starts a fresh
`agy --no-server` process. Check the ordinary hint, native skill and router
entry at each stage of install, refresh and hook removal. No model download
or user profile is required. This test runs separately from Vitest.

### Check the Grok Build entry

The [renamed desktop app](https://grok.com/news/cursor-is-now-grok-build?full=1)
uses the existing `cursor` agent ID. These steps cover the Agents Window.
The [Terminal UI uses different skill directories](https://docs.grok.com/build/agents-window/skills).

In a disposable profile, use `node dist/cli.js init --agents cursor`.
The entry belongs at `~/.cursor/skills/hey-hi-hello/SKILL.md`. Restart
desktop app and sign in. Type `/` in Agent chat and search for
`hey-hi-hello`. Record the client version and capture the open menu before
selecting the skill. Send a task that matches a known fixture and check
whether the generated rank command ran.
Check the selected ID against the same task passed to `rank --stdin --json`.
A startup file read alone cannot establish that the entry ran.

### Check Grok Build startup discovery

The opt-in [Linux probe](../tests/hosts/grok-visibility.py) takes the
absolute path to an extracted Grok Build AppImage's `AppRun`. It needs
Python 3, Linux inotify, Xvfb, xauth and a session bus. Build the CLI,
then use a private display and fresh D-Bus session.

```sh
npm run build
xvfb-run -a dbus-run-session -- python3 tests/hosts/grok-visibility.py /absolute/path/to/squashfs-root/AppRun
```

Each 16-second launch gets a fresh user data directory. A router entry
must be read every time and a control outside the skills root must stay
unread. A synthetic specialist must be read before vaulting and after
restoration, with no access to the vaulted copy in between. File reads
establish startup discovery only. The signed-in [slash menu check](#check-the-grok-build-entry)
and evidence of invocation remain separate.

### Repeatable event checks

[Event fixtures](../tests/hosts/events.json) represent the versions above,
with the OpenCode 2.6.7 plugin-to-CLI envelope from the later pilot. These
synthetic cases check the response shape, malformed JSON, unrelated events
and duplicates. Grok Build is a negative control. Use the [live probes](VERIFICATION.md#reproduce-with-disposable-profiles)
to check discovery and the host itself.

The CLI accepts up to 2 MiB of hook input and waits at most three seconds
for end-of-stream. Even valid JSON is discarded if the pipe stays open.
On input failure the host can continue without a hint. Antigravity receives
`{}`. The deadline applies to reading stdin only. The OpenCode plugin allows
15 seconds for the routing child process and 500 ms for the observer to
look up the native skill catalog.

## OpenCode skills on demand

The [pilot](PLAN.md#opencode-skills-on-demand) is off by default. Its
[controls](CLI.md#temporary-opencode-pilot) are in the source build.
The generated plugin registers the [server transform](https://opencode.ai/docs/build/plugins/server/)
at prompt admission, when local entries are available. It changes only
the in-memory `autoinvoke` flag of eligible local specialists. The plugin
preserves manual-only flags, host registrations, original selections and
their offsets. Disposing the transform and calling `ctx.skill.reload()`
restores visibility. Other locations keep the existing hint path.

The versioned CLI response supplies candidates. Before appending
`{id}` entries to `prompt.skills`, the plugin awaits
`ctx.permission.assert({sessionID, action: "skill", resources: ids, save: []})`.
An error or refusal ends delivery. There is no alternate file read
after a denial. A vault-only match has no native delivery channel in
this pilot. The refreshed entry checks pilot status and leaves ranking
to the plugin while enabled. Missing APIs or an old entry prevent
automatic admission. Keep original native selections in place.

Native admission alone cannot prove a load. A repeat requires a matching
complete body and directory in the host session history to establish
prior delivery. The separate tool observer still requires paired host events
for `loaded_verified`. The [loopback test](VERIFICATION.md#opencode-permission-and-rollback-checks)
checks provider input directly.

| Input in the pilot | Expected behavior |
| --- | --- |
| Explicit skill name | Resolve before ranking. Request only that skill and its mandatory dependencies. |
| Related skills or “all” | Search eligible candidates, then offer batches of up to three within 8,000 estimated tokens each. |
| Ordinary prompt | At most one short hint when the hook is enabled. Unattended attachment is off. |

Enforce the lower applicable limits and a cumulative 12,000 estimated
tokens for router additions between confirmed context resets. Preserve
the 10% estimation margin. Existing user selections count against the
request without being added a second time. A named request cannot raise
a limit. Keep the standing catalog measurement separate.

The router entry and hook must share one decision. A request to attach
is insufficient evidence for `loaded_verified`. Keep existing attachments
intact. If a request conflicts with permission, a project restriction or
budget, explain the conflict and add nothing. Never use a file read to
bypass a host denial.

## Interpreting results

`discovered` and `selected` describe the router's decision. A prompt hint
ends in `not_verifiable`. The ranker and hook CLI cannot see the host's
subsequent actions. They never accept a load acknowledgement from stdin.

Outside the pilot the OpenCode plugin compares each non-vault candidate with a unique ID and
exact file path in `ctx.skill.list().data`. If the catalog is absent, fails
or takes more than 500 ms, the file hint remains. The host decides whether
to invoke its native tool and applies its own permissions. The plugin
does not request another prompt or override a denial.

A native tool request records `invocation_requested` in memory. The
completion must match the session, message, tool call and skill ID.
The result must also identify the same directory, report the matching
name, include a nonempty body inside the native skill wrapper and have no
truncation flag. A heading and directory footer alone are insufficient.
The plugin adds `heyHiHello.activation` to the host's tool result metadata.
A mismatched completed result cannot yield `loaded_verified`. Missing or
failed calls provide no load proof. An observer consumes a matching result
once, replaces pending matches on the next prompt and ignores them after
five minutes. It tracks at most 128 sessions. Host metadata follows host
retention settings. The router writes no standalone tool transcript.

`loaded_verified` means the host returned skill content. Whether the model
followed the instructions requires separate evaluation.

## Vault fallback and upgrade

If the user names a vaulted skill and the final activation evidence is
`no_match`, run `hey-hi-hello inventory --vault-id quasar-photometry --json`
once. Never retry a deferral, exclusion or refusal. Check permissions for
every returned `skills[].path` before reading the group. If any read is
denied, stop. The lookup resolves the primary ID in the vault alone and
uses normal inventory precedence for dependencies and router entry costs.
Both scans skip cache writes. The lookup leaves host registration untouched.

After upgrading to v1.3.1, `init --refresh` updates existing
entry skills and plugins, backing up changed files. Restart the host and
review changed Codex commands. Remove a hook with `init --hook <agent> --remove`.
Before rolling back, [resolve pending transfers](VAULT.md#format-rollback-and-limits)
with v1.3.1. Then reinstall v1.3.0, refresh installed files and restart. See [test results](VERIFICATION.md#v2-p4-host-verification).
