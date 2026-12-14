import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { rankHybrid } from "../../src/hybrid.js";
import { rankSkills } from "../../src/ranker.js";
import type { SemanticProvider } from "../../src/semantic.js";
import type { RankedSkill, SkillRecord } from "../../src/types.js";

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

// The correct answer is always an empty selection. These are previously
// measured errors, never positive labels or exceptions to the quality target.
// Measured on b18ed96. Remove pairs as fixes land so they cannot recur.
const common = [
  "career-reflection/mobile-android",
  "course-name/sql-optimization",
  "fictional-dialogue/code-review",
  "letter-frequency/performance-profiling",
  "meeting-apology/security-audit",
  "remove-punctuation/python-testing",
  "reverse-words/api-design",
  "sprint-toast/database-migrations",
  "team-mascot/ci-pipelines",
  "title-capitalization/machine-learning",
];
const lexical = [...common, "letter-frequency/react-performance"];
const observed = {
  baseline: lexical,
  enhanced: lexical,
  hybrid: [...common, "extract-initials/ci-pipelines", "podcast-interview/kubernetes-ops"],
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
  for (const { domain, family, prompt } of controls) {
    const options = { cwd, topK: 5, budgets: {} };
    let selected: RankedSkill[];
    if (typeof scorer === "string") {
      selected = rankSkills(prompt, skills, { ...options, mode: scorer }).selected;
    } else {
      const result = await rankHybrid(prompt, skills, options, scorer, { homeDir: cwd });
      assert.equal(result.retrieval.used, "hybrid", "Expected real hybrid scoring");
      selected = result.selected;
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
    added: newPairs(pairs, observed[mode]),
  };
}
