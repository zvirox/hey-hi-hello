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

### Follow-up: agent-scoped vault on OpenCode (2026-12-08)

Reported from a separate OpenCode session on the maintainer's machine
(425-skill shared store):

- **Command:** `vault move --all --agent opencode --yes` (left in place;
  undo is `vault restore --all --agent opencode --yes`).
- **Observed (from `status` before/after):** OpenCode-visible skills
  422 → 1 (the entry skill); 421 skills in the vault; estimated
  OpenCode tokens/turn ~50,034 → ~51 (all-agent totals 150,581 → 100,586,
  since other agents were untouched). `doctor` afterwards: vault manifest
  421 entries, all present and matching. Routing still found vaulted
  skills by their real paths (e.g. `rank "review my UI for accessibility
  problems"` → interface-review, ui-ux-pro-max, web-design-guidelines).
  The shared store stayed intact (425 entries, 101 MB) — vaulting moved
  only the OpenCode symlinks. Other agents untouched (Claude 422, Codex
  417, Kilo 334 visible).
- **Caveat observed:** the session that ran the move had already loaded
  its skill list, so it kept "seeing" vaulted skills until restarted —
  from the next session on, OpenCode sees only the entry skill and routing
  pulls skills in on demand, which is the intended behavior.
- **Follow-up fixes applied afterwards (2026-12-08):**
  `hey-hi-hello init --refresh` (entry skills restamped to v0.2.0, with
  backups of the unstamped copies), `init --hook opencode`, and
  `init --hook codex` — after which `doctor` is green on every check.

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

- **Where:** the maintainer's Linux machine against a ~275-skill real
  inventory (not the synthetic eval fixtures), measured 2026-12-08 after
  the lazy zod/yaml loading slice.
- **How:** wall clock of full CLI invocations (`rank`/`scan`), which
  includes Node startup; in-process ranking time is the `inProcessRankMs`
  field of `rank --json`.
- **Current figures:** ~245–265 ms first (uncached) run, ~116–159 ms warm
  runs (median ~129 ms) with the `index.json` cache; in-process ranking
  ~13 ms; `--version` alone ~44 ms. The `< 150 ms` cold-start (cache-miss)
  target is **not met** — see `docs/PLAN.md`. The remaining cold cost is
  first-parse work (lazy zod/yaml load plus YAML parsing of every skill),
  which lazy loading moved but cannot remove.

## 10-task manual field test (2026-12-08, OpenCode)

Ten realistic task prompts against the real 275-skill inventory. The
expected skill for each was written down **before** any rank run
(hit = expected id in `selected` from `rank --top 3`); the top-selected
skill file was then read and one instruction from it applied as a
micro-verification. This is the manual-workflow counterpart of the held-out
eval: on messy real phrasing, selection is strong when vocabulary overlaps
and empty when it does not.

| # | Task | Expected | Selected (top) | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| 1 | "windows ci is red again, looks like a path separator thing in the tests" | systematic-debugging | (none; near: canva 44) | Miss — empty, expected not near either |
| 2 | "give my last commit a hard review for bugs and security issues before i merge" | code-review-sensei | code-review-sensei (86), review-security (57) | **Hit (top-1).** Its review framework applied to the slice diffs reviewed here |
| 3 | "the settings screen is impossible with just a keyboard, tab order jumps around" | better-accessibility | (none; near: update-cursor-settings 51, frontend-ui 48) | Miss — empty |
| 4 | "this changelog paragraph sounds like ai slop, rewrite it like a person wrote it" | humanize | humanize (68), voice-builder (61) | **Hit (top-1).** Its hard rules applied as a scan: the 0.2.0 changelog section has 7 em dashes in 754 words and 11 semicolons — flagged, not rewritten |
| 5 | "audit the dependencies and config parsing for vulnerabilities" | security-audit | security-audit (62) | **Hit (top-1).** Guidance-mode lens: config trust boundary (reserved keys, 64 KB cap) is test-covered |
| 6 | "my bash cleanup script deleted the wrong files again when a variable was empty" | shell | (none; near: short-form-video-script 48) | Miss — empty; "bash"↔"shell" vocabulary gap |
| 7 | "design a hero section for the project landing page that does not look templated" | landing-page-design | design-taste-frontend (93) | Miss vs pre-registration, **better than expected**: the anti-template specialist is arguably the stronger pick |
| 8 | "the readme needs a maintainer section listing my other projects" | github-readme | (none; near: github-readme 46) | Miss — expected is near-miss #2, 9 points under the floor |
| 9 | "the dashboard page feels sluggish, hunt down what is slow" | frontend-ui | (none; near: web-motion 43, frontend-ui 42) | Miss — expected is near-miss #2 under the floor |
| 10 | "run a security review pass over the new hook code before release" | review-security | review-security (75), code-review-sensei (70), review (68) | **Hit (top-1).** The skill directs launching a security-review subagent (unavailable in this harness); its intent was applied manually — hook fail-silent behavior and the 2 MB stdin cap are test-covered |

