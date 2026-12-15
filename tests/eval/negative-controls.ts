import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { rankHybrid } from "../../src/hybrid.js";
import { rankSkills } from "../../src/ranker.js";
import type { SemanticProvider } from "../../src/semantic.js";
import type { SkillRecord } from "../../src/types.js";

// Fixed before the first run. These cases are development-only and never
// contribute to the original evaluation counts or the release set.
const digest = "2ea90fea7a42fbfc35c6ccc6b24d1383c4ff9eba0301f776c5f5284e53fd7553";

export function loadControls() {
  const bytes = fs.readFileSync(new URL("./negative-controls.json", import.meta.url));
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    digest,
    "Negative controls changed",
  );
  const groups: Record<string, [string, string][]> = JSON.parse(bytes.toString("utf8"));
  return Object.entries(groups).flatMap(([domain, entries]) => {
    assert.equal(entries.length, 10);
    return entries.map(([family, prompt]) => {
      assert.match(family, /^[a-z0-9-]+$/);
      assert(prompt.trim());
      return { domain, family, prompt };
    });
  });
}

export function loadCounterparts() {
  const bytes = fs.readFileSync(new URL("./technical-counterparts.json", import.meta.url));
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    "22e37c4586491ae4691d47d8435e63311093eea577c1567dd7f19cfbb53c03bf",
    "Technical counterparts changed",
  );
  const entries: Record<string, [string, string]> = JSON.parse(bytes.toString("utf8"));
  return new Map(Object.entries(entries));
}

// The correct answer is always an empty selection. These are previously
// measured errors, never positive labels or exceptions to the quality target.
// Measured on b18ed96. Remove pairs as fixes land so they cannot recur.
const lexical = [
  "career-reflection/mobile-android",
  "course-name/sql-optimization",
  "fictional-dialogue/code-review",
  "meeting-apology/security-audit",
  "sprint-toast/database-migrations",
  "team-mascot/ci-pipelines",
  "letter-frequency/performance-profiling",
  "letter-frequency/react-performance",
  "remove-punctuation/python-testing",
  "reverse-words/api-design",
  "title-capitalization/machine-learning",
];
const observed = {
  baseline: lexical,
  enhanced: lexical,
  hybrid: [],
};

export function newPairs(current: string[], previous: string[]) {
  const known = new Set(previous);
  return current.filter((pair) => !known.has(pair));
}

type Scorer = "baseline" | "enhanced" | SemanticProvider;

export async function measureControls(cwd: string, skills: SkillRecord[], scorer: Scorer) {
  const mode = typeof scorer === "string" ? scorer : "hybrid";
  const controls = loadControls();
  const domains = new Map<string, { total: number; activated: number }>();
  let activated = 0;
  const pairs: string[] = [];
  const counterparts = loadCounterparts();
  const misses: string[] = [];
  let bothCorrect = 0;
  async function select(prompt: string) {
    const options = { cwd, topK: 5, budgets: {} };
    if (typeof scorer === "string")
      return rankSkills(prompt, skills, { ...options, mode: scorer }).selected;
    const result = await rankHybrid(prompt, skills, options, scorer, { homeDir: cwd });
    assert.equal(result.retrieval.used, "hybrid", "Expected real hybrid scoring");
    return result.selected;
  }
  for (const { domain, family, prompt } of controls) {
    const selected = await select(prompt);
    if (domain === "quoted-technology") {
      const counterpart = counterparts.get(family);
      assert(counterpart, family);
      const [target, technicalPrompt] = counterpart;
      assert(
        skills.some((skill) => skill.id === target),
        target,
      );
      const technical = await select(technicalPrompt);
      if (!technical.slice(0, 3).some(({ skill }) => skill.id === target)) {
        misses.push(family);
      } else if (!selected.length) bothCorrect++;
    }
    const counts = domains.get(domain) ?? { total: 0, activated: 0 };
    counts.total++;
    if (selected.length) {
      activated++;
      counts.activated++;
      // One false activation per prompt. Check every selected skill, even beyond the top five.
      for (const { skill } of selected) pairs.push(`${family}/${skill.id}`);
    }
    domains.set(domain, counts);
  }
  pairs.sort();
  return {
    mode,
    total: controls.length,
    activated,
    domains,
    pairs,
    comparison: { total: counterparts.size, misses, bothCorrect },
    added: newPairs(pairs, observed[mode]),
  };
}
