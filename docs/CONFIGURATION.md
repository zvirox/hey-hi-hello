# Configuration

Optional. A missing config file is not an error — every default below comes
from `src/config.ts`.

## Where the config is read from

`scan`, `rank`, `explain`, `inventory`, `status`, `doctor`, `vault`, and
`config` read, in order:

1. `--config <file>` (CLI flag)
2. `HEY_HI_HELLO_CONFIG` (environment variable)
3. The platform default:
   - Linux: `$XDG_CONFIG_HOME/hey-hi-hello/config.yaml`
   - macOS: `~/Library/Application Support/hey-hi-hello/config.yaml`
   - Windows: `%APPDATA%\hey-hi-hello\config.yaml`

## Full reference

```yaml
mode: manual                  # manual | automatic | both (Phase 2)
vault:
  enabled: true
  path: ~/.hey-hi-hello/vault
  usage_counters: false       # record local router selections
  automatic_archival: false   # allow explicit idle maintenance
  archive_after_days: 90      # 1–3650
  pinned: []                  # V2-P6 source build, exact native folder names
  groups: {}                  # V2-P6 source build, group name to folder list
visibility:
  level: transparent          # minimal | transparent | verbose
  show_scores: false
  show_reasons: true
  show_activation_status: true
  show_trust: true
privacy:
  external_embedding_api: false
  store_prompt_content: false
hooks:
  session_max_injections: 50
  diagnostics: false
dependencies:
  rust-development:           # skill id -> required skill ids
    - testing-strategy
    - error-handling
safety:
  default_trust: unknown      # trusted | unknown | disabled
  strict_trust: false         # keep only trusted skills when ranking
  trusted_directories:        # nested skills inherit trust from the entry
    - ~/.agents/skills
  disabled_directories: []    # wins over trusted_directories
ranking:
  strategy: lexical           # built-in keyword scorer
  lexical_mode: baseline     # enhanced is opt-in
  minimum_score: 55
  primary_limit: 5
  supporting_limit: 3
  max_activated: 8
  max_context_tokens: 12000
```

