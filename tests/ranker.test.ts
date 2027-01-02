import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MIN_SCORE,
  prepareRanking,
  rankSkills,
  scoreBand,
  selectRanking,
  tokenize,
} from "../src/ranker.js";
import { splitIdentifiers } from "../src/task-envelope.js";
import type { SkillRecord } from "../src/types.js";
import { selectionOutcome } from "./eval/selection-loss.js";
import { cleanup, makeTempDir } from "./helpers.js";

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

  it("drops generic task verbs that match almost every skill", () => {
    expect(tokenize("write a README")).toEqual(["readme"]);
    expect(tokenize("build a docker image")).toEqual(["docker", "image"]);
    expect(tokenize("fix the login test")).toEqual(["login", "test"]);
  });

  it("reduces derivational families to one stem", () => {
    expect(tokenize("analyze")).toEqual(tokenize("analysis"));
    expect(tokenize("document")).toEqual(tokenize("documentation"));
    expect(tokenize("config")).toEqual(tokenize("configuration"));
    expect(tokenize("migrate")).toEqual(tokenize("migration"));
    expect(tokenize("plot")).toEqual(tokenize("chart"));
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

describe("enhanced technical evidence", () => {
  const target = skill({ id: "platform", tags: ["k8s"] });
  const query = "Our pods fail the probe on the second attempt";
  const options = { mode: "enhanced", budgets: {} } as const;

  it("recognizes compound products, plural acronyms and technology next to Japanese text", () => {
    expect(splitIdentifiers("CSVs APIs")).toBe("CSV API");
    const web = skill({ tags: ["frontend"] });
    expect(
      rankSkills("Change the TypeScript component", [web], options).selected[0]?.matchedTerms,
    ).toEqual(["typescript", "component"]);
    expect(splitIdentifiers("このAndroidのJetpackで")).toBe("この Android の Jetpack で");
  });

  it("keeps technical work separate from incidental settings and physical objects", () => {
    const rust = skill({
      id: "rust",
      name: "Rust",
      tags: ["rust", "cargo"],
      description: "Rust ownership and borrowing",
    });
    expect(rankSkills("How do I remove rust from my bike?", [rust], options).selected).toEqual([]);
    for (const prompt of [
      "Debug Rust ownership in the bicycle simulator",
      "Suggest a title for a talk about paint. Fix Rust ownership and borrowing",
    ])
      expect(rankSkills(prompt, [rust], options).selected[0]?.skill.id).toBe("rust");
  });

  it("requires supporting metadata for paired memory symptoms", () => {
    const profiler = skill({ id: "metrics", tags: ["profiling"] });
    const query = "排查内存泄漏";
    expect(rankSkills(query, [profiler], options).selected[0]?.skill.id).toBe("metrics");
    expect(rankSkills(query, [target], options).selected).toEqual([]);
    expect(rankSkills(query, [profiler], { ...options, excludeIds: ["metrics"] }).selected).toEqual(
      [],
    );
  });

  it("recognizes an unambiguous deployment destination with an independent content match", () => {
    const target = skill({
      id: "static",
      name: "Publisher",
      description: "Deploy static sites to Northstar.",
    });
    const rival = skill({
      id: "preview",
      name: "Previewer",
      description: "Release web projects to Southstar including preview environments.",
    });
    const query = "Ship this static web project to Northstar with a preview URL.";
    const result = rankSkills(query, [target, rival], options);
    expect(result.selected.map((item) => item.skill.id)).toEqual(["static"]);
    expect(result.selected[0]?.reason).toContain("destination northstar");
    const other = { ...target, id: "other" };
    expect(
      rankSkills(query, [target, rival, other], options).selected.map((item) => item.skill.id),
    ).not.toContain("static");
    for (const extra of [
      { minScore: 65 },
      { excludeIds: ["static"] },
      { strictTrust: true },
      { budgets: { maxContextTokens: 1 } },
    ]) {
      expect(
        rankSkills(query, [target, rival], { ...options, ...extra }).selected.map(
          (item) => item.skill.id,
        ),
      ).not.toContain("static");
    }
  });

  it("requires distinct deployment evidence and respects conflicting destinations", () => {
    const publisher = skill({ description: "Deploy websites to Northstar." });
    for (const query of [
      "Ship my project to Northstar with a preview URL",
      "Ship my websites to Northstar or to Southstar with a preview URL",
    ]) {
      expect(
        rankSkills(query, [publisher], options).selected.some((c) =>
          c.reason.includes("deployment destination"),
        ),
      ).toBe(false);
    }
  });

  it("does not mistake status codes for code review or review for preview", () => {
    const review = skill({
      name: "code review",
      tags: ["pull-request"],
      description: "Review diffs for missing tests.",
    });
    const api = skill({
      id: "api",
      name: "API design",
      tags: ["rest"],
      description: "REST resources and error responses",
    });
    const result = rankSkills(
      "What status codes and error body should clients see if the resource is missing from the request?",
      [review, api],
      options,
    );
    expect(result.selected.map((c) => c.skill.id)).toEqual(["api"]);
    expect(
      rankSkills("preview the pull request", [review], options).candidates[0]?.matchedTerms,
    ).not.toContain("preview");
  });

  it("requires an unambiguous capability in sparse descriptions and respects author constraints", () => {
    const deploy = skill({
      description: "Deploy workloads on Kubernetes with probes, replicas and rollout checks.",
    });
    const request = "Why does kubectl report the rollout is stuck?";
    const selected = rankSkills(request, [deploy], options).selected;
    expect(selected[0]).toMatchObject({ score: 55, matchedFields: ["description"] });
    expect(selected[0]?.reason).toContain("support kubernetes");
    for (const inventory of [
      [deploy, { ...deploy, id: "another" }],
      [{ ...deploy, description: "We mention Kubernetes occasionally." }],
      [{ ...deploy, tags: ["cooking"] }],
      [{ ...deploy, extraFrontmatter: { negative_triggers: ["kubectl"] } }],
    ])
      expect(rankSkills(request, inventory, options).selected).toEqual([]);
    expect(
      rankSkills(request, [deploy], { ...options, disabledSignals: ["topics"] }).selected,
    ).toEqual([]);
    expect(rankSkills(request, [deploy], { ...options, minScore: 56 }).selected).toEqual([]);
  });

  it("explains indirect tag evidence and caps the contribution at supporting", () => {
    expect(rankSkills(query, [target]).selected).toEqual([]);
    expect(
      rankSkills(query, [target], { ...options, disabledSignals: ["topics"] }).selected,
    ).toEqual([]);
    const result = rankSkills(query, [target], options);
    expect(result.selected).toMatchObject([
      {
        skill: { id: "platform" },
        score: 55,
        matchedTerms: ["pods", "probe"],
        matchedFields: ["tags"],
        reason: "Related terms pods, probe support k8s in tags",
      },
    ]);
  });

  it("abstains on isolated clues, unrelated facets, ambiguous or unstructured metadata", () => {
    const other = skill({ id: "operations", name: "Kubernetes" });
    const rust = skill({ id: "compiler", tags: ["rust"] });
    for (const prompt of ["pods", "pods; probe", `${"pods ".repeat(200)}probe`]) {
      expect(rankSkills(prompt, [target], options).selected).toEqual([]);
    }
    for (const inventory of [
      [target, other],
      [other, target],
      [skill({ description: "kubernetes" })],
    ]) {
      expect(rankSkills(query, inventory, options).selected).toEqual([]);
    }
    expect(
      rankSkills(`${query} against a cargo workspace`, [target, rust], options).selected,
    ).toEqual([]);
    expect(
      rankSkills("Style a responsive grid in CSS", [skill({ tags: ["ui"] })], options).selected,
    ).toEqual([]);
  });

  it("uses an untagged description and rejects a lone incidental label", () => {
    const reporting = skill({
      id: "tables",
      description: "Work with Excel sheets, formulas and charts.",
    });
    const prompt = "Find the incorrect formula in this Excel budget before our next review";
    const result = rankSkills(prompt, [reporting], options);
    expect(result.selected[0]).toMatchObject({ score: 55, matchedFields: ["description"] });
    expect(result.selected[0]?.reason).toContain("Related terms");
    const incidental = skill({ description: "Export to Excel." });
    expect(rankSkills(prompt, [incidental], options).selected).toEqual([]);
    const unrelatedTags = { ...reporting, tags: ["printing"] };
    expect(rankSkills(prompt, [unrelatedTags], options).selected).toEqual([]);
  });

  it("prefers exact request terms to repeated aliases and abstains on equal evidence", () => {
    const broad = skill({
      id: "generic",
      description: "Create HTML layouts.",
      tags: ["frontend", "css", "html", "ui"],
    });
    const focused = skill({
      id: "local",
      description: "Support websites using CSS, HTML and reusable visual styles.",
    });
    const prompt = "Check which CSS rules break the website in narrow viewports near this width";
    for (const inventory of [
      [broad, focused],
      [focused, broad],
    ]) {
      expect(rankSkills(prompt, inventory, options).selected[0]?.skill.id).toBe("local");
    }
    expect(rankSkills(prompt, [focused, { ...focused, id: "copy" }], options).selected).toEqual([]);
  });

  it("needs a directed operation and a unique product across the entire catalog", () => {
    const cloud = skill({ name: "nebula", description: "Publish sites to Nebula." });
    const peer = skill({
      id: "peer",
      name: "preview",
      description: "Publish a static site for preview.",
    });
    const prompt =
      "Publish my current preview of the marketing materials to Nebula before the meeting";
    expect(rankSkills(prompt, [cloud, peer], options).selected[0]?.reason).toContain(
      "Requested operation",
    );
    const shared = skill({ id: "billing", description: "Inspect Nebula invoices." });
    expect(rankSkills(prompt, [cloud, peer, shared], options).selected).toEqual([]);
    expect(
      rankSkills("Discuss our schedule with Nebula during a planning session", [cloud], options)
        .selected,
    ).toEqual([]);
  });

  it("distinguishes an event setting from an event deliverable", () => {
    const notes = skill({
      id: "recorder",
      description: "Turn team meeting notes into an agenda and action items.",
    });
    expect(rankSkills("Find enough seats for a team meeting", [notes], options).selected).toEqual(
      [],
    );
    expect(
      rankSkills("Draft a meeting agenda using our notes", [notes], options).selected[0]?.skill.id,
    ).toBe("recorder");
    expect(
      rankSkills("Find enough seats for a team meeting; use skill recorder", [notes], options)
        .selected[0]?.score,
    ).toBe(100);
  });

  it("respects exclusions, explicit requests, score thresholds, trust and token limits", () => {
    for (const overrides of [
      { minScore: 56 },
      { strictTrust: true },
      { budgets: { maxContextTokens: 1 } },
    ]) {
      expect(rankSkills(query, [target], { ...options, ...overrides }).selected).toEqual([]);
    }
    expect(rankSkills(`${query}; skip skill platform`, [target], options).selected).toEqual([]);
    const suppressed = { ...target, extraFrontmatter: { negative_triggers: ["second attempt"] } };
    expect(rankSkills(query, [suppressed], options).selected).toEqual([]);
    expect(rankSkills(`${query}; use skill platform`, [target], options).selected[0]?.score).toBe(
      100,
    );
  });

  it("preserves the conversion target and original negative triggers", () => {
    const source = skill({ id: "infra", name: "Docker deployment" });
    const guide = skill({ id: "editor", tags: ["docs", "readme"] });
    const prompt = "Rewrite the Docker deployment notes as a setup guide";
    const result = rankSkills(prompt, [source, guide], options);
    expect(result.selected.map((item) => item.skill.id)).toEqual(["editor"]);
    const suppressed = { ...guide, extraFrontmatter: { negative_triggers: ["docker deployment"] } };
    expect(rankSkills(prompt, [source, suppressed], options).selected).toEqual([]);
    expect(rankSkills(`${prompt}; ${query}`, [target], options).selected[0]?.skill.id).toBe(
      "platform",
    );
  });
});

describe("rankSkills", () => {
  it("keeps a single capital prefix attached while splitting acronym boundaries", () => {
    expect(splitIdentifiers("OAuthClient XCode HTTPRequest parseXMLFile")).toBe(
      "OAuth Client XCode HTTP Request parse XML File",
    );
  });

  it("requires independent evidence before promoting an incidental OAuth mention", () => {
    const auth = skill({
      id: "auth-security",
      name: "auth-security",
      description: "Implement authentication using OAuth flows",
      tags: ["auth", "oauth"],
    });
    const options = { mode: "enhanced", budgets: {} } as const;
    const incidental = rankSkills(
      "Suggest friendlier alternatives for a workshop title mentioning OAuth",
      [auth],
      options,
    );
    expect(incidental.selected).toEqual([]);
    expect(incidental.nearMisses[0]?.matchedTerms).toEqual(["oauth"]);
    expect(rankSkills("Implement OAuth flows", [auth], options).selected[0]?.skill.id).toBe(
      auth.id,
    );
  });

  it("ranks independent facets without averaging their evidence", () => {
    const inventory = [
      skill({ id: "rust", name: "Rust borrowing", description: "Rust borrow checker errors" }),
      skill({
        id: "docs",
        name: "README documentation",
        description: "Write README documentation",
      }),
    ];
    const result = rankSkills("fix rust borrowing; write README documentation", inventory, {
      mode: "enhanced",
    });
    expect(result.selected.map(({ skill }) => skill.id).sort()).toEqual(["docs", "rust"]);
  });

  it("uses identifier parts and a corroborated typo instead of a speculative match", () => {
    const target = skill({
      id: "container-build",
      name: "Docker container build",
      description: "Docker container build",
      tags: ["deployment"],
    });
    const query = "DockerContianerBuilder";
    expect(rankSkills(query, [target], { mode: "enhanced" }).selected[0]?.skill.id).toBe(target.id);
    expect(rankSkills(query, [target], { mode: "baseline" }).selected).toEqual([]);
    expect(rankSkills("contianer", [target], { mode: "enhanced" }).selected).toEqual([]);
  });

  it("honors explicit exclusions and never bypasses eligibility for explicit requests", () => {
    const target = skill({ id: "docker", name: "Docker", description: "Docker container" });
    expect(
      rankSkills("docker container; do not use skill docker", [target], { mode: "enhanced" })
        .selected,
    ).toEqual([]);
    expect(
      rankSkills("use skill docker", [target], { mode: "enhanced" }).selected[0]?.skill.id,
    ).toBe("docker");
    expect(
      rankSkills("use skill docker", [target], { mode: "enhanced", strictTrust: true }).selected,
    ).toEqual([]);
  });

  it("abstains on context-free follow-ups even if a description solicits them", () => {
    const bait = skill({ id: "continue", name: "continue go ahead same again do it" });
    for (const prompt of ["do it", "go ahead", "same again", "continue"]) {
      expect(rankSkills(prompt, [bait], { mode: "enhanced" }).selected).toEqual([]);
    }
  });

  it("uses skill metadata negative triggers as vetoes only", () => {
    const target = skill({
      id: "containers",
      name: "Docker container builds",
      description: "Docker container builds",
      extraFrontmatter: { negative_triggers: ["food storage"] },
    });
    expect(
      rankSkills("Docker container builds for food storage", [target], { mode: "enhanced" })
        .selected,
    ).toEqual([]);
    expect(
      rankSkills("Docker container builds", [target], { mode: "enhanced" }).selected,
    ).toHaveLength(1);
  });

  it("uses only corroborated project hints and caps the score change at four points", () => {
    const cwd = makeTempDir("hhh-manifest-rank-");
    try {
      const target = skill({
        id: "react-tuning",
        name: "React performance",
        description: "React component performance",
      });
      const score = () =>
        rankSkills("React navigation very slowly", [target], { cwd, mode: "enhanced" })
          .candidates[0]?.score;
      const base = score();
      fs.writeFileSync(path.join(cwd, "package.json"), '{"dependencies":{"react":"1"}}');
      expect(score()).toBe(Number(base) + 4);
      expect(rankSkills("navigation", [target], { cwd, mode: "enhanced" }).candidates).toEqual([]);
      fs.writeFileSync(path.join(cwd, "package.json"), " ".repeat(65_537));
      expect(score()).toBe(base);
    } finally {
      cleanup(cwd);
    }
  });

  it("does not activate on a skill request quoted in another task", () => {
    const target = skill({ id: "docker", name: "Docker", description: "Docker container" });
    const result = rankSkills('Describe the phrase "use skill docker"', [target], {
      mode: "enhanced",
    });
    expect(result.candidates[0]?.reason).not.toBe("Explicit skill request");
  });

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
        // The name is deliberately unrelated: a skill named after a query word
        // is a name match, which is strong evidence, not a weak description hit.
        skill({
          id: "cursor-config",
          name: "cursor-config",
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

  it("ranks an adjacent phrase above the same words apart", () => {
    const result = rankSkills(
      "pod crash looping",
      [
        skill({
          id: "adjacent",
          name: "ops-a",
          description: "debug crash loops and restart counts",
        }),
        skill({
          id: "scattered",
          name: "reports-b",
          description: "a crash can come from loops in user code",
        }),
      ],
      { minScore: 0 },
    );

    expect(result.selected[0]?.skill.id).toBe("adjacent");
    expect(result.selected[0]?.reason).toContain("phrase: crash looping");
  });

  it("ranks a name match above a description-only match", () => {
    const result = rankSkills(
      "refactor this module",
      [
        skill({ id: "named", name: "refactoring", description: "restructure code safely" }),
        skill({ id: "described", name: "cleanup", description: "refactor and restructure code" }),
      ],
      { minScore: 0 },
    );

    expect(result.selected[0]?.skill.id).toBe("named");
    expect(result.selected[0]?.score).toBeGreaterThan(result.selected[1]?.score ?? 0);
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

describe("rankSkills budgets", () => {
  function securitySkill(id: string, estimatedTokens = 10): SkillRecord {
    return skill({
      id,
      name: "security-audit",
      description: "security audit",
      estimatedTokens,
    });
  }

  it("favors a different category when tied matches would repeat coverage", () => {
    const pool = ["a", "b", "c"].map((id) => ({
      ...securitySkill(id),
      category: id === "c" ? "verification" : "analysis",
    }));
    const result = rankSkills("security audit", pool, { budgets: { maxActivated: 2 } });
    expect(result.selected.map((x) => x.skill.id)).toEqual(["a", "c"]);
  });

  it("charges a shared dependency once and accepts only exact loaded file and hash evidence", () => {
    const helper = skill({
      id: "helper",
      name: "helper",
      skillFile: "/helper/SKILL.md",
      estimatedTokens: 300,
    });
    const pool = [securitySkill("alpha"), securitySkill("beta"), helper];
    const rank = (hash: string) =>
      rankSkills("security audit", pool, {
        budgets: {},
        dependencies: { alpha: ["helper"], beta: ["helper"] },
        context: { loaded: new Map([[helper.skillFile, hash]]) },
      });
    const stale = rank("stale").context;
    const current = rank(helper.contentHash).context;
    expect(current?.items.map((x) => x.id)).toEqual(["alpha", "helper", "beta"]);
    expect(current?.bodyTokens).toBe(22);
    expect(stale?.bodyTokens).toBe(352);
    expect(current?.items[1]?.alreadyLoaded).toBe(true);
  });

  it("defers primary-band skills beyond primary_limit", () => {
    const result = rankSkills(
      "security audit",
      ["a", "b", "c"].map((id) => securitySkill(id)),
      {
        minScore: 0,
        budgets: { primaryLimit: 1, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["a"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["b", "primary_limit"],
      ["c", "primary_limit"],
    ]);
    expect(result.deferred.every((item) => item.band === "strong")).toBe(true);
  });

  it("enforces max_activated across bands", () => {
    const result = rankSkills(
      "security audit",
      ["a", "b", "c"].map((id) => securitySkill(id)),
      {
        minScore: 0,
        budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 2, maxContextTokens: 12_000 },
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["a", "b"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["c", "max_activated"],
    ]);
  });

  it("defers supporting-band skills beyond supporting_limit", () => {
    const supporting = (id: string) => skill({ id, name: "notes", description: "security" });
    const result = rankSkills(
      "security audit",
      [securitySkill("primary"), supporting("support-a"), supporting("support-b")],
      {
        minScore: 0,
        budgets: { primaryLimit: 5, supportingLimit: 1, maxActivated: 8, maxContextTokens: 12_000 },
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["primary", "support-a"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["support-b", "supporting_limit"],
    ]);
  });

  it("skips an oversized group and continues to smaller matches", () => {
    const result = rankSkills(
      "security audit",
      [
        securitySkill("a-large", 500),
        securitySkill("b-medium", 700),
        securitySkill("c-small", 100),
      ],
      {
        minScore: 0,
        budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 8, maxContextTokens: 900 },
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["a-large", "c-small"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["b-medium", "token_budget"],
    ]);
    expect(
      result.selected.reduce((sum, item) => sum + item.skill.estimatedTokens, 0),
    ).toBeLessThanOrEqual(900);
  });

  it("reports the deferral reason when explaining a skill", () => {
    const result = rankSkills(
      "security audit",
      ["a", "b"].map((id) => securitySkill(id)),
      {
        minScore: 0,
        explainId: "b",
        budgets: { primaryLimit: 1, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
      },
    );

    expect(result.explained?.selected).toBe(false);
    expect(result.explained?.deferredReason).toBe("primary_limit");
  });

  it("adds a declared dependency even when it does not match the prompt", () => {
    const dependency = skill({
      id: "testing-strategy",
      name: "testing-strategy",
      description: "write unit and integration tests",
    });
    const result = rankSkills("security audit", [securitySkill("base"), dependency], {
      minScore: 0,
      budgets: { primaryLimit: 1, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
      dependencies: { base: ["testing-strategy"] },
    });

    expect(result.selected.map((item) => item.skill.id)).toEqual(["base", "testing-strategy"]);
    expect(result.selected[1]?.requiredBy).toBe("base");
    expect(result.selected[1]?.reason).toBe("Required by base.");
    expect(result.dependencyIssues).toEqual([]);
  });

  it("explains a dependency as selected for its parent", () => {
    const dependency = skill({
      id: "testing-strategy",
      name: "testing-strategy",
      description: "write unit and integration tests",
    });
    const result = rankSkills("security audit", [securitySkill("base"), dependency], {
      minScore: 0,
      explainId: "testing-strategy",
      budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
      dependencies: { base: ["testing-strategy"] },
    });

    expect(result.explained?.selected).toBe(true);
    expect(result.explained?.requiredBy).toBe("base");
  });

  it("counts dependencies against max_activated", () => {
    const dependency = skill({ id: "dependency", name: "dependency", description: "helper" });
    const result = rankSkills(
      "security audit",
      [securitySkill("base"), securitySkill("other"), dependency],
      {
        minScore: 0,
        budgets: {
          primaryLimit: 5,
          supportingLimit: 3,
          maxActivated: 2,
          maxContextTokens: 12_000,
        },
        dependencies: { base: ["dependency"] },
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["base", "dependency"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["other", "max_activated"],
    ]);
  });

  it("counts dependencies against the token budget", () => {
    const dependency = skill({
      id: "dependency",
      name: "dependency",
      description: "helper",
      estimatedTokens: 600,
    });
    const result = rankSkills("security audit", [securitySkill("base", 600), dependency], {
      minScore: 0,
      budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 8, maxContextTokens: 1000 },
      dependencies: { base: ["dependency"] },
    });

    expect(result.selected).toEqual([]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["base", "token_budget"],
    ]);
  });

  it("defers a skill whose dependency is missing and reports the issue", () => {
    const result = rankSkills(
      "security audit",
      [securitySkill("a-base"), securitySkill("b-good")],
      {
        minScore: 0,
        budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
        dependencies: { "a-base": ["nope"] },
        explainId: "a-base",
      },
    );

    expect(result.selected.map((item) => item.skill.id)).toEqual(["b-good"]);
    expect(result.deferred.map((item) => [item.skill.id, item.reason])).toEqual([
      ["a-base", "dependency_unavailable"],
    ]);
    expect(result.dependencyIssues).toHaveLength(1);
    expect(result.dependencyIssues[0]?.kind).toBe("missing");
    expect(result.explained?.deferredReason).toBe("dependency_unavailable");
    expect(result.explained?.dependencyIssue?.skillId).toBe("nope");
  });

  it("defers a skill whose dependency chain cycles", () => {
    const result = rankSkills(
      "security audit",
      [securitySkill("a-base"), securitySkill("b-other")],
      {
        minScore: 0,
        budgets: { primaryLimit: 5, supportingLimit: 3, maxActivated: 8, maxContextTokens: 12_000 },
        dependencies: { "a-base": ["b-other"], "b-other": ["a-base"] },
      },
    );

    expect(result.selected).toEqual([]);
    expect(result.deferred.map((item) => item.reason)).toEqual([
      "dependency_unavailable",
      "dependency_unavailable",
    ]);
    expect(result.dependencyIssues[0]?.kind).toBe("cycle");
    expect(result.dependencyIssues[0]?.path).toEqual(["a-base", "b-other", "a-base"]);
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

describe("calibration for conversational queries", () => {
  const target = skill({
    id: "container-builds",
    name: "Container builds",
    description: "Reduce image sizes with multi-stage Docker builds and layer caching.",
    tags: ["Docker", "containers"],
  });
  const query =
    "Keep the Docker image small enough for the remote warehouse to download before the morning shift.";

  it("selects the leading skill when distinct signals agree in a noisy prompt", () => {
    const result = rankSkills(query, [target], { budgets: {} });

    expect(result.selected.map((item) => [item.skill.id, item.band])).toEqual([
      ["container-builds", "supporting"],
    ]);
  });

  it("does not promote a lone name match in an unrelated request", () => {
    const result = rankSkills("I need a container that fits on a narrow shelf in my pantry", [
      target,
    ]);

    expect(result.selected).toEqual([]);
    expect(result.nearMisses[0]?.skill.id).toBe("container-builds");
  });

  it.each(["Reduce the image size", "Reduce image size"])(
    "leaves '%s' below the floor when the request concerns wedding photos",
    (prefix) => {
      const result = rankSkills(
        `${prefix} of our wedding photos so I can send the album to relatives`,
        [target],
        { budgets: {} },
      );

      expect(result.selected).toEqual([]);
      expect(result.nearMisses[0]?.skill.id).toBe(target.id);
    },
  );

  it("can promote a complete description phrase in a noisy prompt", () => {
    const debugging = skill({
      id: "runtime-debugging",
      description: "Read stack traces and logs, then isolate the failing step.",
    });
    const result = rankSkills(
      "I only saved this stack trace before the worker came back during the monthly report export",
      [debugging],
    );

    expect(result.selected[0]?.skill.id).toBe(debugging.id);
  });

  it("does not combine distant query words into description-only evidence", () => {
    const result = rankSkills(
      "Help me make sense of the labels on these paint samples and choose a color for the back wall",
      [skill({ description: "Audit accessibility, including color contrast and form labels." })],
    );

    expect(result.selected).toEqual([]);
  });

  it("leaves a tie below the floor instead of promoting a skill by its ID", () => {
    const result = rankSkills(query, [target, { ...target, id: "other-container-builds" }]);

    expect(result.selected).toEqual([]);
    expect(result.nearMisses).toHaveLength(2);
  });

  it("keeps words that match other skills in the coverage denominator", () => {
    const unrelated = ["small enough", "remote warehouse", "download before morning shift"].map(
      (description, index) => skill({ id: `unrelated-${index}`, description }),
    );
    const result = rankSkills(query, [target, ...unrelated], { explainId: target.id });

    expect(result.explained?.selected).toBe(false);
    expect(result.explained?.score).toBeLessThan(DEFAULT_MIN_SCORE);
  });
});

describe("nearMisses", () => {
  const messyPrompt = "design an accessible settings dashboard with keyboard navigation";

  it("reports the best below-floor matches without selecting them", () => {
    const skills = [
      skill({
        id: "strong-match",
        description: "design accessible settings dashboards with keyboard navigation",
      }),
      skill({ id: "thin-match", description: "dashboards" }),
      skill({ id: "no-match", description: "unrelated plumbing for pipes" }),
    ];

    const ranked = rankSkills(messyPrompt, skills, { topK: 5 });

    expect(ranked.selected.map((item) => item.skill.id)).toContain("strong-match");
    const nearIds = ranked.nearMisses.map((item) => item.skill.id);
    expect(nearIds).not.toContain("strong-match");
    expect(nearIds).not.toContain("no-match");
    for (const miss of ranked.nearMisses) {
      expect(miss.score).toBeLessThan(DEFAULT_MIN_SCORE);
    }
  });

  it("caps near misses at two, best first", () => {
    const skills = [
      skill({ id: "alpha", description: "dashboard" }),
      skill({ id: "beta", description: "dashboard" }),
      skill({ id: "gamma", description: "dashboard" }),
    ];

    const ranked = rankSkills(messyPrompt, skills, { topK: 5 });

    expect(ranked.selected).toHaveLength(0);
    expect(ranked.nearMisses).toHaveLength(2);
    expect(ranked.nearMisses[0]?.score).toBeGreaterThanOrEqual(ranked.nearMisses[1]?.score ?? 0);
  });
});

describe("selection edge cases", () => {
  it("does not defer a supporting hybrid candidate with empty facets as facet_covered", () => {
    const candidate = skill({ id: "helper", name: "Helper", description: "Helpful notes" });
    const prepared = prepareRanking("test", [candidate], { budgets: { maxContextTokens: 12000 } });
    const out = selectRanking(prepared, [
      {
        skill: candidate,
        score: 60,
        matchedTerms: ["test"],
        matchedFields: ["description"],
        reason: "test",
        evidence: { lexicalScore: 60, lexicalRank: 1, rrf: 1 / 61, facets: [], adjustment: 0 },
      },
    ]);

    expect(out.selected.map((item) => item.skill.id)).toEqual(["helper"]);
    expect(out.deferred).toEqual([]);
  });

  it("matches multi-word and punctuated profile technology preferences", () => {
    const reactNative = skill({
      id: "rn-ui",
      name: "Mobile UI",
      description: "Build React Native screens and navigation.",
    });
    const reactDot = skill({
      id: "react-dot",
      name: "Web UI",
      description: "State tips when using React.",
    });
    const plain = skill({
      id: "plain-ui",
      name: "Plain UI",
      description: "Build screens and navigation.",
    });
    const profile = {
      project: "/tmp/proj",
      file: "/tmp/proj/.hey-hi-hello.json",
      status: "trusted" as const,
      hash: "abc",
      preferences: {},
      effective: {
        include: null,
        exclude: [],
        pinned: [],
        technologies: ["React Native", "React"],
        allowed_roots: null,
        max_activated: 8,
        max_context_tokens: 12000,
        strict_trust: false,
      },
      reasons: [],
    };
    const result = rankSkills("Build screens and navigation", [plain, reactNative, reactDot], {
      profile,
      minScore: 0,
    });
    expect(result.selected[0]?.skill.id).toBe("rn-ui");

    const dotProfile = {
      ...profile,
      effective: { ...profile.effective, technologies: ["React"] },
    };
    const dotResult = rankSkills("tips screens navigation", [plain, reactDot], {
      profile: dotProfile,
      minScore: 0,
    });
    expect(dotResult.selected[0]?.skill.id).toBe("react-dot");
  });
});

it.each(["baseline", "enhanced"] as const)(
  "puts named skills first and honors vetoes in %s",
  (mode) => {
    const skills = ["alpha", "zebra"].map((id) =>
      skill({ id, name: id, description: `Review dashboard designs with ${id}.` }),
    );
    const options = { mode, budgets: { maxActivated: 1 } };
    const result = rankSkills(
      "review dashboard designs with alpha; use skill zebra",
      skills,
      options,
    );
    expect(result.selected.map((item) => item.skill.id)).toEqual(["zebra"]);
    expect(rankSkills("do not use skill alpha", skills, options).selected).toEqual([]);
    expect(
      rankSkills("use skill zebra; skip skill alpha", skills, {
        ...options,
        budgets: { maxActivated: 2 },
        dependencies: { zebra: ["alpha"] },
      }).selected,
    ).toEqual([]);
  },
);

describe("directed intent in enhanced mode", () => {
  const options = { mode: "enhanced", budgets: {} } as const;
  const api = skill({
    id: "contracts",
    tags: ["rest"],
    description: "Guarantee idempotency of resource updates.",
  });
  const prompt = "Can we safely retry a POST if the connection closes halfway through?";

  it("requires separate capability evidence and keeps policy gates", () => {
    const hit = rankSkills(prompt, [api], options).selected[0];
    expect(hit).toMatchObject({
      score: 55,
      matchedTerms: ["retry", "post"],
      matchedFields: ["tags", "description"],
    });
    expect(hit?.reason).toContain("Requested retry post");
    expect(rankSkills(prompt, [api]).selected).toEqual([]);
    for (const overrides of [
      { disabledSignals: ["intent" as const] },
      { strictTrust: true },
      { minScore: 56 },
      { budgets: { maxContextTokens: 1 } },
    ]) {
      expect(rankSkills(prompt, [api], { ...options, ...overrides }).selected).toEqual([]);
    }
    expect(rankSkills(`${prompt}; skip skill contracts`, [api], options).selected).toEqual([]);
    expect(rankSkills(`${prompt}; use skill contracts`, [api], options).selected[0]?.score).toBe(
      100,
    );
  });

  it("abstains on negation, third-party mentions, conflicting evidence and ties", () => {
    for (const request of [
      "Never retry a POST",
      "A joke about how to retry a POST",
      "A modal needs keyboard navigation. Can we retry a POST?",
      "retry; POST",
    ]) {
      const access = skill({ id: "access", name: "accessibility", description: "Manage focus." });
      expect(rankSkills(request, [api, access], options).selected).toEqual([]);
    }
    const peer = { ...api, id: "other" };
    for (const inventory of [
      [api, peer],
      [peer, api],
      [{ ...api, tags: [] }],
      [{ ...api, description: "Resources." }],
    ]) {
      expect(rankSkills(prompt, inventory, options).selected).toEqual([]);
    }
  });

  it("keeps a named operation ahead of a weak match in a timing clause", () => {
    const docs = skill({
      id: "docs",
      name: "documentation",
      description: "Write reference guides.",
    });
    const review = skill({ id: "reviewer", name: "inspection", tags: ["pull-request"] });
    const query =
      "Document how a first-time contributor should name the branch before opening a pull request.";
    const result = rankSkills(query, [docs, review], options);
    expect(result.selected.map((item) => item.skill.id)).toEqual(["docs"]);
    expect(result.nearMisses.find((item) => item.skill.id === "reviewer")?.reason).toContain(
      "incidental context",
    );
    expect(
      rankSkills(`${query}; use skill reviewer`, [docs, review], options).selected[0]?.skill.id,
    ).toBe("reviewer");
  });

  it("can corroborate a new subject without a built-in topic or a fixed skill ID", () => {
    const star = skill({
      id: "atlas",
      tags: ["ephemeris"],
      description: "Export ephemeris tables.",
    });
    const query =
      "Export an ephemeris for tomorrow evening in local coordinates with one entry every five minutes for our observing group.";
    const others = [
      "tomorrow evening",
      "local coordinates",
      "entry minutes",
      "observing group",
    ].map((description, i) => skill({ id: `other-${i}`, description: `Export ${description}` }));
    expect(rankSkills(query, [star, ...others], options).selected[0]?.reason).toContain(
      "Requested export ephemeris",
    );
    const peer = skill({ id: "peer", tags: ["ephemeris"], description: "Inspect a catalog." });
    expect(rankSkills(query, [star, peer, ...others], options).selected).toEqual([]);
  });
});

describe("selection loss attribution", () => {
  const hit = {
    skill: skill({ id: "one" }),
    score: 55,
    band: "supporting" as const,
    matchedTerms: ["one"],
    matchedFields: ["name"],
    reason: "match",
  };
  const evidence = { rrf: 0.01, adjustment: 0, facets: [0], lexicalScore: 22, semanticRank: 1 };
  const ranked = { candidates: [hit], selected: [], deferred: [] };
  it("distinguishes score gaps, retrieval channels and policy deferrals", () => {
    for (const [score, channel, reason] of [
      [50, undefined, "1–5 (lexical)"],
      [40, evidence, "6–15 (semantic)"],
      [39, { ...evidence, lexicalRank: 2 }, "16+ (both)"],
    ] as const) {
      const candidate = { ...hit, score, ...(channel && { evidence: channel }) };
      expect(selectionOutcome("one", { ...ranked, candidates: [candidate] }, 55, 5)).toBe(
        `below floor by ${reason}`,
      );
    }
    expect(
      selectionOutcome(
        "one",
        { ...ranked, deferred: [{ ...hit, reason: "facet_covered" }] },
        55,
        5,
      ),
    ).toBe("deferred (facet_covered)");
    expect(() => selectionOutcome("one", ranked, 55, 5)).toThrow("Missing decision");
  });
  it("handles the candidate and selection windows independently", () => {
    const other = { ...hit, skill: skill({ id: "other" }) };
    expect(selectionOutcome("other", ranked, 55, 1)).toBe("outside candidate top K");
    expect(selectionOutcome("other", { ...ranked, selected: [other] }, 55, 1)).toBe("recovered");
    expect(selectionOutcome("one", { ...ranked, selected: [other, hit] }, 55, 1)).toBe(
      "selected beyond top K",
    );
    expect(selectionOutcome("one", { ...ranked, selected: [hit] }, 55, 1)).toBe("selected");
  });
});

describe("scope of requested work", () => {
  const options = { mode: "enhanced", budgets: {} } as const;
  const docs = skill({
    id: "handbook",
    name: "manual",
    description: "Write installation guides for software.",
  });
  const review = skill({
    id: "review",
    name: "code review",
    description: "Review pull requests and diffs.",
  });
  const ids = (q: string) =>
    rankSkills(q, [docs, review], options).selected.map((item) => item.skill.id);
  it("keeps requested work on either side of a declined task", () => {
    expect(ids("Write installation guides, but don't review pull requests.")).toEqual(["handbook"]);
    expect(ids("Skip the installation guides, review pull requests.")).toEqual(["review"]);
    expect(ids("Do not review pull requests.")).toEqual([]);
    expect(ids("Don't skip the code review")).toContain("review");
    expect(ids("Do not review pull requests; use skill review")).toEqual(["review"]);
    expect(ids("Write installation guides; review pull requests").sort()).toEqual([
      "handbook",
      "review",
    ]);
  });
  it("keeps a quote intact when removing an independent refusal", () => {
    const q = 'Debug "not working, skip this", do not deploy the fix.';
    expect(prepareRanking(q, [], options).task.facets).toEqual(['Debug "not working, skip this"']);
    expect(
      prepareRanking("Migrate the database without downtime", [], options).task.facets,
    ).toEqual(["Migrate the database without downtime"]);
  });
  it("keeps two unsupported description words below the floor in longer requests", () => {
    const inventory = [skill({ tags: ["botany"], description: "Export green sheets." })];
    expect(rankSkills("fold green sheets for a picnic", inventory, options).selected).toEqual([]);
    expect(rankSkills("green sheets", inventory, options).selected).toHaveLength(1);
  });
  it("separates related workflows by the operation on the named product", () => {
    const reports = skill({
      id: "reports",
      name: "Orbit reports",
      description: "Research across Orbit sources for reports with citations.",
    });
    const meetings = skill({
      id: "meetings",
      name: "Orbit meetings",
      description: "Draft agendas for Orbit meetings using research and reports.",
    });
    const q = "Research Orbit sources for reports with citations for Orbit meetings.";
    const result = rankSkills(q, [reports, meetings], options);
    expect(result.selected.map((x) => x.skill.id)).toEqual(["reports"]);
    expect(result.candidates.find((x) => x.skill.id === "meetings")?.reason).toContain(
      "shared product",
    );
    expect(
      rankSkills(`${q}; use skill meetings`, [reports, meetings], options).selected[0]?.skill.id,
    ).toBe("meetings");
  });
});

describe("product workflows and background steps", () => {
  const options = { mode: "enhanced" as const, budgets: {} };
  const pipeline = skill({
    id: "checks",
    name: "pipeline",
    description: "Debug failed StarForge jobs and repair broken checks.",
  });
  const feedback = skill({
    id: "comments",
    name: "feedback",
    description: "Reply to review comments and address feedback on StarForge.",
  });
  it("preserves positive tasks, quoted symptoms and active failures", () => {
    const facets = (query: string) => prepareRanking(query, [], options).task.facets;
    expect(facets("Ignore old feedback, fix the failed checks")).toEqual(["fix the failed checks"]);
    expect(facets("Address the comments and leave failed checks alone")).toEqual([
      "Address the comments",
    ]);
    expect(facets("The checks passed. Reply to the review threads.")).toEqual([
      "Reply to the review threads.",
    ]);
    expect(facets('Debug "checks passed" when the build fails')).toEqual([
      'Debug "checks passed" when the build fails',
    ]);
    expect(facets("The build still fails after review.")).toEqual([
      "The build still fails after review.",
    ]);
  });
  it("preserves the source location when the request requires research", () => {
    const reports = skill({
      id: "reports",
      name: "reports",
      description: "Research across Orbit sources and synthesize reports with citations.",
    });
    const capture = skill({
      id: "notes",
      name: "notes",
      description: "Capture conversations and decisions as Orbit notes and pages.",
    });
    const query = "Prepare a brief from several Orbit pages about shipping delays with citations.";
    const result = rankSkills(query, [capture, reports], options);
    expect(result.selected.map((item) => item.skill.id)).toEqual(["reports"]);
    expect(result.candidates.find((c) => c.skill.id === "notes")?.reason).toContain(
      "shared product",
    );
  });
  it("keeps both requested operations and abstains from breaking ambiguous ties", () => {
    const rank = (q: string, inventory = [pipeline, feedback]) => rankSkills(q, inventory, options);
    const both = rank("Repair broken checks on StarForge; reply to review comments on StarForge");
    expect(both.selected.map((item) => item.skill.id).sort()).toEqual(["checks", "comments"]);
    const duplicate = { ...pipeline, id: "other" };
    expect(
      rank("Debug failed StarForge jobs", [pipeline, feedback, duplicate]).candidates.every(
        (c) => !c.reason.includes("shared product"),
      ),
    ).toBe(true);
  });
});
