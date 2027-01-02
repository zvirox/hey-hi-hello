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

The labeled runs now print [aggregate selection losses](../../docs/VERIFICATION.md#adaptive-routing-p1-and-p2)
for each mode, including validation and repeated release comparisons.
Each missing required selection counts once. The report separates positions
beyond the selection window, missing top-five candidates, gaps of 1–5,
6–15 or 16+ points below the floor by retrieval channel, and policy
deferrals. A selection recovered outside the candidate window is reported
separately. The evaluator checks that losses plus selected requirements
equal the number of required labels. No per-prompt loss traces are printed.

`npm run eval:inventory` also runs [12 intent pairs](../eval/intent-development.json)
against the 28-skill development catalog. Each row has a required target,
a technical task, a prohibited rival and a negative control. Both skills
are prohibited on the negative case. Run `npm run eval:ablation` for the
enhanced result with the intent signal disabled. These development cases
do not count toward validation or blind results.

The [transfer cases](../eval/transfer-development.json) add 64 engineering
requests on 28 skills and 23 workflow requests on 32 untagged skills.
Each inventory also gets the same 32 negative requests. Count them once
per inventory and compare the modes separately. There are 119 distinct
prompts. These cases have required labels or an expected empty result.
Use the intent pairs above for explicit prohibited alternatives.
`npm run eval:inventory` checks the development thresholds. Append
`-- --model-home "$MODEL_HOME"` to include hybrid with a temporary model.
Keep validation and the repeated release set separate from these tests.

The [implicit development cases](../eval/implicit-development.json)
add 28 engineering and 19 workflow requests plus 20 shared negatives.
`eval:inventory` scores each catalog independently using the same gates.
These 67 unique prompts are development data. Each positive has one
required skill. Neither catalog counts toward frozen evaluation results.

The [scope cases](../eval/scope-development.json) add 41 engineering
requests and 20 workflow requests. Each positive row lists the required ID,
prompt and optional prohibited rival. Each catalog also gets the same 15
negatives, for 76 unique prompts across the two runs. These cases test
declined work, language exercises and competing operations. The evaluator
counts prohibited selections across the entire activation list, even past
the top five used for precision and recall.

The [specialist cases](../eval/specialist-development.json) add 100
technical requests and 30 negatives against the engineering inventory.
The [competing workflow cases](../eval/workflow-development.json) define
12 synthetic descriptions, 25 requests with a prohibited rival each and
six negatives. The evaluator writes and scans a disposable inventory for
that catalog. These two development sets share no prompts. Run both with
`npm run eval:inventory` and optionally append `-- --model-home "$MODEL_HOME"`
to include the offline model.

Validation and repeated release runs print an absolute PASS or HOLD per
mode. Their exit status still tests for regressions relative to baseline.
An unchanged prohibited pair can therefore leave the command green and
the absolute result on hold.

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

For the [cold startup comparison](results/v2-p8-cold-start.json), run
`node --import tsx tests/benchmarks/scale.ts --size 442 --full-cold --full-warm`
after building. Repeat with `--distinct`, then repeat both at 1,000.
Each full option expands that workload from 10 to 50 fresh processes.
The distinct variant cycles through 28 engineering and 32 workflow
templates, adds workspace-specific text and gives every tenth file
nested metadata. It tests header variation and fallback to full YAML.
The tasks and underlying templates repeat. Use labeled evaluations for
accuracy. The `coldScan` and `warmScan` fields summarize CLI scan times.
The corresponding `Other` fields subtract scanning and in-process
ranking from each wall time, leaving startup, output, exit and other
overhead. Percentiles of these components do not add up to total p95.

The [JSON startup comparison](results/v2-p8-json-startup.json) uses
the previous working tree as its control. Each catalog pairs 50 fresh
processes per build using the same prompt and index, alternating launch
order. It compares selections, deferrals, near misses, dependency issues
and context, and checks that the index timestamp stays fixed. The local
metadata sample is private. Use the scale commands below for reproducible
synthetic runs. The CLI parity tests also compare positional and stdin
calls with reordered options that go through Commander.

The [earlier warm-start study](results/v2-p8-warm-start.json) uses
`--full-warm` with each size and catalog above. The 50 warm invocations
reuse a validated disk index. Each of the ten cold invocations starts
with that index removed. The separate local metadata sample has no
published skill list or labels and measures latency only.

For the [P3 comparison](results/v2-p8-incremental.json), use
`node --import tsx tests/benchmarks/scale.ts --size 442 --full-warm` and
repeat at 1,000 skills. This runs all 50 prompts for the warm lexical CLI
measurement only. With ten samples nearest-rank p95 is the maximum.
The short runs remain in the report for comparison.

- **CLI cold and warm** by default each launch ten fresh `dist/cli.js rank --json`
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

## Blood intelligence experiment

The [approved design](../../docs/superpowers/specs/2027-01-02-blood-project-intelligence-design.md)
separates the C0 controls from the C1 process comparison. Run from a
disposable checkout on Linux with installed development dependencies, Node,
Blood 0.0.28 and an absolute `MODEL_HOME` pointing at an existing verified
MiniLM installation. Use only a scorer built from the reviewed sources.
None of these steps installs a model or registers a helper with a host.

```sh
set -eu
: "${MODEL_HOME:?Supply the verified temporary model home}"
work=$(mktemp -d)
mkdir "$work/scorer"
cp tests/benchmarks/intelligence/blood/*.blood "$work/scorer/"
(
  cd "$work/scorer"
  export XDG_CACHE_HOME="$work/cache"
  blood check
  blood test
  blood lint
  blood build -o "$work/score"
)
npm run build
lab=tests/benchmarks/intelligence
node_modules/.bin/vitest run tests/intelligence.test.ts
node --import tsx tests/eval/intelligence-controls.ts "$MODEL_HOME" > "$work/controls.json"
node --import tsx "$lab/parity.ts" "$work/score" > "$work/parity.json"
node --import tsx "$lab/profile.ts" "$MODEL_HOME" > "$work/profile.json"
node --import tsx "$lab/measure.ts" "$work/score" > "$work/timings.jsonl"
node --import tsx "$lab/report.ts" "$work" > "$work/results.json"
```

- **C0** keeps the 28-skill fixture catalog and the frozen comparisons
  separate. Each development family has three positives and one no-skill
  control. A fold contains the entire project, including both revisions
  and all package targets. Labels cover required, optional and prohibited
  IDs. One multi-operation request has two required skills. The reports
  count Hit@3 per positive, selected recall per required ID, precision
  across all selections through rank five and activations per negative.
  A prohibited selection on a negative can count toward both measures.
  These are grouped diagnostics without fitting or personal history.
- **C1** uses the weights and test cases in `intelligence/fixtures.json`.
  Each facet has its own numeric term ordinals. The helper receives an
  ASCII byte length, newline and one JSON payload, with a 1 MiB request,
  64 KiB reply and 50 ms deadline. The differential test compares
  probabilities within 0.000001, ordinal order, rounded scores, bands,
  evidence, exclusions and selector explanations. A timeout, malformed
  reply or mismatch fails the experiment. Production fallback stays
  outside this benchmark.
- **Timing** uses a temporary copy of the CLI with one scoring seam after
  lexical retrieval. Both variants build the same sparse shortlist of up
  to 30 matches using neutral project evidence. This extra work is included
  in the wall time. The current unmodified CLI is a separate control.
  Each of three rounds interleaves all three processes on 50 prompts and
  alternates scorer order. Compare every experimental selection, near
  miss, deferral, eligible count, activation (excluding its timestamp),
  context and dependency issue. Verify index modification time after
  every round. Report nearest-rank p50, p95 and p99 in milliseconds.
- **Stage probes** run separately on every fifth prompt. Boot ends at
  preload, imports and initialization end at rank entry. The outer
  interval includes process launch, output and teardown. Scoring includes
  serialization, process startup and response checks for Blood. Peak RSS
  covers Node only. Ten independent provider starts measure verification,
  tokenizer and runtime setup, session creation, first and repeated encoding.
  These overlapping measurements cannot be added to wall-clock results.
- **Decision** requires at least 30% lower whole-CLI p95 against equivalent
  TypeScript for both sizes and layouts, plus cross-platform parity and
  fallback. No semantic model runs in either timed scorer. For the
  [recorded measurements](results/blood-c0-c1.json), the helper stayed
  experimental. Use [verification notes](../../docs/VERIFICATION.md#blood-intelligence-controls-and-parity)
  for the scope and remaining gates.
