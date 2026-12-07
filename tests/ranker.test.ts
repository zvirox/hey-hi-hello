import { describe, expect, it } from "vitest";
import { DEFAULT_MIN_SCORE, rankSkills, scoreBand, tokenize } from "../src/ranker.js";
import type { SkillRecord } from "../src/types.js";

function skill(overrides: Partial<SkillRecord> = {}): SkillRecord {
  return {
    id: "default-skill",
    name: "default-skill",
    description: "default description",
    tags: [],
    sourcePath: "/tmp/default-skill",
    skillFile: "/tmp/default-skill/SKILL.md",
    scope: "shared",
    trust: "unknown",
    contentHash: `sha256:${"0".repeat(64)}`,
    estimatedTokens: 10,
    extraFrontmatter: {},
    ...overrides,
  };
}

describe("tokenize", () => {
  it("splits hyphenated names so frontend-ui matches frontend ui", () => {
    expect(tokenize("frontend-ui")).toEqual(["frontend", "ui"]);
  });

  it("splits underscored names the same way", () => {
    expect(tokenize("web_motion")).toEqual(["web", "motion"]);
  });

  it("keeps single-letter language names", () => {
    expect(tokenize("C and R")).toEqual(["c", "r"]);
  });

  it("handles non-Latin text", () => {
    expect(tokenize("数据分析")).toEqual(["数据分析"]);
  });

  it("stems common suffixes", () => {
    expect(tokenize("testing tools")).toEqual(tokenize("test tool"));
  });

  it("stems plurals without breaking the singular", () => {
    expect(tokenize("updates")).toEqual(tokenize("update"));
    expect(tokenize("pages")).toEqual(tokenize("page"));
    expect(tokenize("classes")).toEqual(tokenize("class"));
    expect(tokenize("boxes")).toEqual(tokenize("box"));
  });

  it("maps common shorthand to one canonical stem", () => {
    expect(tokenize("a11y")).toEqual(tokenize("accessibility"));
    expect(tokenize("auth")).toEqual(tokenize("authentication"));
    expect(tokenize("k8s")).toEqual(tokenize("kubernetes"));
  });

  it("drops stop words from the original word, including set and get", () => {
    expect(tokenize("set the value and get make use of it")).toEqual(["value"]);
  });

  it("does not let a stopword stem remove a real word", () => {
    // "settings" stems to "set", which is a stop word — but "settings" itself
    // is meaningful and must survive.
    expect(tokenize("settings")).toEqual(["set"]);
  });
});

