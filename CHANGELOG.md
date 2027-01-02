# Changelog

All notable changes to this project are documented here, newest first. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.5.0] — 2027-01-02

### Added

- Approved C0–C6 project intelligence plan, grouped development controls and
  a test-only Blood scoring benchmark with a matched TypeScript reference.
  Production ranking and host permissions remain unchanged.

- 76 development prompts testing requested work, declined alternatives,
  competing skills and language exercises. Validation and repeated release
  runs report absolute quality gates separately from baseline regressions.
- 186 development prompts covering engineering, untagged workflows and
  incidental technical language. The scale benchmark accepts `--full-warm`,
  `--full-cold` and `--distinct` for longer runs and varied skill headers.
- Aggregate selection diagnostics on all labeled evaluations and 12
  paired development controls for requested actions and incidental topics.

- Opt-in local selection counters and an explicit idle archive command
  with dry-run preview and undo by batch UUID.
- OpenCode skills on demand for the Mothership Vibe pilot, off by default.
  Preview the catalog, request a skill by name or load a bounded UI batch.
  The generated plugin asks OpenCode for permission before adding native
  IDs. Denied requests stop there. A temporary pilot passed rollback.
  The desktop Skills meter remains unverified.
- Repeatable discovery probes for five Linux clients, including a
  Grok Build startup check across a vault cycle.
- Reproducible package checks, a runtime dependency and license inventory,
  and installed CLI tests for upgrade, offline routing, rollback and removal.
  See the [release guide](docs/RELEASE.md).
