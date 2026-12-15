import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rankHybrid } from "../../src/hybrid.js";
import type { LexicalSignal } from "../../src/lexical-provider.js";
import {
  DEFAULT_MIN_SCORE,
  type RankOptions,
  type RankingResult,
  rankSkills,
} from "../../src/ranker.js";
import { scanSkills } from "../../src/scanner.js";
import type { SemanticProvider } from "../../src/semantic.js";
import type { SkillRecord } from "../../src/types.js";
import { assertV2FixturesFrozen } from "./frozen-fixtures.js";
import { measureControls } from "./negative-controls.js";

interface LabeledPrompt {
  id: string;
  domain: string;
  family: string;
  split: "development" | "validation" | "blind";
  prompt: string;
  required: string[];
  useful: string[];
  prohibited: string[];
}

const TOP_K = 5;
const SIGNALS: readonly LexicalSignal[] = ["facets", "identifiers", "typos", "project"];
const here = path.dirname(fileURLToPath(import.meta.url));

function readCases(file: string): LabeledPrompt[] {
  return JSON.parse(fs.readFileSync(path.join(here, file), "utf8")) as LabeledPrompt[];
}

function isLabeledText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateCases(cases: LabeledPrompt[], skills: SkillRecord[], blind: boolean): void {
  const ids = new Set<string>();
  const prompts = new Set<string>();
  const splits = new Map<string, string>();
  const knownSkills = new Set(skills.map(({ id }) => id));
  for (const entry of cases) {
    if (
      !isLabeledText(entry.id) ||
      !isLabeledText(entry.domain) ||
      !isLabeledText(entry.family) ||
      !isLabeledText(entry.prompt)
    ) {
      throw new Error("Every evaluation case needs an ID, domain, family, and prompt");
    }
    const normalized = entry.prompt.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
    if (ids.has(entry.id) || prompts.has(normalized))
      throw new Error(`Duplicate case: ${entry.id}`);
    ids.add(entry.id);
    prompts.add(normalized);
    if (blind ? entry.split !== "blind" : !["development", "validation"].includes(entry.split)) {
      throw new Error(`Invalid split: ${entry.id}`);
    }
    const split = splits.get(entry.family);
    if (split !== undefined && split !== entry.split)
      throw new Error(`Family crosses splits: ${entry.family}`);
    splits.set(entry.family, entry.split);
    const labels = [entry.required, entry.useful, entry.prohibited];
    if (labels.some((group) => !Array.isArray(group)))
      throw new Error(`Missing label group: ${entry.id}`);
    const flat = labels.flat();
    if (flat.some((label) => !knownSkills.has(label)) || new Set(flat).size !== flat.length) {
      throw new Error(`Unknown or overlapping label: ${entry.id}`);
    }
  }
}

function emptyCounts() {
  return {
    prompts: 0,
    positives: 0,
    negatives: 0,
    required: 0,
    candidateRecall: 0,
    selected: 0,
    relevant: 0,
    requiredSelected: 0,
    hits: 0,
    falseActivations: 0,
    prohibited: 0,
    empty: 0,
  };
}

function count(
  counts: ReturnType<typeof emptyCounts>,
  entry: LabeledPrompt,
  candidates: string[],
  selected: string[],
): void {
  const relevant = new Set([...entry.required, ...entry.useful]);
  const prohibited = new Set(entry.prohibited);
  counts.prompts++;
  counts.required += entry.required.length;
  counts.candidateRecall += entry.required.filter((id) => candidates.includes(id)).length;
  counts.selected += selected.length;
  counts.relevant += selected.filter((id) => relevant.has(id)).length;
  counts.requiredSelected += entry.required.filter((id) => selected.includes(id)).length;
  counts.prohibited += selected.filter((id) => prohibited.has(id)).length;
  if (selected.length === 0) counts.empty++;
  if (relevant.size > 0) {
    counts.positives++;
    if (selected.slice(0, 3).some((id) => relevant.has(id))) counts.hits++;
  } else {
    counts.negatives++;
    if (selected.length > 0) counts.falseActivations++;
  }
}

function ratio(numerator: number, denominator: number): string {
  if (denominator === 0) return "—";
  return `${((numerator / denominator) * 100).toFixed(1)}% (${numerator}/${denominator})`;
}

function row(label: string, value: ReturnType<typeof emptyCounts>): string {
  return [
    label,
    value.prompts,
    ratio(value.candidateRecall, value.required),
    ratio(value.relevant, value.selected),
    ratio(value.requiredSelected, value.required),
    ratio(value.hits, value.positives),
    ratio(value.falseActivations, value.negatives),
    value.prohibited,
    ratio(value.empty, value.prompts),
  ].join(" | ");
}

