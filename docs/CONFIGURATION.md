# Configuration

Optional. A missing config file is not an error — every default below comes
from `src/config.ts`.

## Where the config is read from

`scan`, `rank`, and `config` read, in order:

1. `--config <file>` (CLI flag)
2. `HEY_HI_HELLO_CONFIG` (environment variable)
3. The platform default:
   - Linux: `$XDG_CONFIG_HOME/hey-hi-hello/config.yaml`
   - macOS: `~/Library/Application Support/hey-hi-hello/config.yaml`
   - Windows: `%APPDATA%\hey-hi-hello\config.yaml`

## Full reference

```yaml
safety:
  default_trust: unknown      # trusted | unknown | disabled
  strict_trust: false         # keep only trusted skills when ranking
  trusted_directories:        # nested skills inherit trust from the entry
    - ~/.agents/skills
  disabled_directories: []    # wins over trusted_directories
ranking:
  minimum_score: 55
  primary_limit: 5
```

| Key | Default | Enforced? | What it changes |
| :--- | :--- | :---: | :--- |
| `safety.default_trust` | `unknown` | Yes | Trust assigned to skills outside every listed directory |
| `safety.strict_trust` | `false` | Yes | When true, ranking keeps only explicitly trusted skills |
| `safety.trusted_directories` | `[]` | Yes | Directories (and everything nested under them) marked trusted |
| `safety.disabled_directories` | `[]` | Yes | Directories excluded from ranking; beats `trusted_directories` |
| `ranking.minimum_score` | `55` | Yes | Score floor for a selection |
| `ranking.primary_limit` | `5` | Yes | Default `--top` |
| `ranking.supporting_limit` | `3` | Parsed only | Phase 3 supporting-skill budget |
| `ranking.max_activated` | `8` | Parsed only | Phase 3 skill-count cap |
| `ranking.max_context_tokens` | `12000` | Parsed only | Phase 3 token budget |
| `ranking.strategy` | `bm25` | Parsed only | Reserved for Phase 3 hybrid retrieval |
| `vault.enabled` / `vault.path` | `false` / `~/.hey-hi-hello/vault` | Parsed only | Phase 1 vault |
| `mode` | `manual` | Parsed only | Phase 2 automatic routing |
| `visibility.*` | see `src/config.ts` | Parsed only | Phase 1 reporting verbosity |
| `privacy.*` | `false` | Parsed only | Phase 1 local debugging options |

"Enforced? = Parsed only" means the key is accepted and validated but has no
effect yet; the phase column says when it will.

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
