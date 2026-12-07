/**
 * Ranking evaluation on synthetic skills (no private data).
 *
 * Runs the real pipeline (scan + rank) against tests/eval/skills with an
 * isolated HOME and cwd, so the result depends only on this repository.
 *
 *   npm run eval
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

const TARGET_TOP3 = 85;
const TOP_K = 5;

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsDir = path.join(here, "skills");
const cases = JSON.parse(fs.readFileSync(path.join(here, "prompts.json"), "utf8")) as EvalCase[];

const home = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-eval-home-"));
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-eval-cwd-"));

function formatSelected(selected: RankedSkill[]): string {
  if (selected.length === 0) return "(nothing)";
  return selected
    .slice(0, 3)
    .map((item) => `${item.skill.id}(${item.score})`)
    .join(", ");
}

try {
  const scan = scanSkills({ cwd, homeDir: home, customPaths: [skillsDir], useCache: false });
  const known = new Set(scan.skills.map((skill) => skill.id));

  const unknown = cases.flatMap((entry) =>
    entry.expected.filter((id) => !known.has(id)).map((id) => `${id} (for "${entry.prompt}")`),
  );
  if (unknown.length > 0) {
    console.error(`Unknown expected skill(s):\n  ${unknown.join("\n  ")}`);
    process.exitCode = 1;
  } else {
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

    const total = cases.length;
    const pct = (count: number): string => `${((100 * count) / total).toFixed(1)}%`;
    console.log(`Eval: ${total} prompts, ${scan.skills.length} synthetic skills`);
    console.log(`Top-1 hit rate: ${pct(top1)} (${top1}/${total})`);
    console.log(
      `Top-3 hit rate: ${pct(top3)} (${top3}/${total})  [target ${TARGET_TOP3}%: ${top3 / total >= TARGET_TOP3 / 100 ? "met" : "below"}]`,
    );
    if (misses.length > 0) {
      console.log(`\nMisses (top-3):\n${misses.join("\n")}`);
    }
  }
} finally {
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(cwd, { recursive: true, force: true });
}
