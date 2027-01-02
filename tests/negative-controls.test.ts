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
  const engineering: [string, string][] = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/engineering-development.json"), "utf8"),
  );
  const inventory: { skills: [string, string, string][]; negatives: string[] } = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/inventory-development.json"), "utf8"),
  );
  expect(new Set(engineering.map(([id]) => id)).size).toBe(28);
  const pairs: [string, string, string, string][] = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/intent-development.json"), "utf8"),
  );
  const transfer: {
    engineering: [string, string][];
    workflow: [string, string][];
    negatives: string[];
  } = JSON.parse(fs.readFileSync(path.resolve("tests/eval/transfer-development.json"), "utf8"));
  const implicit: typeof transfer = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/implicit-development.json"), "utf8"),
  );
  expect(new Set(implicit.engineering.map(([id]) => id)).size).toBe(28);
  expect(new Set(implicit.workflow.map(([id]) => id)).size).toBe(19);
  expect(implicit.negatives).toHaveLength(20);
  expect(transfer.engineering).toHaveLength(64);
  expect(transfer.workflow).toHaveLength(23);
  expect(transfer.negatives).toHaveLength(32);
  const scope: { engineering: string[][]; workflow: string[][]; negatives: string[] } = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/scope-development.json"), "utf8"),
  );
  const specialist: { engineering: string[][]; negatives: string[] } = JSON.parse(
    fs.readFileSync(path.resolve("tests/eval/specialist-development.json"), "utf8"),
  );
  const competing: { tasks: string[][]; negatives: string[]; skills: Record<string, string> } =
    JSON.parse(fs.readFileSync(path.resolve("tests/eval/workflow-development.json"), "utf8"));
  expect(specialist.engineering).toHaveLength(100);
  expect(specialist.negatives).toHaveLength(30);
  expect(competing.tasks).toHaveLength(25);
  expect(competing.negatives).toHaveLength(6);
  for (const [required, , rival] of competing.tasks) {
    expect(required).not.toBe(rival);
    expect(Object.keys(competing.skills)).toContain(required);
    expect(Object.keys(competing.skills)).toContain(rival);
  }
  expect(scope.engineering).toHaveLength(41);
  expect(scope.workflow).toHaveLength(20);
  expect(scope.negatives).toHaveLength(15);
  expect(pairs).toHaveLength(12);
  expect(inventory.skills).toHaveLength(32);
  expect(inventory.negatives).toHaveLength(24);
  for (const prompt of [
    ...engineering.map(([, prompt]) => prompt),
    ...inventory.skills.map(([, , prompt]) => prompt),
    ...inventory.negatives,
    ...specialist.negatives,
    ...competing.negatives,
    ...[...specialist.engineering, ...competing.tasks].map((row) => row[1] ?? ""),
    ...scope.negatives,
    ...[...scope.engineering, ...scope.workflow].map((row) => row[1] ?? ""),
    ...implicit.negatives,
    ...[...implicit.engineering, ...implicit.workflow].map(([, prompt]) => prompt),
    ...transfer.negatives,
    ...[...transfer.engineering, ...transfer.workflow].map(([, prompt]) => prompt),
    ...pairs.flatMap(([, query, , negative]) => [query, negative]),
  ]) {
    expect(normalize(prompt)).toBeTruthy();
    expect(prompts.has(normalize(prompt)), prompt).toBe(false);
    prompts.add(normalize(prompt));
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
