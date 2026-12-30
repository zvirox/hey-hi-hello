# Vault lifecycle in V2-P6

## Implementation and acceptance plan

1. Add the mutation lock and staged transfer in `src/vault-transaction.ts`.
   Journal each transfer before moving files and retire the journal only
   after saving the v1 manifest. See the checkpoint rules below.
2. Exercise interruptions, contention, conflicting files, stale locks,
   permission and storage errors, changed links and migration in
   `tests/vault.test.ts`. Compare hashes before and after at least 442
   moves and restores across all five configured agent roots.
3. Expose the following CLI in `src/cli.ts` and test it in `tests/cli.test.ts`.
   Record observations and remaining gates in PLAN.md and VERIFICATION.md.

## Command contract

These commands take no stdin. All accept `--config <file>`, `--json` and
`--pretty`. Exit 0 indicates success, 2 invalid arguments or unsafe state,
and 3 a failed transfer, failed verification or unresolved recovery.

- `vault plan [id | --all] [--agent <list>] [--keep <ids...>]` previews
  moves, defaulting to all. It rejects `--yes` and returns the existing
  move result with `mode: "dry-run"`. Applied move and restore results add
  an `operationId` to each attempted transfer.
- `vault verify` reads the whole manifest and reports integrity, conflicts,
  lock status and any pending operation. JSON returns
  `{ok, action:"verify", checked, issues, lock, operationId}`.
- `vault recover [--yes]` previews recovery by default. JSON returns
  `{ok, action:"recover", mode, lock, operationId, decision, reason}`.
  Decisions are `none`, `cancel`, `commit` or `conflict`. Recovery never
  overwrites a skill or deletes a competing copy.

## Idle archival

The source build has two independent switches. Both default to off.
Start with counting alone. Add the second switch after reviewing local
selection history and pinning anything you access outside the router.

```yaml
vault:
  enabled: true
  usage_counters: true
  automatic_archival: true
  archive_after_days: 90
  pinned: [better-accessibility]
```

```sh
node dist/cli.js vault usage --json
node dist/cli.js vault archive --agent claude
node dist/cli.js vault archive --agent claude --yes --json
# Use the archiveId from the applied move for both commands below.
node dist/cli.js vault undo <archiveId>
node dist/cli.js vault undo <archiveId> --yes
```

Replace `<archiveId>` with the UUID before running the undo commands.
The policy chooses candidates when you run `vault archive`. There is no
background job. Omit `--agent` to consider all five roots. Preview and
apply each evaluate the current state. Use `--yes` only after reviewing
the scope. An applied move with candidates returns a batch UUID, stored
as optional `archiveId` on each corresponding manifest v1 and journal
entry. Undo uses the same configured vault even after the switches are
turned off. It verifies hashes, skips occupied paths and leaves unrelated
moves alone. After an interruption, recover first and check the manifest
for the batch ID. Normal `vault restore` is still available.

The counter records a selection per successful rank decision or admitted
hook hint, including required helpers. It cannot see use through a native
picker or a direct file read. A hint and a separate rank call may each
count. Diagnostics probes, catalog previews and explanations do not count.
Private state is best effort. Contention or an unsafe record can prevent
an increment without stopping routing. Inspect the preview before moving.

