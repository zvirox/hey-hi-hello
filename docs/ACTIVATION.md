# V2-P4 activation contract

## Implementation and acceptance plan

- Add five host records in `src/adapters` and reuse hook registration checks
  from `src/status.ts`. Exercise all five hosts in `tests/cli.test.ts`.
- Add routing events to `src/hook.ts` and `src/cli.ts`. Exercise skipped,
  failed and hinted paths in `tests/hook.test.ts`. Test native evidence and
  mismatched calls in `tests/opencode-hook.test.ts` and a local OpenCode session.
- Use the scanner in `src/scanner.ts` for exact vault lookup. Test trust,
  duplicate names, disabled vaults and unchanged files. Update `SKILL.md`.
- Run `npm run check` and record host limitations in VERIFICATION.md.

## Commands

- `agents [--json] [--pretty]` reads local hook registration for all five
  hosts. JSON returns `{ok:true, agents:[{agent, routing, capabilities}]}`.
  Capability records describe documented mechanisms, version checks and
  what this adapter can observe. They never run executables from PATH.
- `inventory --vault-id <id> [--config <file>] [--json] [--pretty]` looks up
  one exact canonical skill ID in the enabled vault, irrespective of native
  name collisions. JSON returns `{ok:true, skills:[...]}` with zero or one
  eligible result using the inventory schema. A miss, disabled vault,
  ambiguous vault ID, disabled skill, router itself or strict-trust rejection
  returns an empty list. No skill is moved or activated.
- Neither command reads stdin. Successful commands exit 0. Invalid flags,
  invalid IDs or invalid configuration exit 2. Unexpected errors exit 3.
- `rank --json` and opt-in hook diagnostics add an ordered `activation` array
  for the selection as a whole. Each event has `state`, `evidence` and
  `timestamp` (UTC ISO 8601). An empty selection ends in `skipped`.
  Hook failures use `failed`. Neither path verifies loading.
- The generated OpenCode plugin uses `hook --agent opencode --plugin-json`
  with the existing prompt JSON on stdin. Success with a match returns
  `{text, candidates:[{id,path}]}` with non-vault candidates only.
  No match or error stays silent. Ordinary hook stdout is unchanged.
  Native load evidence belongs to the host tool result and never comes
  from CLI input.

## Host support

Checked on Linux on 2026-12-20. `capabilities.checkedVersion` is the version
used for this review. `routing.hook` is the registration observed on the
machine running `agents`. A configured hook can still require trust, a
restart or an upgrade. Tool-event support in a host does not mean that
the installed adapter consumes those events.

| Host and references | Discovery and native invocation | Automatic context | Tool observation and verification |
| --- | --- | --- | --- |
| Claude Code 2.1.353 · [skills](https://code.claude.com/docs/en/skills) · [hooks](https://code.claude.com/docs/en/hooks) | `SKILL.md`, `/skill-name` | `UserPromptSubmit` stdout | Host supports `PostToolUse`. Router reports `not_verifiable`. |
| Codex CLI 0.179.0-alpha.5.1 · [skills](https://developers.openai.com/codex/skills/) · [hooks](https://developers.openai.com/codex/hooks/) | `SKILL.md`, `$skill-name` or `/skills` | Review the command in `/hooks` before relying on `UserPromptSubmit` stdout | Host supports `PostToolUse`. Router reports `not_verifiable`. |
| OpenCode 2.6.4 · [skills](https://opencode.ai/docs/skills/) · [server plugin](https://opencode.ai/docs/build/plugins/server) | `SKILL.md`, `@skill-id` or native `skill` tool with `id` | Session prompt hook appends a hint and suggests exact native matches | Paired `execute.before` and `execute.after` callbacks can confirm a load. |
| Antigravity 2.42.0-2 (Linux package) · [skills](https://antigravity.google/docs/skills) · [hooks](https://antigravity.google/docs/hooks) | `SKILL.md`, documented `/skill-name` subject to visibility | `PreInvocation` JSON and `injectSteps` | Host documents `PostToolUse`. Current live loading remains unconfirmed. |
| Cursor · [skills](https://cursor.com/docs/skills) · [hooks](https://cursor.com/docs/hooks) | Manual entry only | No automatic adapter | No installed client. The documentation URLs redirected to another product during review. Capabilities remain unconfirmed. |

## Interpreting results

`discovered` and `selected` describe the router's decision. A prompt hint
ends in `not_verifiable`. The ranker and hook CLI cannot see the host's
subsequent actions. They never accept a load acknowledgement from stdin.

The OpenCode plugin compares each non-vault candidate with a unique ID and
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

For a user who explicitly names a vaulted skill after ranking returns no
selection, run `hey-hi-hello inventory --vault-id quasar-photometry --json`.
Use the returned `skills[0].path` only when the user and host allow the read.
Respect exclusions, disabled skills, and permissions. Never use a fallback
to override a refusal. The lookup scans the configured vault alone with
caching disabled and never exposes files to the host's native catalog.
Normal inventory continues to use ordinary scope precedence.

Use a source build for these changes. The published 1.2.0 CLI predates
`agents` and `--vault-id`. After upgrading, `init --refresh` updates existing
entry skills and plugins, backing up changed files. Restart the host and
review changed Codex commands. Remove a hook with `init --hook <agent> --remove`.
To roll back, reinstall 1.2.0, refresh installed files and restart. No vault
migration is needed. See [test results](VERIFICATION.md#v2-p4-host-verification).
