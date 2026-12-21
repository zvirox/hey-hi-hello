import type {
  DependencyIssue,
  DependencyIssueKind,
  ResolvedDependency,
  SkillRecord,
} from "./types.js";

export type { DependencyIssue, DependencyIssueKind, ResolvedDependency };

export interface DependencyResolution {
  /** Direct dependencies first, then transitive ones; each id appears once. */
  dependencies: ResolvedDependency[];
  /** Set when the closure cannot be activated; `dependencies` is then partial. */
  issue?: DependencyIssue;
}

export interface ResolveDependenciesOptions {
  /** Skills the ranker refused before selection (for example its own entry skill). */
  excludedIds?: ReadonlySet<string>;
  /** Skills that strict trust keeps out of activation. */
  untrustedIds?: ReadonlySet<string>;
}

/**
 * Breadth-first dependency closure for one skill.
 *
 * A missing, disabled, or excluded target and a cycle both stop resolution:
 * activating a skill without its declared requirements would silently break
 * the contract the config declares. Dependencies already reached by another
 * branch are deduplicated.
 */
export function resolveDependencies(
  rootId: string,
  graph: Readonly<Record<string, readonly string[]>>,
  skillsById: ReadonlyMap<string, SkillRecord>,
  options: ResolveDependenciesOptions = {},
): DependencyResolution {
  const dependencies: ResolvedDependency[] = [];
  const seen = new Set<string>([rootId]);
  let sharedEdge = false;
  const queue: Array<{ id: string; path: string[] }> = [{ id: rootId, path: [rootId] }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;

    for (const childId of Object.hasOwn(graph, current.id) ? (graph[current.id] ?? []) : []) {
      const path = [...current.path, childId];

      // An ancestor repeated in the chain is a cycle, not a duplicate branch.
      if (current.path.includes(childId)) {
        return {
          dependencies,
          issue: {
            skillId: childId,
            kind: "cycle",
            path,
            detail: `dependency cycle: ${path.join(" -> ")}`,
          },
        };
      }
      if (seen.has(childId)) {
        sharedEdge = true;
        continue;
      }

      const child = skillsById.get(childId);
      if (child === undefined) {
        return {
          dependencies,
          issue: {
            skillId: childId,
            kind: "missing",
            path,
            detail: `missing dependency: ${path.join(" -> ")}`,
          },
        };
      }
      if (options.excludedIds?.has(childId)) {
        return {
          dependencies,
          issue: {
            skillId: childId,
            kind: "missing",
            path,
            detail: `dependency is excluded from activation: ${path.join(" -> ")}`,
          },
        };
      }
      if (child.trust === "disabled") {
        return {
          dependencies,
          issue: {
            skillId: childId,
            kind: "disabled",
            path,
            detail: `dependency is disabled: ${path.join(" -> ")}`,
          },
        };
      }
      if (options.untrustedIds?.has(childId)) {
        return {
          dependencies,
          issue: {
            skillId: childId,
            kind: "untrusted",
            path,
            detail: `strict trust blocks dependency: ${path.join(" -> ")}`,
          },
        };
      }

      seen.add(childId);
      dependencies.push({ skillId: childId, requiredBy: current.id });
      queue.push({ id: childId, path });
    }
  }

  // A breadth-first traversal can see both ends of a cycle as siblings.
  // Check the active path separately, keeping breadth-first delivery order.
  if (sharedEdge) {
    const active = new Set<string>();
    const done = new Set<string>();
    const visit = (id: string): string[] | undefined => {
      if (active.has(id)) return [...active, id];
      if (done.has(id)) return;
      active.add(id);
      for (const child of Object.hasOwn(graph, id) ? (graph[id] ?? []) : []) {
        const cycle = visit(child);
        if (cycle) return cycle;
      }
      active.delete(id);
      done.add(id);
    };
    const path = visit(rootId);
    if (path)
      return {
        dependencies,
        issue: {
          skillId: path.at(-1) ?? rootId,
          kind: "cycle",
          path,
          detail: `dependency cycle: ${path.join(" -> ")}`,
        },
      };
  }
  return { dependencies };
}
