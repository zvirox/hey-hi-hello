# Security Policy

## Supported versions

`hey-hi-hello` is pre-1.0 (current release: `0.1.1`, published on npm), so
every `0.1.x` release is best-effort. Once `1.0.0` ships, the latest patch
release of the current minor version receives security fixes.

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

- **Private report:** use GitHub private vulnerability reporting on
  <https://github.com/zvirox/hey-hi-hello/security/advisories/new>.
- **Confidential email:** [zvirox@proton.me](mailto:zvirox@proton.me) — for
  sensitive reports you would rather not paste into a form.
- **General contact:** [info@zvirox.in](mailto:info@zvirox.in).

Include what you ran, the platform, the contents of any config file involved
(with `vault.path` rewritten if it points somewhere private), and the expected
behavior. Reports are acknowledged within 72 hours and get a fix or a public
disclosure decision within 30 days. We credit reporters in the fix commit unless
you ask otherwise.

## Threat model in one paragraph

`hey-hi-hello` reads local `SKILL.md` files, scores them against your prompt, and
can move those files between directories you already own. The risks that matter
are therefore local: a discovered path escaping the roots the user configured, a
config value (symlink follower, path escape, prototype chain) steering where
files are read or written, a hook that runs a hostile skill, and a prompt leaking
to somewhere off-machine. There is no server, no account, and no telemetry.

## Guarantees the code is expected to hold

- **Read-only discovery.** `scan` and `rank` write only to
  `~/.hey-hi-hello/index.json`. They never write to a skill directory, a project
  directory, or an agent's config directory, and they never delete anything.
- **Path containment.** Discovery resolves symlinks and canonicalizes roots;
  skills are only accepted inside configured roots, hard links are rejected, and
  skill files and YAML metadata have size and nesting limits. A project link
  cannot add an external discovery root. The index validates cached metadata
  and refuses a linked state directory.
- **Executable selection.** Installed entry skills and hooks use absolute local
  Node and CLI paths. `doctor` and `update` launch verified package entry
  points with literal arguments. Automatic hooks use the local install.
- **Hook failures preserve the submitted prompt.** A routing error exits `0`
  with an empty hint response. When opted in, private diagnostics record the
  host, outcome, duration, selected skill IDs, and a fixed error category.
  They exclude prompt text, session IDs, and workspace paths.
- **No network on its own.** hey-hi-hello never uses the network on its
  own. `update` talks to npm. The optional `model install --yes` fetches
  [seven pinned files](docs/MODEL.md) over HTTPS from huggingface.co,
  its *.hf.co download hosts and cdn.jsdelivr.net. It verifies byte lengths
  and SHA-256 before publishing the installation. The loader verifies
  files again before importing local code. Keep your home directory private.
  The verbatim-copied entry skill on a machine without
  hey-hi-hello installed falls back to a pinned
  `npx -y hey-hi-hello@<version>`, which downloads that exact version on
  first use.
  Ranking stays offline. Manual hybrid routing caches vectors of skill
  metadata, IDs and fingerprints in `~/.hey-hi-hello/vectors.json`.
  Treat these as sensitive. Query embeddings and prompts stay in memory.
  `model remove --yes` deletes the model and vector cache.
  `privacy.external_embedding_api` and `privacy.store_prompt_content` exist for
  forward compatibility and are **not implemented**: `doctor` reports them as
  requests, and both are refused rather than silently ignored.
- **Local selection history.** Optional vault counters store skill IDs,
  fingerprints, counts and timestamps in a bounded private file. Keep it
  private. See [retention and reset](docs/VAULT.md#idle-archival).
- **Opt-in, reversible mutations.** Vault move, restore, archive and undo
  preview by default and require `--yes` for transfers. They journal moves,
  verify hashes and refuse occupied destinations. Routing never moves files. Hook installs back up
  first (Claude Code `settings.json`, Codex `hooks.json`, and Antigravity
  `hooks.json` are copied before merging; a replaced OpenCode plugin
  directory is renamed aside, never deleted). Hook routing is
  scoped by host, workspace, and session. Identical prompts are deduplicated
  by hash, and concurrently admitted hints share the same cap. The hook also
  honors the user's strict trust setting.
- **Config is treated as untrusted input.** It is parsed with `zod`, capped at
  64 KB, and reserved JavaScript object keys are rejected before parsing so a
  config file cannot reach the prototype chain.

## Trust model

Trust comes from where a skill lives, not what it claims. `trusted_directories`
marks a directory and everything under it; `disabled_directories` wins over it;
everything else is `unknown`. Trust gates privilege — script approval, admitting
custom directories under `strict_trust` — never visibility: unknown skills are
labeled and still ranked. `safety.execute_skill_scripts_automatically` defaults
to `false`, and there is no path that executes a skill's code today.

## Known limitations, stated plainly

- Windows and macOS run in CI on every push, but nobody has installed the
  package on a real Mac or Windows machine yet.
- The `npx skills add` install path is untested; `npm install -g
  hey-hi-hello` is the verified path.
- The Phase 2 adapters that would report per-agent activation status are not
  built; support is reported as manual fallback rather than assumed.
- The Claude Code hook merges into `~/.claude/settings.json`. A backup is written
  next to it first, and other settings are preserved, but the file is still
  edited by us, so point that same trust at whatever else edits that file.

## Hardening notes for contributors

Keep `docs/ARCHITECTURE.md` section on safety and `docs/CONFIGURATION.md` in sync
with any change that touches paths, trust, or the hook. New prompts must keep the
fail-closed non-TTY guard, and new outputs must not print prompt content unless
the user asked for it.
