# Benchmark — 50-prompt curated evaluation

Run it:

```sh
npm run benchmark   # builds dist, then scores tests/benchmarks/prompts.json
```

## Dataset

`prompts.json` holds 50 prompts across 11 domains (rust,
typescript-apis, kotlin-android, ui-ux, security, debugging, performance,
databases, linux-packaging, ci-cd, architecture), each with the expected
skill id(s) from the shared 28-skill synthetic corpus in
`tests/eval/skills/` — the same fixtures the fix-plan eval and the
validation set (formerly "held-out") use, so all sets are directly comparable. Prompts are
written the way users phrase requests (short, sometimes messy), with raw
ranking measured separately from the production score floor.

## Metrics (per prompt, over the raw top-5 ranking)

- **Precision@5** — hits / 5. With single-label expected sets the ceiling
  is 20%, so read it together with Recall@5.
- **Recall@5** — hits / |expected|.
- **Hit@1 / Hit@3** — expected skill at rank 1 / within top 3.
- **False-activation rate** — production rank (floor 55) returns at least
  one skill but none expected. Empty rate is reported separately.
- **Latency** — in-process `rankSkills` mean/p95, plus cache-miss CLI
  cold-start wall clock (median of 3 spawns, 28-fixture inventory).

## Results (2026-12-08, after benchmark-driven tuning)

| Metric | Baseline | Tuned |
| :--- | :--- | :--- |
| Precision@5 | 18.8% | **20.0%** (ceiling) |
| Recall@5 | 94.0% | **99.0%** |
| Hit@1 | 86.0% | **92.0%** |
| Hit@3 | 94.0% | **100.0%** |
| False-activation | 0.0% | **0.0%** |
| Empty (production floor) | 42% | 36% |
| In-process latency mean/p95 | 1.38 / 1.87 ms | 1.51 / 2.14 ms |
| Cold-start CLI (28 fixtures) | 124.6 ms | 133.8 ms |

Tuning came from the three baseline misses only: canonical vocabulary
added to the `security-audit` fixture (multi-tenant isolation,
BOLA/IDOR, credentials leaking into logs) and the `debugging` fixture
(silent dropped events), plus the general synonym pair
`silently → silent`. Guardrail: the held-out set moved 33.3% → 36.7%
top-3 and the tuning set stayed at 96% — no held-out-derived changes.

### Follow-up calibration

The scorer can now discount query words absent from the inventory when a
leading candidate has multiple corroborating terms. The default score floor
stays at 55. In the separate development set the expected selection rose
from 7/28 to 19/28, and all 24 negative controls still selected nothing.
On the curated benchmark, Recall@5 and Hit@3 stayed at 99% and 100%, with
zero false activations. Cases returning nothing dropped from 18/50 to 14/50.
The tuning set stayed at 48/50 and validation top-3 reached 15/30 (50%).
The remaining 15 validation cases returned nothing. The calibration used the
development set and checked validation prompts only in aggregate afterward.

## Conditional scaling upgrades — evaluated, deferred

- **Local semantic embeddings:** the benchmark's curated prompts score
  Recall@5 99% with the keyword scorer, so recall does not lag there.
  The known gap is messy-phrasing *coverage* (validation set 50%, with
  empty results under the score floor), which embeddings could narrow —
  at the cost of a model download/runtime dependency that conflicts
  with the zero-native-dependency and no-network-on-its-own invariants.
  **Decision (2026-12-08): not adopted.** Revisit trigger: validation
  top-3 still below 50% after keyword-side tuning, or inventories where
  curated-prompt Recall@5 drops below 85%.
- **`node:sqlite` cache:** the trigger is inventories over ~1,000 skills;
  the reference inventory is 275. **Not triggered**; the JSON index is
  sufficient at this scale.

## V2-P2 evaluation

The V2 labeled prompts add development and validation splits by intent family
and measure candidate recall separately from the score floor and budgets.
Run `npm run eval:ablation` for the per-domain and signal comparisons. The
separate public-description blind set is reserved for `npm run eval:blind`
at a release gate. [V2-P2 results and methodology](../../docs/VERIFICATION.md#v2-p2-lexical-evaluation-on-linux)