| Key | Default | Enforced? | What it changes |
| :--- | :--- | :---: | :--- |
| `safety.default_trust` | `unknown` | Yes | Trust assigned to skills outside every listed directory |
| `safety.strict_trust` | `false` | Yes | When true, CLI and hook ranking keep only trusted skills |
| `safety.trusted_directories` | `[]` | Yes | Directories (and everything nested under them) marked trusted |
| `safety.disabled_directories` | `[]` | Yes | Directories excluded from ranking; beats `trusted_directories` |
| `ranking.minimum_score` | `55` | Yes | Score floor for a selection |
| `ranking.primary_limit` | `5` | Yes | Maximum `strong` + `relevant` selections |
| `ranking.supporting_limit` | `3` | Yes | Maximum `supporting` selections |
| `ranking.max_activated` | `8` | Yes | Hard cap on selected skills, across both bands |
| `ranking.max_context_tokens` | `12000` | Yes | Cumulative `estimatedTokens` cap for selected skills |
| `dependencies` | `{}` | Yes | Skill id → required skill ids; activated together and counted against both budgets |
| `ranking.strategy` | `lexical` | Yes | `bm25` aliases `lexical`. The previously reserved `hybrid` now opts manual rank and explain into [experimental hybrid ranking](CLI.md#experimental-hybrid-ranking). Set `lexical` to retain the existing behavior |
| `ranking.lexical_mode` | `baseline` | Yes | `enhanced` enables experimental lexical signals for `rank`, `explain`, and supported automatic hooks |
| `vault.usage_counters` | `false` | Source build | Count rank selections and admitted hook hints privately |
| `vault.automatic_archival` | `false` | Source build | Allow [idle archival](VAULT.md#idle-archival) only on an explicit vault command with counting and vault discovery enabled |
| `vault.archive_after_days` | 90 | Source build | Integer idle threshold of 1–3,650 days |
| `vault.pinned` | empty | Source build | Protect up to 1,024 native folder names from vault moves, including explicit moves |
| `vault.groups` | empty | Source build | Up to 128 [named groups](VAULT.md#selection-controls), each with 1–1,024 native folder names |
| `vault.enabled` | `true` | Yes | Include the vault directory in discovery; `false` hides vaulted skills |
| `vault.path` | `~/.hey-hi-hello/vault` | Yes | Vault directory used by discovery, `vault move`/`restore`, `status`, and `doctor` |
| `visibility.level` | `transparent` | Yes | `minimal` hides scores/reasons/status/trust, `verbose` shows all, `transparent` honors the switches |
| `visibility.show_*` | see above | Yes | Individual switches for human `rank`, `explain`, and `inventory` output; JSON is always complete |
| `mode` | `manual` | Parsed only | Phase 2 automatic routing |
| `privacy.*` | `false` | Parsed only | `doctor` warns when enabled; prompts are never stored and ranking stays local |
| `hooks.session_max_injections` | `50` | Yes | Limits hints to 1–200 per host, workspace, and session |
| `hooks.diagnostics` | `false` | Yes | Saves the most recent hook outcome, duration, selected skill IDs, and any error category in a private local file |

`rank` and `explain` enforce the four ranking budgets. Skills that clear
`minimum_score` but do not fit are reported as `deferred` with a reason:
`primary_limit`, `supporting_limit`, `max_activated`, or `token_budget`. An
explicit `--top` overrides the three count caps for that invocation; the token
cap always comes from config.

Dependency keys and values are skill ids (the frontmatter `name`, matched
exactly). When a selected skill declares dependencies, the full closure is
added to the selection even if those skills did not match the prompt, and it
consumes both count and token budgets. A closure that cannot be resolved —
missing target, disabled target, a target blocked by `strict_trust`, or a cycle
— defers the requiring skill with `dependency_unavailable`; `rank` reports the
chain in `dependencyIssues` and `explain` shows it for that skill.

"Enforced? = Parsed only" means the key is accepted and validated but has no
effect yet; the phase column says when it will.

### Paths on Windows

Write a Windows path either unquoted or single-quoted:

```yaml
safety:
  trusted_directories:
    - C:\Users\me\.agents\skills    # literal backslashes in a plain scalar
    - 'C:\Users\me\other'           # literal backslashes in single quotes
```

Double quotes do **not** work: YAML treats `\` there as an escape character, so
`- "C:\Users\me"` is an invalid escape sequence and the config fails to parse.
`~` expands to your home directory on every platform.

`vault.enabled: false` does not delete anything: it only removes the vault
directory from discovery, so a moved skill stops being injected *and* stops
being routed. `doctor` warns when a non-empty vault is hidden this way.

`privacy.external_embedding_api` and `privacy.store_prompt_content` are
accepted for forward compatibility. Neither is implemented: no prompt content
is written to disk or sent anywhere, and enabling either switch only makes
`doctor` report the request. Only `update` (npm) and `model install --yes`
(Hugging Face and jsDelivr) use the network. Config cannot authorize downloads.
Hybrid always uses enhanced lexical analysis, including during fallback.
Hooks use the configured lexical mode regardless of strategy.

### Trying enhanced lexical ranking in the source build

Set `lexical_mode` in your existing `ranking` section to try the new
technical vocabulary without downloading a model.

```yaml
ranking:
  lexical_mode: enhanced
```

For example, “Our pods fail the probe” can surface a skill tagged
`k8s` when there is a single clear match. Look for `Related terms` in
the ranking reason. Skills without tags can also qualify through their
descriptions. `Requested operation` identifies a tool that the request
names as a target and the skill explicitly supports. These signals
can raise an otherwise weak result to a supporting score of
55. A higher `minimum_score` still applies. Ambiguous tags can leave the
request unanswered. Enhanced mode also filters quoted text in literal
edits and incidental topics in some English writing requests. For example,
a title for a talk about React can omit React from the retrieval query.
A separate instruction to debug the component still contributes evidence.
The [intent experiment](VERIFICATION.md#adaptive-routing-p1-and-p2) can also
use a directed request and independent metadata evidence. It adds no
configuration key. Explicit skill IDs, exclusions and budgets still apply.

Unreleased enhanced and hybrid builds also filter some declined tasks
and quoted translation inputs. A longer request that matches just two
description words of a tagged skill needs additional evidence to qualify.
A shared product can have separate workflows for comments and build
failures. Enhanced and hybrid modes can distinguish a request to fix
checks from a request to reply to review comments. Clear refusals and
completed steps can be filtered from the task. Use explicit skill IDs for
guaranteed exclusions. Check `rank --json` for the reason behind a selection.

To restore default routing, set `lexical_mode: baseline` and use the
lexical strategy. See the [quality review](VERIFICATION.md#workflow-selection-and-json-startup)
before enabling the experiment in hooks.

### OpenCode pilot settings

The [catalog controls](CLI.md#opencode-preview) read the user config.
Only `catalog enable --yes` creates the private, location-specific record
in `~/.hey-hi-hello/opencode-policy/`. The key is derived from the canonical
project directory. The record contains a generation ID and the fixed six
essentials. A project cannot enable the pilot or change that list.
The plugin stores counts and an estimate beside the record. Disable
removes both files. Routing keeps pending IDs, hashes and reservations in
memory. It writes no prompt history, usage counters or shared skill index.

## How trust is decided

Trust comes from where a skill lives, not from what it claims. A
`trusted_directories` entry marks that directory and every skill nested under
it; `disabled_directories` wins over `trusted_directories`; everything else
gets `safety.default_trust` (`unknown` on a fresh install). Unknown skills are
labeled in the output but still rank — trust gates higher-risk behavior, never
visibility.

## Invalid config

An invalid config exits `2` with a `CONFIG` error that names the offending key,
so a typo in `minimum_score` cannot silently disable your settings.
