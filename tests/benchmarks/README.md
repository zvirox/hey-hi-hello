# Ranking benchmarks

The curated evaluation measures ranking quality on 50 prompts. The
[V2-P3 scale benchmark](#v2-p3-scale-benchmark) measures latency and resource
use as the inventory grows.

Run it:

```sh
npm run benchmark   # builds dist, then scores tests/benchmarks/prompts.json
```

## Updating published measurements

Use `npm run benchmark:record` on an idle machine. Review
[curated-v1.json](results/curated-v1.json) for the timestamp, runtime, CPU,
memory, dataset hashes and method. Hit@3 uses a zero score floor. Empty
results and false activations use production settings. In-process p95 uses
nearest rank. Cold latency is the median of three new CLI processes with
the index removed before each run.

[evaluation-v1.json](results/evaluation-v1.json) contains separately recorded
results from the [verification log](../../docs/VERIFICATION.md). Recording
the curated benchmark does not run a blind evaluation or update that file.
After reviewing new evaluation evidence, update the corresponding values
and chart together. Run `npm run metrics:write` to refresh the README and
hero, then `npm run metrics:check` to detect drift without new timings.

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

## Historical scaling decisions

- **Local semantic embeddings:** the benchmark's curated prompts score
  Recall@5 99% with the keyword scorer, so recall does not lag there.
  The known gap is messy-phrasing *coverage* (validation set 50%, with
  empty results under the score floor), which embeddings could narrow —
  at the cost of a model download/runtime dependency that conflicts
  with the zero-native-dependency and no-network-on-its-own invariants.
  **Decision (2026-12-08): not adopted.** Revisit trigger: validation
  top-3 still below 50% after keyword-side tuning, or inventories where
  curated-prompt Recall@5 drops below 85%.
  The [V2-P3 experiment](../../docs/VERIFICATION.md#v2-p3-hybrid-evaluation-on-linux)
  now uses a separate optional download and portable WebAssembly.
- **`node:sqlite` cache:** the trigger is inventories over ~1,000 skills;
  the reference inventory is 275. **Not triggered**; the JSON index is
  sufficient at this scale.

## V2-P2 evaluation

The V2 labeled prompts add development and validation splits by intent family
and measure candidate recall separately from the score floor and budgets.
Run `npm run eval:ablation` for the per-domain and signal comparisons. The
separate public-description blind set is reserved for `npm run eval:blind`
at a release gate. [V2-P2 results and methodology](../../docs/VERIFICATION.md#v2-p2-lexical-evaluation-on-linux)

Only `eval:development` prints a [breakdown of required misses](../../docs/VERIFICATION.md#development-selection-misses).
It counts each missing required skill once and reports selections recovered
from outside the first five candidates separately. The breakdown is omitted
from validation and blind runs.

## Negative development controls

`npm run eval:negatives` tests 80 [development prompts](../eval/negative-controls.json)
against the 28 synthetic skills. Every prompt should produce an empty selection.
`npm run eval:development` prints this same report after the original split,
with separate denominators. For real hybrid results, append
`-- --model-home "$MODEL_HOME"` to either command. Use a temporary home with
the [verified model](../../docs/MODEL.md) already installed.

Each group has ten distinct requests. One prompt can activate several skills.
The report counts that prompt once for false activation and checks every
selected skill against the recorded errors for that mode. A new prompt/skill
pair fails the run even when another error disappeared. A successful run
means no additional errors against those bounds. The 5% target is evaluated
separately. Retire fixed errors from the bounds when a fix lands.

The ten writing prompts in `quoted-technology` each have a
[technical counterpart](../eval/technical-counterparts.json). Each one
must select its target skill in the first three results. A pair passes
when the writing request also returns an empty selection. Technical
requests are counted separately from the 80 negatives. Both files have
SHA-256 checks. The test suite checks the pairing and compares normalized
prompts against the non-blind datasets.
See [results and limitations](../../docs/VERIFICATION.md#v2-p3-writing-and-technical-requests).

## V2-P3 scale benchmark

Run from the repository root. The default run uses lexical ranking only.
For hybrid measurements, point `--model-home` at a temporary directory under
the system temp directory with the verified optional model already installed.
The benchmark never installs or downloads anything.

```sh
npm run benchmark:scale
npm run benchmark:scale -- --model-home "$MODEL_HOME"

# After building, run one size and emit just its JSON result.
node --import tsx tests/benchmarks/scale.ts --size 442 --model-home "$MODEL_HOME"

# Measure fresh CLI processes with cached vectors and a new model session each time.
npm run benchmark:scale -- --hybrid-cli --size 1000 --model-home "$MODEL_HOME"
```

`--hybrid-cli` runs a separate workload. It copies only the seven verified
model files into the disposable home, times a full `index rebuild`, then
launches a fresh CLI for each of the first 20 curated prompts. Each run
includes startup, model verification, inference and exit. The benchmark
fails on fallback, a model revision mismatch, or incomplete vector reuse.
See the [paired comparison](../../docs/VERIFICATION.md#v2-p3-calibration-and-cli-latency).

Each size runs in a fresh Node process with its own temporary HOME and working
directory. The harness cycles through the 28 sorted synthetic fixtures in
`tests/eval/skills`, appending a sequence number to each directory and
frontmatter name. It checks the resulting IDs and index size, runs the built
CLI, then removes the temporary inventory and caches. The model home supplies
only the encoder files. All vector writes go to a separate temporary home.

The output has one JSON line per inventory. Latencies are wall-clock
milliseconds, summarized by nearest-rank p50, p95 and p99. Each ranking
measurement also counts empty selections. Repeated descriptions create ties
and the artificial IDs change name matching, so these counts describe the
workload and cannot establish ranking quality.

- **CLI cold and warm** each launch ten fresh `dist/cli.js rank --json`
  processes using every fifth entry of `prompts.json`, starting at the first.
  Cold removes the metadata index before each call. Warm keeps the index
  and checks that it was never rewritten. Neither clears the OS file cache.
- **Lexical rebuild** times ten in-process scans that parse the files and
  write a new index. **Warm** times cached scan plus default budgeted ranking
  for all 50 prompts after one warm-up. **Rank only** reuses pre-scanned records.
- **Concurrent hooks** use five batches of four simultaneous
  `hook --agent claude` processes, each with a distinct session ID and the
  same accessibility request on stdin. Timings cover individual invocations
  from launch through exit. Every hook must return an accessibility fixture
  hint. This checks CLI routing under load without running an agent.
- **Hybrid** times provider loading separately, including module imports and
  verification. With that provider resident, each query includes a cached
  metadata scan and `rankHybrid`. Cold starts with an empty vector cache for
  each of the first three prompts. Warm runs all 50 with cached skill vectors.
  A final single query forces a full vector rebuild. The harness checks actual
  hybrid retrieval and exact embedded and reused counts on every query.
  These timings exclude CLI worker startup and host deadlines.

### Linux scale measurements on 2026-12-12

Node 26.15.0 on Linux 7.3.8-1-cachyos x64, Intel Core i5-1155G7
at 2.50 GHz, 8 logical CPUs and 11,702 MiB RAM. The [optional provider](../../docs/MODEL.md)
used MiniLM revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`,
ONNX Runtime Web 1.22.0 and Tokenizers 0.2.0. The model files added
102,250,131 bytes. This was a shared machine with concurrent tests, so
these numbers describe one run. They cannot isolate changes in startup costs.

Times are p50 / p95 / p99 in milliseconds. Small samples often make the
last two percentiles equal to the maximum. Cold hybrid includes building
the vectors. Warm hybrid excludes model loading. A fresh CLI always loads
the model again. See [CLI timings](../../docs/VERIFICATION.md#v2-p3-hybrid-evaluation-on-linux).

| Skills | Lexical cold CLI | Lexical warm CLI | In-process lexical warm | Concurrent hooks | Hybrid cold | Hybrid warm |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 134 | 221.92 / 510.19 / 510.19 | 111.37 / 203.93 / 203.93 | 9.91 / 21 / 25.91 | 254.11 / 301.78 / 318.09 | 11879.86 / 12656.1 / 12656.1 | 47.57 / 75.32 / 87.35 |
| 442 | 263.18 / 348.36 / 348.36 | 136.64 / 210.81 / 210.81 | 26.87 / 58.05 / 69.69 | 297.67 / 320.58 / 330.72 | 42920.15 / 44830.01 / 44830.01 | 158.8 / 336.49 / 469.67 |
| 1000 | 1128.43 / 1670.75 / 1670.75 | 453.66 / 822.84 / 822.84 | 196.96 / 353.09 / 419.89 | 400.15 / 421.69 / 423.25 | 68321.27 / 81418.17 / 81418.17 | 205.36 / 325.57 / 482.91 |

| Skills | Metadata rebuild ms | Model load ms | Vector rebuild ms | Index bytes | Vector bytes | Peak RSS MiB before / after hybrid |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 134 | 19.26 / 106.69 / 106.69 | 1392.97 | 9259.12 | 87,287 | 1,093,061 | 119 / 649.2 |
| 442 | 65.35 / 135.25 / 135.25 | 1483.63 | 47809.41 | 288,884 | 3,605,390 | 215.3 / 679.5 |
| 1000 | 449.96 / 873.64 / 873.64 | 1510.54 | 66278.96 | 653,648 | 8,158,156 | 240.7 / 728.4 |

RSS is the high-water mark of the benchmark process, excluding child processes.
All 60 hook invocations returned a matching hint. Empty counts for the
50 warm in-process queries are shown in inventory order (134, 442, 1,000).

- Lexical — 19, 21, 21.
- Hybrid — 17, 17, 17.