- Versioned host events and benchmark results with README drift checks.
- Installed CLI checks for interrupted vault moves, recovery, byte-identical
  restore and host registration. See the [V2-P8 review](docs/VERIFICATION.md#v2-p8-release-review).

### Changed

- Enhanced and hybrid ranking can combine evidence from related technical
  terms in sparse descriptions and identify a named deployment destination.
  They distinguish related workflows on a shared product, recognize more
  engineering requests and filter some declined or completed steps.
  The [release targets](docs/VERIFICATION.md#workflow-selection-and-json-startup)
  remain open.
- Common `rank <prompt> --json` and `rank --stdin --json` calls defer
  Commander startup. The same rank action handles both CLI paths.
- Baseline ranking skips unpacking cached metadata when no query stem
  occurs. Simple ASCII inventories avoid locale initialization. Compound
  product names use tokenizer revision 2 in enhanced mode.
- The local index can reuse lexical stems. Simple headers skip full YAML
  parsing. Other headers retain strict YAML validation. Cold CLI p95 fell
  from 169 to 112 ms at 442 synthetic skills. The index uses more disk
  space than a metadata-only cache. No configuration change is required.

- Enhanced lexical and experimental hybrid ranking can use untagged
  descriptions and named tools to resolve otherwise empty requests.
  Both modes filter incidental writing and event context. Baseline stays
  the default. [Hybrid precision recovered to 87.0%](docs/VERIFICATION.md#v2-p8-broader-inventories)
  on the repeated release set. Hit@3 and required recall remain below 85%.
- `npm run check` now covers separate development catalogs with 28, 32
  and 60 skills. The release prompts remain outside routine testing.
- CI validates the same archive across Linux, Windows and macOS before the
  release workflow verifies its digest and publishes it with provenance.

### Fixed

- A host that keeps stdin open can no longer stall hook input indefinitely.
  The hook discards incomplete events after three seconds.

## [1.3.1] — 2026-12-26

### Fixed

- Honor exact skill requests and explicit exclusions in both lexical modes.
  Named vault fallback returns only complete groups that fit the budget.
- Avoid duplicate Codex hints for Markdown mentions. Publish a complete
  entry on first install and keep npm progress out of JSON update output.
- Protect nested targets of pinned shortcuts, refuse broken partial restores,
  ignore staging copies and report unreadable native directories.
- Use a single version reader and portable links in the packaged README.

### Changed

- Checkpoint bulk transfers with a v2 journal, retain v1 manifest and journal
  compatibility for recovery, and reuse the status lookup table.
  [Finish pending recovery before downgrading](docs/VAULT.md).
- After upgrading, run `init --refresh` so installed entries understand
  grouped fallback results and skip deferred requests.

## [1.3.0] — 2026-12-25

Ships V2-P4 (native activation reporting and OpenCode tool-result verification),
V2-P5 (local project profiles and group context budgeting), V2-P6 (journaled
vault transfers, writer lock, pins, groups, and recovery), and bug/hardening
fixes across CLI parsing, hooks, Windows paths, and module structure.

### Added

- Preview vault moves, verify stored skills and recover interrupted transfers.
  A per-vault lock serializes writers. See [recovery and rollback](docs/VAULT.md).
- Protect native folders with pins, select named groups and inspect project
  inventory or duplicate IDs without deleting copies.

- Approve, preview and revoke local project profiles. Approval binds the
  checkout path and exact profile content. Project filters apply to
  dependent skills, automatic hooks and named vault lookup.
- Rank and explain reports show estimated costs for full groups, entry
  instructions and hints. Use `--with-references <id>` for optional files.

- `agents --json` shows documented capabilities, checked versions and local
  registration for five hosts. Rank JSON and hook diagnostics include
  timestamped activation events.
- OpenCode can confirm a native skill load from matching host tool events.
  Vault matches keep direct read hints. `inventory --vault-id <id>` looks up
  one eligible, unambiguous vaulted skill without moving it.
- Codex skips a redundant hint for a leading native skill mention. Refresh
  existing integrations after upgrading. See [host support](docs/ACTIVATION.md).
- `agents` identifies the tested client and distinguishes startup file reads,
  model request inspection and native tool results. A repeatable Linux test
  covers Antigravity CLI installation, refresh and hook removal.

### Fixed

- Hooks now respect dependency and token limits. Selection detects cycles
  between sibling dependencies and continues past oversized groups.

- Explicitly unsupported hook hosts such as Grok Build (formerly Cursor) now exit silently. The
  change preserves manual entry installation and calls without `--agent`.
- Interactive `init` wizard now retains Antigravity when selected.
- Hook session and key locks now recover stale lock directories left behind by crashed processes.
- `rank` argument normalization now recognizes `--top=`, `--min-score=`, `--cwd=`, and `--config=`, and error output only switches to JSON when `--json` is passed as a CLI flag (not inside prompt text).
- `isInsideOrEqual` now matches Windows paths case-insensitively (shared with `scanner.ts`), and vault moves preserve relative symlinks on Windows with type `"dir"` instead of `"junction"`.
- Concurrent `vault recover --yes` calls now report lock contention instead of failing with `ENOENT`.
- OpenCode plugin upgrades now stage files outside `plugins/` before swapping in place, preserving the existing plugin on write failure.
- Supporting hybrid candidates with empty `facets` are no longer deferred as `facet_covered`, and profile `technologies` preferences now match multi-word names and trailing punctuation.
- `doctor` now fails on stale vault locks or unfinished `.transaction.json` journals and reports unreadable entry skills instead of crashing.
- `update` now renders a real newline in the major-upgrade refusal message.
- `status` now reuses matching `index.json` cache entries for skill token estimates before falling back to reading `SKILL.md`.

### Documentation

- Recorded [manual routing in Grok Build desktop](docs/VERIFICATION.md#grok-build-manual-entry)
  with v1.2.0. The installer still uses `init --agents cursor` and `~/.cursor/skills/`.

## [1.2.0] — 2026-12-19

First stable release after `1.0.9`, promoting the opt-in V2-P2 lexical
improvements from the `1.1.0` prerelease and adding experimental opt-in V2-P3
manual hybrid ranking. The default scorer remains `baseline` lexical, and
automatic hooks stay lexical.

### Changed

- Hybrid ranking and its offline fallback can now distinguish some creative
  writing requests from technical work on the same topic. JSON reports
  `retrieval.writingContextMasked` when background text is omitted from
  scoring. Automatic hooks remain lexical.
- Manual hybrid ranking now ignores quoted input to direct text edits when
  scoring. `rank` and `explain` report `retrieval.quotedTextMasked` when used.
- Manual hybrid routing overlaps model startup with lexical scoring and
  cache validation. Requests with no searchable text or no eligible skills
  skip model startup and report lexical routing. Selection thresholds stay
  unchanged. Added `benchmark:scale -- --hybrid-cli` for fresh-process timing.

### Added

- `npm run eval:negatives` checks 80 supplemental development requests for
  unintended skill selections and checks ten paired technical requests for
  missed matches.
- Experimental offline `rank` and `explain --strategy hybrid`, with an optional
  [MiniLM installer](docs/MODEL.md), local vector index, ranking evidence,
  lexical fallback and scale benchmarks. `model install --yes` introduces
  an explicit download from Hugging Face and jsDelivr.
- The previously reserved `ranking.strategy: hybrid` now affects manual
  ranking. Use `lexical` to keep the old behavior. Automatic hooks stay lexical.

## [1.1.0] — 2026-12-12 (prerelease on npm `next`)

### Fixed

- Enhanced ranking keeps `OAuth` intact. An incidental mention previously
  counted as two matching terms and could trigger an authentication skill.
- The evaluation commands now fail on new prohibited prompt/skill pairs or
  newly activated negative prompts, even when totals stay flat.

### Added

- A lexical provider with opt-in enhanced task analysis. It scores independent
  facets, recovers corroborated typos, recognizes explicit skill clauses, and
  applies bounded manifest hints. The baseline remains the default.
- Frozen development and validation prompts, a pinned public description
  corpus, and an independently authored blind release-gate set. Evaluation
  reports candidate recall, selected precision and recall, negative false
  activations, prohibited selections, and abstentions by domain.

### Changed

- The canonical ranking strategy is `lexical`. Existing `bm25` values are
  normalized when loading config.

## [1.0.9] — 2026-12-10

V2-P1 hardens executable lookup, skill discovery, and concurrent hook routing.
After upgrading, run `hey-hi-hello init --refresh` if you need to update an
older hook command. Codex may ask you to review the new command via `/hooks`.

### Fixed

- `init` and `init --refresh` preserve unrecognized entry skills and skip
  linked paths. Both commands back up recognized entries before updating them.
- Prompt hooks accept standalone actions such as `review` and `refactor` when
  they match an installed skill. Greetings, vague replies, and shell or slash
  commands still bypass routing.
- Generated commands use absolute local Node and CLI paths. `doctor` and
  `update` validate executable paths and launch package scripts with literal
  arguments.
- Discovery rejects project links that would add an external root, validates
  cached metadata, and bounds YAML reads. Duplicate reports identify the
  final selected copy.
- Concurrent hook calls share session deduplication and a configurable cap
  scoped to the host and workspace. An explicit retry counts toward the cap.

### Added

- Opt-in hook diagnostics record the latest outcome, duration, skill IDs, and
  error category in a private local file.

## [1.0.1] — 2026-12-09

Security hotfix (V2-P0). The entry skill no longer interpolates task
text into a double-quoted shell command, the verbatim fallback is
pinned to this exact version, and `init --refresh` can no longer
silently destroy hand edits to an installed entry skill. Existing
users: `hey-hi-hello update` (or `npm install -g hey-hi-hello@latest`
once), then `hey-hi-hello init --refresh`.

### Fixed

- `rank --stdin` structured task input (V2-P0 hotfix a): the entry skill now
  feeds the task through a quoted heredoc instead of double quotes, so
  shell syntax in task text (`$(...)`, backticks, quotes) is never
  executed by the caller's shell. Positional prompts keep working for
  manual use; the hook path (JSON on stdin) was never affected.
- `init --refresh` no longer silently overwrites a stamped hand-edited
  entry skill: any differing file is backed up first (mode `0600`,
  atomic replace, newest 3 backups kept).
- Verbatim entry-skill fallback is pinned (V2-P0 hotfix b): the packaged
  `SKILL.md` now carries the exact released version in both its stamp
  and its `npx -y hey-hi-hello@<version>` default (CI/test-checked
  against `package.json`, no unresolved placeholders), and the network
  statements disclose that first-use download.
- Release guards (V2-P0): the release workflow refuses stable publishes
  at or below the current npm `latest`, publishes prereleases to the
  `next` tag, and verifies the `SKILL.md` pin/stamp against
  `package.json`. Vault move dry runs now carry the routing-miss
  invisibility notice; the evaluation fixtures are frozen by content
  hash, and the former "held-out" set is relabelled **validation**
  (no longer blind after aggregate tuning checks).

## [1.0.0] — 2026-12-08

The first stable release includes the features below. Held-out top-3 selection
is 50%, and median cold startup is 174 ms on the 275-skill sample. Real-device
macOS and Windows installs and some manual agent checks remain follow-up work.

### Fixed

- OpenCode plugin backups now live outside the `plugins/` discovery
  directory (`hey-hi-hello-backups/`): refresh previously renamed the old
  plugin aside inside `plugins/`, where OpenCode discovered and loaded
  the backup as a second copy of the plugin.
- OpenCode now searches from the session workspace and submits the session ID
  for deduplication. Delivery was verified in an installed OpenCode server.

### Changed

- Ranking can select a clear candidate when strong matching terms are
  surrounded by words absent from the inventory. Held-out top-3 selection
  rose from 36.7% to 50% and the curated benchmark retained 99% Recall@5.
- Discovery walks the active roots and caches parsed metadata. Median cold
  ranking fell from 339.62 ms to 251.29 ms on a 437-skill installed Linux
  inventory. See [the measurements](docs/VERIFICATION.md#cache-and-scanner-follow-up).

### Added

- `status` reports automatic routing capabilities and local hook configuration
  per agent. Hook trust and live delivery are checked in the host agent.
- CI installs and exercises the npm tarball. The npm and `npx skills add`
  installation paths were also checked in isolated Linux profiles.
- Benchmark evaluation (`npm run benchmark`): a 50-prompt curated set
  across 11 domains with Precision@5/Recall@5, false-activation rate, and
  latency metrics. After benchmark-driven tuning (canonical fixture
  vocabulary for security/debugging misses, `silently→silent` synonym):
  Recall@5 99%, Hit@3 100%, false-activation 0%; held-out guardrail
  improved slightly (33.3% → 36.7%) with no held-out-derived changes.

## [0.3.0] — 2026-12-08

Phase 2 completion: shared adapter contract, session-scoped recursion
guards, and Antigravity as a first-class agent (hook adapter, entry
install, discovery, and vault — including its symlink farm).

### Added

- Shared adapter contract (`src/adapters/`): `AgentAdapter`,
  `AgentCapabilities`, and `ActivationResult` with a registry consumed by
  `init` (install + refresh), the wizard, and `doctor`. No adapter
  implements `direct_api` or claims `loaded_verified`.
- Antigravity adapter (`init --hook antigravity`): merges a
  `PreInvocation` command hook into `~/.gemini/config/hooks.json` per the
  official contract; `hook --agent antigravity` speaks its JSON
  `injectSteps` protocol. Live-session verification pending. Antigravity
  also became a first-class agent for install/discovery/vault: its
  `~/.gemini/config/skills` symlink farm (including links left dangling
  after the shared store was vaulted) now vaults and restores correctly.
- Session-scoped hook recursion guards: per-session prompt-hash dedupe,
  a 50-injection cap, unique routing event ids, and 7-day state pruning
  (prompt hashes only — prompt text is never stored).

### Changed

- Startup: `zod`/`yaml` now load lazily on first use (schemas and config
  parsing defer until a config file or frontmatter actually needs them),
  and the scanner skips redundant per-file/per-directory `realpath`
  calls. Measured on the 275-skill reference inventory: `--version`
  ~85 ms → ~44 ms; warm `rank` median ~129 ms (was ~150 ms at 170 skills).

## [0.2.0] — 2026-12-07

Adds the update mechanism. **Existing users:** run
`npm install -g hey-hi-hello@latest` once, then
`hey-hi-hello init --refresh`. From the next release on,
`hey-hi-hello update` does both.

### Fixed

- `init --hook claude` now exits 2 with a `CONFIG` error when
  `~/.claude/settings.json` cannot be merged (invalid JSON, not an object,
  unwritable), instead of printing a note and exiting 0. The entry skill
  install from the same run is still reported, and the settings file is
  never overwritten or "repaired".

### Added

- Automatic-routing hooks for Codex (`init --hook codex`, merges into
  `~/.codex/hooks.json` with backup/remove like Claude Code; Codex requires
  trusting the hook via `/hooks`) and OpenCode (`init --hook opencode`,
  installs a local plugin using the documented prompt-admission hook;
  live-session verification pending — see `docs/VERIFICATION.md`).
  `doctor` gained per-adapter checks (`hook`, `hook (codex)`,
  `hook (opencode)`). Cursor was investigated and stays manual: its
  `beforeSubmitPrompt` output cannot inject context.
- `tests/eval/heldout/` — a 30-prompt held-out eval set, written blind
  (without looking at the ranker's synonym/stop-word lists) in the phrasing
  real users type. `npm run eval` prints tuning and held-out hit rates
  separately; `npm run eval:heldout` runs the held-out set alone. The
  held-out set is never tuned against.
- `nearMisses` in `rank --json` and `explain` output: the top two skills
  that matched but scored below the selection floor, with their scores.
  The hook and the human report never show or use them.
- `hey-hi-hello update` — checks npm, upgrades an npm-global install to
  the exact new version, verifies it with the new binary, refreshes
  installed entry skills/hooks from it, and prints a rollback line.
  `--check`, `--dry-run`, `--yes`, and `--tag` are supported; other
  install methods (npx cache, git checkout, pnpm/yarn/bun) get correct
  instructions instead of an unsafe auto-run. Existing users: run
  `npm install -g hey-hi-hello@latest` once, then
  `hey-hi-hello init --refresh`. From the next release on,
  `hey-hi-hello update` does both.
- `init --refresh` (offline) re-renders entry skills that are already
  installed and updates already-wired hook commands; unstamped
  (hand-edited or pre-stamp) copies are backed up first.
- Entry skills now carry a version stamp
  (`<!-- hey-hi-hello vX.Y.Z -->`); `doctor` warns when an installed copy
  is stale or unstamped and names `init --refresh` as the fix.
- Vault manifests migrate forward instead of being refused: older
  manifests are backed up and migrated on the first applied vault
  command; newer manifests are refused with an update hint.
- The packaged root `SKILL.md` works when copied verbatim (it defaults to
  `npx -y hey-hi-hello rank …`); `init` replaces the default with the
  installed local command.

### Changed

- `init --json` now reports hooks as a `hooks` array (one entry per agent,
  with an `agent` field) instead of the single `hook` object. Pre-1.0
  breaking change to that output shape.
- The `init` wizard loads `@clack/prompts` lazily (dynamic `import()` inside
  the interactive branch only), so `hook`, `rank`, `scan`, `status`,
  `doctor`, and non-interactive `init` never load it. Measured on the
  reference Linux machine (170-skill inventory): `hook` ~168 ms → ~154 ms
  median wall clock, `rank` ~162 ms → ~149 ms.
- Eval results, stated plainly: **96% top-1/top-3 on the 50-prompt tuning
  set** (`npm run eval`, target 85% met), but **33% top-3 on the held-out
  set** (`npm run eval:heldout`) — below target, mostly empty results where
  messy phrasing scores under the floor. Three of the four tuning-set
  empties were fixed from tuning evidence only (general synonym pairs
  `slowly`→`slow`, `intermittently`→`intermittent`, `tailwind`→`css`; the
  `go-concurrency` and `debugging` fixtures made realistic). The fourth
  ("dashboard renders slowly after adding charts") now scores 51, still
  under the floor, and stays a known miss.
- README gains an automatic-mode example built from real `hey-hi-hello
  hook` output, and `docs/VERIFICATION.md` records the real-machine checks
  (vault on a 442-skill inventory, headless Claude Code hook session,
  wizard in a real terminal) with dates and reproduction steps. The stale
  ~120/~210 ms README latency figures now read ~150/~216 ms.
- `npx hey-hi-hello` verified from a clean directory (prints `0.1.1`);
  `init` already prefers the `hey-hi-hello` binary on PATH over an absolute
  checkout path for both the entry skill and the hook command — the stale
  "package is not published yet" comment is corrected, and the README now
  points users at `hey-hi-hello doctor` if they move the folder.
- Network wording, stated precisely everywhere (README, SECURITY,
  ARCHITECTURE, CONFIGURATION, PRD): hey-hi-hello never uses the network
  on its own. Only `hey-hi-hello update` talks to npm, and only when you
  run it.

### Dependencies

- Runtime dependencies are `commander`, `yaml`, `zod`, and `@clack/prompts`.
  `@clack/prompts` is used only by the interactive `init` wizard and is
  loaded on demand; everything else runs without it.

## [0.1.1] — 2026-12-07

The first release published through trusted publishing, and the one that makes
the suite and the cache correct on Windows.

### Fixed

- **The discovery cache served a stale skill list on Windows.** NTFS does not
  change a directory's `mtime` when a child *directory* is created, so a warm
  run reused a file list that no longer existed: install a skill and `scan`
  would not see it. Each cached directory now also records its entry count and
  a digest of its sorted entry names, and reuse requires all four to match.
  `INDEX_VERSION` is 2, so older caches are discarded.
- Config-path tests no longer follow the machine's `XDG_CONFIG_HOME`. GitHub
  runners set it, so the temp-home fixtures landed nowhere and three tests
  failed on Linux, macOS, and Windows; the tests now clear the config-location
  environment variables for their duration.
- CLI tests set `USERPROFILE` alongside `HOME`. Windows `os.homedir()` reads the
  former, so the suite was writing into the real runner profile.
- Line endings are pinned to LF in `.gitattributes` (`* text=auto eol=lf`), so a
  Windows checkout with `core.autocrlf` enabled no longer produces CRLF files
  that fail Biome's formatter check.
- A config path on Windows must not be double-quoted in YAML: `"C:\Users\me"`
  reads `\U` as an escape and fails to parse. `docs/CONFIGURATION.md` now shows
  the two forms that work.

### Added

- `.github/workflows/ci.yml`: `npm run check` on Ubuntu and Windows against Node
  20.x and 22.x, macOS on 22.x, plus a job that asserts the tarball contents and
  audits the runtime dependencies.
- `.github/workflows/release.yml`: trusted-publisher release on a GitHub
  Release, `npm publish --provenance` with `id-token: write` and no token in the
  repo.
- `CONTRIBUTING.md`, `SECURITY.md`, and this changelog.

### Changed

- Warm `scan` runs measure ~149–153 ms on the 170-skill reference inventory
  (was ~125–133 ms); cold is unchanged at ~216 ms. The extra `readdir` per
  directory is the cost of the cache fix above.

## [0.1.0] — 2026-12-07

First published version (bootstrap publish from the CLI, before trusted
publishing was wired). Verified by `npm run check` (215 tests).

### Added

- **Config file** with Zod validation, platform-correct paths
  (`$XDG_CONFIG_HOME` on Linux, `~/Library/Application Support` on macOS,
  `%APPDATA%` on Windows), `~` expansion, and tri-state directory-provenance
  trust (`trusted` / `unknown` / `disabled`) via `trusted_directories`,
  `disabled_directories`, `default_trust`, and `strict_trust`. Unknown config is a
  `CONFIG` error with exit `2`, structured in `--json` mode.
- **`config` command** reporting the resolved configuration, the source file it
  came from, whether that file exists, and the expanded vault path.
- **Rank budgets**: `minimum_score`, `primary_limit`, `supporting_limit`,
  `max_activated` (8), and `max_context_tokens` (12,000), with `--top` overriding
  the count caps for one run and never the token cap. Skills that clear the
  score floor but not a budget are reported as `deferred` with
  `primary_limit` / `supporting_limit` / `max_activated` / `token_budget`.
- **Declared dependencies**: `dependencies: { <skill id>: [<required ids>] }`.
  Selected skills pull their full closure into the selection even when those
  skills did not match the prompt, closures count against both budgets, and an
  unresolvable closure (missing, disabled, blocked by strict trust, or cyclic)
  defers the requiring skill with `dependency_unavailable` and reports the chain.
- **Vault**: `vault move <skill> | --all [--keep ids]` and
  `vault restore <skill> | --all`, dry run by default with `--yes` to apply,
  atomic `manifest.json` writes, symlink-aware moves with a copy-verify-delete
  fallback across filesystems, hash-verified restore, and refusal when a
  destination or an original path already exists.
- **Reporting commands**: `status` (per-agent native vs vaulted skills and the
  estimated per-turn token saving, labelled as an estimate), `inventory`
  (every discovered skill with scope, trust, agent, and native/vault location),
  `explain <skill> <prompt>` (why one skill was or was not selected), and
  `doctor` (config, entry skill, hook execution, vault manifest, privacy
  switches, index cache).
- **Config-driven visibility** for human output: `minimal` hides scores, reasons,
  activation status, and trust; `verbose` shows all; `transparent` honors the
  individual switches. `--json` is never trimmed.
- **`--config <file>`** on `scan`, `rank`, `explain`, `inventory`, `status`,
  `doctor`, `vault`, and `config`; `HEY_HI_HELLO_CONFIG` overrides the platform
  path, and explicit flags beat config, which beats defaults.
- **Local discovery cache** at `~/.hey-hi-hello/index.json` with
  `mtime`/content-hash invalidation.
- **Claude Code automatic routing**: `hey-hi-hello hook` plus
  `init --hook claude [--remove]`, which backs up `~/.claude/settings.json` and
  merges our entry into the existing `hooks.UserPromptSubmit` array.
- **Setup wizard** (`src/wizard.ts`) using `@clack/prompts`: agent multi-select
  with detected agents pre-selected, vault creation, Claude hook wiring, a plan
  summary, and a final confirmation. Cancelling changes nothing.
- **Evaluation harness** (`npm run eval`): 50 synthetic prompts, top-1 and top-3
  hit rates, per-prompt misses.

### Changed

- Ranking quality on the 50-prompt eval: **90% top-3 (45/50)**, above the 85%
  target, via phrase-alias collapsing, information-weighted field coverage, and
  synonym expansion.
- The installed entry skill now fires on almost every task instead of only when
  the user names the tool, and it carries a command that actually runs on the
  installing machine.
- Latency: warm runs are ~125–133 ms on the current 170-skill inventory (the
  first uncached run is ~216 ms); in-process ranking is ~5–7 ms.

### Fixed

- A vaulted symlink whose shared target is vaulted too is now counted once by
  `status` and `doctor`.
- Matched terms are reported as the words the user typed, not their stems.
- Reserved JavaScript object keys (`__proto__`, `constructor`, `prototype`) are
  rejected during config parsing instead of being silently dropped.
- Piping output into a short-lived consumer (`hey-hi-hello status | head`) no
  longer crashes with `EPIPE`.
- `init --json` without flags fails closed instead of waiting on a prompt.

### Security

- Discovery is read-only and confined to configured roots: symlinks are resolved,
  hard links are rejected, size and YAML-alias caps are enforced.
- Prompt text is never written to disk and never leaves the machine.
- Hooks fail silent: `hey-hi-hello hook` prints nothing and exits `0` on error.
- Skill content is never executed; `execute_skill_scripts_automatically` defaults
  to `false`.

### Unreleased predecessors

Phase 0 and the earlier Phase 1 slices are in the git history (`074087e`
onwards): the initial CLI with hardened discovery, ranking, and `init`; the
README and docs rewrite; the 50-prompt eval baseline; and the index cache that
took warm runs from ~210 ms to ~124 ms.

[0.1.0]: https://github.com/zvirox/hey-hi-hello/releases
