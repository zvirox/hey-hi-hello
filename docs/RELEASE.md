# Release validation, migration and rollback

Use this guide for the source checkout. The [verification log](VERIFICATION.md#v2-p7-release-validation-on-linux)
records observed results. The [roadmap](PLAN.md) tracks the outstanding gates.

## Reproduce the checks

Use a clean checkout with Node 24 and npm. Run these commands from the project root.

```sh
npm ci
npm run check
npm audit --omit=dev
npm run release:verify
```

`release:verify` runs `release:pack` then `release:smoke`. Neither publishes.
The pack step checks the lockfile, engine floor, entry version and npx pin,
builds twice with a clean dist and compares both SHA-512 digests and file lists.
It requires all three runtime entry points and allows only bundled JS, source
maps, the package manifest, license, README and entry skill. Review the
ignored `release-evidence/package-report.json` for the archive size, files,
toolchain, integrity and locked production dependencies with versions, licenses
and integrity. This inventory describes the lockfile. Consumer installs can
resolve different versions within the published dependency ranges.

To test an existing archive, put the tested tarball and package report in
`release-evidence/` at the same checkout revision. Run `npm run release:smoke`
without rebuilding. Set `HHH_EXPECTED_INTEGRITY` to the original build job's
SHA-512 value to check the pair independently. Each successful run writes
`smoke-<platform>-<node>.json`. Count only reports matching the build digest.

- npm may download dependencies and the integrity-pinned 1.3.0 rollback
  package. Installs use a temporary prefix with lifecycle scripts disabled.
- The drill checks the npm shim, direct CLI, entry refresh, mixed-case
  `sKiLl.Md`, Unicode and spaces, four hook registrations, five event fixtures,
  model preview and lexical fallback. It removes hooks and the package,
  preserves an unrelated Codex hook and project skill, then exercises
  1.3.0 → candidate → 1.3.0 with refresh and cleanup.
- The temporary profile uses custom `CODEX_HOME` for hooks and `XDG_CONFIG_HOME`
  for the OpenCode plugin. These checks do not relocate the global skill roots.
- An in-process guard blocks TCP connects, UDP sends and fetch in the direct
  CLI calls. npm runs separately. This check cannot prove OS-level isolation.
- For the opt-in model drill, run `npm run release:smoke -- --model`.
  Only the explicit model installation bypasses the CLI guard. The drill
  verifies status, rebuilds the index, checks hybrid routing, removes the model
  and checks lexical fallback again. It writes a separate report ending in `-model.json`.

## Platform and host evidence

| Gate | Linux, Windows and Intel macOS |
| --- | --- |
| Full suite with Vitest 5 | Node 22.x, 24.x and 26.x |
| Same packed CLI without development dependencies | Node 20.12.0, 22.x, 24.x and 26.x |

CI builds on Ubuntu with Node 24. The smoke jobs download the same
`tested-package` artifact and upload individual reports. Inspect failures
in path resolution, Windows junctions, permissions and executable discovery
on the relevant OS. Record actual device installs separately with OS, CPU,
Node/npm, package digest and cleanup results. macOS and Windows device
checks remain deferred. The optional model download is a separate drill.

For live checks, start with a disposable client profile and a known local
skill. Follow the [host matrix](ACTIVATION.md#host-support) and
[probe commands](VERIFICATION.md#reproduce-with-disposable-profiles).
Record the client version, hook approval, prompt, expected ID, observed hint
and any native load evidence separately. Restart after removing hooks and
verify that no hint appears. Use the [manual Grok Build procedure](ACTIVATION.md#host-support)
for the manual adapter. Keep the OpenCode pilot off outside an approved test.

## Upgrade and downgrade

For a global npm installation, record the current version, back up the
configuration, vault and host registrations, and run `hey-hi-hello vault verify`
before changing versions. Resolve any incomplete transfers first. Replace
`VERSION` with the exact target version.

```sh
npm install -g hey-hi-hello@VERSION
hey-hi-hello --version
hey-hi-hello init --refresh
hey-hi-hello doctor
hey-hi-hello vault verify
```

Restart clients and review changed hook commands in Codex. Refresh updates
recognized registrations. Inspect reported skips before relying on routing.
No new opt-in feature needs to be enabled during migration.

For rollback, first disable any [OpenCode pilot](CLI.md#temporary-opencode-pilot)
using the newer CLI. Undo any idle archive batches or restore vaulted skills
that the older client cannot manage using the [vault guide](VAULT.md).
Stop if verification fails. Repeat the commands above with the previous
known-good version. Never edit a newer manifest to force a downgrade.
The automated rollback uses a synthetic profile with no user vault.

## Remove a global installation

Restore any skills you need available directly to the host first. If desired,
remove the optional model with `hey-hi-hello model remove --yes`. Remove only
the hooks you installed, then uninstall the package.

```sh
hey-hi-hello init --hook claude --remove
hey-hi-hello init --hook codex --remove
hey-hi-hello init --hook opencode --remove
hey-hi-hello init --hook antigravity --remove
npm uninstall -g hey-hi-hello
```

Restart the hosts. npm leaves generated entries, user skills, configuration
and vault data outside the package. Review leftover entries for stale CLI
paths. Preserve user edits and vault backups.

## Publish only after approval

Run **CI** for validation only. The **Release** workflow can publish,
including when manually dispatched. It calls CI with read-only permissions,
then verifies the tested archive digest again before npm trusted publishing
with provenance. Check the release tag against the package version and
review [channel guards](DISTRIBUTION.md#recurring-release). After publication,
compare `npm view hey-hi-hello@VERSION dist.integrity` with the build report,
verify the registry provenance and dist-tag, and record the run URL.
