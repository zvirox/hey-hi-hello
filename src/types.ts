export type AgentType = "claude" | "codex" | "antigravity" | "opencode" | "cursor";

export type TrustState = "trusted" | "unknown" | "disabled";

/**
 * Total duplicate precedence order (lowest number wins):
 * project (1) > agent (2) > global (3) > shared (4) > vault (5)
 */
export type SkillScope = "project" | "agent" | "global" | "shared" | "vault";

export const SCOPE_PRECEDENCE: Record<SkillScope, number> = {
  project: 1,
  agent: 2,
  global: 3,
  shared: 4,
  vault: 5,
};

export interface DiscoveryRoot {
  path: string;
  scope: SkillScope;
  agent?: AgentType;
}

export interface SkillRecord {
  id: string;
  name: string;
  description: string;
  category?: string;
  tags: string[];
  /** Directory containing the skill. */
  sourcePath: string;
  /** Absolute path to the SKILL.md file that was read. */
  skillFile: string;
  scope: SkillScope;
  agent?: AgentType;
  trust: TrustState;
  /** Full sha256 digest, prefixed with `sha256:`. */
  contentHash: string;
  estimatedTokens: number;
  /** Unknown frontmatter fields, bounded and sanitized for JSON output. */
  extraFrontmatter: Record<string, unknown>;
}

export interface ScanCollision {
  /** Offline OpenCode previews only. This is never host authorization. */
  sameContentAndTrust?: boolean;
  skillId: string;
  keptPath: string;
  keptScope: SkillScope;
  droppedPath: string;
  droppedScope: SkillScope;
}

export interface ScanIssue {
  path: string;
  reason: string;
}

export interface ScanResult {
  ok: true;
  skills: SkillRecord[];
  checkedRoots: DiscoveryRoot[];
  collisions: ScanCollision[];
  issues: ScanIssue[];
  scanMs: number;
}

export type RankBand = "strong" | "relevant" | "supporting" | "excluded";

export type DependencyIssueKind = "missing" | "disabled" | "untrusted" | "cycle";

export interface DependencyIssue {
  /** The skill at which resolution failed. */
  skillId: string;
  kind: DependencyIssueKind;
  /** Resolution chain starting at the requested skill and ending at the failure. */
  path: string[];
  detail: string;
}

export interface ResolvedDependency {
  skillId: string;
  /** The selected skill that pulled this dependency in. */
  requiredBy: string;
}

export type DeferReason =
  | "facet_covered"
  | "primary_limit"
  | "supporting_limit"
  | "max_activated"
  | "token_budget"
  | "dependency_unavailable";

export interface DeferredSkill {
  requiredTokens?: number;
  remainingTokens?: number;
  skill: SkillRecord;
  score: number;
  band: RankBand;
  /** Why the skill did not make the final selection. */
  reason: DeferReason;
  /** Set when `reason` is `dependency_unavailable`. */
  dependencyIssue?: DependencyIssue;
}

export interface HybridEvidence {
  lexicalScore: number;
  lexicalRank?: number;
  semanticRank?: number;
  similarity?: number;
  rrf: number;
  facets: number[];
  adjustment: number;
}

export interface RetrievalReport {
  requested: "hybrid";
  quotedTextMasked?: true;
  writingContextMasked?: true;
  used: "lexical" | "hybrid";
  threshold: number;
  fallback?: "model_unavailable" | "timeout" | "inference_error";
  abstention?: "no_evidence" | "below_threshold" | "selection_limits";
  model?: string;
  revision?: string;
  embedded?: number;
  reused?: number;
}

export interface RankedSkill {
  evidence?: HybridEvidence;
  skill: SkillRecord;
  score: number;
  band: RankBand;
  matchedTerms: string[];
  matchedFields: string[];
  reason: string;
  /** Set when the skill was pulled in as a required dependency. */
  requiredBy?: string;
}

export interface ScanSummary {
  checkedRoots: number;
  issuesCount: number;
  collisionsCount: number;
  issueSamples: ScanIssue[];
  collisionSamples: ScanCollision[];
}

export interface ActivationEvent {
  state:
    | "discovered"
    | "selected"
    | "invocation_requested"
    | "loaded_verified"
    | "not_verifiable"
    | "failed"
    | "skipped";
  evidence: string;
  timestamp: string;
}

export interface RankOutput {
  context?: import("./context-budget.js").ContextReport;
  profile?: import("./profile.js").ProjectProfile;
  activation: ActivationEvent[];
  retrieval?: RetrievalReport;
  ok: true;
  query: string;
  discoveredCount: number;
  eligibleCount: number;
  selected: RankedSkill[];
  /** Relevant skills skipped to stay inside the configured budgets. */
  deferred: DeferredSkill[];
  /** Missing, disabled, or cyclic dependencies found while selecting. */
  dependencyIssues: DependencyIssue[];
  /**
   * Top skills that matched but scored below the floor. Diagnostics only:
   * exposed by `rank --json` and `explain`; the hook and the human report
   * never use them.
   */
  nearMisses: RankedSkill[];
  scan: ScanSummary;
  timing: {
    scanMs: number;
    inProcessRankMs: number;
    totalWallClockMs: number;
  };
}

export interface ErrorOutput {
  ok: false;
  error: {
    code: "USAGE" | "CONFIG" | "INTERNAL";
    message: string;
  };
}
