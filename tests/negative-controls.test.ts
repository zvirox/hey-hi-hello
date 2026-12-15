import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { scanSkills } from "../src/scanner.js";
import {
  loadControls,
  loadCounterparts,
  measureControls,
  newPairs,
} from "./eval/negative-controls.js";
import { cleanup, makeTempDir } from "./helpers.js";

it("keeps fresh negative intents separate from all non-blind prompt sets", () => {
  const controls = loadControls();
  expect(controls).toHaveLength(80);
  expect(new Set(controls.map((c) => c.domain)).size).toBe(8);
  const normalize = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  const prompts = new Set<string>();
  const families = new Set<string>();
  for (const filename of [
    "eval/labeled-prompts.json",
    "eval/prompts.json",
    "eval/heldout/prompts.json",
    "eval/development.json",
    "benchmarks/prompts.json",
  ]) {
    for (const row of JSON.parse(fs.readFileSync(path.resolve("tests", filename), "utf8"))) {
      prompts.add(normalize(row.prompt));
      if (row.family) families.add(row.family);
    }
  }
  const counterparts = loadCounterparts();
  expect([...counterparts.keys()].sort()).toEqual(
    controls
      .filter((c) => c.domain === "quoted-technology")
      .map((c) => c.family)
      .sort(),
  );
  for (const [target, prompt] of counterparts.values()) {
    expect(target).toBeTruthy();
    expect(prompt.trim()).toBeTruthy();
    expect(prompts.has(normalize(prompt)), prompt).toBe(false);
    prompts.add(normalize(prompt));
  }
  for (const { family, prompt } of controls) {
    expect(families.has(family), family).toBe(false);
    expect(prompts.has(normalize(prompt)), family).toBe(false);
    families.add(family);
    prompts.add(normalize(prompt));
  }
});

it("detects a different wrong skill even when total false activations are unchanged", () => {
  expect(newPairs(["case-a/first", "case-b/second"], ["case-a/first", "case-b/third"])).toEqual([
    "case-b/second",
  ]);
  expect(newPairs([], ["case-b/third"])).toEqual([]);
});

it("guards both lexical modes against new negative prompt and skill pairs", async () => {
  const cwd = makeTempDir("hhh-new-negatives-");
  try {
    const { skills } = scanSkills({
      cwd,
      homeDir: cwd,
      customPaths: [path.resolve("tests/eval/skills")],
      useCache: false,
    });
    expect(skills).toHaveLength(28);
    for (const mode of ["baseline", "enhanced"] as const) {
      const report = await measureControls(cwd, skills, mode);
      expect(report.total).toBe(80);
      expect(report.comparison.total).toBe(10);
      expect(report.comparison.misses, mode).toEqual([]);
      expect(report.added, mode).toEqual([]);
    }
  } finally {
    cleanup(cwd);
  }
});
