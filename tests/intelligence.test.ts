import child from "node:child_process";
import { expect, it, vi } from "vitest";
import fixtures from "./benchmarks/intelligence/fixtures.json" with { type: "json" };
import { frame, readReply, runHelper } from "./benchmarks/intelligence/protocol.js";
import { type Request, reference } from "./benchmarks/intelligence/reference.js";
import { assertV2FixturesFrozen } from "./eval/frozen-fixtures.js";
import { groupedCases, validateGroups } from "./eval/intelligence.js";

it("keeps each intelligence family and project revision in one fold", () => {
  assertV2FixturesFrozen();
  const rows = groupedCases();
  expect(rows).toHaveLength(120);
  expect(new Set(rows.map((r) => r.family)).size).toBe(30);
  expect(new Set(rows.map((r) => r.layout)).size).toBeGreaterThanOrEqual(6);
  expect(rows.filter((r) => r.noSkill)).toHaveLength(30);
  expect(rows.filter((r) => r.facets.length > 1).length).toBeGreaterThan(0);
  validateGroups(rows);
  for (const key of ["family", "project"] as const) {
    const copy = structuredClone(rows);
    const other = copy.find((r) => r.fold !== copy[0]?.fold);
    if (!other || !copy[0]) throw Error("need two folds");
    other[key] = copy[0][key];
    expect(() => validateGroups(copy)).toThrow(/fold/);
  }
});
it("rejects inconsistent or duplicated development labels", () => {
  const rows = groupedCases();
  const row = rows[0];
  if (!row) throw Error("missing row");
  expect(() => validateGroups([row, ...rows])).toThrow(/duplicate/);
  expect(() => validateGroups(rows.filter((r) => !r.noSkill))).toThrow(/incomplete/);
  for (const prohibited of ["unknown", row.facets[0]?.required[0] ?? ""]) {
    const copy = structuredClone(rows);
    copy[0]?.facets[0]?.prohibited.push(prohibited);
    expect(() => validateGroups(copy)).toThrow(/label/);
  }
});

