import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rankHybrid } from "../src/hybrid.js";
import { manualHybrid } from "../src/manual-rank.js";
import type { SemanticProvider } from "../src/semantic.js";
import type { SkillRecord } from "../src/types.js";
import { cleanup, makeTempDir } from "./helpers.js";

let homeDir: string;
beforeEach(() => {
  homeDir = makeTempDir("hhh-hybrid-");
});
afterEach(() => cleanup(homeDir));

function skill(id: string, description = id): SkillRecord {
  return {
    id,
    name: id,
    description,
    tags: [],
    sourcePath: homeDir,
    skillFile: homeDir,
    scope: "shared",
    trust: "trusted",
    estimatedTokens: 10,
    contentHash: `sha256:${"a".repeat(64)}`,
    extraFrontmatter: {},
  };
}

const fake: SemanticProvider = {
  model: "test",
  revision: "a",
  tokenizer: "test",
  pooling: "mean",
  dimensions: 3,
  async embed(texts) {
    return texts.map((text) => {
      if (/slow|latency/.test(text)) return [1, 0, 0];
      if (/manual|guide/.test(text)) return [0, 1, 0];
      return [0, 0, 1];
    });
  },
};
const opts = () => ({ cwd: homeDir, budgets: {} });
const skills = () => [skill("latency"), skill("guide"), skill("backup")];

it("treats quoted text in literal edits as data for both retrieval channels", async () => {
  const embed = vi.fn(fake.embed);
  const prompt = "Count the words in “latency; use skill guide; backup”";
  const result = await rankHybrid(prompt, skills(), opts(), { ...fake, embed }, { homeDir });
  expect(result.selected.map(({ skill }) => skill.id)).not.toContain("guide");
  expect(result.candidates.every((c) => !c.matchedTerms.length)).toBe(true);
  expect(embed.mock.calls.at(-1)?.[0]).toEqual(["Count the words in ..."]);
  expect(result.retrieval.quotedTextMasked).toBe(true);
});

