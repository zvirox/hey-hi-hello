import { describe, expect, it } from "vitest";
import { resolveDependencies } from "../src/dependencies.js";
import type { SkillRecord } from "../src/types.js";

function skill(id: string, overrides: Partial<SkillRecord> = {}): SkillRecord {
  return {
    id,
    name: id,
    description: `${id} description`,
    tags: [],
    sourcePath: `/tmp/${id}`,
    skillFile: `/tmp/${id}/SKILL.md`,
    scope: "shared",
    trust: "unknown",
    contentHash: `sha256:${"0".repeat(64)}`,
    estimatedTokens: 10,
    extraFrontmatter: {},
    ...overrides,
  };
}

function pool(...skills: SkillRecord[]): Map<string, SkillRecord> {
  return new Map(skills.map((item) => [item.id, item]));
}

describe("resolveDependencies", () => {
  it("returns nothing when the skill declares no dependencies", () => {
    const result = resolveDependencies("a", {}, pool(skill("a")));

    expect(result.dependencies).toEqual([]);
    expect(result.issue).toBeUndefined();
  });

  it("resolves direct and transitive dependencies breadth-first", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b", "c"], b: ["d"] },
      pool(skill("a"), skill("b"), skill("c"), skill("d")),
    );

    expect(result.dependencies).toEqual([
      { skillId: "b", requiredBy: "a" },
      { skillId: "c", requiredBy: "a" },
      { skillId: "d", requiredBy: "b" },
    ]);
    expect(result.issue).toBeUndefined();
  });

  it("deduplicates a dependency reached by two branches", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b", "c"], b: ["d"], c: ["d"] },
      pool(skill("a"), skill("b"), skill("c"), skill("d")),
    );

    expect(result.dependencies.map((dependency) => dependency.skillId)).toEqual(["b", "c", "d"]);
  });

  it("reports a missing dependency with the full path", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b"], b: ["missing"] },
      pool(skill("a"), skill("b")),
    );

    expect(result.issue?.kind).toBe("missing");
    expect(result.issue?.skillId).toBe("missing");
    expect(result.issue?.path).toEqual(["a", "b", "missing"]);
  });

  it("reports a disabled dependency", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b"] },
      pool(skill("a"), skill("b", { trust: "disabled" })),
    );

    expect(result.issue?.kind).toBe("disabled");
    expect(result.issue?.skillId).toBe("b");
  });

  it("reports a cycle instead of recursing forever", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b"], b: ["c"], c: ["a"] },
      pool(skill("a"), skill("b"), skill("c")),
    );

    expect(result.issue?.kind).toBe("cycle");
    expect(result.issue?.path).toEqual(["a", "b", "c", "a"]);
  });

  it("rejects a cycle across two siblings in one closure", () => {
    const result = resolveDependencies(
      "a",
      { a: ["b", "c"], b: ["c"], c: ["b"] },
      pool(skill("a"), skill("b"), skill("c")),
    );
    expect(result.issue?.kind).toBe("cycle");
  });

  it("reports a self-dependency as a cycle", () => {
    const result = resolveDependencies("a", { a: ["a"] }, pool(skill("a")));

    expect(result.issue?.kind).toBe("cycle");
    expect(result.issue?.path).toEqual(["a", "a"]);
  });

  it("reports an explicitly excluded dependency as missing", () => {
    const result = resolveDependencies(
      "a",
      { a: ["hey-hi-hello"] },
      pool(skill("a"), skill("hey-hi-hello")),
      {
        excludedIds: new Set(["hey-hi-hello"]),
      },
    );

    expect(result.issue?.kind).toBe("missing");
    expect(result.issue?.detail).toContain("excluded from activation");
  });

  it("reports an untrusted dependency when strict trust is on", () => {
    const result = resolveDependencies("a", { a: ["b"] }, pool(skill("a"), skill("b")), {
      untrustedIds: new Set(["b"]),
    });

    expect(result.issue?.kind).toBe("untrusted");
    expect(result.issue?.detail).toContain("strict trust");
  });
});