**Score: 4/10 exact top-1 hits, 1 better-than-expected top pick, 5 empty
results.** Improvement over no routing is verifiable where selection fires
(tasks 2, 4, 5, 7, 10); the empties are the same messy-phrasing gap the
held-out eval measures at 33%. Reproduce with
`hey-hi-hello rank "<prompt>" --json --top 3` against the installed
inventory.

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
- **Antigravity** (`antigravity.google/docs/hooks`, fetched 2026-12-08):
  global hooks live in `~/.gemini/config/hooks.json` as named entries;
  `PreInvocation` receives JSON on stdin (`lastUserInput`,
  `conversationId`, `cwd`) and injects context via stdout
  `injectSteps[].systemMessage`. Our adapter (`init --hook antigravity`)
  merges a `PreInvocation` command handler with the usual backup/remove
  discipline, and `hook --agent antigravity` speaks that contract.
  Verified end to end at CLI level (install → execute → dedupe on the
  second identical invocation, which returns `{}`), and **live-verified
  in a real Antigravity session on 2026-12-08**: after an app restart
  the `PreInvocation` hook injected the hint block (vault paths) into
  the session and recorded it in hook-state. Follow-up the same day: Antigravity
  became a first-class agent (entry install, discovery root, vault)
  after vaulting Codex's shared store dangled its 216 farm symlinks —
  `vault move --all --agent antigravity --yes` then vaulted the farm
  including dangling links (216 moved, entry skill kept), `doctor`
  green including `hook (antigravity)` execution. Note the installed
  hook command points at the dev `dist/cli.js` until the next release
  is installed globally; `init --refresh` repoints it. After updating
  to v0.3.0 the same day (`hey-hi-hello update`, which also repointed
  the hook to the PATH binary), `status` showed the completed picture
  across all five agents: 1,485 of 1,490 skills vaulted, estimated
  per-turn injection ~184,559 → ~195 tokens, Antigravity native 1 /
  vault 216, and `doctor` green including entry-skill v0.3.0 stamps and
  hook execution.
- **Cursor** (`cursor.com/docs/hooks`): `beforeSubmitPrompt` receives the
  prompt but its output schema is only `{continue, user_message}` — there
  is no field to inject context into the submission. Automatic routing
  therefore cannot be built on it; Cursor stays on the manual entry skill.
  Revisit if Cursor adds a context-injection output field.

- **Session recursion guards** (built 2026-12-08): when the event carries
  a session id, the hook records prompt hashes (never prompt text) with
  unique event ids under `~/.hey-hi-hello/hook-state/`, suppresses
  identical re-admissions, caps injections at 50 per session, and prunes
  state older than 7 days. Live smoke: identical second event in one
  session returned empty; a new session routed again.

## Automated coverage behind these claims

- `tests/cli.test.ts` — CLI output contracts, including real-output checks
  for `explain` (matched terms, decision line) and `inventory` (scope, trust,
  location, vault marking), hook wiring, and fail-closed `init`.
- `npm run eval` / `npm run eval:heldout` — ranking hit rates on synthetic
  fixtures (tuning set and blind-written held-out set, reported separately).
- `npm run benchmark` — 50-prompt curated benchmark across 11 domains
  (2026-12-08, after benchmark-driven tuning): Recall@5 99%, Hit@3 100%,
  false-activation 0%; held-out guardrail 36.7%. See
  `tests/benchmarks/README.md` for the metric definitions and the
  conditional-upgrade decisions (embeddings deferred, sqlite not triggered).
- GitHub Actions CI — the full suite on Ubuntu, Windows, and macOS.
