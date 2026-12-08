import { createHash } from "node:crypto";
import { createRequire } from "node:module";

/**
 * `yaml` and `zod` load lazily on first parse: a warm-cache scan never
 * parses frontmatter, and the hook path should not pay to load either.
 */
const require = createRequire(import.meta.url);

let cachedYamlParse: ((text: string) => unknown) | undefined;
function parseYaml(text: string): unknown {
  cachedYamlParse ??= (require("yaml") as typeof import("yaml")).parse;
  return cachedYamlParse(text);
}

let cachedZod: typeof import("zod") | undefined;
function zod(): typeof import("zod") {
  cachedZod ??= require("zod") as typeof import("zod");
  return cachedZod;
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

function buildFrontmatterSchema() {
  const { z } = zod();
  const TagsSchema = z.preprocess((value) => {
    if (value === undefined || value === null) return undefined;

    if (Array.isArray(value)) {
      // Slice before mapping so a hostile array cannot force a large allocation.
      const capped = value.length > MAX_TAGS ? value.slice(0, MAX_TAGS + 1) : value;
      return capped.map((item) => (typeof item === "string" ? item.trim() : String(item)));
    }

    if (typeof value === "string") {
      const parts = value.split(",");
      return (parts.length > MAX_TAGS ? parts.slice(0, MAX_TAGS + 1) : parts)
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return value;
  }, z.array(z.string().max(MAX_TAG_LENGTH)).max(MAX_TAGS).optional());

  return z
    .object({
      name: z.string().trim().min(1).max(256),
      description: z.string().trim().min(1).max(4096),
      category: z.string().trim().max(64).optional(),
      tags: TagsSchema,
    })
    .passthrough();
}

let cachedFrontmatterSchema: ReturnType<typeof buildFrontmatterSchema> | undefined;

/** The frontmatter schema, built (and zod loaded) on first parse. */
export function getFrontmatterSchema(): ReturnType<typeof buildFrontmatterSchema> {
  cachedFrontmatterSchema ??= buildFrontmatterSchema();
  return cachedFrontmatterSchema;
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

/**
 * Convert arbitrary YAML values into a bounded, JSON-safe structure.
 * Recursive aliases are replaced with "[circular]" instead of crashing JSON.stringify.
 */
export function sanitizeExtraFrontmatter(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "function" || typeof value === "symbol" || value === undefined) {
    return undefined;
  }

  if (typeof value !== "object") {
    return String(value);
  }

  if (seen.has(value)) return "[circular]";
  if (depth >= MAX_EXTRA_DEPTH) return "[truncated]";

  seen.add(value);

  if (Array.isArray(value)) {
    const items = value
      .slice(0, MAX_EXTRA_ENTRIES)
      .map((item) => sanitizeExtraFrontmatter(item, depth + 1, seen))
      .filter((item) => item !== undefined);
    seen.delete(value);
    return items;
  }

  if (value instanceof Date) {
    seen.delete(value);
    return value.toISOString();
  }

  const output: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>);
  for (const [key, item] of entries.slice(0, MAX_EXTRA_ENTRIES)) {
    if (UNSAFE_FRONTMATTER_KEYS.has(key)) continue;
    const sanitized = sanitizeExtraFrontmatter(item, depth + 1, seen);
    if (sanitized !== undefined) output[key] = sanitized;
  }
  seen.delete(value);
  return output;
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
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/gu;

/** Rough token estimate: CJK characters count as one token, other text as four bytes per token. */
export function estimateTokens(content: string): number {
  const cjk = (content.match(CJK_PATTERN) ?? []).length;
  return Math.ceil(cjk + (content.length - cjk) / 4);
}

export function parseSkillContent(content: string): ParseResult {
  if (content.length > MAX_SKILL_BYTES) {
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

  const validated = getFrontmatterSchema().safeParse(parsedYaml);
  if (!validated.success) {
    return {
      ok: false,
      reason: `Frontmatter validation failed: ${validated.error.issues
        .map((issue) => issue.path.join("."))
        .join(", ")}`,
    };
  }

  const { name, description, category, tags, ...extraFrontmatter } = validated.data;
  const contentHash = hashContent(content);
  const fallbackId = `skill-${contentHash.slice("sha256:".length, "sha256:".length + 12)}`;
  const id = slugifySkillId(name) ?? fallbackId;

  const value: ParsedSkill = {
    id,
    name: name.trim(),
    description: description.trim(),
    tags: tags ?? [],
    contentHash,
    estimatedTokens: estimateTokens(content),
    extraFrontmatter: sanitizeExtraFrontmatter(extraFrontmatter) as Record<string, unknown>,
  };

  if (category !== undefined && category.length > 0) {
    value.category = category;
  }

  return { ok: true, value };
}
