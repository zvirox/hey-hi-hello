import { estimateTokens } from "./token-estimate.js";
export { estimateTokens };
import { hash } from "node:crypto";
import { createRequire } from "node:module";

/** Hard cap on a single SKILL.md file. Larger files are rejected before reading. */
export const MAX_SKILL_BYTES = 256 * 1024;

/** Hard cap on the YAML frontmatter block. */
export const MAX_FRONTMATTER_BYTES = 64 * 1024;

export const MAX_NAME_LENGTH = 256;
export const MAX_DESCRIPTION_LENGTH = 4096;
export const MAX_CATEGORY_LENGTH = 64;
export const MAX_SKILL_ID_LENGTH = 64;

/** Maximum number of tags accepted from frontmatter. */
export const MAX_TAGS = 32;

/** Maximum length of a single tag. */
export const MAX_TAG_LENGTH = 64;

/** Maximum nesting depth kept from unknown frontmatter fields. */
export const MAX_EXTRA_DEPTH = 6;

/** Maximum number of entries kept per array/object in unknown frontmatter. */
export const MAX_EXTRA_ENTRIES = 64;

const MAX_YAML_DEPTH = 64;
const MAX_YAML_ALIASES = 100;

// Recognize only an unambiguous subset of YAML 1.2. Anything else, including
// duplicate keys, implicit types and escape sequences, uses the full parser.
// All size, schema and trust checks downstream are shared.
function plainString(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_., +/-]*$/u.test(value) && !/^(?:true|false|null)$/i.test(value);
}

function flatHeader(text: string): Record<string, string | string[]> | undefined {
  const result: Record<string, string | string[]> = {};
  const lines = text.split(/\r?\n/u, 5);
  if (lines.length > 4) return;
  for (const line of lines) {
    const pair = /^(name|description|tags|category): (.+)$/u.exec(line);
    const key = pair?.[1];
    const value = pair?.[2];
    if (!key || !value || Object.hasOwn(result, key) || value.trim() !== value) return;
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      const inner = value.slice(1, -1);
      if (/["\\\p{Cc}\uFEFF]/u.test(inner)) return;
      result[key] = inner;
    } else if (key === "tags" && value.startsWith("[") && value.endsWith("]")) {
      const tags = value
        .slice(1, -1)
        .split(",", MAX_TAGS + 1)
        .map((tag) => (tag.startsWith(" ") ? tag.slice(1) : tag));
      if (tags.length > MAX_TAGS || !tags.every((tag) => plainString(tag) && tag.trim() === tag))
        return;
      result[key] = tags;
    } else if (plainString(value)) {
      result[key] = value;
    } else return;
  }
  return result;
}

// Load the YAML dependency only for headers outside the simple subset.
const require = createRequire(import.meta.url);
let cachedYaml: typeof import("yaml") | undefined;

function parseYaml(text: string): unknown {
  cachedYaml ??= require("yaml") as typeof import("yaml");
  const yaml = cachedYaml;
  const document = yaml.parseDocument(text, {
    strict: true,
    uniqueKeys: true,
    prettyErrors: false,
  });
  if (document.errors.length > 0) throw document.errors[0];

  function checkDepth(node: unknown, depth: number): void {
    if (yaml.isCollection(node)) {
      if (depth >= MAX_YAML_DEPTH) throw new Error(`YAML nesting exceeds ${MAX_YAML_DEPTH}`);
      for (const item of node.items) checkDepth(item, depth + 1);
    } else if (yaml.isPair(node)) {
      checkDepth(node.key, depth);
      checkDepth(node.value, depth);
    }
  }

  // Inspect the syntax tree without expanding aliases or emitting warnings
  // that contain third-party metadata.
  checkDepth(document.contents, 0);
  return document.toJS({ maxAliasCount: MAX_YAML_ALIASES });
}

function parseTags(input: unknown): string[] | null {
  if (input === undefined || input === null) return [];
  if (typeof input === "string") {
    const tags = input
      .split(",")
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
export const MAX_EXTRA_VALUES = 4096;
const MAX_EXTRA_CHARACTERS = MAX_FRONTMATTER_BYTES * 2;

export function isSafeFrontmatterKey(key: string): boolean {
  return !UNSAFE_FRONTMATTER_KEYS.has(key);
}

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
        if (!isSafeFrontmatterKey(key)) continue;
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
    .slice(0, MAX_SKILL_ID_LENGTH)
    .replace(/-+$/g, "");

  if (slug.length === 0 || slug === "." || slug === "..") return null;
  return slug;
}

export function hashContent(content: string): string {
  return `sha256:${hash("sha256", content, "hex")}`;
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
    parsedYaml = flatHeader(extracted.rawYaml) ?? parseYaml(extracted.rawYaml);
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
  if (cleanName.length === 0 || cleanName.length > MAX_NAME_LENGTH) invalid.push("name");
  if (cleanDescription.length === 0 || cleanDescription.length > MAX_DESCRIPTION_LENGTH) {
    invalid.push("description");
  }
  if (
    category !== undefined &&
    (cleanCategory === undefined || cleanCategory.length > MAX_CATEGORY_LENGTH)
  ) {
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
