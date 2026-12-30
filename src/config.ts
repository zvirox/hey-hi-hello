import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { z } from "zod";
import type { TrustState } from "./types.js";

/** Hard cap on the config file itself. */
export const MAX_CONFIG_BYTES = 64 * 1024;

export class ConfigError extends Error {
  readonly code = "CONFIG" as const;

  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/**
 * `zod` and `yaml` are loaded lazily on first use: together they cost
 * ~45 ms of CLI startup, and the common case (no config file on disk)
 * never needs them — defaults are plain objects below.
 */
const require = createRequire(import.meta.url);

let cachedZod: typeof import("zod") | undefined;
export function zod(): typeof import("zod") {
  cachedZod ??= require("zod") as typeof import("zod");
  return cachedZod;
}

let cachedYamlParse: ((text: string) => unknown) | undefined;
function parseYaml(text: string): unknown {
  cachedYamlParse ??= (require("yaml") as typeof import("yaml")).parse;
  return cachedYamlParse(text);
}

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const DEFAULT_HOOK_SESSION_LIMIT = 50;
export const MAX_HOOK_SESSION_LIMIT = 200;
const HOOK_DEFAULTS = { session_max_injections: DEFAULT_HOOK_SESSION_LIMIT, diagnostics: false };

function validateConfigTree(root: unknown, filePath: string): void {
  const ancestors = new Set<object>();
  let remainingValues = MAX_CONFIG_BYTES;
  function visit(value: unknown, field: string, depth: number): void {
    if (--remainingValues < 0 || depth > 64) {
      throw new ConfigError(`Invalid config in ${filePath}: nesting or value limit exceeded`);
    }
    if (value === null || typeof value !== "object") return;
    if (ancestors.has(value)) {
      throw new ConfigError(`Invalid config in ${filePath}: recursive YAML alias at ${field}`);
    }
    ancestors.add(value);
    for (const [key, child] of Object.entries(value)) {
      const childField = `${field}.${key}`;
      if (RESERVED_KEYS.has(key)) {
        throw new ConfigError(`Invalid config in ${filePath}: reserved key at ${childField}`);
      }
      visit(child, childField, depth + 1);
    }
    ancestors.delete(value);
  }
  visit(root, "config", 0);
}

function buildConfigSchema() {
  const { z } = zod();
  const TrustStateSchema = z.enum(["trusted", "unknown", "disabled"]);

  const DirectoryListSchema = z.array(z.string().trim().min(1).max(1024)).max(256).default([]);

  const SafetySectionSchema = z.object({
    execute_skill_scripts_automatically: z.boolean().default(false),
    modify_installed_skills: z.boolean().default(false),
    default_trust: TrustStateSchema.default("unknown"),
    strict_trust: z.boolean().default(false),
    trusted_directories: DirectoryListSchema,
    disabled_directories: DirectoryListSchema,
  });

  const RankingSectionSchema = z.object({
    strategy: z
      .enum(["lexical", "bm25", "hybrid"])
      .default("lexical")
      .transform((strategy) => (strategy === "bm25" ? "lexical" : strategy)),
    lexical_mode: z.enum(["baseline", "enhanced"]).default("baseline"),
    minimum_score: z.coerce.number().int().min(0).max(100).default(55),
    primary_limit: z.coerce.number().int().min(1).max(50).default(5),
    supporting_limit: z.coerce.number().int().min(0).max(50).default(3),
    max_activated: z.coerce.number().int().min(1).max(50).default(8),
    max_context_tokens: z.coerce.number().int().min(0).max(1_000_000).default(12_000),
  });

  const VisibilitySectionSchema = z.object({
    level: z.enum(["minimal", "transparent", "verbose"]).default("transparent"),
    show_scores: z.boolean().default(false),
    show_reasons: z.boolean().default(true),
    show_activation_status: z.boolean().default(true),
    show_trust: z.boolean().default(true),
  });

  const folder = z
    .string()
    .min(1)
    .max(255)
    .refine(
      (value) => ![".", ".."].includes(value) && !/[\\/\p{Cc}]/u.test(value),
      "expected a single skill folder name",
    );
  const VaultSectionSchema = z.object({
    usage_counters: z.boolean().optional(),
    automatic_archival: z.boolean().optional(),
    archive_after_days: z.number().int().min(1).max(3650).optional(),
    pinned: z.array(folder).max(1024).optional(),
    groups: z
      .record(z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/), z.array(folder).min(1).max(1024))
      .refine((groups) => Object.keys(groups).length <= 128, "too many vault groups")
      .optional(),
    enabled: z.boolean().default(true),
    path: z.string().trim().min(1).max(1024).default("~/.hey-hi-hello/vault"),
  });