const candidate = { id: 1, length: 4, project: 1, terms: 2, hits: [{ term: 0, tf: 1, df: 2 }] };
const input: Request = {
  schema: 1,
  model: 1,
  nonce: 42,
  documents: 10,
  average: 4,
  rows: [candidate, { ...candidate, id: 0 }],
};
it("orders tied sparse matches by ordinal and scores exact BM25 contributions", () => {
  const rows = reference(input);
  expect(rows.map((x) => x.id)).toEqual([0, 1]);
  const bm = Math.log(1 + (10 - 2 + 0.5) / (2 + 0.5));
  const probability = 1 / (1 + Math.exp(-(-3 + 2 * 0.5 + 1.5 * bm)));
  expect(rows[0]?.nano).toBe(Math.round(probability * 1e9));
  expect(reference({ ...input, rows: [] })).toEqual([]);
  const one = (project: number) =>
    reference({ ...input, rows: [{ ...candidate, project }] })[0]?.score ?? 0;
  expect(one(2)).toBeGreaterThan(one(1));
  expect(one(0)).toBeLessThan(one(1));
  expect(reference({ ...input, rows: [{ ...candidate, terms: 0, hits: [] }] })[0]?.score).toBe(0);
});
it("rejects malformed, missing, repeated and foreign response rows", () => {
  const rows = reference(input);
  const reply = { schema: 1, model: 1, nonce: 42, rows };
  expect(readReply(frame(reply), input)).toEqual(rows);
  for (const change of [
    { model: 2 },
    { nonce: 43 },
    { schema: 2 },
    { rows: [] },
    { rows: [rows[0], rows[0]] },
    { rows: [...rows].reverse() },
    { rows: [{ ...rows[0], id: 54 }, rows[1]] },
    { rows: [{ ...rows[0], score: 101 }, rows[1]] },
    { rows: [{ ...rows[0], reason: 20 }, rows[1]] },
  ])
    expect(() => readReply(frame({ ...reply, ...change }), input)).toThrow();
  for (const buf of [Buffer.alloc(65537), Buffer.from("8\n{}"), Buffer.from("2\n{}trailing")])
    expect(() => readReply(buf, input)).toThrow();
  expect(() => frame("x".repeat(1048576))).toThrow();
  expect(() => runHelper("relative", input)).toThrow();
});
it("rejects extraneous fields in either direction", () => {
  const extra = { ...input, rows: [{ ...candidate, prompt: "not for the scorer" }] };
  expect(() => reference(extra)).toThrow();
  expect(() =>
    readReply(
      frame({ schema: 1, model: 1, nonce: 42, rows: reference(input), path: "unknown" }),
      input,
    ),
  ).toThrow();
});
it("rejects a stalled helper even when its partial response looks valid", () => {
  const mock = vi.spyOn(child, "spawnSync").mockReturnValue({
    status: null,
    error: Object.assign(Error("timeout"), { code: "ETIMEDOUT" }),
    signal: "SIGKILL",
    pid: 1,
    output: [],
    stderr: Buffer.alloc(0),
    stdout: Buffer.from(frame({ schema: 1, model: 1, nonce: 42, rows: reference(input) })),
  });
  try {
    expect(() => runHelper(process.execPath, input)).toThrow("Scorer failed");
    expect(mock).toHaveBeenCalledWith(
      process.execPath,
      [],
      expect.objectContaining({ timeout: expect.any(Number), killSignal: "SIGKILL", env: {} }),
    );
  } finally {
    mock.mockRestore();
  }
});
it("keeps both package targets and revisions of a mixed workspace together", () => {
  const cases = groupedCases().filter((row) => row.layout === "mixed");
  expect(new Set(cases.map((r) => r.target))).toEqual(new Set(["apps/web", "apps/mobile"]));
  expect(new Set(cases.map((r) => r.revision))).toEqual(new Set([1, 2]));
  expect(new Set(cases.map((r) => r.fold)).size).toBe(1);
});
it("rejects a matching complete reply that arrives after the end-to-end deadline", () => {
  const mock = vi.spyOn(child, "spawnSync").mockImplementation(() => {
    vi.advanceTimersByTime(55);
    return {
      status: 0,
      signal: null,
      pid: 1,
      output: [],
      stderr: Buffer.alloc(0),
      stdout: Buffer.from(frame({ schema: 1, model: 1, nonce: 42, rows: reference(input) })),
    };
  });
  vi.useFakeTimers({ toFake: ["performance"] });
  try {
    expect(() => runHelper(process.execPath, input)).toThrow("deadline");
  } finally {
    vi.useRealTimers();
    mock.mockRestore();
  }
});
it("rejects label conflicts across facets and related operations in separate folds", () => {
  const cases = groupedCases();
  const first = cases[0];
  const other = cases.find((c) => c.fold !== first?.fold);
  const multi = cases.find((c) => c.facets.length > 1);
  if (!first || !other || !multi?.facets[1] || !multi.facets[0]?.required[0])
    throw Error("missing fixture");
  multi.facets[1].prohibited.push(multi.facets[0].required[0]);
  expect(() => validateGroups(cases)).toThrow(/label/);
  multi.facets[1].prohibited.pop();
  other.group = first.group;
  expect(() => validateGroups(cases)).toThrow(/fold/);
});

it("pins the provisional constants to the numeric reference", () => {
  const { intercept, overlap, bm25, project, k1, b } = fixtures.weights;
  for (const rows of fixtures.facets) {
    const req = { ...input, documents: 442, average: 9, rows };
    const result = reference(req);
    for (const row of rows) {
      const norm = k1 * (1 - b + (b * row.length) / req.average);
      const weighted = row.hits.reduce(
        (value, h) =>
          value +
          (Math.log(1 + (req.documents - h.df + 0.5) / (h.df + 0.5)) * (k1 + 1) * h.tf) /
            (h.tf + norm),
        0,
      );
      const logit =
        intercept +
        (overlap * row.hits.length) / row.terms +
        bm25 * weighted +
        project * (row.project - 1);
      expect(result.find((r) => r.id === row.id)?.nano).toBe(
        Math.round(1e9 / (1 + Math.exp(-logit))),
      );
    }
  }
});
