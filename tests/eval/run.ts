/**
 * Ranking evaluation on synthetic skills (no private data).
 *
 * Runs the real pipeline (scan + rank) against tests/eval/skills with an
 * isolated HOME and cwd, so the result depends only on this repository.
 *
 * Two prompt sets share the same synthetic skills:
 *
 *   npm run eval           tuning set + held-out set, printed separately
 *   npm run eval:tuning    tuning set only (the set fixes may be tuned on)
 *   npm run eval:heldout   held-out set only (never tune against this)
 *
 * The held-out prompts were written without looking at the ranker's
 * synonym/stop-word lists. If a change is only justified by held-out
 * misses, it belongs in a new held-out batch first — not in the ranker.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rankSkills } from "../../src/ranker.js";
import { scanSkills } from "../../src/scanner.js";
import type { RankedSkill } from "../../src/types.js";

interface EvalCase {
  prompt: string;
  expected: string[];
}

interface SetResult {
  name: string;
  total: number;
  top1: number;
  top3: number;
  misses: string[];
}

const TARGET_TOP3 = 85;
const TOP_K = 5;

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsDir = path.join(here, "skills");

function loadCases(file: string): EvalCase[] {
  return JSON.parse(fs.readFileSync(file, "utf8")) as EvalCase[];
}

const SETS: Record<string, { label: string; file: string }> = {
  tuning: { label: "Tuning set", file: path.join(here, "prompts.json") },
  heldout: { label: "Held-out set", file: path.join(here, "heldout", "prompts.json") },
};

function formatSelected(selected: RankedSkill[]): string {
  if (selected.length === 0) return "(nothing)";
  return selected
    .slice(0, 3)
    .map((item) => `${item.skill.id}(${item.score})`)
    .join(", ");
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-eval-home-"));
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-eval-cwd-"));

try {
  const scan = scanSkills({ cwd, homeDir: home, customPaths: [skillsDir], useCache: false });
  const known = new Set(scan.skills.map((skill) => skill.id));

  const requested = process.argv[2] ?? "all";
  const setNames = requested === "all" ? Object.keys(SETS) : [requested];
  for (const name of setNames) {
    if (SETS[name] === undefined) {
      console.error(`Unknown eval set "${name}". Use tuning, heldout, or all.`);
      process.exitCode = 1;
    }
  }
  if (process.exitCode !== 1) {
    const results: SetResult[] = [];

    for (const name of setNames) {
      const set = SETS[name] as { label: string; file: string };
      const cases = loadCases(set.file);
      const unknown = cases.flatMap((entry) =>
        entry.expected.filter((id) => !known.has(id)).map((id) => `${id} (for "${entry.prompt}")`),
      );
      if (unknown.length > 0) {
        console.error(`Unknown expected skill(s) in ${set.label}:\n  ${unknown.join("\n  ")}`);
        process.exitCode = 1;
        continue;
      }

      let top1 = 0;
      let top3 = 0;
      const misses: string[] = [];
      for (const entry of cases) {
        const ranked = rankSkills(entry.prompt, scan.skills, { topK: TOP_K, cwd });
        const selected = ranked.selected;
        const hit1 = selected[0] !== undefined && entry.expected.includes(selected[0].skill.id);
        const hit3 = selected.slice(0, 3).some((item) => entry.expected.includes(item.skill.id));
        if (hit1) top1++;
        if (hit3) top3++;
        if (!hit3) {
          misses.push(
            `- "${entry.prompt}"\n    expected: ${entry.expected.join(", ")}\n    got:      ${formatSelected(selected)}`,
          );
        }
      }
      results.push({ name: set.label, total: cases.length, top1, top3, misses });
    }

    const pct = (count: number, total: number): string => `${((100 * count) / total).toFixed(1)}%`;
    console.log(`Eval: ${scan.skills.length} synthetic skills`);
    if (results.length > 1) console.log("");
    for (const result of results) {
      const met = result.top3 / result.total >= TARGET_TOP3 / 100;
      console.log(
        `${result.name}: ${result.total} prompts — top-1 ${pct(result.top1, result.total)} (${result.top1}/${result.total}), ` +
          `top-3 ${pct(result.top3, result.total)} (${result.top3}/${result.total})  [target ${TARGET_TOP3}%: ${met ? "met" : "below"}]`,
      );
      if (result.misses.length > 0) {
        console.log(`\nMisses (${result.name}, top-3):\n${result.misses.join("\n")}`);
      }
      if (results.length > 1 && result !== results[results.length - 1]) console.log("");
    }
  }
} finally {
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(cwd, { recursive: true, force: true });
}