// Attribute each missed required skill once, in pipeline order. Candidate
// top-K is a reporting window, so selection can also recover hits outside it.
function requiredMiss(id: string, ranked: RankingResult, floor: number) {
  const candidate = ranked.candidates.find(({ skill }) => skill.id === id);
  if (!candidate) return "outside candidate top 5";
  if (candidate.score < floor) return "below score floor";
  if (ranked.selected.some(({ skill }) => skill.id === id)) return "selected beyond top 5";
  const deferred = ranked.deferred.find(({ skill }) => skill.id === id);
  if (!deferred) throw new Error("Missing reason for eligible development candidate");
  return `deferred (${deferred.reason})`;
}

async function evaluate(
  cwd: string,
  skills: SkillRecord[],
  cases: LabeledPrompt[],
  label: string,
  options: RankOptions,
  provider?: SemanticProvider,
): Promise<Set<string>> {
  const all = emptyCounts();
  const misses = new Map<string, number>();
  let recovered = 0;
  const violations = new Set<string>();
  const domains = new Map<string, ReturnType<typeof emptyCounts>>();
  for (const entry of cases) {
    const config = { cwd, topK: TOP_K, budgets: {}, ...options };
    const ranked = provider
      ? await rankHybrid(entry.prompt, skills, config, provider, { homeDir: cwd })
      : rankSkills(entry.prompt, skills, config);
    // Check every activation, even beyond the top five reported for retrieval.
    for (const { skill } of ranked.selected) {
      if (entry.prohibited.includes(skill.id)) {
        violations.add(JSON.stringify([entry.id, skill.id]));
      }
    }
    if (!entry.required.length && !entry.useful.length && ranked.selected.length) {
      violations.add(JSON.stringify([entry.id]));
    }
    const selected = ranked.selected.slice(0, TOP_K).map(({ skill }) => skill.id);
    const candidates = ranked.candidates.map(({ skill }) => skill.id);
    if (mode === "development") {
      for (const id of entry.required) {
        if (selected.includes(id)) {
          if (!candidates.includes(id)) recovered++;
          continue;
        }
        const reason = requiredMiss(id, ranked, config.minScore ?? DEFAULT_MIN_SCORE);
        misses.set(reason, (misses.get(reason) ?? 0) + 1);
      }
    }
    const domain = domains.get(entry.domain) ?? emptyCounts();
    count(all, entry, candidates, selected);
    count(domain, entry, candidates, selected);
    domains.set(entry.domain, domain);
  }
  console.log(row(label, all));
  if (mode === "development") {
    const total = [...misses.values()].reduce((sum, n) => sum + n, 0);
    if (total + all.requiredSelected !== all.required)
      throw new Error("Development misses do not reconcile with selected recall");
    console.log(`  Required misses (${total}): ${JSON.stringify(Object.fromEntries(misses))}`);
    console.log(`  Required selections recovered outside candidate top 5: ${recovered}`);
  }
  for (const [domain, value] of [...domains.entries()].sort())
    console.log(row(`  ${domain}`, value));
  return violations;
}

function diagnoseHistoricalValidation(
  cwd: string,
  skills: SkillRecord[],
  rankingMode: "enhanced" | "baseline",
): void {
  const cases: { prompt: string; expected: string[] }[] = JSON.parse(
    fs.readFileSync(path.join(here, "heldout/prompts.json"), "utf8"),
  );
  const reasons = { belowFloor: 0, noExpectedEvidence: 0, eligibleButDisplaced: 0 };
  const descriptionLengths: number[] = [];
  for (const { prompt, expected } of cases) {
    const result = rankSkills(prompt, skills, {
      cwd,
      topK: skills.length,
      mode: rankingMode,
      budgets: {},
    });
    if (result.selected.length > 0) continue;
    const relevant = result.candidates.filter(({ skill }) => expected.includes(skill.id));
    if (relevant.length === 0) {
      reasons.noExpectedEvidence++;
      for (const skill of skills.filter(({ id }) => expected.includes(id))) {
        descriptionLengths.push(skill.description.trim().split(/\s+/u).length);
      }
    } else if (relevant.every(({ score }) => score < DEFAULT_MIN_SCORE)) {
      reasons.belowFloor++;
    } else {
      reasons.eligibleButDisplaced++;
    }
  }
  const lengths =
    descriptionLengths.length === 0
      ? ""
      : `; no-evidence target description lengths: ${Math.min(...descriptionLengths)}–${Math.max(...descriptionLengths)} words`;
  console.log(
    `Historical validation empties (${rankingMode}): ${JSON.stringify(reasons)}${lengths}`,
  );
}