An idle candidate needs a matching recorded directory fingerprint and
SKILL.md digest, with a last selection at least `archive_after_days` old
(1–3,650 days, default 90). Unobserved folders, links, retained link
targets, pins and the router entry stay in place. The counter does not
track edits to every auxiliary file. The transfer hashes the full tree.
Idle status is rechecked under the counter lock before each transfer.
A concurrent selection or edit can interrupt an applied batch. Follow the
[recovery instructions](#if-a-transfer-stops) before retrying. Missing
history gives no candidates. Unsafe or malformed records stop
archival. Keep manually used skills pinned.

The owner-only `~/.hey-hi-hello/usage.json` holds at most 4,096 recent
records with ID, hashed location and directory identity, SKILL.md hash,
count and last selection time in milliseconds. No prompt, raw path or
session identifier is recorded there. Turning off counting stops updates.
To forget history, turn it off and remove that file after writers exit.

## Selection controls

The user configuration accepts optional `vault.pinned` (folder names) and
`vault.groups` (named lists of folder names). Both use the same exact names
as `vault move <id>`. Pins protect every matching native folder, including
explicit moves. Restore ignores pins. `--group <name>` replaces the ID or
`--all` on plan, move and restore. It can be combined with `--agent`.

`inventory --profile` applies the current approved project's scope filters.
`inventory --duplicates` adds an advisory `duplicates` array of scanner
collisions with the retained and shadowed paths and scopes. Both take the
usual inventory output flags and no stdin. They are separate views and
cannot be combined with one another or `--vault-id`. Neither deletes files.

## Using the source build

Run `npm run build` in the checkout. The checkpoint changes below are included in v1.3.1. For example, add these settings to your user `config.yaml`.

```yaml
vault:
  pinned: [accessibility]
  groups:
    design: [accessibility, typography]
```

```sh
node dist/cli.js inventory --duplicates --json
node dist/cli.js inventory --profile
node dist/cli.js vault plan --group design
node dist/cli.js vault move --group design --yes
node dist/cli.js vault verify
node dist/cli.js vault restore typography --agent claude
node dist/cli.js vault restore typography --agent claude --yes
```

Only `typography` can move in this example. Use the same agent filter
on restore to target a specific copy. A group restore includes all
matching manifest entries, even ones moved earlier. Inspect the preview
before applying. Pins also protect native targets reached through chains
of discovered links, including folders containing a nested target.
Unreadable native roots stop planning, moves and status reporting with
an error. Missing optional roots are ignored. Project ranking pins and global vault pins serve
different purposes. Project files cannot authorize global moves.

Vault pins protect folders from moves. Project pins guide ranking.
The [OpenCode essentials](PLAN.md#opencode-skills-on-demand)
govern description visibility separately. Moving an OpenCode link can
leave a shared copy discoverable.

A vaulted skill leaves its native folder. Restart the host to refresh
its catalog. If routing misses, the host may no longer see the skill.
A shared target can also affect another agent's links. Review the plan
across agents before moving shared skills. Routing never initiates a move.

A restore plans directories before links and follows link chains in
dependency order. When restoring just one agent would leave a shortcut
without a readable target, the shortcut stays vaulted with a failed
result. Restore the target first or preview `vault restore --all`.
The filter never authorizes restoring extra agents.

## If a transfer stops

1. Stop other vault writers. Run `node dist/cli.js vault verify` and
   `node dist/cli.js vault recover` using the same home and configuration.
   Use `--json` to compare operation IDs. A busy lock means wait for the
   writer. Only applied recovery can reclaim a stale lock.
2. Review the decision. `cancel` retains the matching source. `commit`
   reconciles the matching destination with the manifest, including when
   the manifest was already saved. `none` means no journal is pending.
   When the decision is safe, run `node dist/cli.js vault recover --yes`.
3. For `conflict`, preserve both paths, the journal, the manifest and any
   reported staging directory. Compare them before setting aside a
   competing or partial copy outside the skill roots. Restore missing data
   from backup if needed. Retry the preview when exactly one endpoint
   matches and the other manifest entries agree. Never clear a journal
   just to make the next command run.
4. Run `vault verify` again, then preview the remaining moves or restores.
   Recovery reconciles the completed transfers at the start of the pending
   group. Each completed destination and each remaining source must match
   its recorded hash. Missing, competing, staged or out-of-order copies
   require inspection. Earlier checkpoints stay committed. Retry remaining
   items separately. The reported operation ID identifies the first item
   in the pending group.

A restore that encounters a changed, missing or occupied path reports
`skipped` with a reason and retains its manifest entry. Inspect individual
results even on exit 0. Resolve unrelated files separately. Verification
also reports untracked children in each agent directory under the vault.

## Format, rollback and limits

The manifest remains v1. An applied operation backs up v0 as
`manifest.json.bak-*` before upgrading it. Preview and verification
read v0 in memory. Version 1.3.1 saves the first item separately, then
checkpoints up to 32 transfers at once. Before any transfer in the group,
it publishes a v2 `.transaction.json` with individual operation IDs, paths,
hashes and a digest of all other entries. It can recover older single-item
v1 journals. Finish recovery with this build before downgrading.
Discovery ignores internal `.hhh-stage-<uuid>` copies during recovery.
Status builds the original-path index once for all vaulted links.
Keep the vault and its backups private because they contain local paths.

Before downgrading, resolve any interrupted operation with the new CLI,
verify the vault and undo unwanted moves. v1.2.0 can read the v1 manifest.
It ignores the new lock, journal, pins and groups. Never run both versions
as writers. Restore a v0 backup only with its matching filesystem snapshot.
Remove the optional config keys when retiring the new controls.

- The lock coordinates writers using the same local vault and PID
  namespace. PID reuse can delay recovery. Avoid network shares, concurrent
  writes through different vault paths and external edits during transfers.
- Checks reject linked parents, unexpected paths and observed source
  replacements. Portable Node filesystem calls cannot exclude all races
  with uncooperative external writers. Use trusted, user-controlled roots.
- A cross-device directory copy stages beside the destination, checks
  content before publication and rechecks both trees before removing the
  source. Ordinary permission bits and modification times are copied where
  supported. Ownership, ACLs, extended attributes, hard-link relationships,
  special permission bits and exact timestamp precision are outside the
  guarantee. Windows junction behavior still needs device verification.
- This is process interruption recovery. Atomic replacement does not
  guarantee durability after power loss or disk failure. Keep backups.
