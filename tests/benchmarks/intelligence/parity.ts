import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import path from "node:path";
import { prepareRanking, scoreBand, selectRanking } from "../../../src/ranker.js";
import fixtures from "./fixtures.json" with { type: "json" };
import { frame, runHelper } from "./protocol.js";
import { type Request, type ResultRow, type Row, reference } from "./reference.js";

const binary = process.argv[2];
assert(
  binary && path.isAbsolute(binary),
  "Supply an absolute path to the locally built experimental scorer",
);
assert.equal(fixtures.schema, 1);
assert.equal(fixtures.model, 1);
let state = fixtures.seed;
function random(max: number) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state % max;
}
const row: Row = { id: 1, length: 7, terms: 3, project: 2, hits: [{ term: 2, tf: 1, df: 2 }] };
const base: Request = { schema: 1, model: 1, nonce: 42, average: 9, documents: 442, rows: [row] };
const inputs: Row[][] = [
  [],
  ...fixtures.facets,
  [{ ...row, hits: [], terms: 0 }],
  [row, { ...row, id: 0 }],
  [0, 1, 2].map((project) => ({ ...row, project, id: project })),
];
for (let trial = 0; trial < fixtures.generated; trial++) {
  const size = trial === 0 ? 240 : 1 + random(30);
  inputs.push(
    Array.from({ length: size }, (_, i) => {
      const terms = 1 + random(30);
      const hits = Array.from({ length: terms }, (_, term) => ({
        term,
        tf: 1 + random(3),
        df: 1 + random(442),
      })).filter(() => random(3) !== 0);
      return { id: size - 1 - i, length: terms * 3 + random(90), terms, project: random(3), hits };
    }),
  );
}
// Keep facet boundaries and evaluate both an allowed and an excluded request
// through the same policy that formats the CLI explanations.
function decision(input: Request, results: ResultRow[], excluded: boolean) {
  const skills = input.rows.map(({ id }) => ({
    id: `fixture-${id}`,
    name: `fixture-${id}`,
    description: "test",
    tags: [],
    sourcePath: "",
    skillFile: "",
    scope: "shared" as const,
    trust: "trusted" as const,
    contentHash: `sha256:${"0".repeat(64)}`,
    estimatedTokens: 10,
    extraFrontmatter: {},
  }));
  const explainId = skills[0]?.id;
  assert(explainId);
  const prepared = prepareRanking("synthetic request", skills, {
    budgets: {},
    explainId,
    excludeIds: excluded ? [explainId] : [],
  });
  const candidates = results.flatMap(({ id, score, reason }) => {
    const skill = prepared.eligible.find((s) => s.id === `fixture-${id}`);
    return skill
      ? [
          {
            skill,
            score,
            reason: `sparse-${reason}`,
            matchedFields: ["metadata"],
            matchedTerms: ["example"],
          },
        ]
      : [];
  });
  const { inProcessRankMs: _, ...outcome } = selectRanking(prepared, candidates);
  assert.equal(outcome.explained?.eligible, !excluded);
  if (excluded) assert(!outcome.selected.some((s) => s.skill.id === explainId));
  else assert(outcome.selected.length > 0);
  return outcome;
}
let decisions = 0;
let pairs = 0;
let maxError = 0;
for (const rows of inputs) {
  const request = { ...base, nonce: randomInt(2 ** 32), rows };
  const actual = runHelper(binary, request);
  const expected = reference(request);
  if (fixtures.facets.some((facet) => facet === rows)) {
    for (const excluded of [true, false]) {
      assert.deepEqual(decision(request, actual, excluded), decision(request, expected, excluded));
      decisions++;
    }
  }
  for (const [i, a] of actual.entries()) {
    const e = expected[i];
    assert(e);
    for (const k of ["id", "reason", "score"] as const) assert.equal(a[k], e[k]);
    assert.equal(scoreBand(a.score), scoreBand(e.score));
    maxError = Math.max(maxError, Math.abs(a.nano - e.nano) / 1e9);
    pairs++;
  }
}
assert(maxError <= fixtures.tolerance);
const invalid = [
  Buffer.alloc(0),
  Buffer.from("1\n{}"),
  Buffer.from("3\n{}"),
  Buffer.from("1\n{"),
  Buffer.alloc(1048585, 1),
  ...[
    { schema: 2 },
    { model: 0 },
    { rows: [row, row] },
    { rows: Array.from({ length: 241 }, (_, id) => ({ ...row, id })) },
    { rows: [{ ...row, terms: 193 }] },
    { documents: 0 },
    { average: 0 },
    { rows: [{ ...row, project: 3 }] },
    { rows: [{ ...row, hits: [...row.hits, ...row.hits] }] },
  ].map((change) => frame({ ...base, ...change })),
];
for (const input of invalid) {
  const r = spawnSync(binary, [], { env: {}, input, timeout: 1000, killSignal: "SIGKILL" });
  assert(r.status !== null && r.status !== 0 && !r.signal && r.stdout.length === 0);
}
console.log(
  JSON.stringify({
    version: 1,
    seed: fixtures.seed,
    requests: inputs.length,
    pairs,
    decisions,
    maxError,
    malformed: invalid.length,
  }),
);
