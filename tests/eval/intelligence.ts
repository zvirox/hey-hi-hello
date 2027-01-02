import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import groups from "./intelligence-development.json" with { type: "json" };

export const catalog = fileURLToPath(new URL("./skills", import.meta.url));
export const layouts = {
  web: ["package.json", '{"dependencies":{"react":"18","vite":"6"}}'],
  service: ["go.mod", "module example.invalid/service\n"],
  python: ["pyproject.toml", '[project]\nname = "analysis"\n'],
  rust: ["Cargo.toml", '[package]\nname = "processor"\n'],
  android: ["build.gradle.kts", 'plugins { kotlin("android") }'],
  empty: [],
  mixed: ["package.json", '{"private":true,"workspaces":["apps/*"]}'],
} as const;

// Each fold leaves one project out. The two revisions of that project
// change descriptive metadata without introducing a new task label.
export function groupedCases() {
  return groups.flatMap(
    ({ layout, family, group, required, prohibited, requests, negative, extra }) =>
      [...requests, negative].map((prompt, i) => {
        const noSkill = i === requests.length;
        return {
          family,
          group,
          layout,
          project: `fixture-${layout}`,
          revision: i === 1 ? 2 : 1,
          target:
            layout === "mixed" ? (family === "activity-state" ? "apps/mobile" : "apps/web") : ".",
          fold: Object.keys(layouts).indexOf(layout),
          prompt,
          noSkill,
          facets: prompt.split(";").map((part, index) => ({
            operation: index === 0 ? family : "release-notes",
            text: part.trim(),
            required: noSkill ? [] : [index === 0 ? required : (extra ?? "")],
            useful: [] as string[],
            prohibited: noSkill ? [required, prohibited] : [prohibited],
          })),
        };
      }),
  );
}
type Row = ReturnType<typeof groupedCases>[number];

export function writeProjects(tmp: string) {
  const snapshots: string[][] = [];
  for (const [layout, files] of Object.entries(layouts)) {
    for (const revision of [1, 2]) {
      const root = path.join(tmp, layout, String(revision));
      function write(folder: string, manifest: typeof files) {
        const dir = path.join(root, folder);
        fs.mkdirSync(dir, { recursive: true });
        const [file, body] = manifest;
        if (!file) return;
        const revised =
          file === "package.json"
            ? JSON.stringify({ ...JSON.parse(body), version: "0.2.0" })
            : file === "go.mod"
              ? `${body}go 1.23\n`
              : `${body}\nversion = "0.2.0"\n`;
        const content = revision === 1 ? body : revised;
        fs.writeFileSync(path.join(dir, file), content);
        snapshots.push([layout, String(revision), folder, file, content]);
      }
      write(".", files);
      if (layout === "mixed") {
        write("apps/web", layouts.web);
        write("apps/mobile", layouts.android);
      }
    }
  }
  return snapshots;
}

export function validateGroups(rows: Row[]) {
  const skills = new Set(
    fs.readdirSync(catalog).filter((id) => fs.existsSync(path.join(catalog, id, "SKILL.md"))),
  );
  const folds = new Map<string, number>();
  const prompts = new Set<string>();
  const counts = new Map<string, number[]>();
  for (const row of rows) {
    const prompt = row.prompt.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (!prompt || prompts.has(prompt)) throw Error("blank or duplicate prompt");
    prompts.add(prompt);
    for (const key of [`group:${row.group}`, `family:${row.family}`, `project:${row.project}`]) {
      if (
        row.fold < 0 ||
        row.fold !== Object.keys(layouts).indexOf(row.layout) ||
        (folds.get(key) ?? row.fold) !== row.fold
      )
        throw Error("invalid or leaking fold");
      folds.set(key, row.fold);
    }
    const variants = counts.get(row.family) ?? [];
    variants.push(Number(row.noSkill));
    counts.set(row.family, variants);
    if (!row.group) throw Error("missing task group");
    const excluded = new Set(row.facets.flatMap((f) => f.prohibited));
    if (row.facets.some((f) => [...f.required, ...f.useful].some((id) => excluded.has(id))))
      throw Error("conflicting facet labels");
    if (!row.facets.length) throw Error("missing facet");
    for (const f of row.facets) {
      const labels = [...f.required, ...f.useful, ...f.prohibited];
      if (
        !f.text ||
        !f.operation ||
        !f.prohibited.length ||
        new Set(labels).size !== labels.length ||
        labels.some((id) => !skills.has(id)) ||
        row.noSkill !== (f.required.length + f.useful.length === 0)
      )
        throw Error("invalid facet label");
    }
  }
  if (
    counts.size < 30 ||
    [...counts.values()].some((v) => v.length !== 4 || v.filter(Boolean).length !== 1)
  )
    throw Error("incomplete family");
}
