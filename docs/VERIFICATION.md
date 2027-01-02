# Verification notes

Each entry identifies the environment and the scope of the evidence.
The maintainer deferred clean installs on physical Macs and Windows PCs.
GitHub-hosted runners exercise those operating systems using disposable profiles.

## Blood intelligence controls and parity

2 January 2027 · Linux x64 · Node 26.15.0 · Blood 0.0.28. **Blood adoption and V2-P8 release remain on hold.** The approved [C0–C6 plan](PLAN.md#blood-project-intelligence)
opens measurement and a disposable prototype. Production code, the 55
floor, eligibility, host configuration, skill visibility and learning
remain unchanged. See the [aggregate report](../tests/benchmarks/results/blood-c0-c1.json)
and [reproduction steps](../tests/benchmarks/README.md#blood-intelligence-experiment).

### C0 development controls

The control is the working source at base `ea45183` with pre-existing
local changes. The report fingerprints source, built JavaScript, CLI,
scorer, fixtures and model revision. Source and dependency files were
compared against the pre-work backup. The frozen comparisons remain
separate from this new development collection. A clean rebuild reproduced
the CLI and full JavaScript fingerprints.

Thirty families cover 90 positive requests, 91 required skill judgments and 30
negative requests. The seven folds keep related operations, both revisions
of each project and both packages of the mixed workspace together.
A second review identified two similar review tasks and an ambiguous
layout judgment. The final set replaces one family with Android build
repair and narrows localization to plural rules. Cross-facet conflicts
and overlapping task groups now fail validation. No training, history,
personal catalogs or project enrollment were involved.

| Mode | Hit@3 | Required recall@5 | Selected precision@5 | Negative activations | Prohibited pairs | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 50/90 | 50/91 | 50/56 | 4/30 | 4 | 65/120 |
| enhanced | 84/90 | 85/91 | 85/92 | 5/30 | 5 | 30/120 |
| hybrid | 84/90 | 85/91 | 85/92 | 5/30 | 5 | 30/120 |

Miss counts reconcile to all 91 required judgments per mode. The report
breaks them down by selection stage and gives each fold's totals.
A negative activation can also be a prohibited pair. These exploratory
results measure the existing routers. The Blood prototype has no learned
weights and these scores cannot establish its accuracy.

### C1 scorer and whole CLI

The numeric differential test passed 106 requests with 1,687 rows.
Maximum probability error was zero at nine decimal places. Orders,
rounded scores, bands and reason codes matched. Two facet inputs also
matched on permitted and excluded selector results, including explanations.
The helper rejected 14 malformed inputs. Tests cover unrelated fields,
incorrect nonces, row ordering, incomplete replies, timeout and a late
successful reply. The trial rejects failures. Fallback remains unmeasured.

The comparison used 600 pairs of fresh experimental CLI processes and
600 separate unmodified CLI controls. Each round used all 50 prompts in
alternating order with a stable warm index. The experimental CLI adds
sparse feature extraction after lexical retrieval. The control gives
context for that extra work. Only the two experimental paths implement
the same algorithm. Their decisions matched across all pairs, ignoring
activation timestamps. No timed path invoked MiniLM.

| Catalog | Current CLI | TypeScript trial | Blood trial |
| --- | ---: | ---: | ---: |
| 442 repeated | 248.95 | 286.47 | 305.35 |
| 442 varied | 110.60 | 165.24 | 141.91 |
| 1,000 repeated | 134.91 | 181.71 | 158.85 |
| 1,000 varied | 113.54 | 137.66 | 199.79 |

Each cell is the median of three round p95 values in milliseconds. The
report includes all rounds and nearest-rank p50/p95/p99. Timing varied
substantially on this host. Diagnostics ran separately from the timed
comparisons. Blood improved the median round p95 by 14.1% on 442 varied
skills and 12.6% on 1,000 repeated skills. It was slower on the other
two catalogs. None met the required 30% reduction.

Across four catalog probes the median scoring step took 0.37–0.54 ms
in TypeScript and 2.19–3.17 ms with the Blood helper including transfer.
The helper executable occupied 252,416 bytes. Peak memory figures cover
the Node process only. Ten fresh MiniLM processes spent a median 88.72 ms
verifying files, 38.01 ms loading the runtime and tokenizer, and 376.82 ms
creating a session. First encoding took 44.54 ms and repeated encoding
13.85 ms. Session creation is the largest measured setup cost.

### Validation and remaining evidence

- Blood check, two native tests, lint and a temporary build passed.
  The ten focused TypeScript tests include the review regressions.
  A second run reproduced the grouped control report byte for byte.
- The package link test caught two relative README links. Both now use
  portable GitHub links. The rerun passed 630 tests in 28 files with
  two skipped. Type checking, lint and README metrics passed.
- Development, ablation, inventory, negatives and validation ran with the
  verified local model. Both opt-in modes left all 80 supplemental
  negatives empty. These differ from the 30 new negative controls above.
- Hybrid validation matched the prior control exactly on Hit@3 (55/80),
  required recall (46/78), precision (55/64), negative activation (1/32),
  prohibited pairs (zero) and empty results (48/112). All three modes
  remain on hold. Hybrid needs 13 more hits and 21 more required
  selections to meet the 85% floors.
- Offline Linux package verification produced two identical builds
  with 81 files and nine runtime dependencies. Clean install, offline
  routing, host events, hook removal, upgrade from 1.3.0 to 1.3.1,
  rollback, refresh and uninstall passed. No native helper was packaged.

Keep Blood isolated. No native distribution, fallback integration, live
metadata benchmark, cold or partial invalidation study, low-memory trial
or cross-platform parity is claimed here. A stable machine is needed for
a tighter timing comparison. Fresh blind tasks, project-scope approval,
consented learning data and rollout checks remain future gates. The
repeated release evaluation is reserved for a frozen candidate.

## Workflow selection and JSON startup

**2027-01-02 · Linux x64 · Node 26.15.0 · local source.** Both opt-in
modes cleared the absolute targets on the repeated release set. Both
removed the two prohibited selections from the [prior evaluation](#requested-work-and-warm-startup).
**Release stays on hold.** Validation Hit@3 and selected required recall
remain under 85%. Baseline is unchanged and remains the default.

### Frozen quality results

| Split and mode | Candidate recall@5 | Hit@3 | Precision@5 | Required recall@5 | Negative activations | Prohibited | Empty | Absolute |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Validation baseline | 66/78 | 31/80 | 31/41 | 28/78 | 4/32 | 3 | 71/112 | HOLD |
| Validation enhanced | 71/78 | 53/80 | 53/62 | 44/78 | 1/32 | 0 | 50/112 | HOLD |
| Validation hybrid | 75/78 | 55/80 | 55/64 | 46/78 | 1/32 | 0 | 48/112 | HOLD |
| Repeated release baseline | 24/27 | 13/27 | 13/16 | 13/27 | 0/5 | 2 | 16/32 | HOLD |
| Repeated release enhanced | 25/27 | 23/27 | 23/25 | 23/27 | 0/5 | 0 | 7/32 | PASS |
| Repeated release hybrid | 26/27 | 24/27 | 24/25 | 24/27 | 0/5 | 0 | 7/32 | PASS |

Hybrid validation gained four hits and two required selections. Precision
rose from 85.0% to 85.9%. An intermediate candidate activated two of 32
negatives. The added development controls distinguish writing a technical
guide from referring to one. The final candidate activated one negative
and introduced no new negative requests or prohibited pairs against baseline.

To reach 85%, hybrid needs **13 more hits** and **21 more required
selections** on validation. Of 32 missed requirements, three fell outside
the candidate window, two were deferred because the facet was covered and
27 fell below the floor. Twenty missed by at least 16 points, six by 6–15
points and one by 1–5 points. Candidate recall of 75/78 measures retrieval
before selection. Lowering the minimum by five would address at most one
of these score gaps and would risk additional false activations.

On repeated release, hybrid gained three hits and three required selections.
It missed one required skill outside the candidate window and two below the
floor. Both opt-in modes left all five negatives empty. Only the final
candidate ran on this set in this round. This is a repeat comparison.
Collect a separately authored blind evaluation before promotion.

### Development evidence

The [workflow catalog](../tests/eval/workflow-development.json) contains
12 synthetic descriptions with overlapping products and operations.
It tests replying to feedback versus repairing checks, comparing sources
versus saving notes, browser use and visual tasks. The [specialist
set](../tests/eval/specialist-development.json) adds 100 requests and 30
negatives against the 28 engineering skills. The control ran the expanded
harness against the prior working tree. The comparison keeps the same
55 minimum, semantic mapping, trust rules and selection limits.

| Catalog and mode | Hit@3 and required recall before → after | Precision before → after | Negative activations before → after | Prohibited before → after |
| --- | ---: | ---: | ---: | ---: |
| Workflows enhanced | 22/25 → 25/25 | 22/28 → 25/27 | 0/6 → 0/6 | 6 → 0 |
| Workflows hybrid | 21/25 → 25/25 | 21/26 → 25/25 | 0/6 → 0/6 | 5 → 0 |
| Specialist enhanced | 39/100 → 99/100 | 39/46 → 99/99 | 1/30 → 0/30 | 0 → 0 |
| Specialist hybrid | 45/100 → 99/100 | 45/52 → 99/99 | 1/30 → 0/30 | 0 → 0 |

The remaining specialist miss combines a request to skip a build with a
request to reuse dependencies. The leading refusal masks the whole clause.
The scope engineering set improved from 40/41 to 41/41 in both modes.
Both reached 105/108 Hit@3, 105/107 precision and 104/107 required recall
on the original development split. Removing topic evidence reduced enhanced
hits to 56/108. Removing intent evidence reduced hits to 103/108. All 80
supplemental negatives stayed empty and the ten technical counterparts
still matched in both modes. The large difference between development and
validation limits what these development gains establish.

### Warm JSON ranking

The [measurements](../tests/benchmarks/results/v2-p8-json-startup.json)
compare the prior working tree and this build on an i5-1155G7. The
common JSON rank calls defer Commander and share the full rank action.
Each pair used two fresh Node processes, identical prompts and the same
warm index. Launch order alternated. Index timestamps stayed fixed.
Selections, deferrals, near misses, dependency issues and context matched
in all 250 baseline pairs. The local sample contains reconstructed
metadata only. No personal skill content appears in the results.

| Catalog | Skills | Median ms control → candidate | p95 ms control → candidate | Candidate p99 ms | Empty |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repeated | 442 | 77.61 → 68.95 | 98.88 → 90.11 | 97.11 | 21/50 |
| Repeated | 1,000 | 90.81 → 85.32 | 100.43 → 91.82 | 204.86 | 21/50 |
| Varied | 442 | 73.20 → 66.39 | 78.65 → 72.42 | 72.57 | 19/50 |
| Varied | 1,000 | 92.62 → 86.20 | 106.44 → 99.71 | 108.46 | 21/50 |
| Local metadata | 442 | 80.38 → 71.52 | 87.62 → 80.13 | 88.94 | 30/50 |

Both paired 1,000-skill catalogs met the 100 ms p95 objective. Only the
varied 442-skill catalog met 75 ms. The repeated 1,000-skill catalog
had a 204.86 ms outlier. In separate scale runs on repeated templates,
warm p95 was 75.77 ms at 442 and 97.11 ms at 1,000. Cold p95 was 106.69
and 144.66 ms. Concurrent hook p95 was 134.14 and 148.41 ms respectively.

The separate 442-skill hybrid run reused all vectors. Over 20 fresh
processes it took 816.34 ms median and 1,035.88 ms p95. In a second
comparison alternating the prior and current builds over the same 20
prompts, median fell from 711.70 to 697.30 ms and p95 rose from 755.59
to 774.78 ms. The ordered selection IDs agreed on all 20 pairs. Each
run had eight empty results. The explicit `--strategy hybrid` command
uses Commander. These measurements show no consistent hybrid speedup.
The 500 ms objective is still open and the one-second limit was exceeded
on the standalone run.

### Local verification

- `TMPDIR=/var/tmp npm run check` passed type checking, lint, README
  metrics, the build, 620 tests across 27 files and lexical inventory
  checks. Two tests were skipped. The new CLI parity tests compare
  reordered options, stdin, explicit requests and errors. They verify
  event timestamps and ignore wall-clock differences.
- `eval:development`, `eval:ablation`, `eval:inventory`, `eval:negatives`,
  `eval:validation` and `eval:blind` completed with the pinned temporary
  MiniLM model. Frozen fixture hashes passed. Both comparison commands
  passed their relative checks. Validation remains below the absolute gates.
- Offline `npm run release:verify` in a disposable Linux checkout produced
  two identical builds with 81 files and nine runtime dependencies. Clean
  installation, offline routing, event delivery, interruption recovery,
  restoration of original bytes, hook removal, upgrade from 1.3.0 to
  1.3.1, rollback, refresh and uninstall passed. No publication or hosted
  release workflow ran.

## Requested work and warm startup

**2027-01-02 · Linux x64 · Node 26.15.0 · local source.** Keep the release
on hold. Hybrid validation met the precision and negative activation gates
and eliminated both prohibited selections from the [previous run](#implicit-requests-and-cold-startup).
The repeated release set still has two prohibited selections. Hit@3 and
selected required recall remain below 85% on both sets. Baseline remains
the default.

### Frozen evaluations

| Split and mode | Candidate recall@5 | Hit@3 | Precision@5 | Required recall@5 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation baseline | 66/78 | 31/80 | 31/41 | 28/78 | 4/32 | 3 | 71/112 |
| Validation enhanced | 70/78 | 49/80 | 49/58 | 42/78 | 1/32 | 0 | 54/112 |
| Validation hybrid | 75/78 | 51/80 | 51/60 | 44/78 | 1/32 | 0 | 52/112 |
| Repeated release baseline | 24/27 | 13/27 | 13/16 | 13/27 | 0/5 | 2 | 16/32 |
| Repeated release enhanced | 25/27 | 20/27 | 20/24 | 20/27 | 0/5 | 2 | 8/32 |
| Repeated release hybrid | 26/27 | 21/27 | 21/24 | 21/27 | 0/5 | 2 | 8/32 |

Compared with the previous hybrid validation run, hits increased by two
and required selections by one. Negative activations fell from three to
one. Among 34 missed required skills, three fell outside the first five
candidates and two were deferred because another skill covered the facet.
Of the 29 below the floor, 22 were at least 16 points short, six were
6–15 points short and one was within five points. The next target is 17
additional hits and 23 additional required selections. The reported
75/78 candidate recall measures retrieval before scoring and budgets.

On repeated release, enhanced lexical lost one hit and one required
selection. Hybrid kept the same hit, precision and recall counts as before.
Of six required misses, five were below the floor and one fell outside
the candidate window. It needs two more hits and two more required
selections. Both opt-in modes added zero new prohibited pairs or newly
activated negatives against baseline. All six absolute results were HOLD.
The earlier control was reviewed in aggregate. The final candidate was
evaluated once on the repeated release set. Keep these prompts out of
tuning and obtain independently authored blind evidence before promotion.

### Scope and development results

The [scope cases](../tests/eval/scope-development.json) cover 61 requests
and 15 shared negatives. For each positive, the required ID is separate
from any prohibited rival. These cases are development evidence only.
The control used the earlier working tree with the expanded harness.

| Catalog and mode | Hit@3 and required recall before → after | Precision before → after | Negative activations before → after | Prohibited before → after |
| --- | ---: | ---: | ---: | ---: |
| Engineering enhanced | 16/41 → 40/41 | 16/36 → 40/41 | 11/15 → 0/15 | 3 → 0 |
| Engineering hybrid | 18/41 → 40/41 | 18/35 → 40/41 | 11/15 → 0/15 | 3 → 0 |
| Workflow enhanced | 17/20 → 20/20 | 17/32 → 20/20 | 6/15 → 0/15 | 9 → 0 |
| Workflow hybrid | 18/20 → 20/20 | 18/33 → 20/20 | 7/15 → 0/15 | 8 → 0 |

Both opt-in modes kept 80/80 supplemental negatives empty and selected
the expected skill for 10/10 technical counterparts. An initial filter
removed writing requests completely and skipped inference. We retained
the writing operation and reran the real encoder checks. On the 112
development cases both modes had 105/108 hits, 105/107 precision, 104/107
required selections, five empty results and zero prohibited selections.
Enhanced recall was 100/107 without tags, 96/107 with descriptions alone
and 54/107 without topics. These gains depend heavily on the topic
vocabulary. See [ADR 0006](adr/0006-calibrated-abstention.md).

### Warm CLI comparison

[Raw measurements](../tests/benchmarks/results/v2-p8-warm-start.json)
on an i5-1155G7 compare the final source with a disposable control
using the same scoring changes. The control used locale sorting, full
metadata unpacking, eager technology analysis, the ESM Commander entry
and eager OpenCode catalog loading. Each pair started two fresh Node
processes with the same prompt and warm index. Launch order alternated.
The index timestamp stayed fixed. All 250 pairs returned identical
selections, deferrals, near misses, dependency issues and context reports.

| Catalog | Skills | Median ms control → candidate | p95 ms control → candidate | Candidate p99 ms | Empty |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repeated | 442 | 78.00 → 67.22 | 87.22 → 75.07 | 78.15 | 21/50 |
| Repeated | 1,000 | 100.56 → 84.70 | 112.66 → 93.24 | 98.92 | 21/50 |
| Varied | 442 | 80.27 → 68.51 | 88.35 → 74.86 | 78.86 | 19/50 |
| Varied | 1,000 | 99.32 → 84.21 | 106.15 → 91.09 | 97.48 | 21/50 |
| Local Metadata | 442 | 87.22 → 73.81 | 91.94 → 79.26 | 80.48 | 30/50 |

The local sample copied only names, descriptions and tags from 442
distinct installed skills into a disposable home. It measures routing
latency on different vocabulary. It excludes real bodies, symlink
layouts and personal settings. No private metadata is in the results.

Both paired runs at 1,000 skills met 100 ms. At 442 only the varied
catalog met 75 ms. The separate scale harness was noisier. Warm p95 was
89.59 and 139.13 ms on repeated templates, 91.31 and 95.59 ms on varied
templates, and 87.61 ms on the standalone local sample. Those measurements
preceded the final opt-in writing correction. The [January 1 scale
run](#p3-cold-cli-measurements) had lower repeated-template p95 at both
sizes. Treat the paired gains as local evidence. The target is not
consistently met. Offline hybrid with all 442 vectors reused took
714.15 ms median and 794.52 ms p95 over 20 fresh processes, with eight
empty results. This passes one second and misses the 500 ms objective.

### Local checks

- `TMPDIR=/var/tmp npm run check` passed type checking, lint, README
  metrics, build, 611 tests in 27 files and lexical inventory checks.
  Two tests were skipped.
- `eval:development`, `eval:ablation`, `eval:inventory`, `eval:negatives`,
  `eval:validation` and `eval:blind` ran with the verified temporary
  MiniLM model. The comparison commands passed and fixture hashes stayed
  unchanged. Release approval still requires the absolute gates.
- Offline `npm run release:verify` in a temporary checkout produced two
  identical builds with 81 files and nine runtime dependencies. Clean
  install, offline routing, host events, hook removal, 1.3.0 to 1.3.1
  upgrade, rollback, refresh and uninstall passed. Nothing was published.
- No configuration migration. To revert routing, use the baseline
  lexical strategy. Older tokenizer revisions regenerate stored stems.

## Implicit requests and cold startup

**2027-01-01 · Linux x64 · Node 26.15.0 · local source.**
Hybrid gained four validation hits and one repeated release hit over
the [previous index build](#adaptive-routing-p2-and-p3). **Keep the
release on hold.** Repeated release precision passed. Hit@3 and required
recall still need two more successes each. Baseline remains the default.

### P2 quality

| Split and mode | Candidate recall@5 | Hit@3 | Precision@5 | Required recall@5 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation baseline | 66/78 | 31/80 | 31/41 | 28/78 | 4/32 | 3 | 71/112 |
| Validation enhanced | 69/78 | 46/80 | 46/56 | 40/78 | 3/32 | 2 | 56/112 |
| Validation hybrid | 74/78 | 49/80 | 49/59 | 43/78 | 3/32 | 2 | 53/112 |
| Repeated release baseline | 24/27 | 13/27 | 13/16 | 13/27 | 0/5 | 2 | 16/32 |
| Repeated release enhanced | 25/27 | 21/27 | 21/25 | 21/27 | 0/5 | 2 | 8/32 |
| Repeated release hybrid | 26/27 | 21/27 | 21/24 | 21/27 | 0/5 | 2 | 8/32 |

Hybrid validation precision rose from 81.8% to 83.1%. Negative
activations stayed at 9.4% against a limit of 5%. Of 35 missed required
skills, four were outside the first five candidates and one was deferred.
The remaining 30 were below 55. One was within five points, seven were
6–15 points short and 22 were at least 16 points short. Repeated release
had four below the floor, one outside the first five and one deferred.
No new prohibited pairs or newly activated negatives appeared against
baseline. The comparison commands passed while the absolute gates remain
open. The release fixtures have been used before. Obtain independent
blind evidence before promotion.

### Development evidence

The [new cases](../tests/eval/implicit-development.json) describe tasks
through symptoms and desired results. Each catalog also gets the same 20
negatives. The two catalogs contain 67 distinct prompts in total. The
starting point was a saved copy of the previous working tree with the
updated inventory harness. It failed the new development checks.

| Catalog and mode | Required selections before → after | Precision before → after | Negative activations before → after |
| --- | ---: | ---: | ---: |
| Engineering enhanced | 13/28 → 28/28 | 13/16 → 28/28 | 2/20 → 0/20 |
| Engineering hybrid | 15/28 → 28/28 | 15/18 → 28/28 | 2/20 → 0/20 |
| Workflow enhanced | 11/19 → 19/19 | 11/14 → 19/19 | 2/20 → 0/20 |
| Workflow hybrid | 14/19 → 19/19 | 14/17 → 19/19 | 2/20 → 0/20 |

Both opt-in modes reached 105/108 Hit@3, 105/107 precision and 104/107
required recall on the original development split. Enhanced required
recall was 99/107 without tags, 95/107 with descriptions alone and
56/107 with the topic signal disabled. The earlier description-only
result was 71/107. Both opt-in modes left all 80 supplemental negatives
empty. Development cases informed the changes and are excluded from the
frozen results.

A broad layout rule initially triggered on a physical design task.
Another trial let a description override unrelated tags. The final
[matching rules](adr/0006-calibrated-abstention.md#implicit-requests-and-sparse-descriptions)
narrow the layout cues and respect conflicting tags and tied matches.
A separate guard distinguishes HTTP status codes from pull request
review. No semantic weight, score floor, trust or budget change.

### P3 cold CLI measurements

[Raw before and after results](../tests/benchmarks/results/v2-p8-cold-start.json)
use the same i5-1155G7 and harness. Each cold process starts without a
metadata index. Each warm process reuses one. Each CLI measurement uses
all 50 prompts. The varied catalog gives 60 templates distinct description
text with a nested YAML field every tenth file. Both catalogs are synthetic.
The measurements preceded the final opt-in topic guard refinements.

| Catalog | Skills | Cold p95 before → after | Reduction | Warm p95 before → after | Four concurrent hooks p95 before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repeated | 442 | 169.00 → 112.27 ms | 33.6% | 85.50 → 85.02 ms | 124.05 → 123.34 ms |
| Repeated | 1,000 | 259.37 → 150.95 ms | 41.8% | 113.18 → 107.28 ms | 186.09 → 166.36 ms |
| Varied | 442 | 178.64 → 139.46 ms | 21.9% | 107.17 → 97.23 ms | 134.13 → 130.78 ms |
| Varied | 1,000 | 302.91 → 193.14 ms | 36.2% | 133.61 → 110.11 ms | 196.64 → 176.87 ms |

On repeated templates, cold scan median fell from 103.48 to 46.06 ms
at 442 and from 176.43 to 77.61 ms at 1,000. The parser handles a
restricted subset of flat string headers directly. Nested or ambiguous
headers still use the strict YAML parser. Ranking avoids allocating a
second copy of all field terms. Warm CLI medians were 79.99 and 102.38 ms.
About 50–54 ms per warm invocation remained outside scanning and ranking,
including process startup, argument handling, output and exit. A separate
instrumented control ran 30 warm scans per size. Reading and decoding
the index took 1.50 and 3.18 ms median. Directory traversal took 2.32
and 5.04 ms median.

At 442 skills the offline hybrid sample measured 677.68 ms median and
704.59 ms p95 across 20 new processes with full vector reuse. Eight
were empty. This was a single run. Warm lexical p95 missed 75 and 100 ms,
and hybrid missed 500 ms. The existing 442-skill release speed limits
passed locally. See [reproduction commands](../tests/benchmarks/README.md#v2-p3-scale-benchmark).

### Local checks for this candidate

- `TMPDIR=/var/tmp npm run check` passed type checking, lint, README
  metrics, build, 603 tests in 26 files, two platform skips and lexical
  inventory checks. Subprocess tests used disposable homes outside the
  restricted sandbox because it returned empty CLI output.
- A differential run compared 3,640 header variants against the earlier
  parser and 250 ranking results across the 50 prompts. All parser
  outcomes matched. Cold and warm scores matched uncached scores in both
  modes, and baseline matched the previous implementation. Only elapsed
  time was excluded from ranking comparisons.
- `eval:development`, `eval:inventory`, `eval:ablation`, `eval:negatives`,
  `eval:validation` and one `eval:blind` comparison ran with the pinned
  temporary MiniLM model. Frozen fixture checks passed. The network guard
  initially flagged a standalone protocol literal. Tokenizing the HTTP
  status phrase resolved it without changing the guard. A validation
  rerun produced identical output.
- Offline `npm run release:verify` produced two identical 73-file
  archives in a disposable copy and passed the Linux install, upgrade,
  refresh, rollback and uninstall checks. No publish or hosted CI ran.

## Adaptive routing P2 and P3

**2027-01-01 · Linux x64 · Node 26.15.0 · unreleased source.**
**Keep 2.0.0 on hold.** The [first P2 pass](#adaptive-routing-p1-and-p2)
left hybrid validation at 37/78 required selections. This pass reached
39/78. A new incremental lexical index reduced warm CLI time, with a
larger cache and slower cold builds. Both steps remain open in the
[adaptive routing plan](PLAN.md#adaptive-routing-plan).

### P2 development and transfer

The [new development data](../tests/eval/transfer-development.json)
contains 64 engineering requests, 23 workflow requests and 32 negatives.
Run the negatives on each catalog separately. The 28 engineering skills
have structured labels. The 32 workflow skills are untagged. These are
development fixtures. A saved copy of the earlier source ran against the
same new cases to measure the starting point.

| Catalog and mode | Required recall and Hit@3 before → after | Precision before → after | Negative activations before → after |
| --- | ---: | ---: | ---: |
| Engineering enhanced | 41/64 → 62/64 | 41/55 → 62/62 | 12/32 → 0/32 |
| Engineering hybrid | 45/64 → 62/64 | 45/58 → 62/62 | 13/32 → 0/32 |
| Workflow enhanced | 21/23 → 22/23 | 21/26 → 22/22 | 4/32 → 0/32 |
| Workflow hybrid | 23/23 → 23/23 | 23/28 → 23/23 | 5/32 → 0/32 |

The opt-in modes now recognize more paired technical cues, including
symptoms that omit the tool name. They also separate some quoted edits,
social requests and physical objects from technical instructions.
Neither the default mode nor the 55 floor changed. Both opt-in modes
reached 103/108 Hit@3, 103/105 precision and 102/107 required recall on
the original development split. Removing topic evidence reduced enhanced
recall to 56/107. Removing only intent reduced it to 100/107. Description
alone reached 71/107. Both modes left all 80 supplemental negatives empty
and passed the 12 intent pairs with no prohibited activations.

A [semantic lead experiment](adr/0006-calibrated-abstention.md#follow-up-on-broader-development-requests)
reached 64/64 on the engineering cases. Validation caught an additional
negative activation and a prohibited pair. That promotion was removed.
The final candidate kept the prior semantic score mapping. No validation
or release prompt was added to the development cases.

### Frozen quality checks

| Split and mode | Candidate recall@5 | Hit@3 | Precision@5 | Required recall@5 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation baseline | 66/78 | 31/80 | 31/41 | 28/78 | 4/32 | 3 | 71/112 |
| Validation enhanced | 69/78 | 42/80 | 42/52 | 36/78 | 3/32 | 2 | 60/112 |
| Validation hybrid | 74/78 | 45/80 | 45/55 | 39/78 | 3/32 | 2 | 57/112 |
| Repeated release baseline | 24/27 | 13/27 | 13/16 | 13/27 | 0/5 | 2 | 16/32 |
| Repeated release enhanced | 25/27 | 20/27 | 20/24 | 20/27 | 0/5 | 2 | 9/32 |
| Repeated release hybrid | 26/27 | 20/27 | 20/23 | 20/27 | 0/5 | 2 | 9/32 |

Validation hybrid retrieved 94.9% of required skills in the first five
candidates and selected 50.0%. Among 39 missed requirements, four fell
outside the first five candidates, one was deferred and 34 fell below
55. Of those 34, two were within five points, eight were 6–15 points
short and 24 were at least 16 points short. Repeated release had one
outside the first five, one deferred and five below the floor. The
release precision target passed at 87.0%. Hit@3 and required recall
both need three more successes to reach 23/27.

The regression comparators found no new prohibited pairs or newly
activated negatives against baseline. Their successful exits leave
the absolute gates open. The repeated release check ran once on this
candidate. A separately authored blind set is still needed.

### P3 latency and cost

[Raw results](../tests/benchmarks/results/v2-p8-incremental.json)
compare a pre-index snapshot from this P2 pass with the candidate on
the same Linux i5-1155G7. Both used the same harness and 28 repeated
templates. The 50-sample warm CLI runs use every benchmark prompt.
With the shorter ten-sample run the 1,000-skill warm p95 was the
maximum, 188.11 ms on the candidate. Both sample sizes are recorded.
All times below are p95 in milliseconds.

| Measurement | Samples | 442 before → after | 1,000 before → after |
| --- | ---: | ---: | ---: |
| Warm CLI | 50 | 94.02 → 89.03 | 126.78 → 119.16 |
| Cold CLI | 10 | 159.78 → 181.97 | 245.73 → 274.09 |
| Index rebuild | 10 | 95.99 → 137.38 | 156.97 → 211.41 |
| Warm scan and rank | 50 | 23.31 → 16.33 | 46.00 → 29.31 |
| Rank only | 50 | 12.65 → 7.55 | 29.22 → 7.47 |
| Claude hooks, four concurrent | 20 | 144.95 → 134.37 | 199.27 → 178.69 |

The warm CLI improved 5.3% and 6.0% respectively. Both missed the
75 and 100 ms goals. Index size increased from 311,426 to 440,530 bytes
at 442 skills and from 705,140 to 995,553 at 1,000. Cold scans now
compute ordered stems and checksums. The [cache design](ARCHITECTURE.md#5-storage--performance-architecture)
preserves the version 2 envelope and the 8 MiB size limit.

Warm hybrid CLI at 442 skills measured 694.58 ms median and 733.96 ms
p95 over 20 processes with all vectors reused and 8 empty selections.
This clears the existing one-second limit locally and misses the
500 ms goal. Earlier runs exceeded one second. No paired pre-index
hybrid run was made, so the change cannot be attributed to the cache.

After building, use the same commands on both source snapshots with
the [scale harness](../tests/benchmarks/README.md#v2-p3-scale-benchmark)
from this revision. The last command needs a disposable verified model
home under the temporary directory.

```sh
node --import tsx tests/benchmarks/scale.ts --size 442 --full-warm
node --import tsx tests/benchmarks/scale.ts --size 1000 --full-warm
node --import tsx tests/benchmarks/scale.ts --size 442 --model-home "$MODEL_HOME" --hybrid-cli
```

### Local verification

- `TMPDIR=/var/tmp npm run check` covered type checking, lint, README
  metrics, the build, 597 passing tests in 26 files, two platform skips
  and lexical inventory checks. The full suite and process benchmarks
  ran outside the restricted sandbox to capture CLI output.
- An additional 250 comparisons on 28 skills and 50 prompts matched
  apart from elapsed time. Cold and warm results matched uncached
  results in both lexical modes. Baseline also matched pre-index results.
- `eval:development`, `eval:inventory`, `eval:ablation`, `eval:negatives`,
  `eval:validation` and `eval:blind` ran with the pinned temporary MiniLM
  model and unchanged frozen fixtures.
- Offline `npm run release:verify` in a disposable copy built two
  identical 73-file archives and passed the Linux installed upgrade,
  refresh, rollback and uninstall checks. No publish or hosted CI ran.

## Adaptive routing P1 and P2

**2027-01-01 · Linux x64 · Node 26.15.0 · unreleased source.** P1
diagnostics are in place. The first P2 changes improved development
results only. **Hold 2.0.0** and keep baseline as the default. See the
[seven-step plan](PLAN.md#adaptive-routing-plan) and
[scoring decision](adr/0006-calibrated-abstention.md#adaptive-routing-experiment-on-2027-01-01).

### P1 · Where required selections were lost

The [evaluator](../tests/eval/selection-loss.ts) attributes each missed
required skill once. The gap is measured against the existing floor of
55. Counts below use the top five before and after selection. There
were no recoveries from outside that candidate window and no required
selections beyond position five on these two splits.

| Split and mode | Required | Selected | Outside candidate window | Gap 1–5 | Gap 6–15 | Gap 16+ | Deferred |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation baseline | 78 | 28 | 12 | 0 | 2 | 36 | 0 |
| Validation enhanced | 78 | 32 | 9 | 0 | 3 | 34 | 0 |
| Validation hybrid | 78 | 37 | 4 | 2 | 8 | 26 | 1 |
| Repeated release baseline | 27 | 13 | 3 | 1 | 1 | 9 | 0 |
| Repeated release enhanced | 27 | 20 | 2 | 0 | 1 | 4 | 0 |
| Repeated release hybrid | 27 | 20 | 1 | 0 | 3 | 2 | 1 |

In hybrid validation, both channels retrieved 32 of the 36 below-floor
requirements. Semantic search alone retrieved the other four. Both
channels retrieved all five below-floor release requirements. On each
split one supporting candidate was deferred because a selected skill
already covered its facet. Neither token limits nor activation caps
accounted for the remaining losses. A blanket five-point cutoff change
would reach only two validation misses and none on release.

### P2 · Requested actions and competing skills

Use development prompts for changes. The opt-in providers look for a
specific operation supported by different parts of the metadata. A
documentation request can mention a pull request as a deadline. A
commit split can mention documentation as content. In these cases the
provider can keep a single weak contextual rival below the floor.
New negative controls include creative requests that mention technical
words. No change to default ranking, semantic weights, explicit requests,
configured thresholds, eligibility or budgets.

| Development comparison | Hit@3 | Selected precision | Required Recall@5 | Negative activations | Prohibited |
| --- | ---: | ---: | ---: | ---: | ---: |
| Enhanced without intent | 100/108 | 100/103 | 99/107 | 0/4 | 0 |
| Enhanced with intent | 102/108 | 102/104 | 101/107 | 0/4 | 0 |
| Hybrid with intent | 102/108 | 102/104 | 101/107 | 0/4 | 0 |
| New pairs before changes, each opt-in mode | 9/12 | 9/11 | 9/12 | 1/12 | 2 |
| New pairs after changes, each opt-in mode | 12/12 | 12/12 | 12/12 | 0/12 | 0 |

The [new 12 pairs](../tests/eval/intent-development.json) are a
development stress test. Keep their denominators separate. Both modes
also reached 28/28 on the engineering supplement, up from 26/28, and
left all 80 supplemental negatives empty. In a trial, checking the new
fallback before existing topic evidence reduced enhanced mixed-catalog
recall to 27/32. Running it afterward restored 28/32. Hybrid kept 30/32.
The enhanced description-only ablation selected only 70/107 required
skills, a limitation for catalogs without names and tags.

Aggregate validation and repeated release results matched the
[previous comparison](#validation-and-release-comparison). Hybrid
validation reached 44/80 Hit@3, 44/55 precision and 37/78 required recall,
with 3/32 negative activations. Repeated release reached 20/27 Hit@3,
20/23 precision and 20/27 required recall, with 0/5 negative activations.
Each retained two prohibited selections. The comparators detected no new
prohibited pairs or negative activations relative to baseline. Their
successful exit does not certify the absolute quality gates. The release
comparison ran once for this candidate on previously used fixtures.
An independently authored blind set is still needed.

### Speed and checks

[Recorded timings](../tests/benchmarks/results/v2-p8-adaptive-routing.json)
use repeated synthetic metadata on a Linux i5-1155G7. Each warm CLI
sample starts a process with an existing index. Hybrid runs verified
the pinned revision and reused all 442 vectors. No lexical fallback
counted as hybrid.

| CLI mode | Skills | Samples | Median | p95 |
| --- | ---: | ---: | ---: | ---: |
| Baseline lexical | 442 | 10 | 120.64 ms | 129.40 ms |
| Baseline lexical | 1,000 | 10 | 167.77 ms | 183.20 ms |
| Hybrid | 442 | 20 | 887.42 ms | 1,061.59 ms |
| Hybrid repeat | 442 | 20 | 964.27 ms | 1,119.04 ms |

Both hybrid runs missed the one-second target. Baseline passed its
existing 300 ms target at 442 skills but missed the new 75 and 100 ms
goals. In a separate in-process enhanced comparison on 442 skills,
intent enabled measured 14.58 ms median and 17.83 ms p95. Disabling
only intent measured 14.23 ms and 16.24 ms. This used the 28 templates
with numbered IDs, 20 warmups per mode and three passes over 50
benchmark prompts, alternating the order of the modes. It excludes
scanning, process startup and inference. These runs cannot isolate the
cause of the higher hybrid latency compared with December.

The sandbox interfered with subprocess output and temporary workspace
detection. The full `TMPDIR=/var/tmp npm run check` passed outside it,
including type checking, lint, README metrics, builds, 591 tests in
26 files with two platform skips and lexical inventory checks.
Development, inventory, ablation, validation and the repeated release
comparison passed their existing checks with the pinned temporary MiniLM
installation and unchanged fixture hashes. No hosted CI or publication ran.

To repeat the CLI measurements after building, use a disposable model
home under the system temporary directory. Run the last command twice.

```sh
node --import tsx tests/benchmarks/scale.ts --size 442
node --import tsx tests/benchmarks/scale.ts --size 1000
node --import tsx tests/benchmarks/scale.ts --size 442 --model-home "$MODEL_HOME" --hybrid-cli
```

## V2-P8 broader inventories

**2026-12-31 · Linux x64 · Node 26.15.0 · local source after the
[first ranking pass](#v2-p8-ranking-follow-up). Hold 2.0.0.** Hybrid
precision on the repeated release set improved from 15/18 (83.3%) to
20/23 (87.0%). That clears the 85% threshold but remains below the
[freeze](#ranking-at-the-feature-freeze) result of 15/17 (88.2%). Hybrid
still made three incorrect selections. The improvement came from adding
five correct selections. Enhanced precision rose from 14/18 to 20/24.
The default baseline, CLI configuration, score floor and frozen fixtures
are unchanged.

### Validation and release comparison

| Split and mode | Candidate Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation baseline | 66/78 | 75.6% (31/41) | 35.9% (28/78) | 38.8% (31/80) | 4/32 | 3 | 71/112 |
| Validation enhanced | 69/78 | 78.0% (39/50) | 41.0% (32/78) | 48.8% (39/80) | 3/32 | 2 | 62/112 |
| Validation hybrid | 74/78 | 80.0% (44/55) | 47.4% (37/78) | 55.0% (44/80) | 3/32 | 2 | 57/112 |
| Release baseline | 24/27 | 81.3% (13/16) | 48.1% (13/27) | 48.1% (13/27) | 0/5 | 2 | 16/32 |
| Release enhanced | 25/27 | 83.3% (20/24) | 74.1% (20/27) | 74.1% (20/27) | 0/5 | 2 | 9/32 |
| Release hybrid | 26/27 | 87.0% (20/23) | 74.1% (20/27) | 74.1% (20/27) | 0/5 | 2 | 9/32 |

Both opt-in modes gained one validation hit and one incorrect selection.
Precision fell from 79.2% to 78.0% for enhanced and from 81.1% to 80.0%
for hybrid. Required recall did not improve. Both activated 9.4% of
validation negatives, above the 5% limit. Validation covered 28 synthetic
skills. The release comparison used 27 public skills and five negative
prompts. Zero activations on those five is limited evidence.

The release set ran once for this candidate after development and
validation checks. This was a repeat of an existing set, with no new blind
sample. No release prompts were used for tuning. Neither opt-in mode
added a prohibited pair or activated a new negative prompt relative to
baseline. Both retained two prohibited selections per split. The existing
comparators exited successfully. The release gate still fails on quality.
Both modes need 23/27 release hits and required selections. Hybrid retrieved
26/27 in its candidate top five and selected 20/27.

### Broader development coverage

`npm run eval:inventory` scans disposable skills and applies the same
selection metrics and budgets as the frozen evaluations. It adds 84
development prompts. The [engineering set](../tests/eval/engineering-development.json)
has one additional request for each original skill. The [untagged catalog](../tests/eval/inventory-development.json)
has 32 specialist requests and 24 ambiguous negatives. The mixed catalog
reuses those 56 requests alongside the original 28 skills. Useful
alternatives count for Hit@3 and precision. Only the designated specialist
counts for required recall. These are in-sample measurements. The two
runs of the same requests must not be pooled.

| Split and mode | Candidate Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Engineering baseline | 26/28 | 100.0% (15/15) | 53.6% (15/28) | 53.6% (15/28) | — | 0 | 13/28 |
| Engineering enhanced | 27/28 | 100.0% (26/26) | 92.9% (26/28) | 92.9% (26/28) | — | 0 | 2/28 |
| Engineering hybrid | 28/28 | 100.0% (26/26) | 92.9% (26/28) | 92.9% (26/28) | — | 0 | 2/28 |
| Untagged baseline | 32/32 | 87.5% (14/16) | 43.8% (14/32) | 43.8% (14/32) | 2/24 | 0 | 40/56 |
| Untagged enhanced | 32/32 | 100.0% (32/32) | 100.0% (32/32) | 100.0% (32/32) | 0/24 | 0 | 24/56 |
| Untagged hybrid | 32/32 | 100.0% (32/32) | 100.0% (32/32) | 100.0% (32/32) | 0/24 | 0 | 24/56 |
| Mixed baseline | 31/32 | 81.0% (17/21) | 37.5% (12/32) | 53.1% (17/32) | 2/24 | 0 | 37/56 |
| Mixed enhanced | 32/32 | 97.1% (33/34) | 87.5% (28/32) | 100.0% (32/32) | 0/24 | 0 | 24/56 |
| Mixed hybrid | 32/32 | 97.1% (34/35) | 93.8% (30/32) | 100.0% (32/32) | 0/24 | 0 | 24/56 |

Before the changes, untagged hybrid reached 26/32 Hit@3 with 27/56 empty.
Mixed hybrid reached 27/32 with 26/56 empty, selected 24/32 required
skills and activated 3/24 negatives. The revised hybrid selected 30/32
required skills on the mixed catalog and left all 24 negatives empty.

The original 112 development cases remained at 100/108 Hit@3, 99/107
required selections, 100/103 precision and 9/112 empty for both opt-in
modes. Both still left 80/80 supplemental negatives empty and hit all ten
technical counterparts. The separate `eval:ablation` test removed tags
from the original skills in memory. Enhanced Hit@3 rose from 71/108 to
96/108, recall from 70/107 to 94/107, with 15/112 empty. With only
descriptions available it reached 72/108 hits and 70/107 recall with
39/112 empty. No prohibited selections occurred in either variant.

### Regression review and reproducibility

The first expansion produced four new validation violations per mode.
With the extra product-name rule disabled, three remained in enhanced
mode. With topic matching disabled, one remained. We rejected that
candidate. The revised rules require a directed operation and distinct
product evidence. The additional description topics must agree with
curated tags when present. A single description fragment in a longer
request stays below the floor without further evidence. A separate
semantic margin experiment produced no measurable development gain and
was removed. Aggregate validation comparisons informed regression review,
so validation is unsuitable as fresh blind evidence.

The [442-skill run](../tests/benchmarks/results/v2-p8-inventory-442.json)
measured warm p95 of 96.08 ms for the lexical CLI (5/10 empty) and
735.99 ms for the hybrid CLI (8/20 empty). Both met their latency
targets. The curated benchmark reached 50/50 raw hits and 14/50 empty at
the production floor. In-process p95 was 1.46 ms and median cold start
90.4 ms. In-sample tuning remained 48/50 with one empty and historical
validation 15/30 with 15 empty. The prior field test remains 4/10 exact
first hits with five empty.

Run `npm run eval:inventory -- --model-home "$MODEL_HOME"` with an
approved disposable model home to include hybrid. Without a model,
`npm run check` runs the lexical inventory checks. Each opt-in mode
tested on the new development sets must meet 85% Hit@3, precision and
selected recall, at most 5% negative activation and zero prohibited
selections. The new cases have required, optional and negative labels
but no explicit prohibited pairs. The original labeled development
evaluation still checks prohibited pairs. See the [other commands](#package-vault-and-clients).

### Local package verification

`TMPDIR=/var/tmp npm run check` passed type checking, formatting, README
metrics, build, 585 tests in 26 files with two platform skips and the new
inventory checks. The alternate temporary root isolates the tests from
the `.git` marker under `/tmp`. `npm audit --omit=dev` found zero known
runtime vulnerabilities.

`npm run release:verify` produced two identical 37-file builds. The
installation, upgrade from 1.3.0, interrupted vault recovery, adapter
registration, rollback, refresh and removal checks passed. An extra
offline installation ranked an untagged spreadsheet specialist at 55 in
enhanced mode and in hybrid fallback. Baseline left the same query empty.
The temporary model was used only for local evaluation and benchmarking.

The local tarball, package report and smoke report agreed on
`sha512-iaxkqgl16Nzd2ar/FAOu9JkMlwW3OMuG5j8BjDMXXaS7OksvOSKnUOAKNCQY9N76XkG30fSkCi0016UFUl2QKw==`.
This is an unreleased source build carrying version 1.3.1. No hosted
matrix or publication ran for this candidate.

## V2-P8 ranking follow-up

**2026-12-31 · Linux x64 · Node 26.15.0 · unreleased changes after the
[feature freeze](#v2-p8-release-review).** The 85% targets were met on
development data only. Keep baseline as the default and hybrid experimental.
The release quality gate failed.

### Selection results

Hit@3 counts positive prompts with at least one required or useful hit.
Recall counts required skills. Precision counts required or useful skills
among the first five selected. Empty counts include negative prompts.
The two 112-prompt splits use 28 synthetic skills. The repeated release
comparison uses 27 public skills and 32 prompts. It is a regression check,
with no fresh blind sample.

| Split and mode | Candidate Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative activations | Prohibited | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development baseline | 96/107 | 53/57 | 51/107 | 53/108 | 0/4 | 1 | 55/112 |
| Development enhanced | 103/107 | 97.1% (100/103) | 92.5% (99/107) | 92.6% (100/108) | 0/4 | 0 | 9/112 |
| Development hybrid | 105/107 | 97.1% (100/103) | 92.5% (99/107) | 92.6% (100/108) | 0/4 | 0 | 9/112 |
| Validation baseline | 66/78 | 31/41 | 28/78 | 31/80 | 4/32 | 3 | 71/112 |
| Validation enhanced | 69/78 | 79.2% (38/48) | 41.0% (32/78) | 47.5% (38/80) | 3/32 | 2 | 64/112 |
| Validation hybrid | 74/78 | 81.1% (43/53) | 47.4% (37/78) | 53.8% (43/80) | 3/32 | 2 | 59/112 |
| Release baseline | 24/27 | 13/16 | 13/27 | 13/27 | 0/5 | 2 | 16/32 |
| Release enhanced | 24/27 | 77.8% (14/18) | 51.9% (14/27) | 51.9% (14/27) | 0/5 | 2 | 15/32 |
| Release hybrid | 26/27 | 83.3% (15/18) | 55.6% (15/27) | 55.6% (15/27) | 0/5 | 2 | 14/32 |

Against the freeze, enhanced and hybrid gained five validation hits each.
Both still activated 9.4% of validation negatives, above 5%. The release
comparison added one incorrect selection in each opt-in mode. Enhanced
precision fell from 14/17 and hybrid from 15/17. Neither mode gained a
release hit. Both retained two prohibited selections. The comparison
commands exited successfully because no new prohibited pair or newly
activated negative prompt appeared relative to baseline. Those checks
do not measure whether the 85% targets passed.

### Development method and safeguards

Only development examples informed the vocabulary. The extra 80 negatives
and ten technical counterparts are separate development controls. Both
opt-in modes left 80/80 controls empty and hit 10/10 technical targets.
Baseline left 70/80 empty and hit 10/10. Enhanced previously activated
10/80. Its regression allowance is now empty.

- Use `npm run eval:ablation` on development. Removing topic evidence
  dropped enhanced Hit@3 to 55/108, selected recall to 54/107 and raised
  empties to 54/112. Removing identifier handling alone gave 95/108,
  93/107 and 14/112. Removing project hints, typo correction or facet
  separation individually left the reported totals unchanged.
- To check dependence on metadata, the same command removes fields from
  in-memory copies of the development inventory. Removing tags alone
  reduced enhanced Hit@3 to 71/108 and selected recall to 70/107 with
  40/112 empty. With only descriptions for scoring, the results were
  30/108, 29/107 and 81/112 empty. This is a sensitivity check on the
  same examples. It cannot establish the cause of release misses.
- Of eight remaining required development misses, enhanced had four
  outside the candidate top five and four below the floor. Hybrid had
  two outside, five below and one deferred for a covered facet.
- A first version changed product-name splitting in the main scorer.
  Aggregate validation found one new violation per opt-in mode even
  though development passed. Disabling topic evidence alone left the
  lexical violation. Reverting the product-name change removed it. The
  final candidate preserves compound names only for topic evidence.
  Validation was consulted during regression review. The release set
  ran once after that fix. No release examples informed scoring.
- `npm run eval:development` now fails if enhanced misses 85% Hit@3,
  selected precision or selected required recall, exceeds 5% negative
  activation or selects a prohibited skill. With the optional model the
  same checks apply to hybrid. Fixture hashes, scoring metrics, trust
  policy and the configured floor are unchanged.

The gains depend heavily on vocabulary shared with development skill
metadata. Test future changes on additional development inventories
with overlapping labels, unfamiliar descriptions and more negative
examples. Reserve independent prompts for the release decision.

### Local checks after ranking changes

`npm run check` passed 26 files with 581 tests passed and two platform
skips. Runtime audit found zero vulnerabilities. The curated benchmark
retained 50/50 raw Hit@3 and 14/50 empty at the production floor. Rank
p95 was 1.59 ms and median CLI cold start 95.7 ms. In-sample tuning
remained 48/50 with one empty and historical validation 15/30 with
15 empty. The earlier field test remains 4/10 exact first hits with
five empty results. See [reproduction commands](#package-vault-and-clients).

The [442-skill benchmark](../tests/benchmarks/results/v2-p8-ranking-442.json)
measured 92.56 ms warm CLI p95 for default lexical ranking (5/10 empty)
and 684.08 ms for hybrid (8/20 empty). Both met their respective 300 ms
and one-second targets. Warm hybrid in-process p95 was 76.77 ms (17/50
empty). These measurements preceded a display-only fix for topic labels.

The final Linux run used `TMPDIR=/var/tmp` for `npm run check` and
`npm run release:verify`. A `.git` marker at `/tmp` made the simulated
Windows npm shim appear inside the project. The project-local executable
guard stayed enabled. The README link portability check passed after
switching to a full repository URL.

Two clean builds produced identical 37-file archives. The installed
upgrade, interrupted transfer, recovery, registration, rollback and
uninstall checks passed. A separate offline install returned no baseline
match for “Our pods fail the probe”. Enhanced and model-free hybrid fallback
each selected the sole eligible `k8s`-tagged specialist at 55 and displayed
the original tag. Development, validation and ablation outputs matched
after the label fix. The release comparison was not repeated for this
display change. The smoke report matched the local archive integrity
`sha512-NI7b/WOQBNXKO9p5Rv70pjtuVE5wKXOkUQt20I36HrF9Ob4FTrJ9suUztRzqFNPg5XG+/EiSENVZCtkv4/u1/A==`. No publication or hosted rerun took place.

## V2-P8 release review

**2026-12-31 · Linux x64 · source frozen at `963b572` · hold 2.0.0.**
The local tests and package rehearsal passed. The proposed ranking targets
remain unmet. The signed-in Grok Build slash menu and matched OpenCode
desktop Skills readings still need evidence. The OpenCode pilot remains
off. This review leaves the 1.3.1 version, CLI, schema and defaults unchanged.

### Ranking at the feature freeze

The [frozen inventory](../tests/eval/V2-FIXTURES.sha256) contains 27 public
skill descriptions and 32 release prompts across 21 families. This was a
repeat of the release set first scored in [V2-P2](#v2-p2-lexical-evaluation-on-linux).
It supplies regression evidence. No new independent blind set was collected.
The three modes ran together once with the pinned MiniLM provider. No
prompts, labels, thresholds or scoring weights were changed.

| Mode | Candidate Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative activations | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Default baseline | 24/27 | 13/16 | 13/27 | 48.1% (13/27) | 0/5 | 2 | 16/32 |
| Enhanced | 24/27 | 14/17 | 14/27 | 51.9% (14/27) | 0/5 | 2 | 16/32 |
| Experimental hybrid | 26/27 | 15/17 | 15/27 | 55.6% (15/27) | 0/5 | 2 | 15/32 |

Both lexical modes reproduced their V2-P2 scores. Hybrid retrieved 26
required skills but selected 15. Its 88.2% selected precision met the 85%
target. Hit@3 and selected recall missed 85% in every mode. Only five
negative prompts were in this set. On validation, baseline and enhanced
each activated 4/32 negatives and hybrid activated 3/32, all above 5%.
The evaluation's zero exit code means no new prohibited pairs or newly
activated negatives relative to baseline. Existing failures still count.

| Split | Baseline Hit@3, empty | Enhanced Hit@3, empty | Hybrid Hit@3, empty |
| --- | --- | --- | --- |
| Development | 53/108, 55/112 | 54/108, 54/112 | 59/108, 49/112 |
| Validation | 31/80, 71/112 | 33/80, 69/112 | 38/80, 65/112 |
| Supplemental negatives | 70/80 empty | 70/80 empty | 80/80 empty |

The separate in-sample tuning run returned 48/50 Hit@3 with one empty
result. Historical validation returned 15/30 with 15 empty. The curated
benchmark retained 50/50 raw Hit@3 and 14/50 empty at the production
floor. Its p95 was 1.53 ms and median cold start was 90.9 ms, compared
with 1.61 ms and 88.0 ms in V2-P7. The earlier maintainer field test
remains 4/10 exact top-one hits with five empty results.

### Scale and toolchain

The [442-skill measurements](../tests/benchmarks/results/v2-p8-442.json)
used Node 26.15.0, Linux x64, an Intel i5-1155G7, eight logical CPUs
and 11,700 MiB RAM. See the [benchmark method](../tests/benchmarks/README.md#v2-p3-scale-benchmark).
Times include startup and exit for CLI rows. The warm hybrid CLI reused
442 vectors and verified the model revision on each call.

| Workload | p50 ms | p95 ms | p99 ms | Empty |
| --- | ---: | ---: | ---: | ---: |
| Cold lexical CLI | 147.62 | 155.56 | 155.56 | 5/10 |
| Warm lexical CLI | 82.67 | 85.68 | 85.68 | 5/10 |
| Warm hybrid in process | 60.03 | 71.10 | 73.79 | 17/50 |
| Warm hybrid CLI during desktop testing | 731.18 | 1249.12 | 1889.90 | 8/20 |
| Warm hybrid CLI run separately | 665.76 | 701.83 | 717.73 | 8/20 |

Lexical met the 300 ms warm p95 target. Hybrid exceeded the one-second
goal during concurrent testing and passed on a separate repeat. These
small runs cannot establish the cause of the difference. Hybrid stays
opt-in. The temporary model was removed after the measurements.

### Package, vault and clients

- `npm run check` passed type checking, Biome, README metric validation,
  build and 26 test files (576 passed, two platform skips). Coverage
  includes the 445-tree restoration, conflicts and interrupted transfers.
- `npm run release:verify` reproduced the [local V2-P7 digest](#v2-p7-release-validation-on-linux)
  across two builds. `npm audit --omit=dev` reported zero vulnerabilities.
  The installed CLI survived a simulated writer exit after rename. Preview
  preserved the journal, recovery applied the same operation ID and
  restoration returned the original Markdown and binary bytes. Verification
  found no remaining entries, locks or pending recovery.
- The installed CLI reported four automatic adapters and one manual
  adapter before setup, after registration and after removal. Codex still
  requires trust. Only OpenCode reports skill-tool verification capability.
  These extended package tests ran locally. The [previous hosted run](#v2-p7-hosted-validation)
  predates them.
- The [disposable probes](#reproduce-with-disposable-profiles) again showed
  visible → absent → visible for Codex 0.180.0-alpha.5.1, Claude Code
  2.1.358, Antigravity 1.6.5 and OpenCode 2.6.7. OpenCode passed permission
  denial, target isolation, restart, missing skill and rollback checks.
  No live profile was enabled or changed.
- [Grok Build startup](ACTIVATION.md#check-grok-build-startup-discovery)
  passed on Linux. The extracted application reports 3.36.4 even though
  the AppImage filename contains 3.35.11. Across three fresh launches,
  inotify saw the entry every time and the specialist only before the
  move and after byte-identical restore. The off-path control stayed unread.
  The virtual desktop accessibility bus was unavailable. This test makes
  no claim about slash menu visibility, prompt context or verified loading.

For a release review, run the following with an approved temporary model
home. Keep the frozen release set out of everyday CI and tuning.

```sh
npm run check
npm run release:verify
npm audit --omit=dev
npm run eval:ablation
npm run eval:development -- --model-home "$MODEL_HOME"
npm run eval:validation -- --model-home "$MODEL_HOME"
npm run eval:blind -- --model-home "$MODEL_HOME"
node --import tsx tests/benchmarks/scale.ts --size 442 --model-home "$MODEL_HOME"
node --import tsx tests/benchmarks/scale.ts --size 442 --model-home "$MODEL_HOME" --hybrid-cli
```

## V2-P7 hosted validation

**2026-12-31 · unreleased source · `7e5c773`.** See the
[GitHub Actions run](https://github.com/zvirox/hey-hi-hello/actions/runs/52892793375)
and [reproduction steps](RELEASE.md#verify-a-completed-run).

All 22 jobs passed. Each full suite ran 26 test files on each of Node
22.x, 24.x and 26.x. The twelve installed CLI jobs also covered the exact
Node 20.12.0 floor.

| Hosted runner (x64) | Tests per suite | Node versions tested with the installed CLI | Smoke reports |
| --- | --- | --- | --- |
| Ubuntu | 576 passed, 2 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.0 | 4/4 |
| Windows | 567 passed, 11 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.1 | 4/4 |
| macOS 15 Intel | 575 passed, 3 skipped | 20.12.0, 22.24.0, 24.24.0, 26.15.1 | 4/4 |

The skips cover configuration paths specific to other platforms and,
on Windows, eight permission, backup and symlink cases. Windows directory
junction tests ran. No new skips were added to resolve failures.

The Ubuntu pack job used Node 24.24.0 and npm 11.21.3. It reported zero
runtime vulnerabilities and produced two identical archives of 289,858
bytes each. The package inventory lists 37 files and nine locked runtime
dependencies. The SHA-512 digest computed from the downloaded archive
matched the pack log, package report and every smoke report.

```text
sha512-Ct05LY+0j2gSNehg7dV8xRYrDgxj8NuTWuOY0ij7CtFgPRelcoI347tsA4GgCchi3K3HiDIb0/IQiQh+itqfXg==
```

The twelve distinct OS and Node pairs each reported success for the
1.3.1 source candidate and 1.3.0 rollback. The same digest from the
preceding build also passed the optional model drill on Linux with Node
26.15.0. All 37 unpacked files matched the local build. The local and
hosted archives used different npm versions and had different digests.
Reproducibility here covers repeated builds within the same toolchain.

No new version was published. Registry integrity and provenance must be
checked against the archive from the next authorized release run.

### Failures investigated

The [first run](https://github.com/zvirox/hey-hi-hello/actions/runs/52891983513)
exposed inconsistent temporary paths in OpenCode and idle archival tests.
Four cases failed locally with a symlinked temporary directory and passed
after `058133e` resolved the temporary root to its physical path. The pilot
restriction and vault checks stayed in place.

The [second run](https://github.com/zvirox/hey-hi-hello/actions/runs/52892447035)
passed all nine suites. The Windows Node 22 installed CLI still returned no
match for the frontend prompt. The smoke setup now writes the exact skill
file, checks its bytes and requires both uncached and cached ranking to
select `frontend-ui`. The earlier logs do not establish why the match was
missing.

## V2-P7 release validation on Linux

**2026-12-30 · Linux x64 · unreleased checkout based on `89a8558`.**
The local candidate still carries the 1.3.1 version. Its contents differ
from the published 1.3.1. See [release validation and rollback](RELEASE.md)
for reproduction steps and the distinction between CLI and test runtimes.

| Check | Observed result |
| --- | --- |
| `npm run check` on Node 22.24.0, 24.24.0 and 26.15.0 | Each passed 26 test files, 576 tests and skipped two OS-specific config path tests. Typecheck, Biome and README metric checks passed. |
| Host contracts | Five [synthetic fixtures](../tests/hosts/events.json) and a stalled Codex pipe passed. The unclosed pipe previously hung. The regression test now sees exit 0 and no hint. |
| Workflow syntax | actionlint 1.7.9 passed both workflows. |
| `npm audit --omit=dev` | Zero reported runtime vulnerabilities. |
| `npm run release:pack` | Two byte-identical archives with 37 files, 288,985 bytes and nine locked runtime packages (eight MIT, one ISC). An intentionally incorrect expected digest failed before installation. |
| `npm run release:smoke` | The same archive passed on Node 20.12.0, 22.24.0, 24.24.0 and 26.15.0. Each run covered clean install, routing, host events, hook removal, uninstall, upgrade from pinned 1.3.0, entry refresh and rollback. |
| `npm run release:smoke -- --model` | Node 26.15.0 installed the optional model, rebuilt the index, ranked offline with hybrid, removed the model and returned to lexical fallback. This drill preceded a README edit. Comparing unpacked files showed only `README.md` changed. |

The final local archive has integrity
`sha512-j/CYfPdoV8XSISahxwjg6o1OSAoSuWiQ8W/X2umQXeR5XsezxCg1rWety/QIPbKsb4FzkjfA2QlV6UhRi4rELQ==`.
Local packaging, npm installation and shim checks used npm 12.2.3 on
Node 26.15.0. `HHH_TEST_NODE` selected each direct CLI runtime. The network
guard covered direct CLI calls except explicit model installation.
No installed host profile or real vault was used.

The [curated run](../tests/benchmarks/results/curated-v1.json) measured
1.61 ms lexical p95 and 88.0 ms median cold CLI startup on an Intel
Core i5-1155G7, Node 26.15.0. With 28 synthetic skills, raw Hit@3 was
50/50 and the production threshold left 14 prompts empty. Tuning and
historical validation reproduced 48/50 and 15/30 Hit@3. The development,
validation and supplemental negative runs found no new prohibited pairs.
Validation retained three existing prohibited selections per mode and
31/80 baseline versus 33/80 enhanced Hit@3. Both modes left 70/80
supplemental negatives empty. No fresh blind evaluation was run.

See [hosted validation](#v2-p7-hosted-validation) for the subsequent CI
checks. Event replay adds no new live-client claims.

## Vault visibility and OpenCode admission

**2026-12-29 · Linux, Node 26.15.0, source checkout based on `d4daa6f`.**
These probes used disposable homes, synthetic skills and fresh client
processes. Claude Code, Antigravity and OpenCode used local loopback
providers. Codex reported its native catalog over stdio. No changes were
made to the maintainer’s installed plugins, skill roots or vault.

| Linux client | Before move | Fresh launch after move | Fresh launch after restore |
| --- | --- | --- | --- |
| Codex CLI 0.180.0-alpha.5.1, app-server skills/list | visible | absent | visible |
| Claude Code 2.1.358, provider request | visible | absent | visible |
| Antigravity CLI 1.6.5, provider request | visible | absent | visible |
| OpenCode client and server 2.6.7, provider request | visible | absent | visible |
| [Grok Build 3.36.4, startup reads on 2026-12-31](#package-vault-and-clients) | read | no read | read |

Each restored tree matched the starting hash. A unique local directory
was used in each fixture. Shared aliases can still advertise an ID.
Grok Build was unavailable for the original December 29 run. The follow-up
used file access events and a negative control. Its signed-in menu check
remains open.

### Reproduce with disposable profiles

From the source checkout with development dependencies installed, run
each probe with its absolute executable path. The last command also
checks the generated plugin on OpenCode 2.6.7. Build the CLI and plugin first.

```sh
npm run build
node --import tsx tests/hosts/vault-visibility.ts codex "$(command -v codex)"
node --import tsx tests/hosts/vault-visibility.ts claude "$(command -v claude)"
node --import tsx tests/hosts/vault-visibility.ts antigravity "$(command -v agy)"
node --import tsx tests/hosts/opencode-on-demand.ts "$(command -v opencode)"
```

### OpenCode permission and rollback checks

**2026-12-30 · Linux · OpenCode CLI and server 2.6.7 · Node 26.15.0 ·
unreleased source based on `fc90fa8`.** The initial 2026-12-29 fixture
showed that hiding a description did not prevent a direct attachment
from delivering a denied body. The generated plugin now awaits the
session's native skill permission decision for every proposed group.
See [activation](ACTIVATION.md#opencode-skills-on-demand).

The disposable smoke above passed all eight checks. The loopback
provider received one copy of the permitted body, still one on a
same-session repeat, and zero for the denied, missing and manual-only
cases. A mixed allowed and denied request delivered neither body.
The second location retained the full catalog. Restart, disposal,
reload and synthetic vault move/restore preserved the expected visibility
and source hashes. Mock host tests separately exercised rejected approval,
missing APIs, reload failure, expired generations, stale or truncated
history, simultaneous retries and compaction. Admission never emits
`loaded_verified`.

#### Temporary Mothership Vibe pilot

With maintainer approval, the test used the real project directory and
local skill roots, a temporary XDG profile with the refreshed entry and
generated plugin, and a loopback model fixture. The original installation
stayed in place. Each comparison used Build, the same local model and
a fresh session with `hi`. Counts and lengths come from the skill XML
in the decoded provider request. Times are single end-to-end CLI runs
including client startup, rounded to milliseconds.

| State | Advertised IDs | XML characters | Elapsed |
| --- | ---: | ---: | ---: |
| Disabled baseline | 475 | 280,262 | 2,258 ms |
| Enabled | 8 | 2,484 | 1,544 ms |
| Second location, same server | 475 | 280,262 | 1,644 ms |
| Enabled after server restart | 8 | 2,484 | 2,469 ms |
| Disabled after reload | 475 | 280,262 | 1,381 ms |

All six local essentials appeared in each comparison. The editor saw
498 registrations, 476 eligible before agent filtering, and projected
nine visible entries comprising six local and three host entries.
The provider received eight. At four characters per token the XML
estimate went from about 70,066 to 621 tokens. This is separate from
the desktop Skills meter and the cost of loading instructions.

| Request | Bodies observed in context | Elapsed |
| --- | --- | ---: |
| `use ux ui pro max skill` | Exactly one `ui-ux-pro-max` | 1,516 ms |
| Same session, repeated request | Still one copy | 1,492 ms |
| Fresh session, `load all ui related skills for this project` | `better-ui`, `better-accessibility`, `web-design-guidelines` | 1,527 ms |
| Same session, `load the rest` | Previous three plus only `ui-ux-pro-max` | 1,509 ms |

The first named turn added 18,393 characters over the neutral enabled
request. The repeat added 37 characters including turn text. The UI
batch added 18,350 characters and its follow-up added 18,481 more.
These deltas include message overhead. No external model evaluated
the instructions. After disablement the private policy and observation
were gone. Hashes of the original plugin, OpenCode, Claude and shared
skill trees, and vault manifest matched their starting values.

**Open acceptance check.** OpenCode Desktop did not expose an accessible
window in the isolated Linux display. Its log reported an incompatible
browser engine. The matched desktop target of fewer than 5,000 Skills
tokens remains unverified. The temporary pilot was rolled back.

#### Regression suite

`npm run check` passed type checking, Biome, build and 570 tests across
26 files with two platform skips. The packed tarball installed offline in a
temporary profile using cached dependencies and disabled install scripts.
`init --hook opencode` generated both the entry and self-contained plugin
with the same admission protocol. Development, validation and supplemental
negatives reported zero new prohibited pairs or newly activated negative
prompts versus the earlier results below. The three existing validation
prohibited selections and 4/32 false activations per mode remain.
The blind release suite was outside this pilot.

### Earlier read-only preview and regression checks · 2026-12-29

The synthetic 456-row catalog projected 435 eligible descriptions down
to ten (six local, four host) with 425 proposed hides. The read-only
Mothership Vibe scan used a different inventory from the historical host
baseline. It found 460 local IDs, 439 eligible. Two conflicting IDs
(`hey-hi-hello` and `amazon-bedrock`) and two scan issues prevented
a hide plan. Nothing was hidden. The preview did not use host permissions
or access a vault fallback.

| Request in Mothership Vibe | Offline preview |
| --- | --- |
| Markdown router mention followed by “use ux ui pro max skill to analyse and polish ui of this app” | Only `ui-ux-pro-max` |
| “load all ui related skills / load reletade ui skill to this project” | `apps/web` with React, Vite, Tailwind and React DOM. Selected `better-ui`, `better-accessibility` and `web-design-guidelines`. Deferred the other three choices at the count limit. |

These are local candidates. They establish neither delivery nor a reduction
in desktop context. The [original meter target](#opencode-catalog-baseline)
remains open.

`npm run check` passed type checking, lint, build and 556 tests across
24 files. Two platform-specific tests were skipped. Tests covered opt-in
state, admitted hint deduplication, malformed history, protected links,
edited content, exact archive undo, ambiguous aliases, conflicting copies,
manual-only skills and workspace bounds. Regression tests also stopped
transfers after a new selection or edit during a transaction, protected
indirect link targets and excluded native roots redirected to the vault.
An inventory fixture now explicitly
marks its Git root so an enclosing checkout cannot change profile selection.

`npm run eval:development`, `npm run eval:validation` and
`npm run eval:negatives` reported zero new prohibited pairs or newly
activated negative prompts. Development Hit@3 stayed at 53/108 baseline
and 54/108 enhanced. Validation stayed at 31/80 and 33/80 with three
existing prohibited selections and 4/32 false activations per mode.
Supplemental negatives stayed at 10/80 false activations per mode.
These evaluations exercise the regular router. Separate fixtures cover
the new offline preview. The blind release set was not run.

## Post-v1.3.0 audit checks

**2026-12-26 · Linux, Node 26.15.0, source build based on `2c86e81`.**
The tests used temporary homes. The installed agents, settings and
maintainer vault were left alone. These local checks cover the changes prepared for v1.3.1.

| Findings | Reproduction and result |
| --- | --- |
| 1, 2, 7 | A zero budget, missing helper, oversized entry or count limit blocked named fallback. A complete group returned in dependency order with its root first. A named request won a 100-point tie and beat a project pin. Both lexical modes honored direct exclusions and dependency exclusions. |
| 3, 5 | An agent-only restore with a missing target kept the link vaulted. Restoring the complete chain succeeded. A pinned link protected its nested target's parent folder. |
| 4, 9 | Synthetic staging trees were absent from discovery. A permission-denied native root stopped movement and status reporting. |
| 6 | A simulated disk-full error on first install left no partial entry. A retry succeeded. |
| 8 | Codex hook fixtures suppressed redundant hints for bare and Markdown skill mentions. No live Codex session was used. |
| 10, 11 | Interrupted bulk moves and restores reconciled only the verified transfers. Changes to a remaining source stopped recovery. A v1 journal and a 445-tree round trip across five layouts passed. Nested links retained their status estimates. |
| 12–14 | The offline npm tarball initialized a temporary Codex home with local dependencies. A mock npm executable printed progress during both successful and failed updates. Each CLI response parsed as a single JSON document. CLI and package versions agreed. All 37 repository path references in the packaged README resolved against the checkout. Remote availability was not tested. |

### Commands and quality checks

`npm run check` passed type checking, lint, build and 541 tests in 23
files. Two platform-specific configuration tests were skipped on Linux.
`npm run eval:development`, `npm run eval:validation` and
`npm run eval:negatives` reported no new prohibited pairs or newly
activated negative prompts.

| Frozen evaluation | Baseline | Enhanced |
| --- | ---: | ---: |
| Development Hit@3 | 53/108 | 54/108 |
| Validation Hit@3 | 31/80 | 33/80 |
| Validation false activations | 4/32 | 4/32 |
| Validation prohibited selections | 3 | 3 |
| Supplemental false activations | 10/80 | 10/80 |

The existing false activations remain. The checks did not run the blind
release gate, download a model, change a global installation or verify
the planned OpenCode catalog reduction.

### Stable v1.3.1 release checks

The package, lockfile, CLI, entry stamp and npx pin matched 1.3.1. The
offline pack preview contained 36 files. The release candidate passed
the validation and negative-prompt regression checks.

One local run returned four hints in the concurrent hook test with a
limit of two. A separate stress check ran four distinct prompts against
each of 20 fresh homes. Every round returned two hints and persisted
two events in one session file. The unchanged full suite then passed
541 tests with two platform skips. The initial failure remains unexplained.

### Bulk vault comparison

One paired Linux run used the same synthetic home for commit `2c86e81`
and the checkpoint implementation. The fixture had one shared folder
and 900 Claude links to it. The test counted serialized manifest writes
during the move, counted rows mapped into the original-path lookup during
status, verified the vault, restored all entries and checked the bytes
through all 900 links. Both runs returned the same token estimate.

| Measurement | Before | With checkpoints |
| --- | ---: | ---: |
| Manifest publications | 901 | 30 |
| Serialized manifest bytes | 189,659,213 | 6,497,780 |
| Status lookup rows processed | 810,900 | 901 |
| Move time, one run | 891 ms | 101 ms |
| Status time, one run | 147 ms | 39 ms |

Manifest bytes exclude journals, transferred files and filesystem overhead.
Path lengths affect the byte count. Timings are single local observations.
For recovery and downgrade instructions, see the [vault guide](VAULT.md).

## OpenCode catalog baseline

**2026-12-23 · Before implementation.** The supplied Mothership Vibe
screenshots showed 64k Skills tokens at 118–119k of 200k total context.
The pasted catalog stopped inside entry 171. The project-scoped OpenCode
2.6.7 `skill.list` response included all 171 IDs and 456 registrations.
Of these, 435 had a description and allowed advertisement before
agent-specific permissions. Four used host or plugin URIs.

The installed router reported 44 native and 378 vaulted OpenCode entries.
All 378 vaulted links still had shared targets. All 378 IDs appeared in
the host catalog and 360 remained eligible for advertisement. These
figures describe one inventory. The [approved pilot](PLAN.md#opencode-skills-on-demand)
preserves registrations and changes visibility in memory.

| Comparison | Evidence |
| --- | --- |
| 64k Skills tokens | Observed in an existing desktop session. A matched fresh-session baseline is still required. |
| 66,250 → 760 tokens | Estimate for catalog entries using four characters per token on the supplied XML layout, comparing 435 eligible descriptions with six local and four host or plugin entries. Excludes the header and loaded bodies. |
| Under 5,000 Skills tokens | Desktop acceptance target. The [provider test](#opencode-permission-and-rollback-checks) measured XML separately. |

For the pilot, compare fresh sessions using the same desktop build,
workspace, agent, model and neutral first prompt. Record catalog counts,
the meter before any specialist, the cost of one named load, the repeat
request and latency. Repeat after restart and disablement. Check a second
location, permissions, original flags, file hashes and the vault manifest.
Record host request evidence separately from load confirmation.

## V2-P6 vault transactions

On 2026-12-21, Linux x64 with Node 26.15.0 ran `npm run check`. Type
checking, Biome and the CLI build passed. Vitest reported **513 passed,
2 skipped** across 22 test files. The [vault tests](../tests/vault.test.ts)
and [CLI tests](../tests/cli.test.ts) used disposable homes. No installed
skills or real agent settings were changed.

- Moved 445 trees across the five native root layouts, each with 89
  repeated names, a SKILL.md and a binary file. Native discovery fell
  from 445 to zero and returned to 445. All 445 restored tree hashes
  matched. The verified manifest returned to zero entries.
- A child process exited after rename and before the manifest update.
  Recovery reclaimed its stale lock, reconciled the destination and
  restored the skill. A separate competing process was refused while
  a live writer held the lock. Repeated recovery was safe.
- Fault injection covered ENOSPC during staging and manifest publication,
  EACCES on transfer, journal cleanup failure, changed links and redirected
  parents, recreated destinations and missing manifest history. Ambiguous
  states kept the available copies for inspection. No tested case lost a file.
- An additional real Linux transfer from `/tmp` to `/dev/shm` and back
  preserved the SHA-256 tree hash, 0750 directory and file permissions,
  a whole-second file modification time and a relative symlink.
- The v0 migration test reinstated the exact backup against its unchanged
  tree, verified both entries and restored them. Existing v1 vaults need
  no format change. Pins, groups, project filters and duplicate reporting
  passed their CLI checks.

### Local transfer timing

Three alternating in-process runs per version used fresh copies of the
445-tree fixture under `/tmp` on an Intel Core i5-1155G7. Each measured
the combined applied move and restore, excluding fixture construction
and the separate before/after root hash comparisons.

| Build | Round trips (ms) | Median (ms) |
| --- | --- | --- |
| `2f9535c` | 186, 157, 191 | 186 |
| V2-P6 source | 397, 383, 412 | 397 |

The median increased by 211 ms for 890 transfers with journaling and
additional checks. These are local filesystem timings. No routing
latency or accuracy claim follows from them.

The fixture checks directory visibility. Each live host's catalog before
move, after restart and after restore still needs verification. See the
[recovery guide](VAULT.md) for the platform limits and rollback procedure.

## V2-P5 project profiles and context budgets

On 2026-12-21, Linux x64 and Node 26.15.0 ran `npm run check` against
the development build. Type checking, Biome and the CLI build passed.
Vitest reported **495 passed, 2 skipped** in 22 files. The tests used
disposable homes. No agent settings, real profile approvals or models
were installed for this phase.

- Profile tests covered explicit approval, nested working directories,
  copied checkouts, content changes, revocation after invalid edits,
  linked state and profile paths, input size and unknown keys. Root
  manifests reported recognized technologies without copying their text.
- Selection tests covered pins, technology preferences, CLI overrides,
  disabled locations, strict trust, hybrid fallback, named vault lookup
  and excluded dependencies. Declaring a root could not add new skills.
- Budget tests checked the exact boundary and one token below it, entry
  overflow, overlapping dependencies, sibling cycles, category diversity,
  host file and hash matching, reference deferral and disabled references.
  A hook with an insufficient budget stayed silent and reported
  `token_budget` when diagnostics were enabled.

### Evaluation against `44c0039`

The development and validation harnesses produced byte-identical reports
before and after V2-P5. Each split contains 112 prompts. The following
validation results apply to the neutral configuration without a profile.

| Metric | Baseline | Enhanced |
| --- | ---: | ---: |
| Hit@3 | 31/80 | 33/80 |
| Selected precision@5 | 31/41 | 33/43 |
| Required recall@5 | 28/78 | 29/78 |
| Negative false activations | 4/32 | 4/32 |
| Prohibited selections | 3 | 3 |

The in-process benchmark on 50 prompts and 28 synthetic skills retained
100% Hit@3, 99% Recall@5 and 14 empty selections. A paired run measured
1.64 ms p95 before and 1.63 ms after. The timing difference is too small
to interpret. This benchmark exercises raw ranking. The source-only runs
skipped cold CLI timing. No blind release evaluation ran.

See [configuration, estimates and rollback](PROFILES.md). Host token usage,
billed savings and cache behavior were not measured.

## V2-P4 host verification

On 2026-12-20, Linux x64 with Node 26.15.0 tested the unreleased source
build against v1.2.0 (`552bf01`). The [activation contract](ACTIVATION.md)
defines the states. A [separate live desktop run](#grok-build-manual-entry)
on 2026-12-21 exercised the published v1.2.0 entry.

### Reproducing the host checks

Use disposable homes, including separate `XDG_CONFIG_HOME`, `CODEX_HOME`
and project directories. Install a synthetic `quasar-photometry` skill with
a unique marker in its body. Run `init --hook <agent>` from the built CLI.
Use a loopback model stub to inspect whether the outgoing request includes
the skill name, routing hint or body marker. Submit “Calibrate quasar
photometry for observatories” and repeat with the host's native mention.
The installed clients built the requests. These tests provide no evidence
of a live model choosing or following instructions. No personal agent
configuration or real provider credentials were used.

| Installed client | Observed result |
| --- | --- |
| Codex CLI 0.179.0-alpha.5.1 | Before review, `codex exec --ephemeral --sandbox read-only` saw the skill name without a hint or body. `$quasar-photometry` included the body. In `codex --no-daemon`, reviewing only the test hook changed its state from one pending to one active. After restart an ordinary prompt got a hint without the body. An explicit mention originally duplicated the hint. After the fix it included the body without the hint. |
| Claude Code 2.1.353 | `claude -p --no-session-persistence --model sonnet --max-turns 1` sent the hint without the body for the ordinary prompt. `/quasar-photometry` included the body without a duplicate hint. |
| OpenCode 2.6.4 | `opencode run --standalone -m fixture/sample --format json` sent the hint first. The stub requested the native `skill` tool with `id=quasar-photometry`. The next request contained the unique body marker. The completed tool result's `part.state.metadata.metadata.heyHiHello.activation` recorded `discovered → selected → invocation_requested → loaded_verified`. |
| Antigravity CLI 1.6.1 | A real `agy --no-server` session delivered the hint for an ordinary prompt and expanded both native slash commands against the local Gemini fixture. Desktop package 2.42.0-2 was not used for these results. |
| Grok Build desktop 3.35.11 (formerly Cursor) and Cursor CLI 2026.12.15-99da7c2 | Desktop startup read the global entry and both fixture skills. The desktop required login for AI features and the CLI required authentication to create a session. |

Codex and Claude Code exposed the body to the fixture provider. Their
routing adapters only see prompt submission and still report
`not_verifiable`. OpenCode verified the tool result independently of the
stub's request. Regression tests rejected replayed calls, mismatches,
errors, truncation, empty wrappers and a heading with only a directory footer.

### Antigravity and Grok Build follow-up

Antigravity used its [custom Gemini endpoint](https://antigravity.google/docs/install/?tab=cli)
with a dummy key and loopback responses. The [repeatable test](ACTIVATION.md#repeat-the-antigravity-smoke-test)
checked the conversation contents separately from the system skill catalog.
Each cell below passed in a fresh process.

| Prompt | Published v1.2.0 | After source `init --refresh` | After hook removal |
| --- | --- | --- | --- |
| Ordinary calibration request | Hint only | Hint only | No hint or skill body |
| `/quasar-photometry` plus task | Synthetic body | Synthetic body | Synthetic body |
| `/hey-hi-hello` plus task | Old entry body | Updated entry with `--vault-id` | Updated entry retained |

Neither slash command received a duplicate hint. The initial `--mode plan`
probe produced a `/plan` prefix, which the slash guard skipped. Use an
ordinary prompt for the hint check. The router sees only `PreInvocation`
and cannot independently verify the later request.

[Cursor became Grok Build](https://grok.com/news/cursor-is-now-grok-build?full=1)
on 2026-11-30. The desktop integration retains the agent ID `cursor`.
In a temporary home on a private virtual display, Linux inotify recorded
opens and reads of `~/.cursor/skills/hey-hi-hello/SKILL.md`, a second user
skill and a workspace `.cursor/skills/` fixture during startup. A second
launch reproduced the reads. Two control copies under `.cursor/off-path/`
saw no reads. Grok Build documents both the [skill paths and slash menu](https://docs.grok.com/build/agents-window/skills).
The [prompt hook](https://docs.grok.com/build/agents-window/hooks) cannot
append a routing hint. The CLI now stays silent for `hook --agent cursor`.

Refreshing the v1.2.0 Grok Build entry and running its generated command
separately selected `quasar-photometry` and ended in `not_verifiable`.
The signed-out desktop showed a login screen. Cursor CLI's ACP
`session/new` returned “Authentication required”. These isolated checks
established file discovery and command behavior separately.

### Grok Build manual entry

**Passed on 2026-12-21.** The maintainer supplied a desktop screenshot
(`Screenshot_20261221_115828.png`) and the completed response. The message
shows **Hey Hi Hello** attached to “explain this skill”. The activity log
shows the ranking step followed by “Explored 4 files”. The response
identifies the v1.2.0 entry at `~/.cursor/skills/hey-hi-hello/SKILL.md`
and reports running `rank --stdin --json --top 3`. The screenshot shows
Grok 4.7 as the model. It does not identify the desktop build.

| Reported result | Value |
| --- | --- |
| Scan | 6 roots, 466 skills, 465 eligible, about 238 ms |
| Diagnostics | 75 scan issues attributed to broken vault links, 112 duplicate skill IDs |
| Selected in order | `scheduling-and-queue` (81), `explain-interface` (76), `create-skill` (68) |

The entry ran and returned results. Ranking quality was mixed. The response
identified `create-skill` as relevant and explained why the two higher
scores were poor matches. These figures describe one local inventory.

The screenshot shows the attached skill after selection. The [slash-menu
check](ACTIVATION.md#check-the-grok-build-entry) still needs a view of the
open picker. The file count alone cannot identify individual reads. The
adapter continues to report `not_verifiable` for loads and `file_discovery`
for the earlier controlled check. This run covers manual desktop use only.

### Installation, upgrades and regression checks

- Installed the local npm tarball into a clean prefix. For Claude Code,
  Codex, OpenCode and Antigravity, `agents --json` showed
  `not_configured → configured → configured → not_configured` across
  install, `init --refresh` and `init --hook <agent> --remove`. Grok Build
  stayed unsupported for automatic routing.
- Installed published v1.2.0 in a separate prefix. Refreshing its four
  registrations with the development package updated entry files and hook
  commands or plugins with backups. All four still reported configured.
- Restarted Codex, Claude Code and OpenCode with the refreshed source
  build. Ordinary prompts received hints again. Codex reused the previously
  reviewed command path. After removal and another restart all three lost
  the hints. Native mentions in Codex and Claude Code still included the
  body. OpenCode's native tool still returned content, without router
  verification metadata.
- `npm run check` passed type checking, lint, build and 475 tests in 22
  files with two skips. `npm run eval:development` output was identical
  to commit `4c52ece` for both lexical modes. Baseline Hit@3 stayed at 49.1%
  and enhanced at 50.0% on the 112-prompt set. Each retained one
  prohibited selection. The blind release set was left untouched.

Real Windows and macOS installations remain deferred.
See [upgrade and rollback](ACTIVATION.md#vault-fallback-and-upgrade).

## V2-P3 writing and technical requests

On 2026-12-15, Linux x64 with Node 26.15.0 ran the [pinned MiniLM
provider](MODEL.md) in a temporary home against the same 28 synthetic skills.
Before changing the ranker at `2fa7c0f`, we paired ten existing writing
prompts with [technical requests](../tests/eval/technical-counterparts.json)
and recorded their SHA-256. The pairs share topics. For example, one
request asks for a toast celebrating a database migration and its partner
asks for a reversible migration. We used these pairs for development.

| Mode | Writing empty | Technical target in top 3 | Both correct | All supplemental negatives empty |
| --- | ---: | ---: | ---: | ---: |
| Baseline lexical | 4/10 | 10/10 | 4/10 | 70/80 |
| Enhanced lexical | 4/10 | 10/10 | 4/10 | 70/80 |
| Hybrid before | 3/10 | 10/10 | 3/10 | 73/80 |
| Hybrid after | 10/10 | 10/10 | 10/10 | 80/80 |

All technical prompts returned selections. The writing prompts are a
subset of the 80 negatives. No extra cases enter the fixed splits.
The [evaluation](../tests/benchmarks/README.md#negative-development-controls)
now fails for any hybrid selection on the supplement or a missed technical
target in the top three. This inventory has no creative writing specialist.
A matching writing skill can still be selected when installed.

### Frozen results and verification

| Hybrid metric | Development | Validation |
| --- | ---: | ---: |
| Candidate required Recall@5 | 103/107 | 73/78 |
| Selected required Recall@5 | 58/107 | 34/78 |
| Selected precision@5 | 59/63 | 38/47 |
| Hit@3 | 59/108 | 38/80 |
| Negative false activation | 0/4 | 3/32 |
| Prohibited selections | 1 | 2 |
| Empty | 49/112 | 65/112 |

These results match the previous measurements. Neither split added
prohibited pairs or newly activated negatives relative to baseline.
Validation false activation is still 9.4% against a 5% target. The blind
release set was left for the release gate.

- `npm run check` passed in the checkout with 448 tests passing and two
  platform skips. Type checking, lint and build passed.
- `eval:development`, `eval:negatives` and `eval:validation` ran with
  `-- --model-home "$MODEL_HOME"`. The built CLI selected nothing for the
  toast, reported `writingContextMasked`, then reused 28 vectors and
  selected `database-migrations` for the technical request.
- `eval:ablation`, historical `eval` and `benchmark` completed separately.
  The curated lexical benchmark retained 99% Recall@5 and 50/50 Hit@3
  with 14/50 empty at the selection floor.

The [English patterns](../src/task-envelope.ts) can miss paraphrases or
hide useful information when instructions share a sentence. Use separate
clauses for distinct requests. Choose `--strategy lexical` to bypass the
hybrid rules or build `2fa7c0f` for the earlier hybrid behavior.
No migration is needed.

### Development selection misses

Each row accounts for 107 required prompt/skill pairs from the fixed
development split. For every missing selection, `eval:development` first
checks the top five candidates, then the score floor and the recorded
selection decision. A skill outside the first five candidates can still be
selected. This run had zero such recoveries.

| Mode | Selected in top 5 | Outside candidate top 5 | In top 5 below 55 | Deferred |
| --- | ---: | ---: | ---: | ---: |
| Baseline lexical | 51 | 11 | 45 | 0 |
| Enhanced lexical | 53 | 11 | 43 | 0 |
| Hybrid | 58 | 4 | 44 | 1 |

The hybrid deferral came from a task facet already covered by another
skill. The largest group of misses was below the score floor. Lowering
that floor would also admit unrelated candidates. The [previous margin
experiment](adr/0006-calibrated-abstention.md#rejected-semantic-margin-experiment-on-2026-12-12)
introduced safety regressions, so this change keeps the existing threshold.

## V2-P3 negative controls and quoted text

On 2026-12-14, Linux x64 with Node 26.15.0 ran the [pinned MiniLM
provider](MODEL.md) against the 28 synthetic skills in temporary homes.
The original development split has only four negative prompts. The new
[supplement](../tests/eval/negative-controls.json) adds 80 separately written
requests across eight groups, each with its own intent ID. The author
had access to the ranker. The supplement was hashed before scoring and
then used for development. It supplies no blind or independent release
evidence. Existing fixtures and manifests are unchanged.

### Supplemental development results

| Mode | False activations | Wrong skills selected | Empty |
| --- | ---: | ---: | ---: |
| Baseline lexical | 10/80 (12.5%) | 11 | 70/80 |
| Enhanced lexical | 10/80 (12.5%) | 11 | 70/80 |
| Hybrid before the fix | 12/80 (15.0%) | 12 | 68/80 |
| Hybrid after the fix | 7/80 (8.8%) | 7 | 73/80 |

The five corrected requests asked for text operations on quoted input.
All seven remaining hybrid errors involve writing requests that mention a
technical topic. Six also occur in lexical mode. The additional hybrid error
selects a Kubernetes skill for a podcast interview about work-life balance.
The 5% false activation target remains unmet. The [regression check](../tests/eval/negative-controls.ts)
compares all selected prompt/skill pairs to recorded errors per mode.
It allows improvements and fails on a new pair even if totals are unchanged.

### Frozen split comparison

| Hybrid validation metric | Previous | After quoted text handling |
| --- | ---: | ---: |
| Candidate required Recall@5 | 73/78 | 73/78 |
| Selected precision@5 | 38/48 (79.2%) | 38/47 (80.9%) |
| Selected required Recall@5 | 34/78 (43.6%) | 34/78 (43.6%) |
| Hit@3 | 38/80 (47.5%) | 38/80 (47.5%) |
| Negative false activation | 4/32 (12.5%) | 3/32 (9.4%) |
| Prohibited selections | 3 | 2 |
| Empty | 64/112 | 65/112 |

The original development split retained 59/108 Hit@3, 58/107 selected
required Recall@5, 59/63 precision and 49/112 empty. Neither original split
added prohibited pairs or newly activated negatives relative to baseline.
No score or agreement threshold changed. The release-only blind run was skipped.

### Verification and rollback

- `npm run check` passed type checking, lint, build and all 22 suites with
  436 passing tests and 2 platform skips in an isolated project copy.
  Whole-directory lint still flags the unrelated untracked launch GIF
  `posts.json`, excluded from that copy.
- `eval:development`, `eval:negatives` and `eval:validation` ran with
  `--model-home` pointing at the temporary installation. `eval:ablation`
  and the historical `eval` ran separately. Historical Hit@3 remained
  48/50 on tuning and 15/30 on validation. The curated benchmark retained
  99% Recall@5 and 50/50 Hit@3, with 14/50 empty at the selection floor.
  Lexical in-process p95 was 1.39 ms and median cold CLI startup was 83.3 ms
  over three runs. These timings do not measure hybrid startup.
- The built CLI selected nothing for “Count the words in ‘machine learning’”.
  A separate CPU profiling request with a quoted symptom selected
  `performance-profiling` and reused all 28 vectors.

The edit detector recognizes a limited set of direct English operations
with paired quotes on one line. It can miss other wording or hide useful
context in a mixed request. Separate distinct tasks with a semicolon.
No migration is needed. Use `--strategy lexical` to bypass hybrid behavior
or build `d64f865` for the previous hybrid behavior with the supplement.
Automatic hooks remain lexical.

## V2-P3 calibration and CLI latency

On 2026-12-12, the follow-up used Linux x64, Node 26.15.0, Intel Core
i5-1155G7, 11,702 MiB RAM and the [same pinned MiniLM revision](MODEL.md).
Temporary homes isolated the model, synthetic inventories and vector caches.

### Selection quality

The [semantic margin experiment](adr/0006-calibrated-abstention.md) was
chosen on development data. Validation disqualified it. The final rerun
of `eval:development` and `eval:validation` with `--model-home` matched
the original hybrid results. Neither split added a prohibited pair or a
newly activated negative prompt compared with the lexical baseline.

| Split and rule | Selected precision@5 | Selected required Recall@5 | Hit@3 | False activations | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, retained | 59/63 | 58/107 | 59/108 | 0/4 | 1 | 49/112 |
| Development, rejected | 67/71 | 66/107 | 67/108 | 0/4 | 1 | 41/112 |
| Validation, retained | 38/48 | 34/78 | 38/80 | 4/32 | 3 | 64/112 |
| Validation, rejected | 39/51 | 35/78 | 39/80 | 5/32 | 5 | 61/112 |

Candidate required Recall@5 stayed at 103/107 on development and 73/78
on validation. The retained rule still misses the selection and negative
activation targets. Hybrid stays opt-in. The blind release set was untouched.

### Fresh CLI measurements

We alternated the previous build (`a0f7d02`) and the updated build, reversing
the order on each of the first 20 curated prompts. Each call spawned a new
CLI with 1,000 cached synthetic skills. Each build verified the model, used
hybrid retrieval and reused all 1,000 vectors on every prompt. JSON was
identical after removing the timing object. Times include startup and exit.

| Cached CLI, milliseconds | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Before, first comparison | 748 | 784 | 868 |
| Updated, first comparison | 652 | 690 | 733 |
| Before, final comparison | 744 | 760 | 776 |
| Updated, final comparison | 634 | 658 | 674 |
| Standalone updated benchmark | 659 | 695 | 707 |

The [standalone benchmark](../tests/benchmarks/README.md#v2-p3-scale-benchmark)
took 40.96 seconds to build the index and returned 8 empty results in 20
queries. These repeated synthetic descriptions test performance. Use the
labeled sets above for quality. At 20 samples p99 is the maximum, and
machine load can materially affect individual runs.

### Checks and rollback

`npm run check` passed type checking, lint, build and all 21 suites in an
isolated copy with 428 tests passed and 2 skipped. The working directory's
untracked launch GIF folder was excluded because its unrelated `posts.json`
still fails formatting. A cold CLI call embedded 40 skills across two worker
batches and `explain` reused all 40. At 1,000 skills a forced rebuild hit the
10-second worker deadline and returned three lexical matches in 10.21 seconds
including scanning. The previous vector cache retained its SHA-256 digest.

Model pins, score thresholds and cache format are unchanged. No migration
is required. To bypass the worker, select `--strategy lexical`. To restore
the prior worker implementation, rebuild from `a0f7d02`. Native Windows and
macOS checks remain deferred.

## V2-P3 hybrid evaluation on Linux

On 2026-12-12, the maintainer approved an explicit installer, the CI guard
exception and testing in temporary homes. Node 26.15.0 on Linux x64 installed
the [pinned model and runtime](MODEL.md) with `model install --yes`.
`model status` verified all seven files. With 28 synthetic skills,
`index rebuild` embedded 28. A fresh `rank --strategy hybrid` reused 28,
embedded zero skills and selected `accessibility-audit` for “audit WCAG
accessibility keyboard focus”. `explain` reported rank 1 in both channels
and cosine 0.794. One CLI call took 2,133 ms including worker startup while
other tests ran. This is a single observation, separate from the resident
provider timings in the [scale benchmark](../tests/benchmarks/README.md#v2-p3-scale-benchmark).

In a second temporary installation, truncating `vectors.json` caused the next
query to recompute all 28 vectors. A removal preview kept the files. Applying
`model remove --yes` deleted the model and vectors, and the next query
reported `model_unavailable` with lexical results. A separate inference probe
with `fetch` disabled made zero fetch calls and verified normalized vectors,
batch consistency and input truncation.

With 1,000 synthetic skills and no vector cache, the manual worker reached its
10-second deadline. The CLI reported `timeout`, returned three lexical matches
in 10,598 ms including scanning and left no partial vector index. For large
inventories, run `index rebuild` before manual hybrid ranking. Automatic hooks
do not start the worker.

Three fresh CLI processes with a copied snapshot of those same 1,000 synthetic
skills each reused all 1,000 vectors. CLI wall times were 1,641, 1,717 and
1,585 ms. Even the fastest exceeded one second. These three observations do
not establish a CLI p95.

### Checks and packaging

`npm run check` passed type checking, Biome, build and 21 suites with **425
tests passed and 2 platform skips** in an isolated copy after an offline
`npm ci`. The copy excluded the unrelated untracked launch GIF directory.
Linting the entire working directory separately flags a missing final newline
in its `posts.json`. The CI package check passed locally. An unpacked tarball
ran the hybrid worker against the 28 cached fixtures. The package contains
neither ONNX weights nor WebAssembly binaries.

`npm run eval` kept lexical Hit@3 at 48/50 on tuning and 15/30 on historical
validation, with 1 and 15 empty results respectively. `npm run eval:ablation`
found no new prohibited pairs or negative activations for enhanced ranking.
`npm run benchmark` retained 99% Recall@5 and 50/50 Hit@3 on the curated
raw ranking, with 14/50 empty and zero false activations at the production
floor. Rank p95 was 11.98 ms. Median cold startup was 319.1 ms during the
scale run, above the 150 ms target.

### Development and validation

Both runs used the real MiniLM provider, the same frozen fixtures and the
same denominators as [V2-P2](#v2-p2-lexical-evaluation-on-linux). Run with
`MODEL_HOME` pointing to a temporary home containing the verified installation.

```sh
npm run eval:development -- --model-home "$MODEL_HOME"
npm run eval:validation -- --model-home "$MODEL_HOME"
```

| Split and scorer | Candidate required Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative false activation | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, enhanced | 89.7% (96/107) | 93.1% (54/58) | 49.5% (53/107) | 50.0% (54/108) | 0/4 | 1 | 54/112 |
| Development, hybrid | 96.3% (103/107) | 93.7% (59/63) | 54.2% (58/107) | 54.6% (59/108) | 0/4 | 1 | 49/112 |
| Validation, enhanced | 85.9% (67/78) | 76.7% (33/43) | 37.2% (29/78) | 41.3% (33/80) | 4/32 | 3 | 69/112 |
| Validation, hybrid | 93.6% (73/78) | 79.2% (38/48) | 43.6% (34/78) | 47.5% (38/80) | 4/32 | 3 | 64/112 |

The development comparison in a temporary copy tried agreement bonuses of
0, 5, 10, 15 and 20 points. Selected precision was 93.3%, 93.4%, 93.7%,
91.2% and 92.0% respectively. The implementation uses 10 for the highest
observed precision. See [ADR 0006](adr/0006-calibrated-abstention.md)
for the mapping. Scores are uncalibrated. No validation cases were used to
choose the bonus.

Compared with baseline, neither split added a prohibited prompt/skill pair
or a newly activated negative prompt. Existing failures remain. Candidate
retrieval found 73 of 78 required skills on validation, but only 34 reached
the selected top five. The 85% selection objectives and 5% false activation
ceiling were missed. **Hybrid remains experimental.** The blind set was
reserved for a release gate. No package version or release channel changed.

### Migration and rollback

No migration is needed for default or legacy `bm25` configs. The previously
reserved `ranking.strategy: hybrid` now opts manual calls into hybrid,
including enhanced lexical fallback. Set the strategy to `lexical` and use
`model remove --yes` to delete the optional installation and vector cache.
No hook reinstall is required. The model and vector files were removed from all three temporary homes after testing. Native macOS and Windows testing remains deferred.

## V2-P2 lexical evaluation on Linux

On 2026-12-12, `npm run check` completed type checking, lint, build, and all
18 suites on Linux with Node 26.15.0 in a temporary checkout. **384 tests
passed and 2 platform-specific tests were skipped.** The CLI tests verified
that `rank` and `explain` honor enhanced mode and that old `bm25` config still
loads. Ranking tests covered facet scoring, typo corroboration, explicit
requests and exclusions, trust, follow-up abstention, negative triggers,
and bounded manifest hints.

The labeled corpus contains 224 written prompts across 14 domains. Its 56
intent families are exclusive to either development or validation, with
112 prompts in each split. Both use the 28 frozen synthetic skills. The
separate release-gate inventory contains 27 real public skill descriptions
with pinned upstream commits and license files. A separate author wrote 32
blind prompts without viewing the ranker, tuning prompts, or results.
The [fixture hashes](../tests/eval/V2-FIXTURES.sha256) are verified in CI.
The first blind evaluation ran at the v1.1.0 prerelease gate on 2026-12-12.

| Split and scorer | Candidate required Recall@5 | Selected precision@5 | Selected required Recall@5 | Hit@3 | Negative false activation | Prohibited selections | Empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, baseline | 89.7% (96/107) | 93.0% (53/57) | 47.7% (51/107) | 49.1% (53/108) | 0/4 | 1 | 55/112 |
| Development, enhanced | 89.7% (96/107) | 93.1% (54/58) | 49.5% (53/107) | 50.0% (54/108) | 0/4 | 1 | 54/112 |
| Validation, baseline | 84.6% (66/78) | 75.6% (31/41) | 35.9% (28/78) | 38.8% (31/80) | 4/32 | 3 | 71/112 |
| Validation, enhanced | 85.9% (67/78) | 76.7% (33/43) | 37.2% (29/78) | 41.3% (33/80) | 4/32 | 3 | 69/112 |
| Blind, baseline | 88.9% (24/27) | 81.3% (13/16) | 48.1% (13/27) | 48.1% (13/27) | 0/5 | 2 | 16/32 |
| Blind, enhanced | 88.9% (24/27) | 82.4% (14/17) | 51.9% (14/27) | 51.9% (14/27) | 0/5 | 2 | 16/32 |

Candidate recall measures retrieval before the configured floor and budgets.
Selected precision treats required and useful skills as relevant. Hit@3
counts positive prompts with at least one relevant selection in the first
three. Negative false activation counts prompts with no relevant skills
where a selection was made. Empty counts include both positive and negative
prompts. A prohibited label is explicit, and prohibited selections are
counted individually in the first five selections.

The first enhanced run split `OAuth` into two terms and counted them as
independent evidence for an authentication skill in a writing task.
Keeping the identifier intact reduced validation prohibited selections
from four to three. Regression tests also cover genuine OAuth requests
and acronym boundaries such as `HTTPRequest`.

The evaluation command now exits with an error if enhanced mode introduces
a prohibited prompt/skill pair or activates a previously empty negative
prompt. This comparison checks every selected skill. All three splits passed
that check. The V2-P2 gate requires a development recall gain without a
safety regression. The blind results fall short of the later V2-P3 hybrid
targets, so the enhanced scorer remains experimental.

Removing identifier handling reduced enhanced development Recall@5 from
53/107 to 51/107. Removing facet splitting, typo recovery, or manifest hints
gave the same aggregate results as enhanced mode on this split. The harness
uses an empty project, so its project ablation cannot estimate manifest
utility. The ranking tests exercise these signals directly.

In the older 30-prompt validation set, both modes returned 15 empty results.
In 13 empties, an expected skill had lexical evidence below 55. In the other
two, the expected skill had no lexical evidence, with target descriptions
12–17 words long. The short descriptions give those two cases limited vocabulary coverage.

The historical tuning set retained 48/50 Hit@3 with 1 empty result, and
the historical validation set retained 15/30 with 15 empties. The curated
in-sample benchmark retained 50/50 Hit@3 and 99% Recall@5, with 14/50 empty
results at the production floor. The v1.1.0 benchmark measured
1.08 ms mean and 1.94 ms p95 in-process rank time. Median cold start across
three cache-miss CLI spawns was 91.3 ms for the 28-skill inventory.
The runtime dependency audit reported zero vulnerabilities.

Reproduce the comparisons and per-domain tables from the repository root.

```sh
npm run eval:development
npm run eval:validation
npm run eval:ablation
npm run eval
npm run benchmark
```

Run `npm run eval:blind` only at the release gate. It verifies the frozen
inputs and prints aggregate and per-domain metrics for both scorers. Public
fixture provenance and licenses are indexed in
[provenance.json](../tests/eval/public-skills/provenance.json).

## V2-P1 hardening checks on Linux

On 2026-12-10, `npm run check` passed type checking, lint, the build, and
372 tests, with 2 platform skips, on Linux with Node 26.14.0.

The executable tests cover absolute installed launch paths, rejection of
relative or project-local `PATH` targets, literal argument passing, and the
standard Windows npm shim layout in a fixture. The automatic hook installers
still preserve unrelated settings. `doctor` uses a synthetic prompt for its
probe and excludes it from the latest diagnostic record.

Scanner tests cover configured roots, external project links, final duplicate
winners, YAML and file limits, trust rules for directories whose names begin
with two dots, and cache invalidation. The linked-cache fixture's target stays
unchanged. The existing tuning and validation evaluations still report 48/50
and 15/30 top-3 hits respectively.

Hook tests launch parallel CLI processes against temporary profiles. They
check that a duplicate admission produces one hint, that a limit of two
admits two distinct hints, and that an explicit retry still counts toward the
cap. Diagnostics are absent by default. When enabled, the latest result has
`0600` permissions on Linux and contains no prompt or session text.
The same tests exercise inactive session expiry, preservation of locked state,
and empty responses when session state is unsafe or unavailable. Prompt
fingerprints use a private key kept separately from the session records.

Measured numbers quoted in the README/PLAN/PRD (latency, token estimates,
eval hit rates) follow the rule in `CONTRIBUTING.md`: no number enters a doc
without naming how and where it was measured.

## Clean Linux installs from GitHub and npm

On 2026-12-08, a fresh Linux home isolated with Bubblewrap ran
`npx --yes hey-hi-hello --version` and reported the npm release `0.3.0`.
`npx --yes skills@1.10.1 add zvirox/hey-hi-hello --global --yes --agent codex --skill hey-hi-hello`
cloned the public repository and installed its entry skill at
`~/.agents/skills/hey-hi-hello/SKILL.md`. The entry used the expected
`npx -y hey-hi-hello rank` command. Running it against the fresh inventory
returned valid JSON, discovered the entry skill, and excluded it from
selection as intended. Temporary profile changes were removed with the
isolated home.

A separate clean Linux profile installed the tarball built from the checkout
into an empty npm prefix. The installed binary reported the expected version,
installed the Codex entry skill with `init --agents codex`, and completed `rank`
and `status` with valid JSON. The final CI smoke script was also run locally
and asserted that the packaged CLI selects the seeded `frontend-ui` fixture.

## Vault move/restore on a real 442-skill inventory

- **When / where:** 2026-12-07, Linux, the maintainer's machine (recorded in
  commit `cc238a7`).
- **Commands:** `hey-hi-hello vault move --all` (applied), then `status`,
  `rank`, and `hey-hi-hello vault restore --all`.
- **Observed:** after `move --all` only the entry skills remained in the
  agent folders; `status` reported estimated inventory tokens dropping from
  28,567 to 156 (28,411 saved); routing still found the vaulted
  `frontend-ui` skill (score 81); `restore --all` matched all 5,395 entries
  and 4,339 file hashes, leaving the tree byte-identical.
- **Also found:** a shared-target symlink bug (a vaulted symlink whose
  target was vaulted too disappeared from `status`/`doctor`), fixed in
  commit `308acfe` and covered by tests.

To repeat: point `HOME` at a real skill installation, run
`vault move --all --yes`, check `status` and `rank` still work, then
`vault restore --all --yes` and compare a recursive hash listing before and
after.

### Follow-up: agent-scoped vault on OpenCode (2026-12-08)

Reported from a separate OpenCode session on the maintainer's machine
(425-skill shared store):

- **Command:** `vault move --all --agent opencode --yes` (left in place;
  undo is `vault restore --all --agent opencode --yes`).
- **Observed (from `status` before/after):** OpenCode-visible skills
  422 → 1 (the entry skill); 421 skills in the vault; estimated
  OpenCode tokens/turn ~50,034 → ~51 (all-agent totals 150,581 → 100,586,
  since other agents were untouched). `doctor` afterwards: vault manifest
  421 entries, all present and matching. Routing still found vaulted
  skills by their real paths (e.g. `rank "review my UI for accessibility
  problems"` → interface-review, ui-ux-pro-max, web-design-guidelines).
  The shared store stayed intact (425 entries, 101 MB) — vaulting moved
  only the OpenCode symlinks. Other agents untouched (Claude 422, Codex
  417, Kilo 334 visible).
- **Caveat observed:** the session that ran the move had already loaded
  its skill list, so it kept "seeing" vaulted skills until restarted —
  from the next session on, OpenCode sees only the entry skill and routing
  pulls skills in on demand, which is the intended behavior.
- **Follow-up fixes applied afterwards (2026-12-08):**
  `hey-hi-hello init --refresh` (entry skills restamped to v0.2.0, with
  backups of the unstamped copies), `init --hook opencode`, and
  `init --hook codex` — after which `doctor` is green on every check.

## Claude Code hook in a headless session

- **When / where:** 2026-12-07, Linux, the maintainer's machine (feature in
  commit `2e33a7f`). The exact Claude Code version was not recorded at the
  time; the hook contract (event JSON on stdin, plain stdout at exit 0 is
  added to the model's context) was taken from the then-current Claude Code
  hooks documentation rather than assumed.
- **Commands:** `hey-hi-hello init --hook claude`, then a headless Claude
  Code session submitting an ordinary task prompt.
- **Observed:** the hint block below was added to the model's context and
  the session proceeded normally:

  ```
  Relevant skills for this task (read before starting):
  - frontend-ui — /home/.../frontend-ui/SKILL.md
  ```

To repeat: `hey-hi-hello init --hook claude`, start a Claude Code session,
submit a task, and confirm the hint block appears. The hook itself can also
be exercised directly, without Claude Code:

```sh
printf '%s' '{"hook_event_name":"UserPromptSubmit","prompt":"design an accessible settings dashboard","cwd":"/path/to/project"}' | hey-hi-hello hook
```

## Codex hook in a live CLI session

- **When and where:** 2026-12-08, Linux, Codex CLI `0.174.0-alpha.17`
  bundled with ChatGPT Desktop, using `hey-hi-hello` v0.3.0.
- **Setup:** The maintainer reviewed and trusted the installed
  `UserPromptSubmit` hook via `/hooks`. The bundled CLI was launched with
  `--no-daemon` because its background server package was unavailable.
- **Observed:** The Codex session transcript recorded the hook's hint block
  as developer context, with `systematic-debugging` as the selected skill.
  The prompt hash matched the entry in the session's hook-state file, and
  Codex completed the turn with `OK`. This verifies delivery of the skill
  hint. The probe only requested a reply, so it did not check skill loading.

To repeat after trusting the hook, submit the probe from the repository root:

```sh
codex --no-daemon -a never exec --json -s read-only \
  'Systematic debugging for a reproducible test failure. Hook verification only. Reply OK. Do not use tools or change files.' </dev/null
```

Use the thread ID from `thread.started` to find the session transcript under
`~/.codex/sessions/`. Look for `Relevant skills for this task` in a developer
message. The `OK` reply alone does not confirm hook execution.

On the same day a separate Codex CLI run with `--disable hooks` received a
manual `/hey-hi-hello` request. The transcript shows Codex reading the installed
entry skill, running `hey-hi-hello rank`, and reporting `systematic-debugging`
as the first selected skill.

## OpenCode hooks and manual skill attachment

On 2026-12-08, the installed OpenCode v2.4.5 ran in a temporary profile with
`opencode serve --hostname 127.0.0.1 --port 0` and a loopback model stub. The
plugin was installed with `hey-hi-hello init --hook opencode`. A test session
used a different workspace from the server's launch directory.

- The admitted prompt, active session, and outgoing model request all
  contained the workspace `quasar-photometry` skill hint. The adapter uses
  the session workspace and session ID supplied by OpenCode.
- Repeating the prompt in the same session produced no second hint. A new
  session received the hint again, and a forced hook failure left the
  incoming prompt intact.
- With the plugin disabled, the server did not register a `/hey-hi-hello`
  command. Attaching `@hey-hi-hello` through the native skill picker added
  the installed entry instructions to context. Running those instructions
  separately selected `quasar-photometry`.

The stub recorded what OpenCode would send to a model. The probe covered
hint delivery, deduplication, and manual skill attachment.

### Other manual agent checks

On 2026-12-08 the headless Claude Code v2.1.337 manual probe received an
authentication error. The prior automatic hook check is recorded above.
The Cursor executable was unavailable in the test environment. Antigravity's
desktop launcher exited before opening a testable window, so its manual
probe was inconclusive. See the [later CLI and Grok Build checks](#antigravity-and-grok-build-follow-up).

## Interactive `init` wizard in a real terminal

- **When / where:** 2026-12-06, Linux, in a tmux pane (Phase 1 wizard slice).
- **Observed:** detected agents pre-selected, vault and hook questions
  asked, plan summary shown, cancel installed nothing, and `--json`/CI
  invocations still fail closed without touching the filesystem.

## Latency figures quoted in the docs

- **Where:** the maintainer's Linux machine against a ~275-skill real
  inventory (not the synthetic eval fixtures), measured 2026-12-08 after
  the lazy zod/yaml loading slice.
- **How:** wall clock of full CLI invocations (`rank`/`scan`), which
  includes Node startup; in-process ranking time is the `inProcessRankMs`
  field of `rank --json`.
- **Earlier figures:** ~245–265 ms first (uncached) run, ~116–159 ms warm
  runs (median ~129 ms) with the `index.json` cache; in-process ranking
  ~13 ms; `--version` alone ~44 ms. The `< 150 ms` cold-start (cache-miss)
  target is **not met** — see `docs/PLAN.md`. The remaining cold cost is
  first-parse work (lazy zod/yaml load plus YAML parsing of every skill),
  which lazy loading moved but cannot remove.

### Cache and scanner follow-up

On 2026-12-08, a Linux comparison on Node 26.14.0 alternated the baseline
bundle (`0609f3f`) and the scanner candidate for 21 runs per command and
inventory. It cleared the CLI index before each cold run and left the OS
file cache warm. The measurements include startup and index creation.

| Inventory | Command | Baseline median | Updated median |
| :--- | :--- | ---: | ---: |
| 275 skills copied from the installed inventory | Cold `rank` | 224.57 ms | 174.31 ms |
| 275 skills copied from the installed inventory | Warm `rank` | 124.38 ms | 108.39 ms |
| 437 installed skills | Cold `rank` | 339.62 ms | 251.29 ms |
| 437 installed skills | Cold `scan` | 295.65 ms | 200.29 ms |
| 437 installed skills | Warm `rank` | 158.49 ms | 140.23 ms |

The **<150 ms cold-start target remains open**. Median in-process ranking
was 33.70 ms on the 275-skill sample and 53.62 ms on the larger inventory.
The comparison preserved all 437 discovered records, 37 collisions, and
991 issue paths in the installed inventory. A separate scanner fixture
found all 16 expected paths with the index disabled, empty, and populated.

## 10-task manual field test (2026-12-08, OpenCode)

Ten realistic task prompts against the real 275-skill inventory. The
expected skill for each was written down **before** any rank run
(hit = expected id in `selected` from `rank --top 3`); the top-selected
skill file was then read and one instruction from it applied as a
micro-verification. This is the manual-workflow counterpart of the held-out
eval: on messy real phrasing, selection is strong when vocabulary overlaps
and empty when it does not.

| # | Task | Expected | Selected (top) | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| 1 | "windows ci is red again, looks like a path separator thing in the tests" | systematic-debugging | (none; near: canva 44) | Miss — empty, expected not near either |
| 2 | "give my last commit a hard review for bugs and security issues before i merge" | code-review-sensei | code-review-sensei (86), review-security (57) | **Hit (top-1).** Its review framework applied to the slice diffs reviewed here |
| 3 | "the settings screen is impossible with just a keyboard, tab order jumps around" | better-accessibility | (none; near: update-cursor-settings 51, frontend-ui 48) | Miss — empty |
| 4 | "this changelog paragraph sounds like ai slop, rewrite it like a person wrote it" | humanize | humanize (68), voice-builder (61) | **Hit (top-1).** Its hard rules applied as a scan: the 0.2.0 changelog section has 7 em dashes in 754 words and 11 semicolons — flagged, not rewritten |
| 5 | "audit the dependencies and config parsing for vulnerabilities" | security-audit | security-audit (62) | **Hit (top-1).** Guidance-mode lens: config trust boundary (reserved keys, 64 KB cap) is test-covered |
| 6 | "my bash cleanup script deleted the wrong files again when a variable was empty" | shell | (none; near: short-form-video-script 48) | Miss — empty; "bash"↔"shell" vocabulary gap |
| 7 | "design a hero section for the project landing page that does not look templated" | landing-page-design | design-taste-frontend (93) | Miss vs pre-registration, **better than expected**: the anti-template specialist is arguably the stronger pick |
| 8 | "the readme needs a maintainer section listing my other projects" | github-readme | (none; near: github-readme 46) | Miss — expected is near-miss #2, 9 points under the floor |
| 9 | "the dashboard page feels sluggish, hunt down what is slow" | frontend-ui | (none; near: web-motion 43, frontend-ui 42) | Miss — expected is near-miss #2 under the floor |
| 10 | "run a security review pass over the new hook code before release" | review-security | review-security (75), code-review-sensei (70), review (68) | **Hit (top-1).** The skill directs launching a security-review subagent (unavailable in this harness); its intent was applied manually — hook fail-silent behavior and the 2 MB stdin cap are test-covered |

**Score: 4/10 exact top-1 hits, 1 better-than-expected top pick, 5 empty
results.** Improvement over no routing is verifiable where selection fires
(tasks 2, 4, 5, 7, 10); the empties are the same messy-phrasing gap the
held-out eval measures at 33%. Reproduce with
`hey-hi-hello rank "<prompt>" --json --top 3` against the installed
inventory.

## Agent hook contracts (researched 2026-12-07)

Checked against current official documentation before building adapters —
no contract was assumed from memory.

- **Codex** (`developers.openai.com/codex/hooks`): `UserPromptSubmit`
  command hooks in `~/.codex/hooks.json` receive JSON on stdin with
  `hook_event_name`, `prompt`, `cwd` (plus session/turn fields) — the same
  shape our hook command already parses — and plain stdout is added as
  extra developer context. Our adapter merges into that file with the same
  backup/remove discipline as Claude Code settings. Caveat, documented in
  the README: Codex requires the user to review and trust the hook via
  `/hooks` before it runs. Covered by tests (merge, backup, remove,
  Codex-shaped event execution, `doctor` check) and [live-verified in the
  Codex CLI on 2026-12-08](#codex-hook-in-a-live-cli-session).
- **OpenCode** (`opencode.ai/docs/plugins` and the server-plugin docs):
  local plugins load from `~/.config/opencode/plugins/`, and server
  plugins can register `ctx.session.hook("prompt", …)` to mutate the
  prompt draft (`text`, `files`, `skills`) at admission. Our adapter
  generates a small plugin package that runs the same fail-silent `hook`
  command and appends its hint block to `prompt.text`. The generated
  TypeScript was exercised in an installed OpenCode server. See the
  [live check](#opencode-hooks-and-manual-skill-attachment) for delivery and
  session deduplication results.
- **Antigravity** (`antigravity.google/docs/hooks`, fetched 2026-12-08):
  global hooks live in `~/.gemini/config/hooks.json` as named entries;
  `PreInvocation` receives JSON on stdin (`lastUserInput`,
  `conversationId`, `cwd`) and injects context via stdout
  `injectSteps[].systemMessage`. Our adapter (`init --hook antigravity`)
  merges a `PreInvocation` command handler with the usual backup/remove
  discipline, and `hook --agent antigravity` speaks that contract.
  Verified end to end at CLI level (install → execute → dedupe on the
  second identical invocation, which returns `{}`), and **live-verified
  in a real Antigravity session on 2026-12-08**: after an app restart
  the `PreInvocation` hook injected the hint block (vault paths) into
  the session and recorded it in hook-state. Follow-up the same day: Antigravity
  became a first-class agent (entry install, discovery root, vault)
  after vaulting Codex's shared store dangled its 216 farm symlinks —
  `vault move --all --agent antigravity --yes` then vaulted the farm
  including dangling links (216 moved, entry skill kept), `doctor`
  green including `hook (antigravity)` execution. Note the installed
  hook command points at the dev `dist/cli.js` until the next release
  is installed globally; `init --refresh` repoints it. After updating
  to v0.3.0 the same day (`hey-hi-hello update`, which also repointed
  the hook to the PATH binary), `status` showed the completed picture
  across all five agents: 1,485 of 1,490 skills vaulted, estimated
  per-turn injection ~184,559 → ~195 tokens, Antigravity native 1 /
  vault 216, and `doctor` green including entry-skill v0.3.0 stamps and
  hook execution.
- **Cursor** (`cursor.com/docs/hooks`): `beforeSubmitPrompt` receives the
  prompt but its output schema is only `{continue, user_message}` — there
  is no field to inject context into the submission. Automatic routing
  therefore cannot be built on it; Cursor stays on the manual entry skill.
  Revisit if Cursor adds a context-injection output field.

- **Session recursion guards** (built 2026-12-08): when the event carries
  a session id, the hook records prompt hashes (never prompt text) with
  unique event ids under `~/.hey-hi-hello/hook-state/`, suppresses
  identical re-admissions, caps injections at 50 per session, and prunes
  state older than 7 days. Live smoke: identical second event in one
  session returned empty; a new session routed again.

## V2 baseline freeze (v1.0.0) — 2026-12-09

Frozen reference point for all V2 work (PLAN §7). The v1.0.0 state was
first reproduced by external review on 2026-12-08, then re-run here on
2026-12-09 after the V2-P0 hotfix slices; deltas are explained, none
material.

- **Commit:** `628995b` (v1.0.0 tag). **Environment:** Linux
  7.3.8-1-cachyos x86_64, Node v26.14.0, npm 12.2.3. (This machine's
  system Node currently needs an `LD_LIBRARY_PATH` symlink workaround
  for a missing `libsimdjson.so.37`; all commands below ran with it.
  Environment caveat, not a repo property.)
- **Tests at freeze:** 317 passed / 3 skipped at `628995b` (reviewer);
  324 passed / 2 skipped on the working tree after the V2-P0 hotfix
  slices and this freeze test (326 total).
- **Eval (28 synthetic fixtures):** tuning set 96% top-1/top-3 (48/50);
  validation set — formerly "held-out", renamed in V2-P0 because
  aggregate checks during tuning mean it is no longer blind — 50%
  top-3 (15/30), all 15 misses empty results.
- **Benchmark (50 curated prompts, in-sample):** Precision@5 20.0%
  (single-label ceiling), Recall@5 99%, Hit@1 92%, Hit@3 100%,
  false-activation 0%, empty 28% (14/50), in-process mean 1.58 ms /
  p95 2.22 ms, cold-start CLI on the 28-fixture inventory 85.2 ms
  (median of 3; run-to-run variance on this machine is wide).
- **Package contents (`npm pack --dry-run`):** 12 files — `LICENSE`,
  `README.md`, `SKILL.md`, `package.json`, and `dist/` (cli.js +
  chunk/wizard/update chunks with sourcemaps). No `docs/` or `tests/`.
- **Fixture freeze:** `tests/eval/skills` hashes to
  `0953e07d…fa768` (28 files), recorded in `tests/eval/FIXTURES.sha256`
  and enforced by `tests/fixture-freeze.test.ts`. The corpus's
  vocabulary was edited after prompts were seen during earlier tuning;
  from this freeze, changes require updating the hash with a recorded
  decision.
- **Maintainer-reported, not reproduced in this freeze:** ~174 ms
  median cold routing on a 275-skill sample (see PLAN Phase 0 exit
  criterion), lossless vault restoration on a 442-skill inventory,
  and the 10-task field test above.

## Automated coverage behind these claims

- `tests/cli.test.ts` — CLI output contracts, including real-output checks
  for `explain` (matched terms, decision line) and `inventory` (scope, trust,
  location, vault marking), hook wiring, and fail-closed `init`.
- `npm run eval` / `npm run eval:heldout` — ranking hit rates on synthetic
  fixtures (tuning set and validation set — formerly "held-out", since
  relabelled because aggregate checks during tuning mean it is no longer
  blind — reported separately).
- `npm run benchmark` — 50-prompt curated benchmark across 11 domains.
  The follow-up calibration retained Recall@5 99%, Hit@3 100%, and zero
  false activations. Validation top-3 selection reached 50%. See
  `tests/benchmarks/README.md` for the metric definitions and the
  conditional-upgrade decisions (embeddings deferred, sqlite not triggered).
- GitHub Actions CI — the full suite on Ubuntu, Windows, and macOS.