const mode = process.argv[2] ?? "development";
if (!["development", "validation", "ablations", "release-gate", "negatives"].includes(mode)) {
  throw new Error("Use development, validation, ablations, release-gate, or negatives");
}
const blind = mode === "release-gate";
const modelHome = process.argv[4];
if (
  process.argv.length > 3 &&
  (process.argv[3] !== "--model-home" || !modelHome || process.argv.length !== 5)
) {
  throw new Error("Expected --model-home <directory containing .hey-hi-hello>");
}
assertV2FixturesFrozen();
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-lexical-eval-"));
try {
  const { skills } = scanSkills({
    cwd: workspace,
    homeDir: workspace,
    customPaths: [path.join(here, blind ? "public-skills" : "skills")],
    useCache: false,
  });
  let provider: SemanticProvider | undefined;
  if (modelHome) {
    const { loadProvider } = await import("../../src/model-runtime.js");
    provider = await loadProvider(path.resolve(modelHome));
    console.log(`Model ${provider.model} @ ${provider.revision}`);
  }
  if (mode !== "negatives") await runLabeled(workspace, skills, provider);
  if (mode === "development" || mode === "negatives") {
    console.log("Supplemental development negatives (separate from the frozen splits)");
    for (const scorer of ["baseline", "enhanced", provider] as const) {
      if (!scorer) continue;
      const report = await measureControls(workspace, skills, scorer);
      const { mode, total, activated, domains, pairs, added } = report;
      console.log(
        `${mode} negatives | false activation ${ratio(activated, total)} | empty ${total - activated}/${total} | ${pairs.length} wrong selections | ${added.length} new pairs`,
      );
      for (const [domain, counts] of domains)
        console.log(`  ${domain} | ${ratio(counts.activated, counts.total)}`);
      const comparison = report.comparison;
      console.log(
        `  technical Hit@3 ${ratio(comparison.total - comparison.misses.length, comparison.total)} | writing empty and technical hit ${comparison.bothCorrect}/${comparison.total}`,
      );
      if (comparison.misses.length) {
        console.error(`Technical misses: ${comparison.misses.join(", ")}`);
        process.exitCode = 1;
      }
      if (added.length) {
        console.error(`New ${mode} negative pairs: ${added.join(", ")}`);
        process.exitCode = 1;
      }
    }
  }
} finally {
  fs.rmSync(workspace, { recursive: true, force: true });
}

async function runLabeled(workspace: string, skills: SkillRecord[], provider?: SemanticProvider) {
  const cases = readCases(blind ? "blind/prompts.json" : "labeled-prompts.json");
  validateCases(cases, skills, blind);
  if (!blind && cases.length < 200) throw new Error("Labeled corpus requires at least 200 cases");
  const split = mode === "ablations" ? "development" : blind ? "blind" : mode;
  const selected = cases.filter((entry) => entry.split === split);
  if (selected.length === 0) throw new Error(`No cases in ${split}`);

  console.log(
    `${mode}: ${skills.length} skills, ${selected.length} prompts in ${new Set(selected.map(({ family }) => family)).size} families`,
  );
  console.log(
    "Mode/domain | n | Candidate required recall@5 | Selected precision@5 | Selected required recall@5 | Hit@3 | Negative false activation | Prohibited selections | Empty",
  );
  const baseline = await evaluate(workspace, skills, selected, "baseline", { mode: "baseline" });
  const enhanced = await evaluate(workspace, skills, selected, "enhanced", { mode: "enhanced" });
  const regressions = [...enhanced].filter((violation) => !baseline.has(violation));
  console.log(`New prohibited pairs or newly activated negative prompts: ${regressions.length}`);
  if (regressions.length > 0) process.exitCode = 1;
  if (provider) {
    const hybrid = await evaluate(workspace, skills, selected, "hybrid", {}, provider);
    const added = [...hybrid].filter((violation) => !baseline.has(violation));
    console.log(`Hybrid new prohibited pairs or newly activated negative prompts: ${added.length}`);
    if (added.length > 0) process.exitCode = 1;
  }
  if (mode === "ablations") {
    for (const signal of SIGNALS)
      await evaluate(workspace, skills, selected, `without ${signal}`, {
        mode: "enhanced",
        disabledSignals: [signal],
      });
  }
  if (mode === "validation") {
    diagnoseHistoricalValidation(workspace, skills, "baseline");
    diagnoseHistoricalValidation(workspace, skills, "enhanced");
  }
}