  const PrivacySectionSchema = z.object({
    external_embedding_api: z.boolean().default(false),
    store_prompt_content: z.boolean().default(false),
  });

  const SkillIdSchema = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((value) => !RESERVED_KEYS.has(value), "reserved JavaScript object key");

  const DependencyListSchema = z.array(SkillIdSchema).max(64);

  const DependenciesSectionSchema = z
    .record(SkillIdSchema, DependencyListSchema)
    .default({})
    .refine(
      (dependencies) => Object.keys(dependencies).length <= 500,
      "at most 500 skills may declare dependencies",
    );

  return z.object({
    mode: z.enum(["manual", "automatic", "both"]).default("manual"),
    vault: VaultSectionSchema.default(VAULT_DEFAULTS),
    visibility: VisibilitySectionSchema.default(VISIBILITY_DEFAULTS),
    ranking: RankingSectionSchema.default(RANKING_DEFAULTS),
    safety: SafetySectionSchema.default(SAFETY_DEFAULTS),
    privacy: PrivacySectionSchema.default(PRIVACY_DEFAULTS),
    hooks: z
      .object({
        session_max_injections: z
          .number()
          .int()
          .min(1)
          .max(MAX_HOOK_SESSION_LIMIT)
          .default(DEFAULT_HOOK_SESSION_LIMIT),
        diagnostics: z.boolean().default(false),
      })
      .strict()
      .default(HOOK_DEFAULTS),
    dependencies: DependenciesSectionSchema.default(DEPENDENCIES_DEFAULTS),
  });
}

let cachedConfigSchema: ReturnType<typeof buildConfigSchema> | undefined;

/** The config schema, built (and zod loaded) on first real use. */
export function getConfigSchema(): ReturnType<typeof buildConfigSchema> {
  cachedConfigSchema ??= buildConfigSchema();
  return cachedConfigSchema;
}

const DEPENDENCIES_DEFAULTS: Record<string, string[]> = {};

const SAFETY_DEFAULTS = {
  execute_skill_scripts_automatically: false,
  modify_installed_skills: false,
  default_trust: "unknown" as const,
  strict_trust: false,
  trusted_directories: [] as string[],
  disabled_directories: [] as string[],
};

const RANKING_DEFAULTS = {
  strategy: "lexical" as const,
  lexical_mode: "baseline" as const,
  minimum_score: 55,
  primary_limit: 5,
  supporting_limit: 3,
  max_activated: 8,
  max_context_tokens: 12_000,
};

const VISIBILITY_DEFAULTS = {
  level: "transparent" as const,
  show_scores: false,
  show_reasons: true,
  show_activation_status: true,
  show_trust: true,
};

const VAULT_DEFAULTS = {
  enabled: true,
  path: "~/.hey-hi-hello/vault",
};

const PRIVACY_DEFAULTS = {
  external_embedding_api: false,
  store_prompt_content: false,
};

export type AppConfig = z.infer<ReturnType<typeof buildConfigSchema>>;

/**
 * Built from the plain default objects so importing this module never
 * loads zod. Identical to `getConfigSchema().parse({})` by construction:
 * every section default above mirrors its schema default.
 */
export const DEFAULT_CONFIG: AppConfig = {
  mode: "manual",
  vault: { ...VAULT_DEFAULTS },
  visibility: { ...VISIBILITY_DEFAULTS },
  ranking: { ...RANKING_DEFAULTS },
  safety: {
    ...SAFETY_DEFAULTS,
    trusted_directories: [...SAFETY_DEFAULTS.trusted_directories],
    disabled_directories: [...SAFETY_DEFAULTS.disabled_directories],
  },
  privacy: { ...PRIVACY_DEFAULTS },
  hooks: { ...HOOK_DEFAULTS },
  dependencies: {},
};

