import { hash } from "node:crypto";
import { createRequire } from "node:module";

// Load the full YAML parser only when an index entry must be rebuilt.
const require = createRequire(import.meta.url);
let cachedYamlParse: typeof import("yaml").parse | undefined;

function parseYaml(text: string): unknown {
  cachedYamlParse ??= (require("yaml") as typeof import("yaml")).parse;
  return cachedYamlParse(text, {
    strict: true,
    uniqueKeys: true,
    maxAliasCount: 100,
    prettyErrors: false,
  });
}

/** Hard cap on a single SKILL.md file. Larger files are rejected before reading. */
export const MAX_SKILL_BYTES = 256 * 1024;

/** Hard cap on the YAML frontmatter block. */
export const MAX_FRONTMATTER_BYTES = 64 * 1024;

/** Maximum number of tags accepted from frontmatter. */
export const MAX_TAGS = 32;

/** Maximum length of a single tag. */
export const MAX_TAG_LENGTH = 64;

/** Maximum nesting depth kept from unknown frontmatter fields. */
export const MAX_EXTRA_DEPTH = 6;

/** Maximum number of entries kept per array/object in unknown frontmatter. */
export const MAX_EXTRA_ENTRIES = 64;

function parseTags(input: unknown): string[] | null {
  if (input === undefined || input === null) return [];
  if (typeof input === "string") {
    const tags = input
      .split(",", MAX_TAGS + 1)
      .map((tag) => tag.trim())
      .filter(Boolean);
    return tags.length <= MAX_TAGS && tags.every((tag) => tag.length <= MAX_TAG_LENGTH)
      ? tags
      : null;
  }
  if (!Array.isArray(input) || input.length > MAX_TAGS) return null;

  const tags: string[] = [];
  for (const item of input) {
    if (item !== null && !["string", "number", "boolean", "bigint"].includes(typeof item)) {
      return null;
    }
    const tag = typeof item === "string" ? item.trim() : String(item);
    if (tag.length > MAX_TAG_LENGTH) return null;
    tags.push(tag);
  }
  return tags;
}

export interface ParsedSkill {
  id: string;
  name: string;
  description: string;
  category?: string;
  tags: string[];
  contentHash: string;
  estimatedTokens: number;
  extraFrontmatter: Record<string, unknown>;
}

export type ParseResult = { ok: true; value: ParsedSkill } | { ok: false; reason: string };

function stripBom(content: string): string {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
}

export function extractFrontmatter(content: string): {
  rawYaml: string;
} | null {
  const match = stripBom(content).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match || match[1] === undefined) return null;
  return { rawYaml: match[1] };
}

const UNSAFE_FRONTMATTER_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_EXTRA_VALUES = 4096;
const MAX_EXTRA_CHARACTERS = MAX_FRONTMATTER_BYTES * 2;

/** Convert unknown fields into bounded, JSON-safe data, including YAML aliases. */
export function sanitizeExtraFrontmatter(input: unknown): unknown {
  const seen = new WeakSet<object>();
  let remainingValues = MAX_EXTRA_VALUES;
  let remainingCharacters = MAX_EXTRA_CHARACTERS;

  function sanitize(value: unknown, depth: number): unknown {
    if (remainingValues-- <= 0) return "[truncated]";

    if (typeof value === "string") {
      remainingCharacters -= value.length;
      return remainingCharacters >= 0 ? value : "[truncated]";
    }
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
    if (typeof value === "bigint") return value.toString();
    if (typeof value !== "object") return undefined;
    if (seen.has(value)) return "[circular]";
    if (depth >= MAX_EXTRA_DEPTH) return "[truncated]";
    if (value instanceof Date)
      return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();

    seen.add(value);
    let output: unknown;
    if (Array.isArray(value)) {
      const items: unknown[] = [];
      for (const item of value.slice(0, MAX_EXTRA_ENTRIES)) {
        const sanitized = sanitize(item, depth + 1);
        if (sanitized !== undefined) items.push(sanitized);
        if (remainingValues <= 0 || remainingCharacters <= 0) break;
      }
      output = items;
    } else {
      const entries: Record<string, unknown> = {};
      for (const key of Object.keys(value).slice(0, MAX_EXTRA_ENTRIES)) {
        if (UNSAFE_FRONTMATTER_KEYS.has(key)) continue;
        remainingCharacters -= key.length;
        if (remainingCharacters < 0) break;
        const sanitized = sanitize((value as Record<string, unknown>)[key], depth + 1);
        if (sanitized !== undefined) entries[key] = sanitized;
        if (remainingValues <= 0 || remainingCharacters <= 0) break;
      }
      output = entries;
    }
    seen.delete(value);
    return output;
  }

  return sanitize(input, 0);
}

export function slugifySkillId(name: string): string | null {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");

  if (slug.length === 0 || slug === "." || slug === "..") return null;
  return slug;
}

export function hashContent(content: string): string {
  return `sha256:${hash("sha256", content, "hex")}`;
}

const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/gu;

/** Rough token estimate: CJK characters count as one token, other text as four bytes per token. */
export function estimateTokens(content: string): number {
  const cjk = (content.match(CJK_PATTERN) ?? []).length;
  return Math.ceil(cjk + (content.length - cjk) / 4);
}

export function parseSkillContent(content: string): ParseResult {
  if (Buffer.byteLength(content) > MAX_SKILL_BYTES) {
    return { ok: false, reason: `File exceeds ${MAX_SKILL_BYTES} bytes` };
  }

  const extracted = extractFrontmatter(content);
  if (!extracted) {
    return { ok: false, reason: "Missing YAML frontmatter" };
  }

  if (Buffer.byteLength(extracted.rawYaml, "utf8") > MAX_FRONTMATTER_BYTES) {
    return { ok: false, reason: `Frontmatter exceeds ${MAX_FRONTMATTER_BYTES} bytes` };
  }

  let parsedYaml: unknown;
  try {
    parsedYaml = parseYaml(extracted.rawYaml);
  } catch (err) {
    return {
      ok: false,
      reason: `Invalid YAML frontmatter: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (typeof parsedYaml !== "object" || parsedYaml === null || Array.isArray(parsedYaml)) {
    return { ok: false, reason: "Frontmatter validation failed: expected a mapping" };
  }
  const {
    name,
    description,
    category,
    tags: rawTags,
    ...extra
  } = parsedYaml as Record<string, unknown>;
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanDescription = typeof description === "string" ? description.trim() : "";
  const cleanCategory = typeof category === "string" ? category.trim() : undefined;
  const tags = parseTags(rawTags);

  const invalid: string[] = [];
  if (cleanName.length === 0 || cleanName.length > 256) invalid.push("name");
  if (cleanDescription.length === 0 || cleanDescription.length > 4096) invalid.push("description");
  if (category !== undefined && (cleanCategory === undefined || cleanCategory.length > 64)) {
    invalid.push("category");
  }
  if (tags === null) invalid.push("tags");
  if (invalid.length > 0 || tags === null) {
    return { ok: false, reason: `Frontmatter validation failed: ${invalid.join(", ")}` };
  }

  const contentHash = hashContent(content);
  const id = slugifySkillId(cleanName) ?? `skill-${contentHash.slice(7, 19)}`;
  return {
    ok: true,
    value: {
      id,
      name: cleanName,
      description: cleanDescription,
      ...(cleanCategory ? { category: cleanCategory } : {}),
      tags,
      contentHash,
      estimatedTokens: estimateTokens(content),
      extraFrontmatter: sanitizeExtraFrontmatter(extra) as Record<string, unknown>,
    },
  };
}
