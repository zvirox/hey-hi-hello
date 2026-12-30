import { slugifySkillId } from "./parser.js";
import { type ProjectProfile, profileExclusion } from "./profile.js";
import type { ScanResult, SkillRecord } from "./types.js";

export interface SkillRequest {
  kind: "named" | "related" | "ordinary" | "more";
  names: string[];
  exclusions: string[];
  analysisText: string;
}

// The wrapper is syntax, never a source of filesystem authority.
export function parseSkillRequest(text: string): SkillRequest {
  const analysisText = text
    .slice(0, 16384)
    .normalize("NFKC")
    .trim()
    .replace(/^(?:\[\$hey-hi-hello\]\([^\n)]*\)|@hey-hi-hello\b|\$hey-hi-hello\b)\s*/iu, "")
    .replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|“[^”]*”|"[^"]*"|‘[^’]*’|(?<!\w)'[^'\n]*'/gu, " ");
  const names = new Set<string>();
  const exclusions = new Set<string>();
  let related = false;
  for (const part of analysisText.split(/[;.!?\n]+|\s+and\s+(?=(?:use|load|don't|do not)\b)/iu)) {
    const clause = part.trim().replace(/^please\s+/iu, "");
    if (
      /\bload\s+(?:all\s+)?(?:ui\s+related|(?:related|reletade)\s+ui)\s+skills?\b/iu.test(clause) &&
      !/(?:don't|do not|never)\s+load/iu.test(clause)
    ) {
      related = true;
      continue;
    }
    if (/^load the rest[.!]?$/iu.test(clause)) continue;
    const verb = /^(?:(do not |don't |never )?(?:use|load)|(?:skip|avoid|without))\s+(.+)$/iu.exec(
      clause,
    );
    if (!verb?.[2]) continue;
    const negative = !!verb[1] || /^(?:skip|avoid|without)\b/iu.test(clause);
    const arg = verb[2]
      .replace(/^(?:the )?skill\s+/iu, "")
      .split(/\s+(?:skill|to|for|on|with)\b/iu)[0]
      ?.trim();
    if (arg && arg.length <= 128) (negative ? exclusions : names).add(arg);
  }
  const kind = names.size
    ? "named"
    : related
      ? "related"
      : /^load the rest[.!]?$/iu.test(analysisText)
        ? "more"
        : "ordinary";
  return { kind, names: [...names], exclusions: [...exclusions], analysisText };
}

export function matchesFor(name: string, skills: readonly SkillRecord[]) {
  const exact = skills.filter((skill) => skill.id === name);
  if (exact.length) return exact;
  const normalized = slugifySkillId(name);
  return skills.filter(
    (skill) =>
      slugifySkillId(skill.name) === normalized ||
      skill.id === normalized ||
      (normalized === "ux-ui-pro-max" && skill.id === "ui-ux-pro-max"),
  );
}
export function manualOnly(skill: SkillRecord) {
  const extra = skill.extraFrontmatter;
  const metadata = extra.metadata as Record<string, unknown> | undefined;
  return (
    String(extra["disable-model-invocation"]) === "true" ||
    String(metadata?.["opencode/autoinvoke"]) === "false"
  );
}
export function restriction(skill: SkillRecord, scan: ScanResult, profile: ProjectProfile) {
  if (skill.id === "hey-hi-hello") return "router entry";
  if (skill.trust === "disabled" || (profile.effective.strict_trust && skill.trust !== "trusted"))
    return "trust policy";
  if (
    scan.collisions.some(
      (c) =>
        c.skillId === skill.id &&
        (!c.sameContentAndTrust || profile.effective.allowed_roots !== null),
    )
  )
    return "conflicting copies";
  if (manualOnly(skill)) return "manual only";
  return profileExclusion(skill, profile);
}

export function resolveNamed(
  request: SkillRequest,
  scan: ScanResult,
  profile: ProjectProfile,
  registered: readonly string[] = [],
) {
  const excluded = new Set(request.exclusions.flatMap((name) => matchesFor(name, scan.skills)));
  return request.names.map((name) => {
    if (registered.includes(name) && !scan.skills.some((s) => s.id === name))
      return { name, outcome: "blocked", reason: "unresolved native ID" };
    const matches = matchesFor(name, scan.skills);
    const skill = matches[0];
    if (!skill || matches.length !== 1)
      return { name, outcome: "unresolved", reason: skill ? "ambiguous name" : "no local match" };
    const reason = excluded.has(skill) ? "excluded by request" : restriction(skill, scan, profile);
    return reason
      ? { name, outcome: "blocked", reason }
      : { name, skill, outcome: "candidate", reason: "named request" };
  });
}