export interface ResolvedVisibility {
  showScores: boolean;
  showReasons: boolean;
  showActivationStatus: boolean;
  showTrust: boolean;
}

/**
 * Effective human-output flags. `minimal` hides detail regardless of the
 * individual switches and `verbose` shows everything; `transparent` honors
 * the switches. JSON output always carries the full record.
 */
export function resolveVisibility(config: AppConfig): ResolvedVisibility {
  const visibility = config.visibility;
  if (visibility.level === "minimal") {
    return {
      showScores: false,
      showReasons: false,
      showActivationStatus: false,
      showTrust: false,
    };
  }
  if (visibility.level === "verbose") {
    return {
      showScores: true,
      showReasons: true,
      showActivationStatus: true,
      showTrust: true,
    };
  }
  return {
    showScores: visibility.show_scores,
    showReasons: visibility.show_reasons,
    showActivationStatus: visibility.show_activation_status,
    showTrust: visibility.show_trust,
  };
}

export interface LoadConfigOptions {
  /** Explicit config file, or read from `HEY_HI_HELLO_CONFIG`. */
  path?: string;
  /** Home used for `~` expansion and default state locations. */
  homeDir?: string;
}

export interface LoadedConfig {
  config: AppConfig;
  path: string;
  exists: boolean;
}

export function expandHome(value: string, home: string): string {
  return value.replace(/^~(?=$|[\\/])/, home);
}

/** Absolute vault path from config, with `~` expanded and relative paths anchored at home. */
export function resolveVaultPath(config: AppConfig, homeDir: string = os.homedir()): string {
  const expanded = expandHome(config.vault.path, homeDir);
  return path.isAbsolute(expanded) ? path.resolve(expanded) : path.resolve(homeDir, expanded);
}

/**
 * Platform-correct default config location (Linux/macOS/Windows).
 *
 * `HEY_HI_HELLO_CONFIG` always wins. Without it, an explicit `homeDir` is the
 * base directory, which is what callers that were given a home want; omitting
 * it means "use this machine's conventions", so on Linux `XDG_CONFIG_HOME` and
 * on Windows `%APPDATA%` are honored there.
 */
export function resolveConfigPath(homeDir?: string): string {
  const home = homeDir ?? os.homedir();
  const override = process.env.HEY_HI_HELLO_CONFIG;
  if (override && override.trim().length > 0) {
    return path.resolve(expandHome(override.trim(), home));
  }

  if (process.platform === "win32") {
    const appData =
      homeDir !== undefined
        ? path.join(home, "AppData", "Roaming")
        : (process.env.APPDATA ?? path.join(home, "AppData", "Roaming"));
    return path.join(appData, "hey-hi-hello", "config.yaml");
  }

  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "hey-hi-hello", "config.yaml");
  }

  if (homeDir !== undefined) {
    return path.join(home, ".config", "hey-hi-hello", "config.yaml");
  }

  const xdg = process.env.XDG_CONFIG_HOME;
  const base =
    xdg !== undefined && xdg.trim().length > 0 ? path.resolve(xdg) : path.join(home, ".config");
  return path.join(base, "hey-hi-hello", "config.yaml");
}

/**
 * Canonical form used for directory comparison. `~` expands to `homeDir` and a
 * relative entry is resolved against `homeDir`, so a config stays meaningful
 * regardless of the working directory the CLI was launched from.
 */
function canonicalizeDirectory(value: string, homeDir: string): string {
  const expanded = expandHome(value, homeDir);
  const candidate = path.isAbsolute(expanded)
    ? path.resolve(expanded)
    : path.resolve(homeDir, expanded);
  try {
    return fs.realpathSync(candidate);
  } catch {
    return path.resolve(candidate);
  }
}

function canonicalizeSkillDirectory(value: string): string {
  try {
    return fs.realpathSync(value);
  } catch {
    return path.resolve(value);
  }
}

export function isInsideOrEqual(parent: string, candidate: string): boolean {
  const isWin = process.platform === "win32";
  const sep = isWin ? "\\" : path.sep;
  const normalize = (value: string): string =>
    isWin ? value.replaceAll("/", "\\").toLowerCase() : value;
  const base = normalize(parent);
  const target = normalize(candidate);
  if (base === target) return true;
  const prefix = base.endsWith(sep) ? base : base + sep;
  return target.startsWith(prefix);
}