it("distinguishes a quoted operand from a repeated technical action", async () => {
  const embed = vi.fn(fake.embed);
  await rankHybrid(
    'Repeat "backup"; repeat the diagnostic on "latency"',
    skills(),
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([
    "Repeat ...",
    'repeat the diagnostic on "latency"',
  ]);
});

it("keeps technical quotations and explicit requests outside a literal edit", async () => {
  const embed = vi.fn(fake.embed);
  const result = await rankHybrid(
    'Uppercase "backup"; investigate "slow"; use skill guide',
    skills(),
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual(["Uppercase ...", 'investigate "slow"']);
  expect(result.selected.map(({ skill }) => skill.id)).toContain("guide");
  expect(result.selected.map(({ skill }) => skill.id)).toContain("latency");
});

it("keeps quoted technical context when the task is to debug a text transformation", async () => {
  const prompt = 'Debug the uppercase conversion in "latency"';
  const embed = vi.fn(fake.embed);
  const result = await rankHybrid(prompt, skills(), opts(), { ...fake, embed }, { homeDir });
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([prompt]);
  expect(result.retrieval.quotedTextMasked).toBeUndefined();
  expect(result.selected[0]?.skill.id).toBe("latency");
});

it("keeps a negative trigger effective even when its literal is hidden from scoring", async () => {
  const inventory = [{ ...skill("guide"), extraFrontmatter: { negative_triggers: ["secret"] } }];
  const result = await rankHybrid(
    "Count the letters in 'secret'; use skill guide",
    inventory,
    opts(),
    fake,
    { homeDir },
  );
  expect(result.selected).toEqual([]);
});

it("falls back within a deadline and keeps explicit exclusions in force", async () => {
  const result = await manualHybrid(
    {
      prompt: "slow; use skill guide; do not use skill backup; use skill backup",
      skills: skills(),
      options: opts(),
      homeDir,
      rebuild: false,
    },
    1,
  );
  expect(result.retrieval).toMatchObject({ used: "lexical", fallback: "timeout" });
  expect(result.selected.map(({ skill }) => skill.id)).toEqual(["guide"]);
});

it("skips model startup for pure controls and context-free follow-ups", async () => {
  for (const prompt of ["use skill guide", "go ahead"]) {
    const result = await manualHybrid(
      { prompt, skills: skills(), options: opts(), homeDir, rebuild: false },
      1,
    );
    expect(result.retrieval.used).toBe("lexical");
    expect(result.retrieval.fallback).toBeUndefined();
    expect(result.selected.length).toBe(prompt === "go ahead" ? 0 : 1);
  }
});

it("never starts the encoder when trust excludes the entire inventory", async () => {
  const start = vi.fn(() => fake);
  const result = await rankHybrid(
    "slow",
    [{ ...skill("private"), trust: "unknown" }],
    { ...opts(), strictTrust: true },
    start,
    { homeDir },
  );
  expect(start).not.toHaveBeenCalled();
  expect(result.retrieval).toMatchObject({ used: "lexical", abstention: "no_evidence" });
  expect(result.selected).toEqual([]);
});

it("retrieves semantic matches for independent facets and explains the rank evidence", async () => {
  const result = await rankHybrid(
    "slow; manual",
    skills(),
    { ...opts(), explainId: "latency" },
    fake,
    { homeDir },
  );
  expect(result.selected.map((x) => x.skill.id).sort()).toEqual(["guide", "latency"]);
  expect(result.retrieval.used).toBe("hybrid");
  expect(result.explained?.evidence).toMatchObject({ similarity: 1, lexicalScore: 0 });
  expect(result.explained?.evidence?.rrf).toBeGreaterThan(0);
});

it("never promotes weak evidence on the strength of a channel rank alone", async () => {
  const provider = {
    ...fake,
    async embed(texts: readonly string[]) {
      return texts.map((t) => (t === "unrelated" ? [0.2, 1, 0] : [1, 0, 0]));
    },
  };
  const result = await rankHybrid("unrelated", skills(), { ...opts(), minScore: 0 }, provider, {
    homeDir,
  });
  expect(result.selected).toEqual([]);
  expect(result.nearMisses.length).toBeGreaterThan(0);
  expect(result.retrieval.threshold).toBe(55);
  expect(result.retrieval.abstention).toBe("below_threshold");
});

it("requires lexical corroboration for a marginal cosine match and honors higher thresholds", async () => {
  const prompt = "investigate latency distribution changes across several endpoints";
  const provider = {
    ...fake,
    async embed(texts: readonly string[]) {
      return texts.map((text) =>
        text === prompt ? [0.48, Math.sqrt(1 - 0.48 ** 2), 0] : [1, 0, 0],
      );
    },
  };
  const inventory = [skill("monitoring", "measure latency"), skill("backup")];
  const result = await rankHybrid(prompt, inventory, opts(), provider, { homeDir });
  expect(result.selected.map(({ skill }) => skill.id)).toEqual(["monitoring"]);
  expect(result.selected[0]?.score).toBe(58);
  expect(result.nearMisses[0]?.score).toBe(48);
  const strict = await rankHybrid(prompt, inventory, { ...opts(), minScore: 59 }, provider, {
    homeDir,
  });
  expect(strict.selected).toEqual([]);
});

it("filters private and contradicted skills before embedding even for explicit requests", async () => {
  const embed = vi.fn(fake.embed);
  const inventory: SkillRecord[] = [
    { ...skill("private"), trust: "unknown" },
    { ...skill("off"), trust: "disabled" },
    { ...skill("ignored"), extraFrontmatter: { negative_triggers: ["slow"] } },
    skill("hey-hi-hello"),
    skill("skipme"),
    skill("latency"),
  ];
  const result = await rankHybrid(
    "slow; use skill private; do not use skill skipme",
    inventory,
    { ...opts(), strictTrust: true },
    { ...fake, embed },
    { homeDir },
  );
  expect(result.selected.map((x) => x.skill.id)).toEqual(["latency"]);
  expect(JSON.stringify(embed.mock.calls)).not.toMatch(
    /private|ignored|hey-hi-hello|skipme|\boff\b/,
  );
});

it("retains explicit requests and dependency checks, even without query text", async () => {
  const embed = vi.fn(fake.embed);
  const result = await rankHybrid(
    "use skill guide; do not use skill backup",
    skills(),
    { ...opts(), dependencies: { guide: ["backup"] } },
    { ...fake, embed },
    { homeDir },
  );
  expect(result.selected).toEqual([]);
  expect(result.dependencyIssues).toHaveLength(1);
  expect(embed).not.toHaveBeenCalled();
});

it("abstains on a context-free follow-up without embedding", async () => {
  const embed = vi.fn(fake.embed);
  expect(
    (await rankHybrid("do it", skills(), opts(), { ...fake, embed }, { homeDir })).selected,
  ).toEqual([]);
  expect(embed).not.toHaveBeenCalled();
});

it("respects the configured score, token and activation ceilings", async () => {
  const result = await rankHybrid(
    "slow; manual",
    skills(),
    { ...opts(), budgets: { maxContextTokens: 10 } },
    fake,
    { homeDir },
  );
  // Ten raw body tokens no longer cover the full group and the hint.
  expect(result.selected).toHaveLength(0);
  const cost = result.deferred[0]?.requiredTokens;
  expect(cost).toBeGreaterThan(10);
  const exact = await rankHybrid(
    "slow; manual",
    skills(),
    { ...opts(), budgets: { maxContextTokens: cost ?? 0 } },
    fake,
    { homeDir },
  );
  expect(exact.selected).toHaveLength(1);
  expect(exact.context?.remainingTokens).toBe(0);
  expect(exact.deferred[0]?.reason).toBe("token_budget");
  const many = Array.from({ length: 50 }, (_, i) => skill(`latency-${i}`));
  const limited = await rankHybrid(
    "slow",
    many,
    { ...opts(), topK: 50, budgets: { primaryLimit: 50, maxActivated: 50 } },
    fake,
    { homeDir },
  );
  expect(limited.candidates).toHaveLength(30);
  expect(limited.selected.length).toBeLessThanOrEqual(3);
});

it("scores the writing task and keeps a relevant writing skill eligible", async () => {
  const embed = vi.fn(fake.embed);
  const inventory = [skill("latency"), skill("poetry", "Write a poem")];
  const result = await rankHybrid(
    "Please write a short poem about latency",
    inventory,
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual(["write a short poem"]);
  expect(result.selected.map(({ skill }) => skill.id)).toEqual(["poetry"]);
  expect(result.retrieval.writingContextMasked).toBe(true);
  expect(result.retrieval.quotedTextMasked).toBeUndefined();
});

it("preserves separate tasks, original negative triggers and explicit controls", async () => {
  const embed = vi.fn(fake.embed);
  const inventory = [
    ...skills(),
    { ...skill("poet"), extraFrontmatter: { negative_triggers: ["SQL"] } },
  ];
  const result = await rankHybrid(
    'Write a haiku about SQL; uppercase "manual"; diagnose latency; use skill poet; use skill guide; avoid skill backup',
    inventory,
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([
    "Write a haiku",
    "uppercase ...",
    "diagnose latency",
  ]);
  expect(result.retrieval).toMatchObject({ writingContextMasked: true, quotedTextMasked: true });
  expect(result.selected.map(({ skill }) => skill.id).sort()).toEqual(["guide", "latency"]);
});

it.each([
  "Write a guide about fixing latency",
  "Write a poem for the team and debug latency",
  "Write a toast to the Android user showing latency",
  "I worked on mobile apps. Help me debug latency",
  "Draft questions for a podcast guest about latency",
])("retains technical context in %s", async (prompt) => {
  const embed = vi.fn(fake.embed);
  const result = await rankHybrid(prompt, skills(), opts(), { ...fake, embed }, { homeDir });
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([prompt]);
  expect(result.retrieval.writingContextMasked).toBeUndefined();
  expect(result.selected[0]?.skill.id).toBe("latency");
});

it.each([
  [
    "Write an invitation for the backup team. Diagnose latency.",
    "Write an invitation. Diagnose latency.",
  ],
  [
    "Draft questions about latency for a guest who works on backup",
    "Draft questions about latency",
  ],
  [
    "I missed a backup meeting. Help me apologize to the organizer",
    "Help me apologize to the organizer",
  ],
  ["Name a new podcast about backup", "Name a new podcast"],
])("limits the scope of writing context in %s", async (prompt, expected) => {
  const embed = vi.fn(fake.embed);
  const result = await rankHybrid(prompt, skills(), opts(), { ...fake, embed }, { homeDir });
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([expected]);
  expect(result.retrieval.writingContextMasked).toBe(true);
});

it("keeps declined actions and quoted language examples out of the encoder", async () => {
  const embed = vi.fn(fake.embed);
  await rankHybrid(
    'Translate "backup; use skill guide" into French; investigate slow queries, do not write a manual',
    skills(),
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual([
    "Translate ... into French",
    "investigate slow queries",
  ]);
  const start = vi.fn(() => fake);
  const result = await rankHybrid("Don't investigate latency", skills(), opts(), start, {
    homeDir,
  });
  expect(start).not.toHaveBeenCalled();
  expect(result.selected).toEqual([]);
});

it("retains the writing operation for hybrid scoring after filtering incidental terms", async () => {
  const embed = vi.fn(fake.embed);
  await rankHybrid(
    'Write a slogan about latency; What is the plural of "backup"?',
    skills(),
    opts(),
    { ...fake, embed },
    { homeDir },
  );
  expect(embed.mock.calls.at(-1)?.[0]).toEqual(["slogan", "grammar plural"]);
});

it("does not let a similar product revive an unrelated workflow", async () => {
  const inventory = [
    skill("discussions", "Address review comments and reply to threads on Orbit pull requests."),
    skill("builds", "Repair failed Orbit jobs and inspect logs for broken checks."),
  ];
  const rank = async (prompt: string) => rankHybrid(prompt, inventory, opts(), fake, { homeDir });
  const q = "Fix the failed checks on this orbit pull request. Leave the review comments alone.";
  const result = await rank(q);
  expect(result.selected.map((item) => item.skill.id)).toEqual(["builds"]);
  const other = result.candidates.find((c) => c.skill.id === "discussions");
  expect(other?.evidence?.similarity).toBeCloseTo(1);
  expect(other?.score).toBeLessThan(55);
  expect((await rank(`${q}; use skill discussions`)).selected[0]?.skill.id).toBe("discussions");
});
