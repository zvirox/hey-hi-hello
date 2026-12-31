# Verification notes

Each entry identifies the environment and the scope of the evidence.
The maintainer deferred clean installs on physical Macs and Windows PCs.
GitHub-hosted runners exercise those operating systems using disposable profiles.

## V2-P7 hosted validation

**2026-12-31 · unreleased source · `7e5c773`.** See the
[GitHub Actions run](https://github.com/zvirox/hey-hi-hello/actions/runs/52892793375)
and [reproduction steps](RELEASE.md#verify-a-completed-run).

All 22 jobs passed. Each full suite ran 26 test files on each of Node
22.x, 24.x and 26.x. The twelve installed CLI jobs also covered the exact
Node 20.12.0 floor.

| Hosted runner (x64) | Tests per suite | Node versions tested with the installed CLI | Smoke reports |
| --- | --- | --- | --- |
| Ubuntu | 576 passed, 2 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.0 | 4/4 |
| Windows | 567 passed, 11 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.1 | 4/4 |
| macOS 15 Intel | 575 passed, 3 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.1 | 4/4 |

The skips cover configuration paths specific to other platforms and,
on Windows, eight permission, backup and symlink cases. Windows directory
junction tests ran. No new skips were added to resolve failures.

The Ubuntu pack job used Node 24.24.0 and npm 11.21.3. It reported zero
runtime vulnerabilities and produced two identical archives of 289,858
bytes each. The package inventory lists 37 files and nine locked runtime
dependencies. The SHA-512 digest computed from the downloaded archive
matched the pack log, package report and every smoke report.

```text
sha512-Ct05LY+0j2gSNehg7dV8xRYrDgxj8NuTWuOY0ij7CtFgPRelcoI347tsA4GgCchi3K3HiDIb0/IQiQh+itqfXg==
```

The twelve distinct OS and Node pairs each reported success for the
1.3.1 source candidate and 1.3.0 rollback. The same digest from the
preceding build also passed the optional model drill on Linux with Node
26.15.0. All 37 unpacked files matched the local build. The local and
hosted archives used different npm versions and had different digests.
Reproducibility here covers repeated builds within the same toolchain.

No new version was published. Registry integrity and provenance must be
checked against the archive from the next authorized release run.

### Failures investigated

The [first run](https://github.com/zvirox/hey-hi-hello/actions/runs/52891983513)
exposed inconsistent temporary paths in OpenCode and idle archival tests.
Four cases failed locally with a symlinked temporary directory and passed
after `058133e` resolved the temporary root to its physical path. The pilot
restriction and vault checks stayed in place.

The [second run](https://github.com/zvirox/hey-hi-hello/actions/runs/52892447035)
passed all nine suites. The Windows Node 22 installed CLI still returned no
match for the frontend prompt. The smoke setup now writes the exact skill
file, checks its bytes and requires both uncached and cached ranking to
select `frontend-ui`. The earlier logs do not establish why the match was
missing.

## V2-P7 release validation on Linux

**2026-12-30 · Linux x64 · unreleased checkout based on `89a8558`.**
The local candidate still carries the 1.3.1 version. Its contents differ
from the published 1.3.1. See [release validation and rollback](RELEASE.md)
for reproduction steps and the distinction between CLI and test runtimes.

| Check | Observed result |
| --- | --- |
| `npm run check` on Node 22.24.0, 24.24.0 and 26.15.0 | Each passed 26 test files, 576 tests and skipped two OS-specific config path tests. Typecheck, Biome and README metric checks passed. |
| Host contracts | Five [synthetic fixtures](../tests/hosts/events.json) and a stalled Codex pipe passed. The unclosed pipe previously hung. The regression test now sees exit 0 and no hint. |
| Workflow syntax | actionlint 1.7.9 passed both workflows. |
| `npm audit --omit=dev` | Zero reported runtime vulnerabilities. |
| `npm run release:pack` | Two byte-identical archives with 37 files, 288,985 bytes and nine locked runtime packages (eight MIT, one ISC). An intentionally incorrect expected digest failed before installation. |
| `npm run release:smoke` | The same archive passed on Node 20.12.0, 22.24.0, 24.24.0 and 26.15.0. Each run covered clean install, routing, host events, hook removal, uninstall, upgrade from pinned 1.3.0, entry refresh and rollback. |
| `npm run release:smoke -- --model` | Node 26.15.0 installed the optional model, rebuilt the index, ranked offline with hybrid, removed the model and returned to lexical fallback. This drill preceded a README edit. Comparing unpacked files showed only `README.md` changed. |

The final local archive has integrity
`sha512-j/CYfPdoV8XSISahxwjg6o1OSAoSuWiQ8W/X2umQXeR5XsezxCg1rWety/QIPbKsb4FzkjfA2QlV6UhRi4rELQ==`.
Local packaging, npm installation and shim checks used npm 12.2.3 on
Node 26.15.0. `HHH_TEST_NODE` selected each direct CLI runtime. The network
guard covered direct CLI calls except explicit model installation.
No installed host profile or real vault was used.

The [curated run](../tests/benchmarks/results/curated-v1.json) measured
1.61 ms lexical p95 and 88.0 ms median cold CLI startup on an Intel
Core i5-1155G7, Node 26.15.0. With 28 synthetic skills, raw Hit@3 was
50/50 and the production threshold left 14 prompts empty. Tuning and
historical validation reproduced 48/50 and 15/30 Hit@3. The development,
validation and supplemental negative runs found no new prohibited pairs.
Validation retained three existing prohibited selections per mode and
31/80 baseline versus 33/80 enhanced Hit@3. Both modes left 70/80
supplemental negatives empty. No fresh blind evaluation was run.

See [hosted validation](#v2-p7-hosted-validation) for the subsequent CI
checks. Event replay adds no new live-client claims.

## Vault visibility and OpenCode admission

**2026-12-29 · Linux, Node 26.15.0, source checkout based on `d4daa6f`.**
These probes used disposable homes, synthetic skills and fresh client
processes. Claude Code, Antigravity and OpenCode used local loopback
providers. Codex reported its native catalog over stdio. No changes were
made to the maintainer’s installed plugins, skill roots or vault.

| Linux client | Before move | Fresh launch after move | Fresh launch after restore |
| --- | --- | --- | --- |
| Codex CLI 0.180.0-alpha.5.1, app-server skills/list | visible | absent | visible |
| Claude Code 2.1.358, provider request | visible | absent | visible |
| Antigravity CLI 1.6.5, provider request | visible | absent | visible |
| OpenCode client and server 2.6.7, provider request | visible | absent | visible |
| Grok Build (formerly Cursor) | pending | pending | pending |

Each restored tree matched the starting hash. A unique local directory
was used in each fixture. Shared aliases can still advertise an ID.
Grok Build was unavailable in this environment. Its earlier manual
invocation did not check a vault cycle.

### Reproduce with disposable profiles

From the source checkout with development dependencies installed, run
each probe with its absolute executable path. The last command also
checks the generated plugin on OpenCode 2.6.7. Build the CLI and plugin first.

```sh
npm run build
node --import tsx tests/hosts/vault-visibility.ts codex "$(command -v codex)"
node --import tsx tests/hosts/vault-visibility.ts claude "$(command -v claude)"
node --import tsx tests/hosts/vault-visibility.ts antigravity "$(command -v agy)"
node --import tsx tests/hosts/opencode-on-demand.ts "$(command -v opencode)"
```

### OpenCode permission and rollback checks

**2026-12-30 · Linux · OpenCode CLI and server 2.6.7 · Node 26.15.0 ·
unreleased source based on `fc90fa8`.** The initial 2026-12-29 fixture
showed that hiding a description did not prevent a direct attachment
from delivering a denied body. The generated plugin now awaits the
session's native skill permission decision for every proposed group.
See [activation](ACTIVATION.md#opencode-skills-on-demand).

The disposable smoke above passed all eight checks. The loopback
provider received one copy of the permitted body, still one on a
same-session repeat, and zero for the denied, missing and manual-only
cases. A mixed allowed and denied request delivered neither body.
The second location retained the full catalog. Restart, disposal,
reload and synthetic vault move/restore preserved the expected visibility
and source hashes. Mock host tests separately exercised rejected approval,
missing APIs, reload failure, expired generations, stale or truncated
history, simultaneous retries and compaction. Admission never emits
`loaded_verified`.

#### Temporary Mothership Vibe pilot

With maintainer approval, the test used the real project directory and
local skill roots, a temporary XDG profile with the refreshed entry and
generated plugin, and a loopback model fixture. The original installation
stayed in place. Each comparison used Build, the same local model and
a fresh session with `hi`. Counts and lengths come from the skill XML
in the decoded provider request. Times are single end-to-end CLI runs
including client startup, rounded to milliseconds.

| State | Advertised IDs | XML characters | Elapsed |
| --- | ---: | ---: | ---: |
| Disabled baseline | 475 | 280,262 | 2,258 ms |
| Enabled | 8 | 2,484 | 1,544 ms |
| Second location, same server | 475 | 280,262 | 1,644 ms |
| Enabled after server restart | 8 | 2,484 | 2,469 ms |
| Disabled after reload | 475 | 280,262 | 1,381 ms |

All six local essentials appeared in each comparison. The editor saw
498 registrations, 476 eligible before agent filtering, and projected
nine visible entries comprising six local and three host entries.
The provider received eight. At four characters per token the XML
estimate went from about 70,066 to 621 tokens. This is separate from
the desktop Skills meter and the cost of loading instructions.

| Request | Bodies observed in context | Elapsed |
| --- | --- | ---: |
| `use ux ui pro max skill` | Exactly one `ui-ux-pro-max` | 1,516 ms |
| Same session, repeated request | Still one copy | 1,492 ms |
| Fresh session, `load all ui related skills for this project` | `better-ui`, `better-accessibility`, `web-design-guidelines` | 1,527 ms |
| Same session, `load the rest` | Previous three plus only `ui-ux-pro-max` | 1,509 ms |

The first named turn added 18,393 characters over the neutral enabled
request. The repeat added 37 characters including turn text. The UI
batch added 18,350 characters and its follow-up added 18,481 more.
These deltas include message overhead. No external model evaluated
the instructions. After disablement the private policy and observation
were gone. Hashes of the original plugin, OpenCode, Claude and shared
skill trees, and vault manifest matched their starting values.

**Open acceptance check.** OpenCode Desktop did not expose an accessible
window in the isolated Linux display. Its log reported an incompatible
browser engine. The matched desktop target of fewer than 5,000 Skills
tokens remains unverified. The temporary pilot was rolled back.

#### Regression suite

`npm run check` passed type checking, Biome, build and 570 tests across
26 files with two platform skips. The packed tarball installed offline in a
temporary profile using cached dependencies and disabled install scripts.
`init --hook opencode` generated both the entry and self-contained plugin
with the same admission protocol. Development, validation and supplemental
negatives reported zero new prohibited pairs or newly activated negative
prompts versus the earlier results below. The three existing validation
prohibited selections and 4/32 false activations per mode remain.
The blind release suite was outside this pilot.

### Earlier read-only preview and regression checks · 2026-12-29

The synthetic 456-row catalog projected 435 eligible descriptions down
to ten (six local, four host) with 425 proposed hides. The read-only
Mothership Vibe scan used a different inventory from the historical host
baseline. It found 460 local IDs, 439 eligible. Two conflicting IDs
(`hey-hi-hello` and `amazon-bedrock`) and two scan issues prevented
a hide plan. Nothing was hidden. The preview did not use host permissions
or access a vault fallback.

| Request in Mothership Vibe | Offline preview |
| --- | --- |
| Markdown router mention followed by “use ux ui pro max skill to analyse and polish ui of this app” | Only `ui-ux-pro-max` |
| “load all ui related skills / load reletade ui skill to this project” | `apps/web` with React, Vite, Tailwind and React DOM. Selected `better-ui`, `better-accessibility` and `web-design-guidelines`. Deferred the other three choices at the count limit. |

These are local candidates. They establish neither delivery nor a reduction
in desktop context. The [original meter target](#opencode-catalog-baseline)
remains open.

`npm run check` passed type checking, lint, build and 556 tests across
24 files. Two platform-specific tests were skipped. Tests covered opt-in
state, admitted hint deduplication, malformed history, protected links,
edited content, exact archive undo, ambiguous aliases, conflicting copies,
manual-only skills and workspace bounds. Regression tests also stopped
transfers after a new selection or edit during a transaction, protected
indirect link targets and excluded native roots redirected to the vault.
An inventory fixture now explicitly
marks its Git root so an enclosing checkout cannot change profile selection.

`npm run eval:development`, `npm run eval:validation` and
`npm run eval:negatives` reported zero new prohibited pairs or newly
activated negative prompts. Development Hit@3 stayed at 53/108 baseline
and 54/108 enhanced. Validation stayed at 31/80 and 33/80 with three
existing prohibited selections and 4/32 false activations per mode.
Supplemental negatives stayed at 10/80 false activations per mode.
These evaluations exercise the regular router. Separate fixtures cover
the new offline preview. The blind release set was not run.

## Post-v1.3.0 audit checks

**2026-12-26 · Linux, Node 26.15.0, source build based on `2c86e81`.**
The tests used temporary homes. The installed agents, settings and
maintainer vault were left alone. These local checks cover the changes prepared for v1.3.1.

| Findings | Reproduction and result |
| --- | --- |
| 1, 2, 7 | A zero budget, missing helper, oversized entry or count limit blocked named fallback. A complete group returned in dependency order with its root first. A named request won a 100-point tie and beat a project pin. Both lexical modes honored direct exclusions and dependency exclusions. |
| 3, 5 | An agent-only restore with a missing target kept the link vaulted. Restoring the complete chain succeeded. A pinned link protected its nested target's parent folder. |
| 4, 9 | Synthetic staging trees were absent from discovery. A permission-denied native root stopped movement and status reporting. |
| 6 | A simulated disk-full error on first install left no partial entry. A retry succeeded. |
| 8 | Codex hook fixtures suppressed redundant hints for bare and Markdown skill mentions. No live Codex session was used. |
| 10, 11 | Interrupted bulk moves and restores reconciled only the verified transfers. Changes to a remaining source stopped recovery. A v1 journal and a 445-tree round trip across five layouts passed. Nested links retained their status estimates. |
| 12–14 | The offline npm tarball initialized a temporary Codex home with local dependencies. A mock npm executable printed progress during both successful and failed updates. Each CLI response parsed as a single JSON document. CLI and package versions agreed. All 37 repository path references in the packaged README resolved against the checkout. Remote availability was not tested. |

### Commands and quality checks

`npm run check` passed type checking, lint, build and 541 tests in 23
files. Two platform-specific configuration tests were skipped on Linux.
`npm run eval:development`, `npm run eval:validation` and
`npm run eval:negatives` reported no new prohibited pairs or newly
activated negative prompts.

| Frozen evaluation | Baseline | Enhanced |
| --- | ---: | ---: |
| Development Hit@3 | 53/108 | 54/108 |
| Validation Hit@3 | 31/80 | 33/80 |
| Validation false activations | 4/32 | 4/32 |
| Validation prohibited selections | 3 | 3 |
| Supplemental false activations | 10/80 | 10/80 |

The existing false activations remain. The checks did not run the blind
release gate, download a model, change a global installation or verify
the planned OpenCode catalog reduction.

### Stable v1.3.1 release checks

The package, lockfile, CLI, entry stamp and npx pin matched 1.3.1. The
offline pack preview contained 36 files. The release candidate passed
the validation and negative-prompt regression checks.

One local run returned four hints in the concurrent hook test with a
limit of two. A separate stress check ran four distinct prompts against
each of 20 fresh homes. Every round returned two hints and persisted
two events in one session file. The unchanged full suite then passed
541 tests with two platform skips. The initial failure remains unexplained.

### Bulk vault comparison

One paired Linux run used the same synthetic home for commit `2c86e81`
and the checkpoint implementation. The fixture had one shared folder
and 900 Claude links to it. The test counted serialized manifest writes
during the move, counted rows mapped into the original-path lookup during
status, verified the vault, restored all entries and checked the bytes
through all 900 links. Both runs returned the same token estimate.

| Measurement | Before | With checkpoints |
| --- | ---: | ---: |
| Manifest publications | 901 | 30 |
| Serialized manifest bytes | 189,659,213 | 6,497,780 |
| Status lookup rows processed | 810,900 | 901 |
| Move time, one run | 891 ms | 101 ms |
| Status time, one run | 147 ms | 39 ms |

Manifest bytes exclude journals, transferred files and filesystem overhead.
Path lengths affect the byte count. Timings are single local observations.
For recovery and downgrade instructions, see the [vault guide](VAULT.md).

## OpenCode catalog baseline

**2026-12-23 · Before implementation.** The supplied Mothership Vibe
screenshots showed 64k Skills tokens at 118–119k of 200k total context.
The pasted catalog stopped inside entry 171. The project-scoped OpenCode
2.6.7 `skill.list` response included all 171 IDs and 456 registrations.
Of these, 435 had a description and allowed advertisement before
agent-specific permissions. Four used host or plugin URIs.

The installed router reported 44 native and 378 vaulted OpenCode entries.
All 378 vaulted links still had shared targets. All 378 IDs appeared in
the host catalog and 360 remained eligible for advertisement. These
figures describe one inventory. The [approved pilot](PLAN.md#opencode-skills-on-demand)
preserves registrations and changes visibility in memory.

| Comparison | Evidence |
| --- | --- |
| 64k Skills tokens | Observed in an existing desktop session. A matched fresh-session baseline is still required. |
| 66,250 → 760 tokens | Estimate for catalog entries using four characters per token on the supplied XML layout, comparing 435 eligible descriptions with six local and four host or plugin entries. Excludes the header and loaded bodies. |
| Under 5,000 Skills tokens | Desktop acceptance target. The [provider test](#opencode-permission-and-rollback-checks) measured XML separately. |

For the pilot, compare fresh sessions using the same desktop build,
workspace, agent, model and neutral first prompt. Record catalog counts,
the meter before any specialist, the cost of one named load, the repeat
request and latency. Repeat after restart and disablement. Check a second
location, permissions, original flags, file hashes and the vault manifest.
Record host request evidence separately from load confirmation.

## V2-P6 vault transactions

On 2026-12-21, Linux x64 with Node 26.15.0 ran `npm run check`. Type
checking, Biome and the CLI build passed. Vitest reported **513 passed,
2 skipped** across 22 test files. The [vault tests](../tests/vault.test.ts)
and [CLI tests](../tests/cli.test.ts) used disposable homes. No installed
skills or real agent settings were changed.

- Moved 445 trees across the five native root layouts, each with 89
  repeated names, a SKILL.md and a binary file. Native discovery fell
  from 445 to zero and returned to 445. All 445 restored tree hashes
  matched. The verified manifest returned to zero entries.
- A child process exited after rename and before the manifest update.
  Recovery reclaimed its stale lock, reconciled the destination and
  restored the skill. A separate competing process was refused while
  a live writer held the lock. Repeated recovery was safe.
- Fault injection covered ENOSPC during staging and manifest publication,
  EACCES on transfer, journal cleanup failure, changed links and redirected
  parents, recreated destinations and missing manifest history. Ambiguous
  states kept the available copies for inspection. No tested case lost a file.
- An additional real Linux transfer from `/tmp` to `/dev/shm` and back
  preserved the SHA-256 tree hash, 0750 directory and file permissions,
  a whole-second file modification time and a relative symlink.
- The v0 migration test reinstated the exact backup against its unchanged
  tree, verified both entries and restored them. Existing v1 vaults need
  no format change. Pins, groups, project filters and duplicate reporting
  passed their CLI checks.

### Local transfer timing

Three alternating in-process runs per version used fresh copies of the
445-tree fixture under `/tmp` on an Intel Core i5-1155G7. Each measured
the combined applied move and restore, excluding fixture construction
and the separate before/after root hash comparisons.

| Build | Round trips (ms) | Median (ms) |
| --- | --- | --- |
| `2f9535c` | 186, 157, 191 | 186 |
| V2-P6 source | 397, 383, 412 | 397 |

The median increased by 211 ms for 890 transfers with journaling and
additional checks. These are local filesystem timings. No routing
latency or accuracy claim follows from them.

The fixture checks directory visibility. Each live host's catalog before
move, after restart and after restore still needs verification. See the
[recovery guide](VAULT.md) for the platform limits and rollback procedure.

## V2-P5 project profiles and context budgets

On 2026-12-21, Linux x64 and Node 26.15.0 ran `npm run check` against
the development build. Type checking, Biome and the CLI build passed.
Vitest reported **495 passed, 2 skipped** in 22 files. The tests used
disposable homes. No agent settings, real profile approvals or models
were installed for this phase.

- Profile tests covered explicit approval, nested working directories,
  copied checkouts, content changes, revocation after invalid edits,
  linked state and profile paths, input size and unknown keys. Root
  manifests reported recognized technologies without copying their text.
- Selection tests covered pins, technology preferences, CLI overrides,
  disabled locations, strict trust, hybrid fallback, named vault lookup
  and excluded dependencies. Declaring a root could not add new skills.
- Budget tests checked the exact boundary and one token below it, entry
  overflow, overlapping dependencies, sibling cycles, category diversity,
  host file and hash matching, reference deferral and disabled references.
  A hook with an insufficient budget stayed silent and reported
  `token_budget` when diagnostics were enabled.

### Evaluation against `44c0039`

The development and validation harnesses produced byte-identical reports
before and after V2-P5. Each split contains 112 prompts. The following
validation results apply to the neutral configuration without a profile.

| Metric | Baseline | Enhanced |
| --- | ---: | ---: |
| Hit@3 | 31/80 | 33/80 |
| Selected precision@5 | 31/41 | 33/43 |
| Required recall@5 | 28/78 | 29/78 |
| Negative false activations | 4/32 | 4/32 |
| Prohibited selections | 3 | 3 |

The in-process benchmark on 50 prompts and 28 synthetic skills retained
100% Hit@3, 99% Recall@5 and 14 empty selections. A paired run measured
1.64 ms p95 before and 1.63 ms after. The timing difference is too small
to interpret. This benchmark exercises raw ranking. The source-only runs
skipped cold CLI timing. No blind release evaluation ran.

See [configuration, estimates and rollback](PROFILES.md). Host token usage,
billed savings and cache behavior were not measured.

## V2-P4 host verification

On 2026-12-20, Linux x64 with Node 26.15.0 tested the unreleased source
build against v1.2.0 (`552bf01`). The [activation contract](ACTIVATION.md)
defines the states. A [separate live desktop run](#grok-build-manual-entry)
on 2026-12-21 exercised the published v1.2.0 entry.

### Reproducing the host checks

Use disposable homes, including separate `XDG_CONFIG_HOME`, `CODEX_HOME`
and project directories. Install a synthetic `quasar-photometry` skill with
a unique marker in its body. Run `init --hook <agent>` from the built CLI.
Use a loopback model stub to inspect whether the outgoing request includes
the skill name, routing hint or body marker. Submit “Calibrate quasar
photometry for observatories” and repeat with the host's native mention.
The installed clients built the requests. These tests provide no evidence
of a live model choosing or following instructions. No personal agent
configuration or real provider credentials were used.

| Installed client | Observed result |
| --- | --- |
| Codex CLI 0.179.0-alpha.5.1 | Before review, `codex exec --ephemeral --sandbox read-only` saw the skill name without a hint or body. `$quasar-photometry` included the body. In `codex --no-daemon`, reviewing only the test hook changed its state from one pending to one active. After restart an ordinary prompt got a hint without the body. An explicit mention originally duplicated the hint. After the fix it included the body without the hint. |
| Claude Code 2.1.353 | `claude -p --no-session-persistence --model sonnet --max-turns 1` sent the hint without the body for the ordinary prompt. `/quasar-photometry` included the body without a duplicate hint. |
| OpenCode 2.6.4 | `opencode run --standalone -m fixture/sample --format json` sent the hint first. The stub requested the native `skill` tool with `id=quasar-photometry`. The next request contained the unique body marker. The completed tool result's `part.state.metadata.metadata.heyHiHello.activation` recorded `discovered → selected → invocation_requested → loaded_verified`. |
| Antigravity CLI 1.6.1 | A real `agy --no-server` session delivered the hint for an ordinary prompt and expanded both native slash commands against the local Gemini fixture. Desktop package 2.42.0-2 was not used for these results. |
| Grok Build desktop 3.35.11 (formerly Cursor) and Cursor CLI 2026.12.15-99da7c2 | Desktop startup read the global entry and both fixture skills. The desktop required login for AI features and the CLI required authentication to create a session. |

Codex and Claude Code exposed the body to the fixture provider. Their
routing adapters only see prompt submission and still report
`not_verifiable`. OpenCode verified the tool result independently of the
stub's request. Regression tests rejected replayed calls, mismatches,
errors, truncation, empty wrappers and a heading with only a directory footer.

### Antigravity and Grok Build follow-up

Antigravity used its [custom Gemini endpoint](https://antigravity.google/docs/install/?tab=cli)
with a dummy key and loopback responses. The [repeatable test](ACTIVATION.md#repeat-the-antigravity-smoke-test)
checked the conversation contents separately from the system skill catalog.
Each cell below passed in a fresh process.

| Prompt | Published v1.2.0 | After source `init --refresh` | After hook removal |
| --- | --- | --- | --- |
| Ordinary calibration request | Hint only | Hint only | No hint or skill body |
| `/quasar-photometry` plus task | Synthetic body | Synthetic body | Synthetic body |
| `/hey-hi-hello` plus task | Old entry body | Updated entry with `--vault-id` | Updated entry retained |

Neither slash command received a duplicate hint. The initial `--mode plan`
probe produced a `/plan` prefix, which the slash guard skipped. Use an
ordinary prompt for the hint check. The router sees only `PreInvocation`
and cannot independently verify the later request.

[Cursor became Grok Build](https://grok.com/news/cursor-is-now-grok-build?full=1)
on 2026-11-30. The desktop integration retains the agent ID `cursor`.
In a temporary home on a private virtual display, Linux inotify recorded
opens and reads of `~/.cursor/skills/hey-hi-hello/SKILL.md`, a second user
skill and a workspace `.cursor/skills/` fixture during startup. A second
launch reproduced the reads. Two control copies under `.cursor/off-path/`
saw no reads. Grok Build documents both the [skill paths and slash menu](https://docs.grok.com/build/agents-window/skills).
The [prompt hook](https://docs.grok.com/build/agents-window/hooks) cannot
append a routing hint. The CLI now stays silent for `hook --agent cursor`.

Refreshing the v1.2.0 Grok Build entry and running its generated command
separately selected `quasar-photometry` and ended in `not_verifiable`.
The signed-out desktop showed a login screen. Cursor CLI's ACP
`session/new` returned “Authentication required”. These isolated checks
established file discovery and command behavior separately.

### Grok Build manual entry

**Passed on 2026-12-21.** The maintainer supplied a desktop screenshot
(`Screenshot_20261221_115828.png`) and the completed response. The message
shows **Hey Hi Hello** attached to “explain this skill”. The activity log
shows the ranking step followed by “Explored 4 files”. The response
identifies the v1.2.0 entry at `~/.cursor/skills/hey-hi-hello/SKILL.md`
and reports running `rank --stdin --json --top 3`. The screenshot shows
Grok 4.7 as the model. It does not identify the desktop build.

| Reported result | Value |
| --- | --- |
| Scan | 6 roots, 466 skills, 465 eligible, about 238 ms |
| Diagnostics | 75 scan issues attributed to broken vault links, 112 duplicate skill IDs |
| Selected in order | `scheduling-and-queue` (81), `explain-interface` (76), `create-skill` (68) |

The entry ran and returned results. Ranking quality was mixed. The response
identified `create-skill` as relevant and explained why the two higher
scores were poor matches. These figures describe one local inventory.

The screenshot shows the attached skill after selection. The [slash-menu
check](ACTIVATION.md#check-the-grok-build-entry) still needs a view of the
open picker. The file count alone cannot identify individual reads. The
adapter continues to report `not_verifiable` for loads and `file_discovery`
for the earlier controlled check. This run covers manual desktop use only.

### Installation, upgrades and regression checks

- Installed the local npm tarball into a clean prefix. For Claude Code,
  Codex, OpenCode and Antigravity, `agents --json` showed
  `not_configured → configured → configured → not_configured` across
  install, `init --refresh` and `init --hook <agent> --remove`. Grok Build
  stayed unsupported for automatic routing.
- Installed published v1.2.0 in a separate prefix. Refreshing its four
  registrations with the development package updated entry files and hook
  commands or plugins with backups. All four still reported configured.
- Restarted Codex, Claude Code and OpenCode with the refreshed source
  build. Ordinary prompts received hints again. Codex reused the previously
  reviewed command path. After removal and another restart all three lost
  the hints. Native mentions in Codex and Claude Code still included the
  body. OpenCode's native tool still returned content, without router
  verification metadata.
- `npm run check` passed type checking, lint, build and 475 tests in 22
  files with two skips. `npm run eval:development` output was identical
  to commit `4c52ece` for both lexical modes. Baseline Hit@3 stayed at 49.1%
  and enhanced at 50.0% on the 112-prompt set. Each retained one
  prohibited selection. The blind release set was left untouched.

Real Windows and macOS installations remain deferred.
See [upgrade and rollback](ACTIVATION.md#vault-fallback-and-upgrade).

## V2-P3 writing and technical requests

On 2026-12-15, Linux x64 with Node 26.15.0 ran the [pinned MiniLM
provider](MODEL.md) in a temporary home against the same 28 synthetic skills.
Before changing the ranker at `2fa7c0f`, we paired ten existing writing
prompts with [technical requests](../tests/eval/technical-counterparts.json)
and recorded their SHA-256. The pairs share topics. For example, one
request asks for a toast celebrating a database migration and its partner
asks for a reversible migration. We used these pairs for development.

| Mode | Writing empty | Technical target in top 3 | Both correct | All supplemental negatives empty |
| --- | ---: | ---: | ---: | ---: |
| Baseline lexical | 4/10 | 10/10 | 4/10 | 70/80 |
| Enhanced lexical | 4/10 | 10/10 | 4/10 | 70/80 |
| Hybrid before | 3/10 | 10/10 | 3/10 | 73/80 |
| Hybrid after | 10/10 | 10/10 | 10/10 | 80/80 |

All technical prompts returned selections. The writing prompts are a
subset of the 80 negatives. No extra cases enter the fixed splits.
The [evaluation](../tests/benchmarks/README.md#negative-development-controls)
now fails for any hybrid selection on the supplement or a missed technical
target in the top three. This inventory has no creative writing specialist.
A matching writing skill can still be selected when installed.

### Frozen results and verification

| Hybrid metric | Development | Validation |
| --- | ---: | ---: |
| Candidate required Recall@5 | 103/107 | 73/78 |
| Selected required Recall@5 | 58/107 | 34/78 |
| Selected precision@5 | 59/63 | 38/47 |
| Hit@3 | 59/108 | 38/80 |
| Negative false activation | 0/4 | 3/32 |
| Prohibited selections | 1 | 2 |
| Empty | 49/112 | 65/112 |

These results match the previous measurements. Neither split added
prohibited pairs or newly activated negatives relative to baseline.
Validation false activation is still 9.4% against a 5% target. The blind
release set was left for the release gate.

- `npm run check` passed in the checkout with 448 tests passing and two
  platform skips. Type checking, lint and build passed.
- `eval:development`, `eval:negatives` and `eval:validation` ran with
  `-- --model-home "$MODEL_HOME"`. The built CLI selected nothing for the
  toast, reported `writingContextMasked`, then reused 28 vectors and
  selected `database-migrations` for the technical request.
- `eval:ablation`, historical `eval` and `benchmark` completed separately.
  The curated lexical benchmark retained 99% Recall@5 and 50/50 Hit@3
  with 14/50 empty at the selection floor.

The [English patterns](../src/task-envelope.ts) can miss paraphrases or
hide useful information when instructions share a sentence. Use separate
clauses for distinct requests. Choose `--strategy lexical` to bypass the
hybrid rules or build `2fa7c0f` for the earlier hybrid behavior.
No migration is needed.

### Development selection misses

Each row accounts for 107 required prompt/skill pairs from the fixed
development split. For every missing selection, `eval:development` first
checks the top five candidates, then the score floor and the recorded
selection decision. A skill outside the first five candidates can still be
selected. This run had zero such recoveries.

| Mode | Selected in top 5 | Outside candidate top 5 | In top 5 below 55 | Deferred |
| --- | ---: | ---: | ---: | ---: |
| Baseline lexical | 51 | 11 | 45 | 0 |
| Enhanced lexical | 53 | 11 | 43 | 0 |
| Hybrid | 58 | 4 | 44 | 1 |

The hybrid deferral came from a task facet already covered by another
skill. The largest group of misses was below the score floor. Lowering
that floor would also admit unrelated candidates. The [previous margin
experiment](adr/0006-calibrated-abstention.md#rejected-semantic-margin-experiment-on-2026-12-12)
introduced safety regressions, so this change keeps the existing threshold.

## V2-P3 negative controls and quoted text

On 2026-12-14, Linux x64 with Node 26.15.0 ran the [pinned MiniLM
provider](MODEL.md) against the 28 synthetic skills in temporary homes.
The original development split has only four negative prompts. The new
[supplement](../tests/eval/negative-controls.json) adds 80 separately written
requests across eight groups, each with its own intent ID. The author
had access to the ranker. The supplement was hashed before scoring and
then used for development. It supplies no blind or independent release
evidence. Existing fixtures and manifests are unchanged.

### Supplemental development results

| Mode | False activations | Wrong skills selected | Empty |
| --- | ---: | ---: | ---: |
| Baseline lexical | 10/80 (12.5%) | 11 | 70/80 |
| Enhanced lexical | 10/80 (12.5%) | 11 | 70/80 |
| Hybrid before the fix | 12/80 (15.0%) | 12 | 68/80 |
| Hybrid after the fix | 7/80 (8.8%) | 7 | 73/80 |

The five corrected requests asked for text operations on quoted input.
All seven remaining hybrid errors involve writing requests that mention a
technical topic. Six also occur in lexical mode. The additional hybrid error
selects a Kubernetes skill for a podcast interview about work-life balance.
The 5% false activation target remains unmet. The [regression check](../tests/eval/negative-controls.ts)
compares all selected prompt/skill pairs to recorded errors per mode.
It allows improvements and fails on a new pair even if totals are unchanged.

### Frozen split comparison

| Hybrid validation metric | Previous | After quoted text handling |
| --- | ---: | ---: |
| Candidate required Recall@5 | 73/78 | 73/78 |
| Selected precision@5 | 38/48 (79.2%) | 38/47 (80.9%) |
| Selected required Recall@5 | 34/78 (43.6%) | 34/78 (43.6%) |
| Hit@3 | 38/80 (47.5%) | 38/80 (47.5%) |
| Negative false activation | 4/32 (12.5%) | 3/32 (9.4%) |
| Prohibited selections | 3 | 2 |
| Empty | 64/112 | 65/112 |

The original development split retained 59/108 Hit@3, 58/107 selected
required Recall@5, 59/63 precision and 49/112 empty. Neither original split
added prohibited pairs or newly activated negatives relative to baseline.
No score or agreement threshold changed. The release-only blind run was skipped.

### Verification and rollback

- `npm run check` passed type checking, lint, build and all 22 suites with
  436 passing tests and 2 platform skips in an isolated project copy.
  Whole-directory lint still flags the unrelated untracked launch GIF
  `posts.json`, excluded from that copy.
- `eval:development`, `eval:negatives` and `eval:validation` ran with
  `--model-home` pointing at the temporary installation. `eval:ablation`
  and the historical `eval` ran separately. Historical Hit@3 remained
  48/50 on tuning and 15/30 on validation. The curated benchmark retained
  99% Recall@5 and 50/50 Hit@3, with 14/50 empty at the selection floor.
  Lexical in-process p95 was 1.39 ms and median cold CLI startup was 83.3 ms
  over three runs. These timings do not measure hybrid startup.
- The built CLI selected nothing for “Count the words in ‘machine learning’”.
  A separate CPU profiling request with a quoted symptom selected
  `performance-profiling` and reused all 28 vectors.

The edit detector recognizes a limited set of direct English operations
with paired quotes on one line. It can miss other wording or hide useful
context in a mixed request. Separate distinct tasks with a semicolon.
No migration is needed. Use `--strategy lexical` to bypass hybrid behavior
or build `d64f865` for the previous hybrid behavior with the supplement.
Automatic hooks remain lexical.

## V2-P3 calibration and CLI latency

On 2026-12-12, the follow-up used Linux x64, Node 26.15.0, Intel Core
i5-1155G7, 11,702 MiB RAM and the [same pinned MiniLM revision](MODEL.md).
Temporary homes isolated the model, synthetic inventories and vector caches.

### Selection quality

The [semantic margin experiment](adr/0006-calibrated-abstention.md) was
chosen on development data. Validation disqualified it. The final rerun
of `eval:development` and `eval:validation` with `--model-home` matched
the original hybrid results. Neither split added a prohibited pair or a
newly activated negative prompt compared with the lexical baseline.

| Split and rule | Selected precision@5 | Selected required Recall@5 | Hit@3 | False activations | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, retained | 59/63 | 58/107 | 59/108 | 0/4 | 1 | 49/112 |
| Development, rejected | 67/71 | 66/107 | 67/108 | 0/4 | 1 | 41/112 |
| Validation, retained | 38/48 | 34/78 | 38/80 | 4/32 | 3 | 64/112 |
| Validation, rejected | 39/51 | 35/78 | 39/80 | 5/32 | 5 | 61/112 |

Candidate required Recall@5 stayed at 103/107 on development and 73/78
on validation. The retained rule still misses the selection and negative
activation targets. Hybrid stays opt-in. The blind release set was untouched.

### Fresh CLI measurements

We alternated the previous build (`a0f7d02`) and the updated build, reversing
the order on each of the first 20 curated prompts. Each call spawned a new
CLI with 1,000 cached synthetic skills. Each build verified the model, used
hybrid retrieval and reused all 1,000 vectors on every prompt. JSON was
identical after removing the timing object. Times include startup and exit.

| Cached CLI, milliseconds | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Before, first comparison | 748 | 784 | 868 |
| Updated, first comparison | 652 | 690 | 733 |
| Before, final comparison | 744 | 760 | 776 |
| Updated, final comparison | 634 | 658 | 674 |
| Standalone updated benchmark | 659 | 695 | 707 |

The [standalone benchmark](../tests/benchmarks/README.md#v2-p3-scale-benchmark)
took 40.96 seconds to build the index and returned 8 empty results in 20
queries. These repeated synthetic descriptions test performance. Use the
labeled sets above for quality. At 20 samples p99 is the maximum, and
machine load can materially affect individual runs.

### Checks and rollback

`npm run check` passed type checking, lint, build and all 21 suites in an
isolated copy with 428 tests passed and 2 skipped. The working directory's
untracked launch GIF folder was excluded because its unrelated `posts.json`
still fails formatting. A cold CLI call embedded 40 skills across two worker
batches and `explain` reused all 40. At 1,000 skills a forced rebuild hit the
10-second worker deadline and returned three lexical matches in 10.21 seconds
including scanning. The previous vector cache retained its SHA-256 digest.

Model pins, score thresholds and cache format are unchanged. No migration
is required. To bypass the worker, select `--strategy lexical`. To restore
the prior worker implementation, rebuild from `a0f7d02`. Native Windows and
macOS checks remain deferred.

## V2-P3 hybrid evaluation on Linux

On 2026-12-12, the maintainer approved an explicit installer, the CI guard
exception and testing in temporary homes. Node 26.15.0 on Linux x64 installed
the [pinned model and runtime](MODEL.md) with `model install --yes`.
`model status` verified all seven files. With 28 synthetic skills,
`index rebuild` embedded 28. A fresh `rank --strategy hybrid` reused 28,
embedded zero skills and selected `accessibility-audit` for “audit WCAG
accessibility keyboard focus”. `explain` reported rank 1 in both channels
and cosine 0.794. One CLI call took 2,133 ms including worker startup while
other tests ran. This is a single observation, separate from the resident
provider timings in the [scale benchmark](../tests/benchmarks/README.md#v2-p3-scale-benchmark).

In a second temporary installation, truncating `vectors.json` caused the next
query to recompute all 28 vectors. A removal preview kept the files. Applying
`model remove --yes` deleted the model and vectors, and the next query
reported `model_unavailable` with lexical results. A separate inference probe
with `fetch` disabled made zero fetch calls and verified normalized vectors,
batch consistency and input truncation.

With 1,000 synthetic skills and no vector cache, the manual worker reached its
10-second deadline. The CLI reported `timeout`, returned three lexical matches
in 10,598 ms including scanning and left no partial vector index. For large
inventories, run `index rebuild` before manual hybrid ranking. Automatic hooks
do not start the worker.

Three fresh CLI processes with a copied snapshot of those same 1,000 synthetic
skills each reused all 1,000 vectors. CLI wall times were 1,641, 1,717 and
1,585 ms. Even the fastest exceeded one second. These three observations do
not establish a CLI p95.

### Checks and packaging

`npm run check` passed type checking, Biome, build and 21 suites with **425
tests passed and 2 platform skips** in an isolated copy after an offline
`npm ci`. The copy excluded the unrelated untracked launch GIF directory.
Linting the entire working directory separately flags a missing final newline
in its `posts.json`. The CI package check passed locally. An unpacked tarball
ran the hybrid worker against the 28 cached fixtures. The package contains
neither ONNX weights nor WebAssembly binaries.

`npm run eval` kept lexical Hit@3 at 48/50 on tuning and 15/30 on historical
validation, with 1 and 15 empty results respectively. `npm run eval:ablation`
found no new prohibited pairs or negative activations for enhanced ranking.
`npm run benchmark` retained 99% Recall@5 and 50/50 Hit@3 on the curated
raw ranking, with 14/50 empty and zero false activations at the production
floor. Rank p95 was 11.98 ms. Median cold startup was 319.1 ms during the
scale run, above the 150 ms target.

### Development and validation

Both runs used the real MiniLM provider, the same frozen fixtures and the
same denominators as [V2-P2](#v2-p2-lexical-evaluation-on-linux). Run with
`MODEL_HOME` pointing to a temporary home containing the verified installation.

```sh
npm run eval:development -- --model-home "$MODEL_HOME"
npm run eval:validation -- --model-home "$MODEL_HOME"
```

| Split and scorer | Candidate required Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative false activation | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, enhanced | 89.7% (96/107) | 93.1% (54/58) | 49.5% (53/107) | 50.0% (54/108) | 0/4 | 1 | 54/112 |
| Development, hybrid | 96.3% (103/107) | 93.7% (59/63) | 54.2% (58/107) | 54.6% (59/108) | 0/4 | 1 | 49/112 |
| Validation, enhanced | 85.9% (67/78) | 76.7% (33/43) | 37.2% (29/78) | 41.3% (33/80) | 4/32 | 3 | 69/112 |
| Validation, hybrid | 93.6% (73/78) | 79.2% (38/48) | 43.6% (34/78) | 47.5% (38/80) | 4/32 | 3 | 64/112 |

The development comparison in a temporary copy tried agreement bonuses of
0, 5, 10, 15 and 20 points. Selected precision was 93.3%, 93.4%, 93.7%,
91.2% and 92.0% respectively. The implementation uses 10 for the highest
observed precision. See [ADR 0006](adr/0006-calibrated-abstention.md)
for the mapping. Scores are uncalibrated. No validation cases were used to
choose the bonus.

Compared with baseline, neither split added a prohibited prompt/skill pair
or a newly activated negative prompt. Existing failures remain. Candidate
retrieval found 73 of 78 required skills on validation, but only 34 reached
the selected top five. The 85% selection objectives and 5% false activation
ceiling were missed. **Hybrid remains experimental.** The blind set was
reserved for a release gate. No package version or release channel changed.

### Migration and rollback

No migration is needed for default or legacy `bm25` configs. The previously
reserved `ranking.strategy: hybrid` now opts manual calls into hybrid,
including enhanced lexical fallback. Set the strategy to `lexical` and use
`model remove --yes` to delete the optional installation and vector cache.
No hook reinstall is required. The model and vector files were removed from all three temporary homes after testing. Native macOS and Windows testing remains deferred.

## V2-P2 lexical evaluation on Linux

On 2026-12-12, `npm run check` completed type checking, lint, build, and all
18 suites on Linux with Node 26.15.0 in a temporary checkout. **384 tests
passed and 2 platform-specific tests were skipped.** The CLI tests verified
that `rank` and `explain` honor enhanced mode and that old `bm25` config still
loads. Ranking tests covered facet scoring, typo corroboration, explicit
requests and exclusions, trust, follow-up abstention, negative triggers,
and bounded manifest hints.

The labeled corpus contains 224 written prompts across 14 domains. Its 56
intent families are exclusive to either development or validation, with
112 prompts in each split. Both use the 28 frozen synthetic skills. The
separate release-gate inventory contains 27 real public skill descriptions
with pinned upstream commits and license files. A separate author wrote 32
blind prompts without viewing the ranker, tuning prompts, or results.
The [fixture hashes](../tests/eval/V2-FIXTURES.sha256) are verified in CI.
The first blind evaluation ran at the v1.1.0 prerelease gate on 2026-12-12.

| Split and scorer | Candidate required Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative false activation | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, baseline | 89.7% (96/107) | 93.0% (53/57) | 47.7% (51/107) | 49.1% (53/108) | 0/4 | 1 | 55/112 |
| Development, enhanced | 89.7% (96/107) | 93.1% (54/58) | 49.5% (53/107) | 50.0% (54/108) | 0/4 | 1 | 54/112 |
| Validation, baseline | 84.6% (66/78) | 75.6% (31/41) | 35.9% (28/78) | 38.8% (31/80) | 4/32 | 3 | 71/112 |
| Validation, enhanced | 85.9% (67/78) | 76.7% (33/43) | 37.2% (29/78) | 41.3% (33/80) | 4/32 | 3 | 69/112 |
| Blind, baseline | 88.9% (24/27) | 81.3% (13/16) | 48.1% (13/27) | 48.1% (13/27) | 0/5 | 2 | 16/32 |
| Blind, enhanced | 88.9% (24/27) | 82.4% (14/17) | 51.9% (14/27) | 51.9% (14/27) | 0/5 | 2 | 16/32 |

Candidate recall measures retrieval before the configured floor and budgets.
Selected precision treats required and useful skills as relevant. Hit@3
counts positive prompts with at least one relevant selection in the first
three. Negative false activation counts prompts with no relevant skills
where a selection was made. Empty counts include both positive and negative
prompts. A prohibited label is explicit, and prohibited selections are
counted individually in the first five selections.

The first enhanced run split `OAuth` into two terms and counted them as
independent evidence for an authentication skill in a writing task.
Keeping the identifier intact reduced validation prohibited selections
from four to three. Regression tests also cover genuine OAuth requests
and acronym boundaries such as `HTTPRequest`.

The evaluation command now exits with an error if enhanced mode introduces
a prohibited prompt/skill pair or activates a previously empty negative
prompt. This comparison checks every selected skill. All three splits passed
that check. The V2-P2 gate requires a development recall gain without a
safety regression. The blind results fall short of the later V2-P3 hybrid
targets, so the enhanced scorer remains experimental.

Removing identifier handling reduced enhanced development Recall@5 from
53/107 to 51/107. Removing facet splitting, typo recovery, or manifest hints
gave the same aggregate results as enhanced mode on this split. The harness
uses an empty project, so its project ablation cannot estimate manifest
utility. The ranking tests exercise these signals directly.

In the older 30-prompt validation set, both modes returned 15 empty results.
In 13 empties, an expected skill had lexical evidence below 55. In the other
two, the expected skill had no lexical evidence, with target descriptions
12–17 words long. The short descriptions give those two cases limited vocabulary coverage.

The historical tuning set retained 48/50 Hit@3 with 1 empty result, and
the historical validation set retained 15/30 with 15 empties. The curated
in-sample benchmark retained 50/50 Hit@3 and 99% Recall@5, with 14/50 empty
results at the production floor. The v1.1.0 benchmark measured
1.08 ms mean and 1.94 ms p95 in-process rank time. Median cold start across
three cache-miss CLI spawns was 91.3 ms for the 28-skill inventory.
The runtime dependency audit reported zero vulnerabilities.

Reproduce the comparisons and per-domain tables from the repository root.

```sh
npm run eval:development
npm run eval:validation
npm run eval:ablation
npm run eval
npm run benchmark
```

Run `npm run eval:blind` only at the release gate. It verifies the frozen
inputs and prints aggregate and per-domain metrics for both scorers. Public
fixture provenance and licenses are indexed in
[provenance.json](../tests/eval/public-skills/provenance.json).

## V2-P1 hardening checks on Linux

On 2026-12-10, `npm run check` passed type checking, lint, the build, and
372 tests, with 2 platform skips, on Linux with Node 26.14.0.

The executable tests cover absolute installed launch paths, rejection of
relative or project-local `PATH` targets, literal argument passing, and the
standard Windows npm shim layout in a fixture. The automatic hook installers
still preserve unrelated settings. `doctor` uses a synthetic prompt for its
probe and excludes it from the latest diagnostic record.

Scanner tests cover configured roots, external project links, final duplicate
winners, YAML and file limits, trust rules for directories whose names begin
with two dots, and cache invalidation. The linked-cache fixture's target stays
unchanged. The existing tuning and validation evaluations still report 48/50
and 15/30 top-3 hits respectively.

Hook tests launch parallel CLI processes against temporary profiles. They
check that a duplicate admission produces one hint, that a limit of two
admits two distinct hints, and that an explicit retry still counts toward the
cap. Diagnostics are absent by default. When enabled, the latest result has
`0600` permissions on Linux and contains no prompt or session text.
The same tests exercise inactive session expiry, preservation of locked state,
and empty responses when session state is unsafe or unavailable. Prompt
fingerprints use a private key kept separately from the session records.

Measured numbers quoted in the README/PLAN/PRD (latency, token estimates,
eval hit rates) follow the rule in `CONTRIBUTING.md`: no number enters a doc
without naming how and where it was measured.

## Clean Linux installs from GitHub and npm

On 2026-12-08, a fresh Linux home isolated with Bubblewrap ran
`npx --yes hey-hi-hello --version` and reported the npm release `0.3.0`.
`npx --yes skills@1.10.1 add zvirox/hey-hi-hello --global --yes --agent codex --skill hey-hi-hello`
cloned the public repository and installed its entry skill at
`~/.agents/skills/hey-hi-hello/SKILL.md`. The entry used the expected
`npx -y hey-hi-hello rank` command. Running it against the fresh inventory
returned valid JSON, discovered the entry skill, and excluded it from
selection as intended. Temporary profile changes were removed with the
isolated home.

A separate clean Linux profile installed the tarball built from the checkout
into an empty npm prefix. The installed binary reported the expected version,
installed the Codex entry skill with `init --agents codex`, and completed `rank`
and `status` with valid JSON. The final CI smoke script was also run locally
and asserted that the packaged CLI selects the seeded `frontend-ui` fixture.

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

## Codex hook in a live CLI session

- **When and where:** 2026-12-08, Linux, Codex CLI `0.174.0-alpha.17`
  bundled with ChatGPT Desktop, using `hey-hi-hello` v0.3.0.
- **Setup:** The maintainer reviewed and trusted the installed
  `UserPromptSubmit` hook via `/hooks`. The bundled CLI was launched with
  `--no-daemon` because its background server package was unavailable.
- **Observed:** The Codex session transcript recorded the hook's hint block
  as developer context, with `systematic-debugging` as the selected skill.
  The prompt hash matched the entry in the session's hook-state file, and
  Codex completed the turn with `OK`. This verifies delivery of the skill
  hint. The probe only requested a reply, so it did not check skill loading.

To repeat after trusting the hook, submit the probe from the repository root:

```sh
codex --no-daemon -a never exec --json -s read-only \
  'Systematic debugging for a reproducible test failure. Hook verification only. Reply OK. Do not use tools or change files.' </dev/null
```

Use the thread ID from `thread.started` to find the session transcript under
`~/.codex/sessions/`. Look for `Relevant skills for this task` in a developer
message. The `OK` reply alone does not confirm hook execution.

On the same day a separate Codex CLI run with `--disable hooks` received a
manual `/hey-hi-hello` request. The transcript shows Codex reading the installed
entry skill, running `hey-hi-hello rank`, and reporting `systematic-debugging`
as the first selected skill.

## OpenCode hooks and manual skill attachment

On 2026-12-08, the installed OpenCode v2.4.5 ran in a temporary profile with
`opencode serve --hostname 127.0.0.1 --port 0` and a loopback model stub. The
plugin was installed with `hey-hi-hello init --hook opencode`. A test session
used a different workspace from the server's launch directory.

- The admitted prompt, active session, and outgoing model request all
  contained the workspace `quasar-photometry` skill hint. The adapter uses
  the session workspace and session ID supplied by OpenCode.
- Repeating the prompt in the same session produced no second hint. A new
  session received the hint again, and a forced hook failure left the
  incoming prompt intact.
- With the plugin disabled, the server did not register a `/hey-hi-hello`
  command. Attaching `@hey-hi-hello` through the native skill picker added
  the installed entry instructions to context. Running those instructions
  separately selected `quasar-photometry`.

The stub recorded what OpenCode would send to a model. The probe covered
hint delivery, deduplication, and manual skill attachment.

### Other manual agent checks

On 2026-12-08 the headless Claude Code v2.1.337 manual probe received an
authentication error. The prior automatic hook check is recorded above.
The Cursor executable was unavailable in the test environment. Antigravity's
desktop launcher exited before opening a testable window, so its manual
probe was inconclusive. See the [later CLI and Grok Build checks](#antigravity-and-grok-build-follow-up).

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
- **Earlier figures:** ~245–265 ms first (uncached) run, ~116–159 ms warm
  runs (median ~129 ms) with the `index.json` cache; in-process ranking
  ~13 ms; `--version` alone ~44 ms. The `< 150 ms` cold-start (cache-miss)
  target is **not met** — see `docs/PLAN.md`. The remaining cold cost is
  first-parse work (lazy zod/yaml load plus YAML parsing of every skill),
  which lazy loading moved but cannot remove.

### Cache and scanner follow-up

On 2026-12-08, a Linux comparison on Node 26.14.0 alternated the baseline
bundle (`0609f3f`) and the scanner candidate for 21 runs per command and
inventory. It cleared the CLI index before each cold run and left the OS
file cache warm. The measurements include startup and index creation.

| Inventory | Command | Baseline median | Updated median |
| :--- | :--- | ---: | ---: |
| 275 skills copied from the installed inventory | Cold `rank` | 224.57 ms | 174.31 ms |
| 275 skills copied from the installed inventory | Warm `rank` | 124.38 ms | 108.39 ms |
| 437 installed skills | Cold `rank` | 339.62 ms | 251.29 ms |
| 437 installed skills | Cold `scan` | 295.65 ms | 200.29 ms |
| 437 installed skills | Warm `rank` | 158.49 ms | 140.23 ms |

The **<150 ms cold-start target remains open**. Median in-process ranking
was 33.70 ms on the 275-skill sample and 53.62 ms on the larger inventory.
The comparison preserved all 437 discovered records, 37 collisions, and
991 issue paths in the installed inventory. A separate scanner fixture
found all 16 expected paths with the index disabled, empty, and populated.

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
  Codex-shaped event execution, `doctor` check) and [live-verified in the
  Codex CLI on 2026-12-08](#codex-hook-in-a-live-cli-session).
- **OpenCode** (`opencode.ai/docs/plugins` and the server-plugin docs):
  local plugins load from `~/.config/opencode/plugins/`, and server
  plugins can register `ctx.session.hook("prompt", …)` to mutate the
  prompt draft (`text`, `files`, `skills`) at admission. Our adapter
  generates a small plugin package that runs the same fail-silent `hook`
  command and appends its hint block to `prompt.text`. The generated
  TypeScript was exercised in an installed OpenCode server. See the
  [live check](#opencode-hooks-and-manual-skill-attachment) for delivery and
  session deduplication results.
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

## V2 baseline freeze (v1.0.0) — 2026-12-09

Frozen reference point for all V2 work (PLAN §7). The v1.0.0 state was
first reproduced by external review on 2026-12-08, then re-run here on
2026-12-09 after the V2-P0 hotfix slices; deltas are explained, none
material.

- **Commit:** `628995b` (v1.0.0 tag). **Environment:** Linux
  7.3.8-1-cachyos x86_64, Node v26.14.0, npm 12.2.3. (This machine's
  system Node currently needs an `LD_LIBRARY_PATH` symlink workaround
  for a missing `libsimdjson.so.37`; all commands below ran with it.
  Environment caveat, not a repo property.)
- **Tests at freeze:** 317 passed / 3 skipped at `628995b` (reviewer);
  324 passed / 2 skipped on the working tree after the V2-P0 hotfix
  slices and this freeze test (326 total).
- **Eval (28 synthetic fixtures):** tuning set 96% top-1/top-3 (48/50);
  validation set — formerly "held-out", renamed in V2-P0 because
  aggregate checks during tuning mean it is no longer blind — 50%
  top-3 (15/30), all 15 misses empty results.
- **Benchmark (50 curated prompts, in-sample):** Precision@5 20.0%
  (single-label ceiling), Recall@5 99%, Hit@1 92%, Hit@3 100%,
  false-activation 0%, empty 28% (14/50), in-process mean 1.58 ms /
  p95 2.22 ms, cold-start CLI on the 28-fixture inventory 85.2 ms
  (median of 3; run-to-run variance on this machine is wide).
- **Package contents (`npm pack --dry-run`):** 12 files — `LICENSE`,
  `README.md`, `SKILL.md`, `package.json`, and `dist/` (cli.js +
  chunk/wizard/update chunks with sourcemaps). No `docs/` or `tests/`.
- **Fixture freeze:** `tests/eval/skills` hashes to
  `0953e07d…fa768` (28 files), recorded in `tests/eval/FIXTURES.sha256`
  and enforced by `tests/fixture-freeze.test.ts`. The corpus's
  vocabulary was edited after prompts were seen during earlier tuning;
  from this freeze, changes require updating the hash with a recorded
  decision.
- **Maintainer-reported, not reproduced in this freeze:** ~174 ms
  median cold routing on a 275-skill sample (see PLAN Phase 0 exit
  criterion), lossless vault restoration on a 442-skill inventory,
  and the 10-task field test above.

## Automated coverage behind these claims

- `tests/cli.test.ts` — CLI output contracts, including real-output checks
  for `explain` (matched terms, decision line) and `inventory` (scope, trust,
  location, vault marking), hook wiring, and fail-closed `init`.
- `npm run eval` / `npm run eval:heldout` — ranking hit rates on synthetic
  fixtures (tuning set and validation set — formerly "held-out", since
  relabelled because aggregate checks during tuning mean it is no longer
  blind — reported separately).
- `npm run benchmark` — 50-prompt curated benchmark across 11 domains.
  The follow-up calibration retained Recall@5 99%, Hit@3 100%, and zero
  false activations. Validation top-3 selection reached 50%. See
  `tests/benchmarks/README.md` for the metric definitions and the
  conditional-upgrade decisions (embeddings deferred, sqlite not triggered).
- GitHub Actions CI — the full suite on Ubuntu, Windows, and macOS.
