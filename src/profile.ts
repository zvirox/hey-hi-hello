import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type AppConfig, ConfigError, isInsideOrEqual, zod } from "./config.js";
import { projectDirectory } from "./executable.js";
import { resolveStateDir } from "./index.js";
import { slugifySkillId } from "./parser.js";
import { checkDirectory, privateRead, privateReplace } from "./private-state.js";
import { readBoundedFile } from "./project-signals.js";
import type { SkillRecord } from "./types.js";

function parseProfile(raw: string) {
  const z = zod().z;
  const ids = z
    .array(z.string().refine((id) => slugifySkillId(id) === id, "Expected canonical skill id"))
    .max(256);
  const label = z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[^\p{Cc}]+$/u);
  const schema = z
    .object({
      include: ids.optional(),
      exclude: ids.optional(),
      pinned: ids.optional(),
      technologies: z.array(label.max(64)).max(32).optional(),
      allowed_roots: z.array(label).max(32).optional(),
      max_activated: z.number().int().min(1).max(50).optional(),
      max_context_tokens: z.number().int().min(0).max(1_000_000).optional(),
    })
    .strict();
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw new ConfigError("Invalid JSON in .hey-hi-hello.json");
  }
  const result = schema.safeParse(obj);
  if (!result.success)
    throw new ConfigError(
      `Invalid project profile: ${result.error.issues.map((i) => i.path.join(".") || i.code).join(", ")}`,
    );
  return result.data;
}
type Preferences = ReturnType<typeof parseProfile>;
export type ProfileAction = "trust" | "revoke" | "preview" | "validate" | "explain" | "list";
function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function trustState(project: string, hash: string | null, action: ProfileAction) {
  if (hash === null && action !== "revoke") return "absent";
  const home = fs.realpathSync.native(os.homedir());
  const state = resolveStateDir(home);
  const dir = path.join(state, "profile-trust");
  const key = process.platform === "win32" ? project.toLowerCase() : project;
  const file = path.join(dir, `${digest(key)}.sha256`);
  const create = action === "trust";
  try {
    if (isInsideOrEqual(project, dir) || isInsideOrEqual(dir, project))
      throw new Error("Project overlaps trust storage");
    if (!checkDirectory(state, create) || !checkDirectory(dir, create)) return "untrusted";
    const previous = privateRead(file, 64);
    if (action === "revoke") {
      if (previous) fs.unlinkSync(file);
      return "untrusted";
    }
    if (create && hash) {
      privateReplace(file, hash);
      return "trusted";
    }
    if (!previous) return "untrusted";
    return previous.toString() === hash ? "trusted" : "changed";
  } catch {
    throw new ConfigError(
      "Cannot use project trust storage. It must be user-owned, outside the project and free of symlinks.",
    );
  }
}

export function resolveProfile(
  cwd: string,
  config: AppConfig,
  action: ProfileAction = "preview",
  top?: number,
) {
  const project = projectDirectory(cwd);
  const file = path.join(project, ".hey-hi-hello.json");
  // Revocation must work even after a profile disappears or becomes invalid.
  if (action === "revoke") trustState(project, null, "revoke");
  const exists = fs.lstatSync(file, { throwIfNoEntry: false });
  const raw = exists ? readBoundedFile(file) : undefined;
  if (action === "trust" && !exists)
    throw new ConfigError("No .hey-hi-hello.json in the project root.");
  let preferences: Preferences = {};
  let hash: string | null = null;
  let invalid = false;
  try {
    if (exists && raw === undefined)
      throw new ConfigError(
        "Expected a regular UTF-8 project profile up to 64 KiB, without symlinks.",
      );
    if (raw !== undefined) {
      preferences = parseProfile(raw);
      hash = digest(raw);
    }
  } catch (err) {
    if (action !== "revoke") throw err;
    invalid = true;
  }
  const status = invalid
    ? "invalid"
    : trustState(project, hash, action === "revoke" ? "preview" : action);
  const active = status === "trusted" ? preferences : {};
  const global = config.ranking;
  const roots = active.allowed_roots?.map((value) => {
    const resolved = path.resolve(project, value.replace(/^~(?=$|[\\/])/, os.homedir()));
    try {
      return fs.realpathSync(resolved);
    } catch {
      return resolved;
    }
  });
  const effective = {
    include: active.include ?? null,
    exclude: active.exclude ?? [],
    pinned: active.pinned ?? [],
    technologies: active.technologies ?? [],
    allowed_roots: roots ?? null,
    max_activated:
      top ?? Math.min(global.max_activated, active.max_activated ?? global.max_activated),
    max_context_tokens: Math.min(
      global.max_context_tokens,
      active.max_context_tokens ?? global.max_context_tokens,
    ),
    strict_trust: config.safety.strict_trust,
  };
  const reasons = [
    status === "trusted"
      ? "Local approval matches the project and profile hash."
      : `Profile ${status}. Project preferences ignored.`,
    top !== undefined
      ? "Explicit --top replaces the count preference."
      : `Skill limit uses the lower user and approved project caps (user ${global.max_activated}).`,
    `Token limit cannot exceed the user cap of ${global.max_context_tokens}. Global trust rules always apply.`,
  ];
  return { project, file, status, hash, preferences, effective, reasons };
}
export type ProjectProfile = ReturnType<typeof resolveProfile>;

export function profileExclusion(skill: SkillRecord, profile: ProjectProfile): string | undefined {
  const rules = profile.effective;
  if (rules.exclude.includes(skill.id)) return "excluded by project profile";
  if (rules.include && !rules.include.includes(skill.id))
    return "outside project profile include list";
  if (
    rules.allowed_roots &&
    !rules.allowed_roots.some(
      (root) => isInsideOrEqual(root, skill.sourcePath) && isInsideOrEqual(root, skill.skillFile),
    )
  )
    return "outside project profile allowed roots";
  return undefined;
}

export function profileBudgets(config: AppConfig, profile: ProjectProfile, top?: number) {
  return {
    primaryLimit: top ?? config.ranking.primary_limit,
    supportingLimit: top ?? config.ranking.supporting_limit,
    maxActivated: profile.effective.max_activated,
    maxContextTokens: profile.effective.max_context_tokens,
  };
}
