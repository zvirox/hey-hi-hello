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

A user-supplied `--top` overrides the count preference. Otherwise the
smaller of project and user limits applies. The token limit can only
decrease. Global trust restrictions apply in every case. Hooks have a
three-skill cap including dependencies. Normal inventory still shows
everything for auditing. Named vault fallback applies project filters.

The preview checks only `package.json`, `Cargo.toml`, `pyproject.toml`,
`go.mod` and `build.gradle.kts` at the root. It ignores links and files
over 64 KiB. It prints recognized technologies without manifest contents.
