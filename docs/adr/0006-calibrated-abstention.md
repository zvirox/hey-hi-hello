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

## V2-P8 development experiment on 2026-12-31

Keep the 55 floor and baseline scorer. Try paired technical vocabulary
in the opt-in providers when a facet has no supporting lexical result.
For example, a pod and a probe together can indicate Kubernetes even if
the skill metadata omits both words. Require an unambiguous match in
eligible names or tags. Give this evidence only the supporting score.
Share the writing filters with enhanced lexical ranking and retain raw
negative triggers. No new model, config key or persisted state is needed.

An experiment changing product names throughout lexical tokenization
introduced one new validation violation. We discarded that change.
Compound product names are kept intact only for the topic check. The
[measured comparison](../VERIFICATION.md#v2-p8-ranking-follow-up) shows a
large development gain, a smaller validation gain and lower precision
on the repeated release set. Keep this experimental. Further work needs
development coverage across inventories and independently collected
prompts for release review.

## V2-P8 broader inventory review on 2026-12-31

The earlier fallback depended on tags. In the expanded experiment we
count supporting terms in the description and prefer distinct exact
matches to repeated label synonyms. An inferred description topic for
a tagged skill needs agreement with its tags. Require a directed
operation for a product-name fallback and reject ambiguous products.
Keep score 55, the existing semantic mapping and all selection limits.

The first version introduced four validation violations. A separate
semantic margin experiment produced no measurable development gain and
was discarded. The [revised comparison](../VERIFICATION.md#v2-p8-broader-inventories)
removed the four new violations and recovered release precision above
85% for hybrid. Validation precision still fell slightly. Keep both
paths opt-in and evaluate future changes on independent data.

## Adaptive routing experiment on 2027-01-01

Keep the 55 floor. Only two of 41 missed validation requirements in hybrid
were within five points of it. A global relaxation would also affect
ambiguous negatives, which already exceed the allowed activation rate.

Test directed operations against both structured labels and capability
descriptions in the opt-in modes. For example, a request to document a
workflow before opening a pull request can match a review tag solely
because of the timing clause. Allow a unique documentation match at 55
and cap that incidental lexical rival at 54. Preserve primary matches,
multiple qualifying candidates, separate tasks and explicit controls.
Independent semantic evidence can still qualify a candidate.

The [comparison](../VERIFICATION.md#adaptive-routing-p1-and-p2) improved
development results only. Keep these signals experimental pending
independent validation. The semantic mapping and default mode stay fixed.

## Follow-up on broader development requests

Reject the trial that lifted a single directed request to 55 when its
semantic leader had cosine at least 0.25, led by 0.06 and also ranked
in the lexical top five with at least 20 points and a shared content term.
The trial reached 64/64 on engineering development. Hybrid validation
remained at 39/78 required selections and added a prohibited selection
and a negative activation. Remove the promotion. Retain the previous
semantic mapping, paired lexical cues and checks for incidental wording.
See [the comparison](../VERIFICATION.md#adaptive-routing-p2-and-p3).

## Implicit requests and sparse descriptions

Keep the 55 floor and the existing semantic mapping. When direct topic
matching finds neither a winner nor a conflict, pool vocabulary across
rules for the same specialty. Require a subject and a separate contextual
cue. A description must contain the specialty and at least two related
terms. Require direct overlap or three request cues. Reject conflicts
with tags and competing candidates. The fallback can only contribute
a supporting score. Named deployment targets require a deployment verb,
a unique provider in the descriptions and another task match.

[Development and validation](../VERIFICATION.md#implicit-requests-and-cold-startup)
show that improvements on sparse development descriptions transfer only
partially. Keep the feature opt-in.

## Requested work and incidental terms

The [scope comparison](../VERIFICATION.md#requested-work-and-warm-startup)
uses separate engineering and workflow development catalogs. For opt-in
ranking, remove clear English refusals before either channel scores a
request. Retain the form of creative writing and the grammatical operation
when masking examples. Returning an empty facet list for those requests
skipped the encoder and failed the supplemental hybrid check.

A longer request matching only two description terms of a tagged skill
needs corroboration. A paired topic, directed operation or independent
semantic match can still supply evidence. Keep compound product names
together to avoid accidental phrase bonuses. For untagged skills sharing
a product, consider the operation and artifact together. A unique workflow
can displace an incidental lexical rival missing that artifact. Preserve
explicit requests and run the normal eligibility and budget checks.
Natural language filters cannot guarantee an exclusion. The canonical
ID control remains available.

Keep the 55 floor, semantic mapping and baseline default. Report absolute
quality gates separately from new violations against baseline.

## Overlapping workflows

Keep the semantic mapping and the configured score floor. For one
unambiguous operation on a shared product, prevent semantic similarity
from restoring a competing workflow that lacks the requested object.
This decision applies to untagged peers with recognized workflows. A
second facet can supply its own evidence. Never demote an explicit ID.

The [development and frozen results](../VERIFICATION.md#workflow-selection-and-json-startup)
measure retrieval, selection, prohibited pairs and negative activations
separately. A new development catalog can expose a failure mode. Success
there cannot establish that the same rule will transfer to other catalogs.

## Consequences

- The 55 floor and its config key keep working unchanged through V2-P2.
- "Force a match" is never the fix for empty results; abstention with
  reasons is a valid, reportable outcome.
