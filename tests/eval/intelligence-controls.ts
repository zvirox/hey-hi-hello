import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rankHybrid } from "../../src/hybrid.js";
import { loadProvider } from "../../src/model-runtime.js";
import { DEFAULT_MIN_SCORE, rankSkills } from "../../src/ranker.js";
import { scanSkills } from "../../src/scanner.js";
import { assertV2FixturesFrozen, v2FixtureDigests } from "./frozen-fixtures.js";
import { catalog, groupedCases, layouts, validateGroups, writeProjects } from "./intelligence.js";
import { selectionOutcome } from "./selection-loss.js";

assertV2FixturesFrozen();
const cases = groupedCases();
validateGroups(cases);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-c0-"));
try {
  const { skills, issues } = scanSkills({
    cwd: tmp,
    homeDir: tmp,
    customPaths: [catalog],
    useCache: false,
  });
  assert.equal(issues.length, 0);
  assert.equal(skills.length, 28);
  const provider = process.argv[2] ? await loadProvider(path.resolve(process.argv[2])) : undefined;
  const snapshots = writeProjects(tmp);
  const reports = [];
  for (const mode of ["baseline", "enhanced", "hybrid"] as const) {
    if (mode === "hybrid" && !provider) continue;
    const stats = () => ({
      positive: 0,
      hits: 0,
      required: 0,
      selectedRequired: 0,
      selected: 0,
      relevant: 0,
      negative: 0,
      activated: 0,
      prohibited: 0,
      empty: 0,
    });
    const total = stats();
    const folds = Object.keys(layouts).map(stats);
    const misses: Record<string, number> = {};
    for (const row of cases) {
      const cwd = path.join(tmp, row.layout, String(row.revision), row.target);
      const opts = { cwd, topK: 5, budgets: {} };
      const result =
        mode === "hybrid"
          ? await rankHybrid(row.prompt, skills, opts, provider, { homeDir: tmp })
          : { ...rankSkills(row.prompt, skills, { ...opts, mode }), retrieval: undefined };
      if (mode === "hybrid") assert.equal(result.retrieval?.used, "hybrid");
      const required = new Set(row.facets.flatMap((f) => f.required));
      const useful = new Set(row.facets.flatMap((f) => [...f.useful, ...f.required]));
      const prohibited = new Set(row.facets.flatMap((f) => f.prohibited));
      const ids = result.selected.map((item) => item.skill.id);
      const top = ids.slice(0, 5);
      for (const id of required) {
        const reason = selectionOutcome(id, result, DEFAULT_MIN_SCORE, 5);
        if (reason !== "selected" && reason !== "recovered")
          misses[reason] = (misses[reason] ?? 0) + 1;
      }
      const fold = folds[row.fold];
      assert(fold);
      for (const bucket of [total, fold]) {
        bucket.positive += Number(!row.noSkill);
        bucket.negative += Number(row.noSkill);
        bucket.hits += Number(top.slice(0, 3).some((id) => useful.has(id)));
        bucket.required += required.size;
        bucket.selectedRequired += top.filter((id) => required.has(id)).length;
        bucket.selected += top.length;
        bucket.relevant += top.filter((id) => useful.has(id)).length;
        bucket.activated += Number(row.noSkill && ids.length > 0);
        bucket.prohibited += ids.filter((id) => prohibited.has(id)).length;
        bucket.empty += Number(!ids.length);
      }
    }
    assert.equal(
      Object.values(misses).reduce((a, b) => a + b, 0) + total.selectedRequired,
      total.required,
    );
    reports.push({ mode, total, folds, misses });
  }
  const hash = createHash("sha256")
    .update(JSON.stringify([cases, layouts, snapshots, skills.map((s) => [s.id, s.contentHash])]))
    .digest("hex");
  console.log(
    JSON.stringify(
      {
        schema: 1,
        developmentOnly: true,
        hash,
        frozen: v2FixtureDigests().map((entry) => entry.slice(0, 64)),
        model: provider?.revision,
        foldLayouts: Object.keys(layouts),
        reports,
      },
      null,
      2,
    ),
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
