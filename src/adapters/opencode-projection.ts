import path from "node:path";
import { estimateTokens } from "../token-estimate.js";
export interface CatalogRow {
  id: string;
  path: string;
  source: "local" | "host" | "remote" | "unknown";
  autoinvoke?: boolean;
  described: boolean;
  allowed?: boolean;
  name?: string;
  description?: string;
}

export function projectCatalog(
  rows: readonly CatalogRow[],
  essentials: readonly string[],
  warnings: readonly string[] = [],
) {
  const issues = new Set(warnings);
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) issues.add(`conflicting ID ${row.id}`);
    seen.add(row.id);
    if (row.source === "unknown" || (row.source === "local" && !path.isAbsolute(row.path)))
      issues.add(`uncertain source ${row.id}`);
  }
  const eligible = rows.filter(
    (row) => row.described && row.allowed !== false && row.autoinvoke !== false,
  );
  for (const id of essentials)
    if (!eligible.some((row) => row.id === id && row.source === "local"))
      issues.add(`unavailable essential ${id}`);
  const hide: string[] = [];
  const bySource = { local: 0, host: 0, remote: 0, unknown: 0 };
  let estimatedTokens = 0;
  for (const row of eligible) {
    if (!issues.size && row.source === "local" && !essentials.includes(row.id)) {
      hide.push(row.id);
      continue;
    }
    bySource[row.source]++;
    estimatedTokens += estimateTokens(
      `<skill><id>${row.id}</id><name>${row.name ?? row.id}</name><description>${row.description ?? ""}</description></skill>`,
    );
  }
  return {
    registered: rows.length,
    eligible: eligible.length,
    projectedVisible: eligible.length - hide.length,
    hide,
    bySource,
    estimatedTokens,
    issues: [...issues],
  };
}
