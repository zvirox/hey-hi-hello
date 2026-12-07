# Verification notes — checks that happened on real machines

Unit tests and CI prove behavior on fixtures. This file records the checks
that were run against the maintainer's real setup, with enough detail to
repeat them. Anything not listed here is **not** claimed as verified on real
hardware: Windows and macOS run in CI on every push, but nobody has installed
the package on a real Mac or Windows machine yet, and the `npx skills add`
install path is untested.

Measured numbers quoted in the README/PLAN/PRD (latency, token estimates,
eval hit rates) follow the rule in `CONTRIBUTING.md`: no number enters a doc
without naming how and where it was measured.

## Vault move/restore on a real 442-skill inventory

- **When / where:** 2026-12-07, Linux, the maintainer's machine (recorded in
  commit `cc238a7`).
- **Commands:** `hey-hi-hello vault move --all` (applied), then `status`,
  `rank`, and `hey-hi-hello vault restore --all`.
- **Observed:** after `move --all` only the entry skills remained in the
  agent folders; `status` reported estimated inventory tokens dropping from
  28,567 to 156 (28,411 saved); routing still found the vaulted
  `frontend-ui` skill (score 81); `restore --all` matched all 5,395 entries
  and 4,339 file hashes, leaving the tree byte-identical.
- **Also found:** a shared-target symlink bug (a vaulted symlink whose
  target was vaulted too disappeared from `status`/`doctor`), fixed in
  commit `308acfe` and covered by tests.

To repeat: point `HOME` at a real skill installation, run
`vault move --all --yes`, check `status` and `rank` still work, then
`vault restore --all --yes` and compare a recursive hash listing before and
after.

## Claude Code hook in a headless session

- **When / where:** 2026-12-07, Linux, the maintainer's machine (feature in
  commit `2e33a7f`). The exact Claude Code version was not recorded at the
  time; the hook contract (event JSON on stdin, plain stdout at exit 0 is
  added to the model's context) was taken from the then-current Claude Code
  hooks documentation rather than assumed.
- **Commands:** `hey-hi-hello init --hook claude`, then a headless Claude
  Code session submitting an ordinary task prompt.
- **Observed:** the hint block below was added to the model's context and
  the session proceeded normally:

  ```
  Relevant skills for this task (read before starting):
  - frontend-ui — /home/.../frontend-ui/SKILL.md
  ```

To repeat: `hey-hi-hello init --hook claude`, start a Claude Code session,
submit a task, and confirm the hint block appears. The hook itself can also
be exercised directly, without Claude Code:

```sh
printf '%s' '{"hook_event_name":"UserPromptSubmit","prompt":"design an accessible settings dashboard","cwd":"/path/to/project"}' | hey-hi-hello hook
```

## Interactive `init` wizard in a real terminal

- **When / where:** 2026-12-06, Linux, in a tmux pane (Phase 1 wizard slice).
- **Observed:** detected agents pre-selected, vault and hook questions
  asked, plan summary shown, cancel installed nothing, and `--json`/CI
  invocations still fail closed without touching the filesystem.

## Latency figures quoted in the docs

- **Where:** the maintainer's Linux machine against a ~170-skill real
  inventory (not the synthetic eval fixtures).
- **How:** wall clock of full CLI invocations (`rank`/`scan`), which
  includes Node startup; in-process ranking time is the `inProcessRankMs`
  field of `rank --json`.
- **Current figures:** ~216 ms first (uncached) run, ~149–153 ms warm runs
  with the `index.json` cache; in-process ranking ~5–7 ms. The
  `< 150 ms` cold-start target is **not met** — see `docs/PLAN.md`.

## Agent hook contracts (researched 2026-12-07)

Checked against current official documentation before building adapters —
no contract was assumed from memory.

- **Codex** (`developers.openai.com/codex/hooks`): `UserPromptSubmit`
  command hooks in `~/.codex/hooks.json` receive JSON on stdin with
  `hook_event_name`, `prompt`, `cwd` (plus session/turn fields) — the same
  shape our hook command already parses — and plain stdout is added as
  extra developer context. Our adapter merges into that file with the same
  backup/remove discipline as Claude Code settings. Caveat, documented in
  the README: Codex requires the user to review and trust the hook via
  `/hooks` before it runs. Covered by tests (merge, backup, remove,
  Codex-shaped event execution, `doctor` end-to-end check).
- **OpenCode** (`opencode.ai/docs/plugins` and the server-plugin docs):
  local plugins load from `~/.config/opencode/plugins/`, and server
  plugins can register `ctx.session.hook("prompt", …)` to mutate the
  prompt draft (`text`, `files`, `skills`) at admission. Our adapter
  generates a small plugin package that runs the same fail-silent `hook`
  command and appends its hint block to `prompt.text`. The generated
  TypeScript parses cleanly; the plugin has **not yet been exercised in a
  live OpenCode session** (a smoke test on the maintainer machine was
  blocked by a managed-service port conflict, 2026-12-07), so "works in
  OpenCode" is not claimed — only "built against the documented API".
- **Cursor** (`cursor.com/docs/hooks`): `beforeSubmitPrompt` receives the
  prompt but its output schema is only `{continue, user_message}` — there
  is no field to inject context into the submission. Automatic routing
  therefore cannot be built on it; Cursor stays on the manual entry skill.
  Revisit if Cursor adds a context-injection output field.

## Automated coverage behind these claims

- `tests/cli.test.ts` — CLI output contracts, including real-output checks
  for `explain` (matched terms, decision line) and `inventory` (scope, trust,
  location, vault marking), hook wiring, and fail-closed `init`.
- `npm run eval` / `npm run eval:heldout` — ranking hit rates on synthetic
  fixtures (tuning set and blind-written held-out set, reported separately).
- GitHub Actions CI — the full suite on Ubuntu, Windows, and macOS.
