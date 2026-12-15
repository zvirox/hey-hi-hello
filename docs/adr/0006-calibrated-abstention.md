# ADR 0006 — Calibrated abstention vs the fixed score floor

- **Status:** Proposed (study required in V2-P2/P3 before any change)
- **Date:** 2026-12-09

## Context

Selection uses a fixed floor (`minimum_score: 55` over 0–100 bands).
Validation misses are almost all empty results: the floor, vocabulary
coverage, and thin descriptions all feed abstention, and today they
are indistinguishable. RRF (ADR 0001) produces rank scores, not
calibrated 0–100 confidence, so it cannot simply replace the floor.

## Decision

No change until measured. V2-P2 investigates abstention (candidate
recall reported separately from abstention; floor vs vocabulary vs
description thinness), and V2-P3 calibrates thresholds on positive
and negative examples with a documented mapping from retrieval
scores to selection decisions. `nearMisses` reporting stays.
Any floor replacement is a behaviour change requiring migration
notes and regression evidence on all evaluation sets.

## V2-P3 experiment on 2026-12-12

For manual hybrid ranking, use the greater of the lexical score and the
semantic score. The latter is the floor of 100 times positive cosine similarity
plus 10 points when both channels retrieved the skill, capped at 100.
The bonus was chosen on development data. At the default 55 minimum, a
semantic-only match needs 0.55 and a corroborated match needs 0.45.
RRF affects ordering only. Existing score bands and budgets still apply.
These points have no probabilistic interpretation. [Validation](../VERIFICATION.md#v2-p3-hybrid-evaluation-on-linux)
leaves calibration and any replacement of the default floor open.

## Rejected semantic margin experiment on 2026-12-12

The development study tested a supporting score of 55 when all candidates
fell below 55 on a single facet. The strongest semantic match needed cosine
≥0.30, a lead ≥0.10 over a second positive hit, a top-three lexical rank,
and either two matched terms or a name/tag hit. The rule preserved higher
configured thresholds, trust and the usual selection budgets.

Development selected required Recall@5 improved from 54.2% to 61.7%.
Validation exposed two new prohibited selections and one new activation on
a negative prompt. We discarded the rule and retained the previous mapping.
The development split has only four negative examples. Future calibration
needs more independent negatives before trying another threshold.
See the [comparison](../VERIFICATION.md#v2-p3-calibration-and-cli-latency).

## Development controls on 2026-12-14

The [separate 80-prompt supplement](../VERIFICATION.md#v2-p3-negative-controls-and-quoted-text)
exposed false matches on quoted input to literal text edits. Hybrid now
omits those spans before scoring. The fixed floor, agreement bonus and
eligibility rules stay in place. The remaining writing requests require
further study. No rejected margin rule was reintroduced.

## Writing context on 2026-12-15

In the [paired comparison](../VERIFICATION.md#v2-p3-writing-and-technical-requests),
all ten technical requests already selected their target skill. Seven
writing requests triggered a technical skill simply by mentioning the topic.
For recognizable English writing requests, hybrid now narrows the text
used for lexical matches, technology hints and embeddings. The same
preprocessing applies during fallback. Original negative triggers and
explicit skill controls still apply. Keep the existing threshold and
agreement bonus. Validation showed no improvement on the fixed splits.

## Consequences

- The 55 floor and its config key keep working unchanged through V2-P2.
- "Force a match" is never the fix for empty results; abstention with
  reasons is a valid, reportable outcome.
