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
  it("keeps simple headers equivalent to full YAML including quoted Unicode and CRLF", () => {
    for (const header of [
      'name: stream-tools\ndescription: "Handle events: ⚡ café — 入力 #2"\ntags: [C++, data-io, cli2]',
      'name: "yes"\ndescription: Prepare CLI docs.\ntags: cli, docs\ncategory: API',
      'name: "false"\ndescription: "true"\ntags: [one, two, three]',
      "name: simple\ndescription: Compile HTTP endpoints\ntags: [on, off, yes, no]",
    ]) {
      for (const newline of ["\n", "\r\n"]) {
        const parse = (extra: string) => {
          const result = parseSkillContent(
            `---\n${extra}${header}\n---\nBody`.replaceAll("\n", newline),
          );
          if (!result.ok) throw new Error(result.reason);
          const { id, name, description, tags, category, extraFrontmatter } = result.value;
          return { id, name, description, tags, category, extraFrontmatter };
        };
        // The comment forces a full YAML parse without changing its meaning.
        expect(parse("")).toEqual(parse("# header\n"));
      }
    }
  });

  it("delegates implicit types, comments, escaped strings and aliases to YAML", () => {
    for (const name of ["False", "NULL", "true", "0.25", "[]"]) {
      expect(parseSkillContent(`---\nname: ${name}\ndescription: value\n---\n`).ok).toBe(false);
    }
    expect(
      parseSkillContent(
        '---\nname: alpha # note\ndescription: "line\\nbreak"\ntags: [true, 01, NULL]\n---\n',
      ),
    ).toMatchObject({
      ok: true,
      value: { name: "alpha", description: "line\nbreak", tags: ["true", "1", "null"] },
    });
    expect(
      parseSkillContent('---\nname: &label sample\ndescription: *label\ntags: ["a,b", c]\n---\n'),
    ).toMatchObject({ ok: true, value: { description: "sample", tags: ["a,b", "c"] } });
  });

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

  it("preserves scalar tags after empty comma-separated entries", () => {
    const tags = ["rust", ...Array<string>(MAX_TAGS).fill(""), "cli"].join(",");
    expect(
      parseSkillContent(`---\nname: scalar-tags\ndescription: tags\ntags: "${tags}"\n---\n`),
    ).toMatchObject({ ok: true, value: { tags: ["rust", "cli"] } });
  });

  it("rejects excess scalar tags even when empty entries are interleaved", () => {
    const tags = Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag-${index}`).join(",,");
    expect(
      parseSkillContent(`---\nname: scalar-tags\ndescription: tags\ntags: "${tags}"\n---\n`),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("tags") });
  });

  it("limits YAML nesting before converting frontmatter to JavaScript", () => {
    const levels = 65;
    const metadata = `${"[".repeat(levels)}notes${"]".repeat(levels)}`;
    expect(
      parseSkillContent(`---\nname: notes\ndescription: notes\nmetadata: ${metadata}\n---\n`),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("nesting exceeds") });
  });

  it("uses strict YAML with quoted values, block scalars, and flow collections", () => {
    const result = parseSkillContent(
      [
        "---",
        'name: "test: yaml"',
        "description: >-",
        "  a long description",
        "  on two lines",
        "tags: [one, 'two, three', 4, true]",
        "metadata: {enabled: true, levels: [1, 2]}",
        "---",
      ].join("\n"),
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        id: "test-yaml",
        description: "a long description on two lines",
        tags: ["one", "two, three", "4", "true"],
        extraFrontmatter: { metadata: { enabled: true, levels: [1, 2] } },
      },
    });
    expect(
      parseSkillContent("---\nname: first\nname: second\ndescription: duplicate\n---\n"),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("Invalid YAML") });
    expect(
      parseSkillContent("---\nname: first\ndescription: multiple\n...\nname: second\n---\n"),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("Invalid YAML") });
  });

  it("rejects structured tag values without invoking YAML-controlled coercion", () => {
    const result = parseSkillContent(
      "---\nname: tags\ndescription: tags\ntags: [{toString: false}]\n---\n",
    );
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("tags") });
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

  it("bounds the serialized expansion of aliases in unknown fields", () => {
    const repeated = Array.from({ length: 24 }, () => "*large").join(", ");
    const result = parseSkillContent(
      `---\nname: aliases\ndescription: bounded\nlarge: &large ${"x".repeat(16_000)}\nrepeated: [${repeated}]\n---\n`,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      const json = JSON.stringify(result.value.extraFrontmatter);
      expect(json).toContain("[truncated]");
      expect(json.length).toBeLessThan(MAX_FRONTMATTER_BYTES * 2);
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

  it("bounds the full UTF-8 byte length even when the body uses multibyte characters", () => {
    const body = "界".repeat(MAX_SKILL_BYTES / 2);
    expect(parseSkillContent(`---\nname: huge\ndescription: huge\n---\n${body}`)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("File exceeds"),
    });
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
