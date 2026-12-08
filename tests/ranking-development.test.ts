import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { rankSkills } from "../src/ranker.js";
import { scanSkills } from "../src/scanner.js";

interface DevelopmentCase {
  prompt: string;
  expected: string[];
}

it("recovers conversational development prompts without adding false activations", () => {
  const cases: DevelopmentCase[] = JSON.parse(
    fs.readFileSync(new URL("./eval/development.json", import.meta.url), "utf8"),
  );
  const skillsDir = fileURLToPath(new URL("./eval/skills", import.meta.url));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-rank-dev-"));
  try {
    const { skills } = scanSkills({ cwd, homeDir: cwd, customPaths: [skillsDir], useCache: false });
    const falseActivations: string[] = [];
    let top1 = 0;
    for (const { prompt, expected } of cases) {
      const { selected } = rankSkills(prompt, skills, { cwd, budgets: {} });
      const first = selected[0];
      if (first && expected.includes(first.skill.id)) top1++;
      if (first && !selected.some(({ skill }) => expected.includes(skill.id))) {
        falseActivations.push(prompt);
      }
    }
    expect(falseActivations).toEqual([]);
    expect(top1).toBeGreaterThanOrEqual(19);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
