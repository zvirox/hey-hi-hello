# Blood project intelligence for Hey Hi Hello

**Design for review · 2 January 2027 · Option C with hybrid learning**

The maintainer chose project-aware routing, a Blood algorithm and hybrid learning. Explicit feedback carries the most weight. Verified behavioral evidence is optional and stays within the project. This draft proposes the interfaces, defaults, model, thresholds and rollout below. Approval of the direction leaves those details open for review.

This is a design and proposed sequence of work. The [adaptive routing roadmap](../../PLAN.md#adaptive-routing-plan), feature freeze, default package and live hosts stay unchanged. No phase below is marked implemented.

## Recommendation

Test the scoring algorithm in Blood and TypeScript on the same inputs before investing in native distribution. Let the router enforce access and budgets. Score locally with project evidence first, use the existing optional encoder only on uncertain requests, and learn primarily from explicit corrections. Start every new project with neutral history.

Two results decide whether to proceed. The algorithm must recover useful skills on unfamiliar tasks without introducing prohibited selections. The Blood implementation must also save enough time across the entire CLI call to justify shipping another executable. Either result can stand on its own.

| For a review of | Start here |
| --- | --- |
| Accuracy gap and alternatives | [Evidence](#evidence-and-success-criteria) and [approaches](#approaches-considered) |
| What the engine can see and return | [Routing](#routing-and-trust-boundaries) and [decision rule](#decision-rule-and-adaptive-inference) |
| What the engine remembers | [Hybrid learning](#hybrid-learning-and-reversal) and [privacy](#privacy-and-lifecycle) |
| Cost, order of work and reversibility | [Phasewise proposal](#proposed-phasewise-implementation-plan), [acceptance](#acceptance-protocol) and [rollback](#failure-and-rollback-decisions) |

## What the user should experience

| Request or event | Expected result |
| --- | --- |
| “Use UX UI Pro Max to polish this app” | Resolve an unambiguous permitted name first. Return the requested skill and required dependencies within budget. History cannot substitute a different skill. |
| “Improve this settings screen and fix keyboard navigation” in a React web package | Prefer a web UI specialist plus accessibility coverage if both add value. Explain the task and workspace evidence. |
| Same request in an Android package | Prefer native UI and relevant accessibility help. Ignore web-package history. |
| “Load related UI skills” in a mixed workspace with no target | Ask which package in an interactive host. Return an ambiguity reason and no guessed package in a hook. |
| “Skip the expensive build and reuse dependencies between runs” | Retain the caching request and suppress the declined build. A refusal can cover less than a full sentence. |
| “Explain this skill” with dozens of unrelated descriptions containing “explain” | Abstain when no specialist has support. Never fill a quota just because skills are installed. |
| The user rejects a suggestion | Record the correction only with feedback enabled. Show how to undo it. Explicit future instructions still take priority. |

The router should use less context, respect the six visible OpenCode essentials and load further skills only through existing permitted paths. No new catalog injection, automated execution of adjacent scripts, global skill moves, cloud inference, background watcher or daemon.

## Evidence and success criteria

The [current local evaluation](../../VERIFICATION.md#workflow-selection-and-json-startup) measures the unreleased working tree. The default baseline, enhanced lexical mode and explicit hybrid mode remain available as controls.

| Measure | Current hybrid validation | Minimum for this comparison | Adaptive engineering goal |
| --- | ---: | ---: | ---: |
| Hit@3 | 55/80 | 68/80 | 72/80 |
| Selected required recall@5 | 46/78 | 67/78 | 67/78 |
| Selected precision@5 | 55/64 | ≥85% | ≥90% |
| Negative prompts activated | 1/32 | ≤1/32 | 0/32 for ≤3% |
| Prohibited selections across the entire list | 0 | 0 | 0 |
| Eligible, unambiguous named requests | Measure separately | 100% | 100% |

Candidate recall is 75/78. Of 32 missed requirements, 27 fell below the score floor, two were deferred and three fell outside the candidate window. Even perfect recovery of the two deferrals and three retrieval misses leaves **16** more required selections to recover. Work on evidence for selection first. A project-free task must benefit without prior feedback. The repeated release set already reached 24/27 hits and required selections in hybrid, 24/25 precision, 0/5 negatives and zero prohibited. Preserve those results and evaluate independently before promotion.

At 442 skills the [measured warm CLI](../../../tests/benchmarks/results/v2-p8-json-startup.json) took 75.77 ms at p95, with rank-only p95 of 3.42 ms. Hybrid took 774.78 ms paired and 1,035.88 ms standalone even with vector reuse. A faster arithmetic loop alone cannot explain or recover most of that time. No performance or accuracy result is assumed for this design.

## Approaches considered

| Approach | Benefit | Limitation |
| --- | --- | --- |
| A. Deterministic project matching | Cheap, explainable, usable immediately | Repeats mistakes when similar skills fit the same stack |
| B. Add explicit corrections | Learns a project’s preferences with a clear source | Sparse feedback gives limited coverage. Similar wording still confuses related operations. |
| C. Combine both with bounded behavioral evidence and selective local inference | Can adapt within a project, explain its choice and spend more time on uncertain requests | Requires evidence validation, isolation, calibration and separate latency accounting |

**The maintainer chose C.** Build A and B as independently switchable stages. Keep explicit-feedback-only operation fully functional. The first Blood candidate is a one-shot local process. A persistent service violates the project constraints. An in-process native module adds crash and packaging risk. The previous Blood trial improved whole-CLI p95 by 9.4% and 15.5% on repeated fixtures, below the existing 30% adoption gate.

## Routing and trust boundaries

```text
prompt + current workspace                 permitted skill metadata
              │                                      │
              └────── TypeScript policy and scope ────┘
                                    │
              named request ────────┤
                    │               └── ordinary task facets
                    │                         │
                    │              eligible candidate features
                    │                         │
                    │              Blood scores and reasons
                    │                         │
                    │          uncertain and opted in? ─── local MiniLM
                    │                         │                     │
                    └─────────────────────────┴─────────────────────┘
                                    │
                TypeScript eligibility, dependencies and budgets
                                    │
                        bounded result + explanation
                                    │
                      optional project feedback record
```

1. **Authorize inputs.** Reuse [scanner](../../../src/scanner.ts), [profile](../../../src/profile.ts) and [ranking preparation](../../../src/ranker.ts). Enforce canonical paths, trust, collisions, manual-only restrictions, negative triggers, explicit exclusions and host permissions before exposing any candidate. Keep both original and focused task text for negative-trigger checks in memory.
2. **Protect direct requests.** Reuse [named resolution](../../../src/skill-request.ts) where supported. Preserve exact ID controls, quoted operands, ambiguity, blocked results and current “load the rest” behavior. Explicit exclusions win. Keep vault lookup separate and exact. No learned aliases or guessed substitutes.
3. **Build a bounded shortlist per facet.** Start with the existing lexical top 30 eligible matches. Preserve distinct task facets and the original lexical evidence. Include independent technology and capability matches only when the task supplies an action or subject. Use a stable ID tie-break and de-duplicate by eligible identity. The TypeScript reference and Blood scorer receive identical inputs.
4. **Score, optionally refine, then select.** Blood returns candidate scores and evidence codes. TypeScript validates the reply, joins any semantic evidence, rechecks current eligibility and applies the shared selector, dependencies, context budgets and activation limits. No learned value can grant access. A change to scope or eligibility during a call invalidates its result.
5. **Explain.** Proposed opt-in diagnostics include route, evidence categories, margin, fallback reason, model revision and stage timings. An example explanation is `web UI + keyboard access · React workspace · explicit preference · semantic model skipped`. Keep ordinary output and activation semantics stable. No host may equate a hint with a verified load.

### Data that may enter the engine

| Source | Allowed evidence | Boundary |
| --- | --- | --- |
| Current project | Known manifest types, allowlisted dependency names, declared workspace type, framework and testing signals | Read only inside the enrolled canonical root. The default for a new invocation is the selected directory. No automatic widening to the nearest Git ancestor. |
| Target package | Explicit package selection, current subdirectory or validated attachment matching a declared package | Use the narrowest unambiguous match. Keep sibling history separate. Never open a path supplied in prompt text. |
| Skill folders | Eligible canonical identity, name, description, curated tags, scope, cost and declared relationships | Existing configured roots only. No script execution, arbitrary references, downloads, recursive vault search or skill body training. |
| Current request | Masked terms, operation, task facets and negation | Transient only. Keep prompt text, paths, code, terminal output and raw vectors out of learning records. |
| Optional host evidence | Matched load and task-scoped verification metadata | No session scraping, Git history mining, arbitrary changed-file reads or tests launched by the learner. |

**Nested roots and existing policy.** Resolve enrollment from the user’s private registry and the canonical invocation directory before reading project files. An explicitly enrolled repository can cover its declared subpackages. An invocation below it reads only the enrolled root and the selected package. Separate nested enrollments require separate identities. Ask for a scope choice on overlap. An unenrolled request gets no learning and uses only the selected directory for new analysis.

Existing profile and skill discovery may seek a Git ancestor. For the adaptive path, pass an explicit boundary through discovery, profile and workspace resolution. Never walk above it to find a profile or silently discard an inherited exclusion. If the effective policy root is outside the boundary or cannot be established within it, refuse adaptive routing with a scope reason and offer explicit enrollment of the policy root. Do not retry using wider discovery. Ordinary non-adaptive commands retain their existing contract. Reject new analysis of a skill whose resolved metadata escapes all approved skill roots, even through an otherwise usable symlink.

Start with the [bounded manifest reader](../../../src/project-signals.ts) and the [workspace resolver](../../../src/related-skills.ts). Add a root parameter for this mode so the existing Git-root search cannot expand its boundary. Reject filesystem and home roots for project enrollment. Canonicalize every component, reject escaping links, special files and unstable reads. Recheck after opening. Never follow worktree pointers outside the root.

Proposed initial limits for project signals are 12 regular files, 64 KiB each, 256 KiB total, 12 workspace patterns and 64 enumerated package entries. Match only supported manifest names and declared child layouts. Ignore scripts, environment files, credential stores, generated output, vendor directories and hidden trees. No source or README body indexing in v1. Unsupported or incomplete evidence yields an unknown project. The router may continue with project-free evidence. A project-specific request requiring disambiguation stays unresolved.

Read the current bounded manifest set and reuse derived features by content fingerprint. Invalidate on additions, deletion, rename, changed package target, trust/profile change, scanner collision, skill revision or schema change. Derive skill features from the existing lexical cache. Reapply live policy even on cache hits. Never persist a decision that a skill is trusted.

### What Blood computes

The router owns file I/O and policy. Blood takes sanitized arrays and computes sparse matching, project compatibility, relationships, model fitting and inference. Keep a simple TypeScript implementation of the same math as a reference and fallback. Scope the initial experiment to the scorer, then measure moving batched feature computation into Blood.

- **Text.** Compute field-weighted BM25 over names, tags and descriptions. Add a normalized TF-IDF similarity as a separate feature only if its ablation improves held-out development groups. Compute document frequency over eligible records. Retain existing lexical score and overlap evidence for comparison.
- **Project.** Encode compatible, incompatible and unknown platform separately. Use allowlisted technology intersections. Unknown evidence is neutral. The same prompt should survive an empty project.
- **Relationships.** Build a small inverted index from technology and capability to eligible skills. Store at most eight strongest one-hop neighbors per candidate. Use shared specific capabilities for corroboration and near-duplicate penalties. Common brands alone cannot trigger a suggestion. Inferred links never become required dependencies.
- **Task.** Represent operation and object agreement, independent query cues, mismatch, rank margin, context-only matches and competing workflows. An affirmative request to compare notes differs from an instruction to save them.
- **Learning.** Train a regularized logistic model on labeled development pairs with point-in-time features. Positives are required or explicitly useful. Negatives are adjudicated rivals, prohibited pairs and verified negative controls. Omit unjudged candidates. Keep complete task families and project variants together in grouped folds. Fit normalization and calibration on development folds only. Never include prompt IDs, paths, catalog identities or skill IDs as predictive features.

**Declared capability.** For v1 an eligible name or tag that names the task specialty plus a distinct operation in its description qualifies. For untagged skills allow an unambiguous operation and object in the same description clause that correspond to the request through a versioned development vocabulary. For example, “compare documents” can match “synthesize sources into comparisons”. A shared product name, a negated example, a graph neighbor or similarity alone cannot qualify. Conflicts with curated tags block this promotion. No new skill metadata field is required.

### Decision rule and adaptive inference

Use two versioned models with the same feature definitions. The cheap model uses lexical and project evidence. The second adds semantic similarity, rank and agreement to the first model’s inputs. Train the second with the pinned local encoder. An absent embedding is a distinct state. Never interpret a missing value as a negative similarity.

```text
base logit    = intercept + sum(weight × normalized feature)
adjustment    = bounded project preference for this skill and task family
confidence    = sigmoid(calibrated base logit + adjustment)
support score = round(100 × confidence)
```

The confidence estimates relevance to a facet. Validate its reliability before showing any percentage. Record both raw and adjusted decisions for aggregate evaluation. Keep model coefficients, feature order, normalization, calibration and routing thresholds in one versioned artifact. Proposed initial training uses deterministic L2-regularized logistic regression with fixed seed, fixed ordering and out-of-fold calibration. Choose regularization, minimum confidence and margin only on grouped development results. Freeze them before validation. If no setting satisfies safety and precision, retain the control.

| Condition | Proposed action |
| --- | --- |
| Strong unambiguous task evidence, calibrated score and margin clear their cutoffs | Use the cheap result. Compute margin per facet against incompatible alternatives so complementary skills do not compete. |
| Plausible competing interpretations or insufficient margin | If explicitly enabled, installed and within deadline, run the existing isolated encoder once for the unresolved facets. Merge its eligible top 30 per facet, recompute features and run the semantic model. |
| Missing model, ambiguity after inference, weak evidence, denied operation or elapsed budget | Preserve any independently supported facets. Abstain on unresolved ones. Never treat a timeout as evidence. |
| Explicit `hybrid` evaluation | Always exercise the existing hybrid control and its documented fallback. Report actual provider usage and failures separately. |

For a new promotion, require two independent task cues, a matching declared capability, no unresolved conflict and the frozen confidence and margin cutoffs **before** personalization. Cap newly recovered weak matches at the supporting band, initially 55. Keep the existing minimum of 55 or a stricter configured minimum. Never override negative triggers, declined operations or incidental workflow suppression. For independently supported candidates, use confidence to order within the existing bands. Preserve an existing strong eligible match unless the task contradicts it. Personalization may reorder eligible alternatives within a band, never independently unlock a skill. Test exact ties, truncated tasks and multi-facet coverage.

### Hybrid learning and reversal

Treat the product’s learning settings and its semantic inference settings independently. User-level enrollment is required per project. A checked-in profile cannot turn either on. The default installation does no learning. Enabling hybrid learning starts with explicit feedback and requires a second, visible choice to accept behavioral evidence. Users may pause, inspect, undo, clear or fully disable it.

| Evidence | Proposed update |
| --- | --- |
| Explicit “helpful” or “wrong skill” on an identified recommendation | +1 or −1 for that candidate and task family |
| Explicit correction from A to B | One atomic correction, −1 to A and +1 to eligible B. Undo reverses both. |
| A named invocation, hint, load, changed file, green test, failed test, usage count or absence of complaint alone | Zero. A named invocation controls that request. |
| Optional verified outcome with one attributable skill | +0.1 at most once per task. Never assign an inferred negative. |

**Intent and task binding.** Start with a manual, foreground user confirmation that displays the project, action, affected skill and data retained. A trusted host may supply a dedicated user action outside model-generated messages and tool calls. CLI flags, prompts, a receipt or a terminal alone cannot authorize learning. On hosts without a protected confirmation channel, show a preview and keep writes disabled. For development use a simulated confirmation channel in temporary homes. Require a host-specific consent review before real enrollment or feedback.

Mint an unpredictable 128-bit task ID at the first user action. Bind a receipt to it and to the selected set under the local secret. Retries carry the same task ID, with at most one accepted outcome per task. Persist only its opaque keyed digest with the expiry. A restart may resume a pending operation only when the trusted host can reattach the same task ID and unexpired receipt. Otherwise discard the pending credit. Never deduplicate by prompt similarity. The journal retains consumed identifiers through the receipt lifetime even if the user undoes a correction. Invalidate older receipts on journal eviction.

For v1, behavioral credit requires a trusted local adapter with both the [existing load proof](../../ACTIVATION.md) and a matching task-bound outcome. Bind a one-use random receipt to the same project, package, task, selected skill revision and model revision. Require one verified skill, a predeclared relevant check that changed from failing to passing, a scoped artifact change after the load, and no conflicting intervening task. The host supplies verified metadata only. Reject unmatched, replayed, ambiguous and expired events. No proof through prompt text, raw stdin, repository files or untrusted plugins. Current activation events alone cannot establish this. Until an adapter passes these tests, behavioral updates remain zero. Do not add a watcher to fill the gap.

Blood would compute the following project-specific updates.

- Key by project enrollment, package, coarse operation family, canonical skill identity and content revision. Keep cross-project weights immutable. Do not train on the router’s own choices.
- For the newest 90 days of valid records, let `E` be the sum of signed explicit labels and `B` the number of separately verified outcomes. Start with `clamp(0.25 × E, −0.75, 0.75)` logit units. Add `min(0.025 × B, 0.10)` only if no active explicit rejection exists for that key and at least three distinct verified tasks support it. The nominal +0.1 behavioral label above is in explicit-label units. One explicit correction outweighs the entire behavioral allowance.
- Give explicit labels precedence over automation on the same task. Replace duplicates by receipt and preserve only the latest explicit verdict for a task and candidate. Count a correction as one reversible event. Cap a task’s contribution regardless of retries, host restarts or hook concurrency.
- Handle corrections locally on the feedback path. Recompute aggregates on undo, expiry, revocation and deletion. Apply preferences only from the same package and task family. A new model or skill revision starts with neutral history unless a compatible migration is separately tested.

### Privacy and lifecycle

The only **learning inputs** are the enrolled project, configured skill metadata and user-authorized task feedback. Router code, trusted user configuration, its existing local model and private state are operational dependencies. Never make them additional project discovery roots.

Keep new state under the router’s private user state directory, proposed `intelligence/v1/<project-key>/`. TypeScript owns all reads and writes. Use a local random secret and a keyed digest over the canonical root and stable directory identity for lookup, plus a random enrollment ID. Recreated roots and moved projects require reenrollment. Bind every package record to that enrollment. Include no absolute paths in learning artifacts. Keep an opaque enrollment ID visible so the user can forget a deleted project.

| Record | Contents and bounds |
| --- | --- |
| Index | Schema and feature revisions, manifest fingerprints, eligible metadata fingerprints, allowlisted technology codes and bounded sparse features. Rebuildable. Cap at 8 MiB per project. |
| Feedback journal | Random event ID, receipt digest, coarse day, task family, pseudonymous candidate keys, source and label. Up to 1,024 events or 90 days per project, whichever expires first. |
| Pending receipts | Opaque task binding, eligible alternatives, expiry and nonce digest. Maximum 128 per project, five minutes for host evidence and 24 hours for explicit feedback. |
| Derived weights | Recompute from retained records. Cache only if tied to the same journal generation and expiry. No standalone training examples or transcripts. |

Use [private state primitives](../../../src/private-state.ts) for ownership checks, bounded reads, one writer and atomic replacement. Keep journal and consumed-receipt status atomic in one generation. On lock contention, skip behavioral updates and report an explicit feedback write as unsuccessful. On corruption, ignore affected state and report a reset option. Never resurrect deleted records from a stale cache. A disable or reset invalidates pending receipts and in-flight generations. Prune on open and before use. Expired data in an idle project is removed on next access or explicit purge. Keep existing vault usage counters separate.

### Blood process and delivery contract

- Pin Blood 0.0.28 for the first experiment. Inspect local package and standard-library support before writing helpers. Prefer standard primitives or pure Blood math. Benchmark any BLAS dependency separately. TypeScript retains integrity verification and uses established platform libraries.
- Ship no compiler or required native binary with the default CLI. A locally approved, platform-matched helper must pass integrity, executable ownership and version checks. Use an absolute trusted path outside the project and skill roots. No shell, PATH lookup, project-supplied binary or automatic download.
- Start at most one Blood process for a routing request. Exchange bounded, length-prefixed messages through pipes. Keep the process only for this request if a second scoring pass is needed. Pass an opaque request ID, schema and model revisions, compact term IDs and counts, feature arrays, masks and per-task candidate ordinals. No raw prompts, skill bodies, paths, host secrets or direct filesystem access in the scoring algorithm. Use a private empty working directory and a minimal environment.
- Start with a 1 MiB request and 64 KiB response limit per pass. Accept only matching versions, request IDs, known unique ordinals, finite bounded scores and enumerated reason codes. Reject incomplete results, duplicates and malformed frames. Kill and reap a stalled helper. Treat oversized input as unavailable and fall back without silently dropping candidates.
- The compiler, training utilities and artifact generation stay outside the live prompt path. For manual experiments reserve a 50 ms helper budget within the same absolute parent deadline. If the helper fails, run the equivalent TypeScript scorer when time permits. If model or index checks fail, return to existing enhanced routing with current policy and explicit controls. If there is no time, skip safely. Hooks remain on their existing lexical path until a separately measured hook rollout passes.
- **Proposed manual deadline.** Budget 1,500 ms from CLI entry through response for the experimental adaptive path. Reserve the final 100 ms for validated fallback and output. The 50 ms Blood allowance covers process startup, transfer and both scoring passes in total, excluding time awaiting optional inference. Limit a semantic worker to the smaller of the remaining work budget and 1,200 ms. Kill late workers and ignore partial or late replies. If synchronous I/O prevents a hard bound, isolate it under a supervising parent and include that startup cost in the benchmark. The existing explicit hybrid deadline is unchanged. These are cancellation ceilings. The p95 goals remain stricter.
- Proposed user controls are `intelligence status`, `enable`, `pause`, `feedback`, `undo`, `forget` and `disable`. A manual `rank --strategy adaptive --json` would report the actual path, evidence, fallback and an opt-in receipt. Feedback must be initiated through a trusted user action. Do not infer consent from a model-generated command. Exact CLI syntax remains a design detail.

## Proposed phasewise implementation plan

The C labels order this proposal. They do not renumber the existing P1–P7 roadmap. P2/P3 diagnostics can proceed under the current scope. The Blood experiment and P4–P6 integration need an explicit scope decision after design review. The current release hold stays in force.

| Phase | Depends on | Deliverable and work | Evidence to advance |
| --- | --- | --- | --- |
| **C0 · Measurement** | Design approval | Freeze control builds, fixtures and hardware report. Add grouped development splits and task-level timing for spawn, imports, scanning, model verification, session creation, encoding, transfer and selection. | Reproduce the existing control within documented variation. Reconcile all misses. Verify no prompt or path in reports. |
| **C1 · Blood prototype** | C0 and experiment approval | Build the bounded protocol, TypeScript reference and disposable Blood scorer. Test matched sparse features, stable ordering and exact evidence codes. | Same IDs, bands, exclusion decisions and explanations on all parity fixtures. Record transfer and whole-process costs. Keep Blood experimental if the adoption gate fails. |
| **C2 · Project index** | C0 and project-scope approval | Extend bounded readers and package resolution. Produce immutable snapshots for the scorer. Cover empty projects and competing packages. | No out-of-root reads in boundary tests. Editing, removing, replacing or revoking a manifest or skill invalidates affected evidence. Unknown project equals the context-free control. |
| **C3 · Selection model** | C1 reference and C2 | Add operation-aware clause splitting, sparse matching, graph features, logistic fitting and grouped calibration. Run in shadow mode with fixed weights and no personal history. | Compare each feature against the same grouped controls. Reject variants with new prohibited pairs, new negative triggers or inadequate precision. Preserve exact named requests. |
| **C4 · Hybrid learning** | C3 | Implement receipts, feedback, per-project updates, inspection, undo and erasure. Enable explicit feedback first. Add behavioral adapters individually only when proof is available. | Replay time-ordered tasks from empty history. Verify correction dominance, rollback and cross-project isolation. Unverified hosts produce zero automatic updates. |
| **C5 · Latency and adaptive inference** | C3, can run alongside C4 | Delay model startup until ambiguity requires it. Profile the always-on path independently. Compare verified preoptimized runtime artifacts only in an isolated experiment with model identity and embedding parity checks. | Report fast path, actual fallback, always-on hybrid, worker failures and hooks separately. Keep slower modes opt-in. Never count an abstention or timeout as successful inference. |
| **C6 · Independent review** | C4 and C5, frozen candidate | Run the frozen comparisons, independently authored tests, native packaging and rollback matrix. Document regressions and each supported host’s evidence. | Record a decision for each feature and platform. Passing this review does not change defaults, enable a live pilot, publish a binary or authorize a release. |

### What to build and measure first

**C0 data contract.** Keep the original whole-prompt labels intact. Author a separate development collection with at least 30 independent task families, four variants per family and paired negative or prohibited examples. Cover at least six project layouts including no manifest and mixed workspaces. Each row needs a family, project fixture and revision, package target, operation, facet-level required and useful IDs, prohibited rivals and a no-skill flag. A second reviewer checks ambiguous or conflicting labels. Use generated fixtures for mechanics and adversarial cases. Never infer a facet label from a router prediction. An independent author supplies fresh blind tasks after freeze. With insufficient labels the result stays exploratory.

**C1 prototype contract.** First compute sparse term overlap, BM25, project compatibility, a fixed-weight logistic score and a stable candidate order in both languages from the same prebuilt arrays. Supply provisional constants and deterministic synthetic fixtures in a versioned test manifest. Exercise empty, tied, contradictory, multi-facet, over-limit and malformed cases. Compare numeric outputs within 0.000001 absolute error and require exact equality of rounded scores, order, evidence codes and resulting decisions. Reuse the same TypeScript policy and selector in both whole-CLI runs. C1 tests the cost of the process boundary and math. Graph construction, learned weights, live enrollment and semantic routing arrive later. Repeat the adoption benchmark with the complete C5 algorithm.

**C4 learning evaluation.** Build synthetic chronological histories for replay, reversal and isolation tests. They cannot establish user benefit. For promotion, obtain separately authorized, independently judged future tasks with real feedback, evaluated locally. Keep explicit-only, hybrid-learning and no-history predictions for each eligible task before observing its outcome. For an aggregate decision, export only approved counts or project-level differences. Never pool personal weights or histories. If consent or sample size is insufficient, keep behavior in shadow evaluation.

### Acceptance protocol

**Quality.** Give each development family one fold. Keep paraphrases, catalog variants and related project snapshots together. Hold out entire project groups for transfer. Separate an unseen project from later tasks within the same project. Include paired web/native tasks, conflicting product actions, multilingual prompts, quoted operands, declined actions, no-skill cases and ambiguous names. Replay chronological feedback using only earlier events. Run matched comparisons with project context, graph, explicit history, verified history and semantics independently disabled.

Use the existing 112-prompt validation set without inventing project context, feedback or labels. Keep its 80 positives, 78 requirements and 32 negatives separate from new project scenarios. Check thresholds on each supported candidate mode, record negative prompt/skill pairs and all prohibited activations, and report empty results and calibration by group. Run the repeated release set once after the final freeze. Obtain fresh independently authored blind evidence before promotion. Never tune on validation or release prompts.

**Which gates bind.** Evaluate cheap-only and semantic-assisted adaptive modes separately, each with neutral history on the frozen sets. Evaluate explicit and behavioral personalization separately on chronological data. The minimum comparison thresholds bind each mode offered to users. A passing semantic mode cannot certify cheap-only routing. Count actual fallbacks in their requested mode and publish their own rates. If cheap-only misses the gate, keep it experimental and use the existing policy-preserving fallback on failures. The higher adaptive engineering goals govern any proposal to replace the default. New prohibited pairs or negative activations block advancement even if the aggregate improves.

**Proposed learning gate.** Compare explicit learning with neutral history, then behavioral learning with explicit-only history. The primary measure is the change in future Hit@3 averaged equally across projects. Start with at least 20 separately consented projects and 20 future labeled positives per project for each comparison, plus negative controls. Require at least two percentage points of improvement, a positive lower bound on a 95% paired bootstrap interval resampling whole projects, no project losing more than five points, no overall drop in precision or required recall and no new negative or prohibited activations. Insufficient evidence means no promotion. Recheck sample adequacy and lock the analysis before collection.

**Performance.** Compare the same algorithm in Blood and TypeScript with equal input, cache state, results and deadlines. Also compare against the current shipped path to separate algorithm gains from language gains. Test repeated, varied and local metadata catalogs at 442 and 1,000 skills where available. Alternate launch order over all 50 benchmark prompts in at least three rounds. Check unchanged index times, equal decisions and process cleanup. Include cold rebuilds, partial invalidation, no-model fallback, concurrent hooks, low-memory failures, privacy checks and rollback. Report p50, p95, p99, peak memory, disk cost, error counts and semantic invocation rate.

| Decision | Gate |
| --- | --- |
| Warm lexical CLI | p95 below 75 ms at 442 and 100 ms at 1,000 across repeated runs |
| Adaptive common path | Proposed p95 below 100 ms at both sizes with actual route mix reported separately |
| Actual semantic fallback | p95 below 500 ms including startup and verification. Measure cold and reused-vector cases separately. Report always-on hybrid separately. |
| Blood adoption | At least 30% lower whole-CLI p95 than equivalent TypeScript on repeated and varied catalogs at both sizes, no quality loss, parity on supported Linux, macOS and Windows targets, working fallback |
| Hook eligibility | Same host deadline, permission and context limits. Zero duplicate activations and zero invocation of MiniLM from the default hook |
| Learning eligibility | No cross-project influence, replay or unauthorized writes. Show benefit on unseen future tasks against explicit-only and no-history controls. Disable automatic evidence if it adds no measurable benefit. |

**Verification commands for future implementation.** Run `blood test`, `blood check`, `blood lint` and `blood build` in the experimental package. Run `npm run check`, `eval:development`, `eval:ablation`, `eval:inventory`, `eval:negatives` and `eval:validation` through npm with a verified temporary model home where required. Extend the existing [scale harness](../../../tests/benchmarks/README.md) for paired adaptive trials. Reserve `npm run eval:blind` for the frozen candidate and run `npm run release:verify` in a disposable checkout. Record exact versions, fixture hashes and aggregate outcomes.

### Failure and rollback decisions

| Finding | Decision |
| --- | --- |
| Development improves but validation stays below target | Keep the feature experimental. Add independent development families and revisit evidence quality. Preserve all thresholds. |
| Blood misses the speed or portability gate | Keep the prototype isolated. Continue evaluating the same algorithm in TypeScript. Publish no required native dependency. |
| Project evidence is incomplete or contradictory | Drop project influence or return an ambiguity result. Never broaden filesystem scope. |
| Behavior causes drift or unsupported attribution | Disable behavioral credit, recompute from explicit feedback and invalidate old receipts. |
| Model, helper or state becomes unavailable | Fall back with a reason. Retain explicit controls, trust and budgets. Permit complete removal of the new project state without touching installed skills or the existing vault. |

**Review decision.** Approve or revise the proposed boundaries, phase order and gates before incorporating them into the roadmap. The first implementation planning step would cover C0 and a disposable C1 only, with later phases gated by measurements. The builder can choose file layout, internal data structures, test framework adapters and benchmark scripts within these contracts.
