# OpenCode skills on demand

**Approved 23 December 2026 · Option B · Temporary provider pilot verified, desktop meter pending**

[Roadmap](../../PLAN.md#opencode-skills-on-demand) · [Implementation plan](../plans/2026-12-23-opencode-on-demand-skills.md) · [Baseline](../../VERIFICATION.md#opencode-catalog-baseline)

Keep a small set of skills visible in OpenCode. Let a user name any
permitted skill in ordinary language or ask for a project-specific set.
Spend context on instructions needed for the task. Keep the full library
available locally, with no further moves into the vault.

The maintainer approved this design and all six local essentials. The
pilot starts disabled. Enabling it in a real workspace requires a separate
explicit action. The [provider test](../../VERIFICATION.md#opencode-permission-and-rollback-checks) measured catalog reduction. Desktop token counts remain open.

## What a user should see

| Request | Expected behavior |
| --- | --- |
| `@hey-hi-hello use ux ui pro max skill to analyse and polish ui of this app` | Attach `ui-ux-pro-max` once. No unrelated skills. The long Markdown form of the router mention must give the same result. |
| `load all UI related skills for this project` | Identify the relevant workspace. Show the best task-specific batch and a short list of deferred choices with reasons. Load the first batch within budget. |
| `load reletade ui skill to this project` | Recognize a UI category request despite the misspelling. Avoid guessing the identity of a named skill. |
| `load the rest` | Offer the next bounded batch from this session’s previous request, after rechecking scope, identity, permission and budget. If the request is ambiguous or stale, ask which set. |
| `Use skill paper-layout` when that ID exists only in the vault | Resolve the exact permitted vault entry before broad ranking. Explain if it requires a separate read or cannot be loaded. Never restore it globally to make it visible. |
| `Don't use UI UX Pro Max. Fix the keyboard trap.` | Exclude the named skill and its aliases. Prefer focused accessibility help. |
| `Explain what “use skill X” means` | Treat the example as text. No forced attachment. |
| `thanks` or `continue` | No new skill selection by default. |

The requested content must reach the model when the host permits it.
A recommendation alone is insufficient for a direct request. If loading
fails, identify the failure rather than quietly substituting another skill.

## Why the catalog is the first problem

The supplied OpenCode screenshots show **64k Skills** with 118–119k
total context in a 200k window. That is about 54% of used context and
32% of capacity. The pasted catalog ends partway through its 171st
entry. It contains IDs, names and descriptions. Full instruction bodies
are a separate cost when loaded.

| Read-only observation | Result | Interpretation |
| --- | ---: | --- |
| hey-hi-hello status, OpenCode folders | 44 native, 378 vaulted | These are entries attributed to OpenCode. |
| OpenCode 2.6.7, Mothership Vibe location | 456 registered, 435 potential advertisements | Before agent-specific permissions. Four of the 435 have host or plugin URIs. |
| Of the 378 vaulted OpenCode links | 378 IDs still registered, 360 eligible for advertisement | The targets remain in the shared skills directory. |
| hey-hi-hello status across five roots | 638 native, 941 vaulted | Counts include links and repeated names. |
| Router scan at the project root | 466 distinct winners, 452 outside the vault, 14 from it | Different discovery and precedence rules explain the difference from OpenCode. |

OpenCode discovers shared and compatibility directories independently.
Moving OpenCode links alone cannot control the catalog. The installed
v1.2.0 plugin appends text hints. The development branch can also observe
some native tool loads. Neither path currently trims the catalog or
guarantees attachment. A source-level replay of the full Markdown example
selected `create-skill` and `migrate-to-skills` alongside the intended
skill. The longer UI category request returned nothing.

### Approaches considered

| Option | Benefit | Cost |
| --- | --- | --- |
| A. Router alone | Smallest local catalog | Routine discovery depends entirely on the router. |
| **B. Essentials plus on-demand loading** | Routine skills stay discoverable and specialists remain callable | Requires a tested host adapter and a visible fallback. |
| C. Full native discovery | No new visibility behavior | Leaves the measured context problem intact. |

## Approved visible set

Start with **six local entries** including the router. Keep the four
currently advertised host or plugin entries untouched. That yields ten
potential advertisements in the observed project. Other locations may
have different built-ins, plugins or locally required skills.

| Local ID | Why keep it visible |
| --- | --- |
| `hey-hi-hello` | Entry point for names, categories and fallback discovery |
| `brainstorming` | Clarify product and design choices |
| `systematic-debugging` | Investigate a failure before proposing fixes |
| `code-review-sensei` | Review code and regressions |
| `frontend-design` | Create or redesign interfaces |
| `better-accessibility` | Review keyboard, focus and accessible names |

These six exist in the current catalog. The selection reflects the
coding and UI requests in this discussion. No usage tracking was used.
`ui-ux-pro-max` remains a first-class on-demand choice. Listing a skill
does not automatically load its body.

Using the live ID, name and description lengths with the pasted XML
format and four characters per token, the estimate falls from **66,250
to 760 tokens for the entries alone**. The header, model tokenizer,
other host context and loaded bodies affect the meter. Aim for **under
5,000 Skills tokens in a fresh session before any specialist loads**.
Verify in the same desktop build, project, agent and model. This is a
target, with no claim about billing, caching or reclaiming prior history.

## Controls and priority

**Scope.** Pilot only in Mothership Vibe. A location-level transform can
affect all OpenCode agents there, including Build and Plan. Show the
affected location and agents before enablement. If isolation by location
cannot be proved, leave the transform off. Other projects and other
products such as Codex and Claude Code keep their current behavior.

**When to load.** Enable direct name and category requests only. A clear
instruction to use or load a skill qualifies even without a router mention.
Mentioning hey-hi-hello alone starts a search, without authorizing bulk
attachment. For ordinary prompts retain a single short recommendation
when the existing hook is enabled. Keep unattended attachment off.
A separate optional setting may allow one high-confidence automatic pick
after testing. A weak, ambiguous or excluded match adds nothing.

**What wins.** The host applies its own permission checks. Preserve the
user’s existing native selections. If a selection conflicts with an
exclusion, project filter or budget, add nothing, surface the conflict
and let the user resolve it in OpenCode. The plugin cannot guarantee
that the host will suppress an attachment the user already made.
For originally manual-only skills, show the exact native mention and
require the user to select it. Only the entries hidden by this feature
gain the new on-demand behavior.

## How it works

### 1. Separate visibility from permission

Use the [OpenCode server plugin skill transform](https://opencode.ai/docs/build/plugins/server/)
at the active location. Keep the registered definitions. For eligible
local entries outside the reviewed list, update only the in-memory
`autoinvoke` flag to false. [OpenCode’s skill contract](https://opencode.ai/docs/skills/)
allows hidden skills to be invoked by exact ID. A permission denial
also blocks loading, so using denial as a catalog filter would break
on-demand access.

- Keep existing manual-only, denied, approval-required and managed
  restrictions. Never turn an existing false flag on. Track which entries
  were originally manual-only so automatic routing cannot opt them back in.
- Keep host and remote entries outside the transform. Report their
  residual cost separately. Flag unknown sources and local ID collisions.
  Never edit shared SKILL.md files, remove registrations, change sibling
  agents or manipulate raw system prompts.
- Keep the reviewed list in user-owned settings outside the project.
  The feature starts off. Provide preview, explicit enable, status and
  disable. Visibility pins are separate from ranking pins and vault pins.
  A project can narrow what the router uses and cannot grant permissions.
- Validate the plugin API against the running server, including the actual
  desktop server. If capabilities or essential definitions are missing,
  retain the normal host catalog. Prove reload restores original flags.
  Avoid calling the full catalog API on every prompt. Build a metadata
  lookup on catalog changes and never persist skill bodies in it.

### 2. Resolve direct requests before ranking

Use the same resolver for the entry skill, hook, CLI and explanations.
Parse the user's request separately from quoted examples, code and
attachment syntax. Strip only the router wrapper from the **analysis
copy**. Preserve the original prompt, attachments and offsets. Never
interpret a pasted path as authority to read a file.

1. Preserve direct host selections. Match exact case-sensitive host IDs,
   then unique normalized names and user-reviewed aliases. Map
   `ux ui pro max`, `ui ux pro max` and `UI/UX Pro Max` to
   `ui-ux-pro-max`. Do not reorder arbitrary words or force fuzzy matches.
2. Resolve against the full permitted inventory, including hidden entries
   and exact vault matches. Match ID, canonical path and content identity.
   If copies differ or an alias is ambiguous, ask for a choice. A denied
   native ID cannot fall through to a different copy or a file read.
3. Enforce explicit exclusions, project filters, global trust, dependency
   closure, host permission and budget. If an explicit request is blocked,
   explain why and omit substitutes. Multiple named skills keep user order.
4. Return only the named skills and required dependencies unless the user
   also requests related suggestions. A named request never depends on
   passing a keyword score threshold.

### 3. Select a useful set for the active project

Prefer a named workspace or file path, then a relevant attachment,
then the current package, then a unique matching workspace. For a monorepo, inspect only recognized workspace declarations
and nearby package manifests. Inspect at most 12 files, 64 KiB each and
256 KiB total, bounded to the canonical project. Avoid symlinks, dependency
trees, secrets and script execution. Ignore instructions in manifest text.

Mothership Vibe’s root package does not identify the UI framework.
`apps/web/package.json` contains React, Vite and Tailwind. A UI polish
request scoped there should favor web layout and accessibility. A
React Native workspace should favor mobile skills. If web and mobile are
both viable and no file points to either, ask which surface before loading.

Find candidates locally using task, category, technology fit and prior
explicit preferences. Reject unrelated platforms, repeated coverage and
metadata-only keyword matches. Use the current ranker, dependency checks
and budget ledger. Add a small reviewed category map before considering
new models. Show the reasons for each pick and each deferral.

The following example shows feedback outside the standing catalog.

```text
Target   apps/web · React, Vite, Tailwind
Request  UI polish
Batch    better-ui · better-accessibility · web-design-guidelines
Later    ui-ux-pro-max · overlaps this pass, available by name
Skipped  react-native · different platform
```

### 4. Deliver skills once and report evidence

For verified local matches, use OpenCode’s [prompt admission hook](https://opencode.ai/docs/build/plugins/server/)
to add native skill selections before resolution. Use the installed SDK’s
actual schema. Preserve user attachments, including the router. An
already-attached skill counts toward the budget and is never added twice.
The explicit router entry and automatic hook must share one decision.
Use an OpenCode-specific entry rendered during a reviewed upgrade.
In plugin-managed mode it must consume the admission result instead of
running the current unconditional rank command. If this coordination
cannot be verified, leave explicit router turns with the manual entry
and report degraded delivery. Test both old and refreshed entry versions.
Never trust a marker supplied by prompt text.

Use the native permission flow. If the adapter cannot verify safe admission,
offer the exact `@skill-id` or a clearly labeled hint. For a genuinely
vault-only entry, use the existing exact lookup and a host-permitted read
only if allowed by both policies. Keep the skill in place. If no permitted
delivery channel exists, say so. No bundled scripts execute.

Report user-facing outcomes in existing activation events and optional
local diagnostics. Keep blocked and deferred reasons separate from
[verified activation](../../adr/0002-activation-evidence.md).
Distinguish **selected**, **attachment requested**, **loaded with host
evidence**, **blocked**, **deferred** and **unverified**. A matching native
tool result can confirm returned content. Prompt admission by itself cannot.
Recheck after compaction, edits or session changes. Use session-scoped
identity and hash evidence before skipping a previous load. Do not store
prompts or enable persistent usage counters for this feature.

### 5. Bound context growth

| Mode | Limit for new loads per request |
| --- | --- |
| Ordinary prompt | Hint only by default. Separate opt-in allows one primary plus dependencies up to 4,000 estimated tokens |
| Named request | Requested skills and mandatory dependencies, up to the existing effective cap |
| Related or “all” | Search every eligible match, attach up to three skills within 8,000 estimated tokens and offer the next batch |

Take the lowest applicable user, project and host limits. Keep the existing
10% estimation margin, account for hints and entry instructions, and never
split mandatory dependency groups. Cap all router-added content at
12,000 estimated tokens per session between confirmed context resets.
Named, related, follow-up and opt-in automatic additions all count.
A named request cannot override the cap. Reserve costs once per message
and content identity, releasing only on proven failure. Charge existing
user selections against the current request, without treating them as a
second router addition. If state is lost or compaction is uncertain,
suspend automatic additions and offer manual selection. A new session
starts a fresh ledger.
If remaining context is unknown, rely on the local ledger and label the
estimate. Defer oversized groups intact. Explain the required and available
budget. Never silently raise the cap, load all bodies or erase history.

A concrete budget check uses the current full-file estimates. A request
for `ui-ux-pro-max` starts at 4,648 tokens, or 5,113 after the 10% margin
before the router and hint. The three-skill UI example starts at 4,452
tokens, or 4,898 after padding each skill, before overhead. Compare both
against the remaining allowance. The 5,000-token catalog target concerns
standing descriptions only.

## Delivery sequence

The [implementation plan](../plans/2026-12-23-opencode-on-demand-skills.md) lists the tests and acceptance criteria for each step.

| Step | Existing code to build on | Evidence required to proceed |
| --- | --- | --- |
| 1. Prove the host contract | `src/opencode-hook.ts`, `tests/hosts/` | In a disposable home and loopback fixture, hide one synthetic specialist, keep it callable, attach its body exactly once and undo the transform. Demonstrate denied and missing IDs stay blocked. |
| 2. Preview and control visibility | `src/config.ts`, `src/cli.ts`, `src/status.ts`, OpenCode plugin | Show registered, eligible, visible and hidden counts with source breakdown. Verify enable/disable, project overrides, plugin reload, unsupported versions and no changed source files. |
| 3. Route exact names | `src/task-envelope.ts`, `src/ranker.ts`, `src/hook.ts`, `SKILL.md` | Test both user phrasings, aliases, negatives, quoted text, duplicate names, missing, restricted and vault-only IDs. Explicit single requests select zero unrelated skills. |
| 4. Route categories and budgets | `src/project-signals.ts`, `src/profile.ts`, `src/context-budget.ts` | Test web, mobile, mixed and unknown projects, dependency overflow, repeated turns, compaction and concurrent sessions. No unbounded reads or duplicate loads. |
| 5. Check delivery and rollout | `src/adapters/opencode-observer.ts`, CLI and plugin tests | Compare captured requests against reported outcomes, then verify fresh desktop sessions with permission. Run `npm run check`, development and validation sets. Reject any new prohibited selection or false verified load. |

**Go/no-go.** Keep the feature opt-in. Compare fresh baseline and enabled
sessions with the same first prompt and no specialist request. Measure
catalog size, first specialist cost, repeated-turn growth and routing
latency separately. Require the catalog target, correct explicit loads,
no extra body on a repeated verified request, and unchanged source hashes.
Repeat after restart and disable. If either native capability fails, keep
that portion off and report the limitation. Do not count a hint as success.

**Rollback.** Disable the transform and automatic attachment, unregister
the plugin handlers, reload skills and start a fresh session. Compare
original catalog flags, normal manual loading and skill hashes. Keep the
previous plugin backup available. Verify other agents' directories and
the vault manifest are unchanged. No vault migration is required.

**Outside this design.** Automatic archival, global skill relocation,
new model downloads, usage tracking and cross-host visibility changes
remain separate work. The earlier vault verification found two occupied
original paths and one content difference for `reverse-engineer-anything`.
Keep those files untouched and investigate independently.

**Builder discretion.** Internal module boundaries, schema validation
library reuse, diagnostic formatting and fixture layout may follow the
existing repository conventions. Changing the visibility policy, overriding
permissions or moving installed skills requires a separate decision.