describe("rankSkills", () => {
  it("matches frontend ui to frontend-ui", () => {
    const result = rankSkills(
      "frontend ui",
      [skill({ id: "frontend-ui", name: "frontend-ui", description: "frontend interfaces" })],
      { minScore: DEFAULT_MIN_SCORE },
    );

    expect(result.selected).toHaveLength(1);
    expect(result.selected[0]?.score).toBeGreaterThanOrEqual(70);
  });

  it("reports matched terms as the user's words, not stems", () => {
    const result = rankSkills(
      "design an accessible settings dashboard",
      [
        skill({
          id: "frontend-ui",
          name: "frontend-ui",
          description: "build accessible settings screens and dashboards",
        }),
      ],
      { minScore: 0 },
    );

    expect(result.selected[0]?.matchedTerms).toContain("settings");
    expect(result.selected[0]?.matchedTerms).not.toContain("set");
  });

  it("drops a single weak description match", () => {
    const result = rankSkills(
      "implement an accessible settings dashboard",
      [
        skill({
          id: "update-cursor-settings",
          name: "update-cursor-settings",
          description: "update settings for cursor",
        }),
        skill({
          id: "frontend-ui",
          name: "frontend-ui",
          description: "build accessible frontend interfaces, settings screens, and dashboards",
        }),
      ],
      { minScore: DEFAULT_MIN_SCORE },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["frontend-ui"]);
  });

  it("matches accessibility shorthand in both directions", () => {
    const result = rankSkills(
      "make the form accessible",
      [skill({ id: "a11y", name: "a11y", description: "accessibility labels and focus" })],
      { minScore: 0 },
    );

    expect(result.selected[0]?.skill.id).toBe("a11y");
  });

  it("explains a selected skill", () => {
    const result = rankSkills(
      "design an accessible settings dashboard",
      [
        skill({
          id: "frontend-ui",
          name: "frontend-ui",
          description: "build accessible settings screens and dashboards",
        }),
      ],
      { minScore: DEFAULT_MIN_SCORE, explainId: "frontend-ui" },
    );

    expect(result.explained).toMatchObject({
      eligible: true,
      selected: true,
      minScore: DEFAULT_MIN_SCORE,
    });
    expect(result.explained?.score).toBeGreaterThanOrEqual(DEFAULT_MIN_SCORE);
    expect(result.explained?.matchedTerms).toContain("dashboard");
  });

  it("explains a skill that matched but scored below the minimum", () => {
    const result = rankSkills(
      "design an accessible settings dashboard for the whole company intranet portal",
      [
        skill({
          id: "frontend-ui",
          name: "frontend-ui",
          description: "build accessible settings screens and dashboards",
        }),
      ],
      { minScore: 99, explainId: "frontend-ui" },
    );

    expect(result.explained).toMatchObject({ eligible: true, selected: false });
    expect(result.explained?.score).toBeLessThan(99);
    expect(result.explained?.score).toBeGreaterThan(0);
  });

  it("explains a skill that no query term matched", () => {
    const result = rankSkills(
      "cooking recipes",
      [
        skill({
          id: "rust-development",
          name: "rust",
          description: "borrow checker and lifetimes",
        }),
      ],
      { explainId: "rust-development" },
    );

    expect(result.explained?.eligible).toBe(true);
    expect(result.explained?.matchedTerms).toEqual([]);
    expect(result.explained?.selected).toBe(false);
  });

  it("explains why a skill was excluded before scoring", () => {
    const disabled = rankSkills("security audit", [skill({ id: "off", trust: "disabled" })], {
      explainId: "off",
    });
    expect(disabled.explained).toMatchObject({
      eligible: false,
      excludedReason: "disabled by trust settings",
    });

    const strict = rankSkills("security audit", [skill({ id: "maybe", trust: "unknown" })], {
      strictTrust: true,
      explainId: "maybe",
    });
    expect(strict.explained?.excludedReason).toContain("strict trust");

    const own = rankSkills("hey hi hello", [skill({ id: "hey-hi-hello" })], {
      explainId: "hey-hi-hello",
    });
    expect(own.explained?.excludedReason).toContain("entry skill");
  });

  it("returns no explanation for an unknown skill id", () => {
    const result = rankSkills("security audit", [skill({ id: "known" })], {
      explainId: "missing",
    });
    expect(result.explained).toBeUndefined();
  });

  it("keeps scores stable when unrelated skills are added", () => {
    const target = skill({
      id: "security-audit",
      name: "security-audit",
      description: "security guidance and vulnerability review",
    });
    const unrelated = Array.from({ length: 50 }, (_, index) =>
      skill({
        id: `unrelated-${index}`,
        name: `unrelated-${index}`,
        description: "cooking recipes and gardening tips",
      }),
    );

    const alone = rankSkills("security audit", [target], { minScore: 0 });
    const crowded = rankSkills("security audit", [target, ...unrelated], { minScore: 0 });

    expect(alone.selected[0]?.score).toBe(crowded.selected[0]?.score);
  });

  it("excludes the router's own skill by default", () => {
    const result = rankSkills(
      "hey hi hello",
      [skill({ id: "hey-hi-hello", name: "hey-hi-hello", description: "hey hi hello" })],
      { minScore: 0 },
    );

    expect(result.selected).toHaveLength(0);
  });

  it("applies strict trust to any skill that is not explicitly trusted", () => {
    const trusted = skill({
      id: "trusted-skill",
      name: "trusted-skill",
      description: "security audit",
      scope: "shared",
      trust: "trusted",
    });
    const unknown = skill({
      id: "unknown-skill",
      name: "unknown-skill",
      description: "security audit",
      scope: "shared",
      trust: "unknown",
    });
    const disabled = skill({
      id: "disabled-skill",
      name: "disabled-skill",
      description: "security audit",
      scope: "shared",
      trust: "disabled",
    });

    const strict = rankSkills("security audit", [trusted, unknown, disabled], {
      strictTrust: true,
      minScore: 0,
    });
    expect(strict.selected.map((item) => item.skill.id)).toEqual(["trusted-skill"]);
    expect(strict.eligibleCount).toBe(1);

    const relaxed = rankSkills("security audit", [trusted, unknown, disabled], { minScore: 0 });
    expect(relaxed.eligibleCount).toBe(2);
    expect(relaxed.selected.map((item) => item.skill.id).sort()).toEqual([
      "trusted-skill",
      "unknown-skill",
    ]);
  });

  it("returns non-empty results for a non-Latin query", () => {
    const result = rankSkills(
      "数据分析",
      [
        skill({
          id: "data-analysis",
          name: "数据分析",
          description: "数据处理和可视化",
        }),
      ],
      { minScore: 0 },
    );

    expect(result.selected).toHaveLength(1);
    expect(result.selected[0]?.score).toBeGreaterThan(0);
  });

  it("clamps topK to a positive value", () => {
    const result = rankSkills(
      "security audit",
      [
        skill({ id: "one", name: "security-audit", description: "security audit" }),
        skill({ id: "two", name: "security-review", description: "security audit" }),
      ],
      { topK: 0, minScore: 0 },
    );

    expect(result.selected).toHaveLength(1);
  });
});

describe("scoreBand", () => {
  it("uses the PRD decision bands", () => {
    expect(scoreBand(85)).toBe("strong");
    expect(scoreBand(70)).toBe("relevant");
    expect(scoreBand(55)).toBe("supporting");
    expect(scoreBand(54)).toBe("excluded");
  });
});
