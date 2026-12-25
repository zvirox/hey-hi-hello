import fs from "node:fs";
import path from "node:path";
import { estimateTokens } from "./parser.js";
import { readBoundedFile } from "./project-signals.js";
import { sanitizeDisplay } from "./text.js";
import type { SkillRecord } from "./types.js";

export const HOOK_MARKER = "Relevant skills for this task (read before starting):";
export function hintLine(skill: SkillRecord): string {
  const fallback = skill.scope === "vault" ? " (vault, read this file directly)" : "";
  return `- ${sanitizeDisplay(skill.id)} — ${sanitizeDisplay(skill.skillFile)}${fallback}`;
}

export interface ContextOptions {
  hook?: boolean;
  openCode?: boolean;
  /** Only adapters with positive host evidence may supply file → content hash pairs. */
  loaded?: ReadonlyMap<string, string>;
  requestedReferences?: string;
  allowReference?: (file: string) => boolean;
}
interface ReferenceDecision {
  skillId: string;
  file: string;
  decision: "included" | "not_requested" | "unavailable" | "token_budget";
  estimatedTokens?: number;
}

const marginPercent = 10;
function padded(tokens: number) {
  return Math.ceil((tokens * (100 + marginPercent)) / 100);
}

// Match scanner.ts: on Windows native realpath expands short 8.3 names differently.
const realpath = process.platform === "win32" ? fs.realpathSync : fs.realpathSync.native;

function referenceEstimate(skill: SkillRecord, name: string, options: ContextOptions) {
  // A single regular Markdown file one level below a real references directory.
  if (!/^references\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,150}\.md$/u.test(name)) return;
  const dir = path.join(skill.sourcePath, "references");
  const file = path.join(skill.sourcePath, name);
  try {
    if (!fs.lstatSync(dir).isDirectory() || realpath(dir) !== dir) return;
    if (!options.allowReference?.(file)) return;
    const content = readBoundedFile(file);
    if (content !== undefined) return padded(estimateTokens(content));
  } catch {
    /* An optional reference cannot prevent selection of mandatory instructions. */
  }
}

export class ContextBudget {
  private readonly entryTokens: number;
  private bodyTokens = 0;
  private hintTokens = 0;
  private readonly items: {
    id: string;
    bodyTokens: number;
    hintTokens: number;
    alreadyLoaded: boolean;
  }[] = [];
  constructor(
    private readonly limit: number,
    entry: SkillRecord | undefined,
    private readonly options: ContextOptions = {},
  ) {
    this.entryTokens = entry && !options.hook ? padded(entry.estimatedTokens) : 0;
  }

  // Account for the entire group provisionally. Only a successful admission
  // changes the ledger, so a missing or too large dependency never leaks in.
  admit(group: SkillRecord[]) {
    const costs = group.map((skill) => {
      const alreadyLoaded = this.options.loaded?.get(skill.skillFile) === skill.contentHash;
      const bodyTokens = alreadyLoaded ? 0 : padded(skill.estimatedTokens);
      const native = this.options.openCode && skill.scope !== "vault" ? `, ${skill.id}` : "";
      const hintTokens = padded(estimateTokens(`${hintLine(skill)}\n${native}`));
      return { id: skill.id, bodyTokens, hintTokens, alreadyLoaded };
    });
    let hint =
      this.items.length === 0
        ? padded(
            estimateTokens(
              `${HOOK_MARKER}\n${
                this.options.openCode
                  ? "\nUse the native skill tool for these IDs if permitted: "
                  : ""
              }`,
            ),
          )
        : 0;
    let body = 0;
    for (const item of costs) {
      body += item.bodyTokens;
      hint += item.hintTokens;
    }
    const requiredTokens = body + hint;
    const remainingTokens = Math.max(
      0,
      this.limit - this.entryTokens - this.hintTokens - this.bodyTokens,
    );
    if (requiredTokens > remainingTokens) return { requiredTokens, remainingTokens };
    this.items.push(...costs);
    this.hintTokens += hint;
    this.bodyTokens += body;
    return undefined;
  }

  report(selected: SkillRecord[]) {
    const references: ReferenceDecision[] = [];
    let referenceTokens = 0;
    const mandatory = this.entryTokens + this.bodyTokens + this.hintTokens;
    for (const skill of selected) {
      const names = skill.extraFrontmatter.references;
      if (!Array.isArray(names)) continue;
      for (const file of new Set(names)) {
        if (typeof file !== "string") continue;
        const ref: ReferenceDecision = { skillId: skill.id, file, decision: "not_requested" };
        references.push(ref);
        if (skill.id !== this.options.requestedReferences) continue;
        const estimate = referenceEstimate(skill, file, this.options);
        if (estimate === undefined) {
          ref.decision = "unavailable";
          continue;
        }
        ref.estimatedTokens = estimate;
        if (mandatory + referenceTokens + estimate > this.limit) {
          ref.decision = "token_budget";
          continue;
        }
        referenceTokens += estimate;
        ref.decision = "included";
      }
    }
    const requested = this.options.requestedReferences;
    const referenceRequest = requested
      ? {
          skillId: requested,
          status: !selected.some((skill) => skill.id === requested)
            ? "not_selected"
            : references.some((ref) => ref.skillId === requested)
              ? "evaluated"
              : "none_declared",
        }
      : undefined;
    const totalTokens = mandatory + referenceTokens;
    return {
      method: "estimated",
      ...(referenceRequest && { referenceRequest }),
      marginPercent,
      limit: this.limit,
      entryTokens: this.entryTokens,
      entryOverBudget: this.entryTokens > this.limit,
      bodyTokens: this.bodyTokens,
      hintTokens: this.hintTokens,
      referenceTokens,
      totalTokens,
      remainingTokens: Math.max(0, this.limit - totalTokens),
      items: this.items,
      references,
    };
  }
}
export type ContextReport = ReturnType<ContextBudget["report"]>;