/**
 * Resolve trust for one skill from directory provenance.
 *
 * A directory list entry matches the skill itself *and* every skill nested
 * below it, so `trusted_directories: ["~/.agents/skills"]` covers
 * `~/.agents/skills/foo/SKILL.md`. `disabled_directories` wins over
 * `trusted_directories`, so an explicitly disabled subtree cannot be
 * re-enabled by a broader trusted entry.
 */
export function resolveTrust(
  config: AppConfig,
  target: { sourcePath?: string; skillFile?: string },
  options: { homeDir?: string } = {},
): TrustState {
  const homeDir = options.homeDir ?? os.homedir();
  const disabled = new Set(
    config.safety.disabled_directories.map((entry) => canonicalizeDirectory(entry, homeDir)),
  );
  const trusted = new Set(
    config.safety.trusted_directories.map((entry) => canonicalizeDirectory(entry, homeDir)),
  );

  return trustForSkill(trusted, disabled, config.safety.default_trust, target);
}

function trustForSkill(
  trusted: Set<string>,
  disabled: Set<string>,
  fallback: TrustState,
  target: { sourcePath?: string; skillFile?: string },
): TrustState {
  const candidates = [
    target.sourcePath,
    target.skillFile === undefined ? undefined : path.dirname(target.skillFile),
  ]
    .filter((value): value is string => value !== undefined && value.length > 0)
    .map((value) => canonicalizeSkillDirectory(value));

  for (const candidate of candidates) {
    for (const directory of disabled) {
      if (isInsideOrEqual(directory, candidate)) return "disabled";
    }
  }
  for (const candidate of candidates) {
    for (const directory of trusted) {
      if (isInsideOrEqual(directory, candidate)) return "trusted";
    }
  }
  return fallback;
}

/**
 * Build a resolver once per scan so configured directories are canonicalized a
 * single time instead of once per skill.
 */
export function createTrustResolver(
  config: AppConfig,
  options: { homeDir?: string } = {},
): (target: { sourcePath?: string; skillFile?: string }) => TrustState {
  const homeDir = options.homeDir ?? os.homedir();
  const disabled = new Set(
    config.safety.disabled_directories.map((entry) => canonicalizeDirectory(entry, homeDir)),
  );
  const trusted = new Set(
    config.safety.trusted_directories.map((entry) => canonicalizeDirectory(entry, homeDir)),
  );
  const fallback = config.safety.default_trust;

  return (target) => trustForSkill(trusted, disabled, fallback, target);
}

export function loadConfig(options: LoadConfigOptions = {}): LoadedConfig {
  const homeDir = options.homeDir ?? os.homedir();
  const filePath = options.path ?? resolveConfigPath(options.homeDir);

  if (!fs.existsSync(filePath)) {
    return { config: DEFAULT_CONFIG, path: filePath, exists: false };
  }

  let raw: string;
  try {
    const fd = fs.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) throw new Error("not a regular file");
      if (stat.size > MAX_CONFIG_BYTES) throw new Error(`exceeds ${MAX_CONFIG_BYTES} bytes`);
      const bytes = Buffer.alloc(MAX_CONFIG_BYTES + 1);
      let length = 0;
      while (length < bytes.length) {
        const count = fs.readSync(fd, bytes, length, bytes.length - length, null);
        if (count === 0) break;
        length += count;
      }
      if (length > MAX_CONFIG_BYTES) throw new Error(`exceeds ${MAX_CONFIG_BYTES} bytes`);
      raw = bytes.toString("utf8", 0, length);
    } finally {
      fs.closeSync(fd);
    }
  } catch (err) {
    throw new ConfigError(
      `Cannot read config at ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let parsedYaml: unknown;
  try {
    parsedYaml = parseYaml(raw);
  } catch (err) {
    throw new ConfigError(
      `Invalid YAML in ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  validateConfigTree(parsedYaml, filePath);

  const validated = getConfigSchema().safeParse(parsedYaml ?? {});
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new ConfigError(`Invalid config in ${filePath}: ${details}`);
  }

  return { config: validated.data, path: filePath, exists: true };
}
