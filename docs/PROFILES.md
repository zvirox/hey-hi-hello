# Project profiles and context budgets

## Implementation and acceptance plan

1. In `src/profile.ts`, reuse bounded file reads from `src/project-signals.ts`
   and private state helpers from `src/hook-state.ts`. Bind trust to the
   canonical Git root (otherwise the working directory) and exact bytes of
   `.hey-hi-hello.json`. Test edits, independent checkouts, links, malformed
   input, unknown keys, revocation and global restrictions in `tests/cli.test.ts`.
2. In `src/cli.ts`, `src/hook.ts` and `src/ranker.ts`, share the same policy
   across ranking, explanations, hook delivery, hybrid fallback and named
   vault lookup. Verify precedence, dependencies and strict trust.
3. Use `src/context-budget.ts` for full-file estimates, entry and hint
   overhead, and optional references. Update `src/types.ts` and test atomic
   groups, overlap, diversity and overflow in `tests/ranker.test.ts` and
   `tests/cli.test.ts`. Run `npm run check` and compare development results.

## CLI contract

`profile list|preview|explain|validate|trust|revoke` accepts `--cwd <dir>`,
`--config <file>`, `--top <n>`, `--json` and `--pretty`. No stdin. JSON success
returns `{ok:true, profile:{project,file,status,hash,preferences,effective,reasons,detected}}`.
Only trust and revoke write local records. Invalid usage or configuration
exits 2 with the standard error object. Unexpected failures exit 3.
`rank` and `explain` accept `--with-references <skill-id>` and include
`context` and `profile` in JSON. Existing prompt and hook formats stay intact.

## Approving project preferences

Place one UTF-8 JSON file named `.hey-hi-hello.json` at the Git root.
Outside Git, use the directory passed to `--cwd` or the working directory.
The profile must be a regular file no larger than 64 KiB. For example,

```json
{
  "include": ["frontend-ui", "better-accessibility", "testing"],
  "exclude": ["legacy-ui"],
  "pinned": ["better-accessibility"],
  "technologies": ["react", "typescript"],
  "max_activated": 3,
  "max_context_tokens": 5000,
  "allowed_roots": [".agents/skills", "~/.agents/skills"]
}
```

All fields are optional. Include dependencies in the allowlist. Omit
`include` or `allowed_roots` to leave that filter unrestricted. An empty
allowlist admits nothing. Exclusion wins. Roots filter existing canonical
skill locations. They never add discovery directories. Use canonical
paths, project-relative paths or `~/` for home. Pins give qualifying
matches priority in list order. Technology preferences favor matching
metadata after pins. Neither bypasses relevance, trust or dependencies.

```sh
hey-hi-hello profile validate
hey-hi-hello profile preview --json
hey-hi-hello profile trust
hey-hi-hello profile explain --top 2
hey-hi-hello profile revoke
```

Review the requested settings before trusting. These commands address
one checkout at a time. A profile cannot approve itself. Missing, changed
and unapproved profiles contribute no preferences. Malformed profiles
cause a configuration error and silent hook fallback. Revocation still
works if the project file is missing or invalid. Trust is private local
state under `~/.hey-hi-hello/profile-trust/`, keyed by the canonical project
path with the SHA-256 of the approved bytes. The original approval matches
only those exact bytes. Revoke to forget them permanently.

An explicit `--top` overrides the count preference. The packaged entry
skill passes `--top 3`. Otherwise the
smaller of project and user limits applies. The token limit can only
decrease. Global trust restrictions apply in every case. Hooks have a
three-skill cap including dependencies. Normal inventory still shows
everything for auditing. Named vault fallback applies project filters and budgets the router
entry, hints and complete dependency group. It uses the lower of the
effective skill cap and three. A blocked group returns an empty list.
An exact `use skill <id>` clause outranks project pins, while exclusions
still win.

The preview checks only `package.json`, `Cargo.toml`, `pyproject.toml`,
`go.mod` and `build.gradle.kts` at the root. It ignores links and files
over 64 KiB. It prints recognized technologies without manifest contents.

## Context costs

Ranking reserves a complete dependency group before admitting it. Shared
dependencies count once. Groups with unmet requirements, cycles or too many
members are deferred together. If a group exceeds the remaining tokens,
later smaller groups still get a chance. Equal lexical scores favor a mix
of categories and matched terms. Hybrid keeps its facet coverage rules.
A deferred primary can still be admitted as a required dependency if its
whole group fits. Mandatory files are never shortened.

`rank --json` and `explain --json` include a `context` object. For a
`token_budget` deferral, compare `requiredTokens` and `remainingTokens`
at the time of the decision. The final context report accounts for any
groups admitted later.

| Field | Interpretation |
| --- | --- |
| `limit`, `totalTokens`, `remainingTokens` | Effective cap, estimated reservation and unreserved space |
| `entryTokens`, `entryOverBudget` | Manual routing reserves the discovered router entry if present. If it alone exceeds the cap, selection stops. Automatic hooks skip this reservation. |
| `bodyTokens`, `items` | Complete skill files including frontmatter, with per-skill costs |
| `hintTokens` | Shared header and rendered skill paths. OpenCode also reserves space for a native tool suggestion. |
| `referenceTokens`, `references` | Optional file costs and individual decisions after mandatory groups fit |

The adapters currently provide no host tokenizer or reliable pre-ranking
list of loaded files. The fallback estimates one token per four non-CJK
UTF-16 units and one per CJK character, then adds 10% rounded up per
component. The internal ranker can waive a body cost only when supplied
the same file path and content hash by a host integration. Earlier hints,
CLI arguments and project files provide no such evidence. Reservations are
estimates. They cannot predict provider billing, output tokens or prompt
cache reuse. The separate `status` estimate describes inventory metadata.

### Optional references

A skill can declare `references: [references/guide.md]` in frontmatter.
By default the report says `not_requested`. To estimate the optional files
for one selected skill, pass its ID explicitly.

```sh
hey-hi-hello rank "check this form for accessibility" --with-references better-accessibility --json
```

The request status is `evaluated`, `not_selected` or `none_declared`.
Each unique request accepts a direct Markdown child under `references/`
with a simple filename, up to 64 KiB, using the same user trust checks.
Unavailable, disabled, oversized or linked paths get `unavailable`.
Files that fit get `included`, otherwise `token_budget`. The report
contains estimates and names only. Hosts must separately permit the read.
Automatic hooks never request references.

### Upgrade and rollback

These commands require the development build. No vault migration or model
installation is needed. To remove the project policy, run `profile revoke`
at the same project root. To restore the earlier selection behavior, switch
back to the previous CLI and run `init --refresh` if the installed hook
command changed. Restart any affected host and review its trust prompts.
