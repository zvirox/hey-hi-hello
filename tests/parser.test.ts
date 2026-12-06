import { describe, expect, it } from "vitest";
import {
  MAX_FRONTMATTER_BYTES,
  MAX_SKILL_BYTES,
  MAX_TAGS,
  estimateTokens,
  extractFrontmatter,
  parseSkillContent,
} from "../src/parser.js";

describe("parseSkillContent", () => {
  it("strips a UTF-8 BOM before reading frontmatter", () => {
    const content = "\uFEFF---\nname: bom-skill\ndescription: works with a BOM\n---\nbody\n";
    const result = parseSkillContent(content);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.id).toBe("bom-skill");
  });

  it("accepts a comma-separated scalar tags value", () => {
    const result = parseSkillContent(
      "---\nname: scalar-tags\ndescription: tags\ntags: rust, cli, security\n---\n",
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.tags).toEqual(["rust", "cli", "security"]);
  });

  it("rejects a whitespace-only name", () => {
    const result = parseSkillContent("---\nname: '   '\ndescription: blank\n---\n");
    expect(result.ok).toBe(false);
  });

  it("slugifies traversal names and never preserves path separators", () => {
    const result = parseSkillContent(
      "---\nname: ../../../../tmp/pwn\ndescription: traversal\n---\n",
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe("tmp-pwn");
      expect(result.value.id).not.toContain("/");
      expect(result.value.id).not.toContain("..");
    }
  });

  it("replaces recursive YAML aliases instead of producing a circular object", () => {
    const result = parseSkillContent(
      "---\nname: circular\ndescription: circular alias\nloop: &a\n  self: *a\n---\n",
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(JSON.stringify(result.value.extraFrontmatter)).toContain("[circular]");
      expect(() => JSON.stringify(result.value)).not.toThrow();
    }
  });

  it("drops prototype-pollution keys from unknown frontmatter", () => {
    const result = parseSkillContent(
      "---\nname: proto\ndescription: proto\n__proto__:\n  polluted: yes\nconstructor:\n  prototype:\n    polluted: yes\n---\n",
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.extraFrontmatter).not.toHaveProperty("__proto__");
      expect(result.value.extraFrontmatter).not.toHaveProperty("constructor");
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
  });

  it("rejects an oversized tags array", () => {
    const tags = Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag-${index}`).join(", ");
    const result = parseSkillContent(
      `---\nname: too-many-tags\ndescription: tags\ntags: [${tags}]\n---\n`,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects frontmatter over the byte cap", () => {
    const huge = "x".repeat(MAX_FRONTMATTER_BYTES + 1);
    const result = parseSkillContent(`---\nname: huge\ndescription: ${huge}\n---\n`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("Frontmatter exceeds");
  });

  it("rejects a file over the byte cap", () => {
    const result = parseSkillContent(
      `---\nname: huge\ndescription: huge\n---\n${"x".repeat(MAX_SKILL_BYTES)}`,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("File exceeds");
  });

  it("emits a full sha256 content hash", () => {
    const result = parseSkillContent("---\nname: hashed\ndescription: hash\n---\n");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.contentHash).toMatch(/^sha256:[a-f0-9]{64}$/);
  });
});

describe("extractFrontmatter", () => {
  it("returns null when the opening fence is missing", () => {
    expect(extractFrontmatter("name: no-fence\n")).toBeNull();
  });

  it("accepts CRLF fences", () => {
    const extracted = extractFrontmatter("---\r\nname: crlf\r\n---\r\nbody");
    expect(extracted?.rawYaml).toContain("name: crlf");
  });
});

describe("estimateTokens", () => {
  it("counts CJK characters as roughly one token each", () => {
    expect(estimateTokens("数据分析")).toBeGreaterThanOrEqual(4);
  });

  it("uses the four-bytes-per-token approximation for ASCII", () => {
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcdefgh")).toBe(2);
  });
});
