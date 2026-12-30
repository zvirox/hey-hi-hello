import fs from "node:fs";
import path from "node:path";
import { projectDirectory } from "./executable.js";
import { readBoundedFile } from "./project-signals.js";

const web = ["react", "vite", "tailwindcss", "next", "vue", "svelte", "react-dom"];
const mobile = ["react-native", "expo"];
const simple = /^[a-z0-9_-]+$/i;
interface Workspace {
  directory: string;
  platform: "web" | "mobile";
  technologies: string[];
}

// Only directory names declared by the workspace may become paths. Prompt text
// disambiguates known packages and is never passed to a filesystem call.
export function resolveWorkspace(
  cwd: string,
  text: string,
  attachments: string[] = [],
): Workspace | undefined {
  const root = projectDirectory(cwd);
  let files = 0;
  let bytes = 0;
  let incomplete = false;
  function read(relative: string) {
    const file = path.join(root, relative);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return;
    bytes += stat.size;
    if (++files > 12 || !stat.isFile() || stat.size > 65536 || bytes > 262144) {
      incomplete = true;
      return;
    }
    const content = readBoundedFile(file, stat.size);
    if (content === undefined) incomplete = true;
    return content;
  }
  try {
    const packages = new Set<string>(["."]);
    const rootManifest = JSON.parse(read("package.json") ?? "{}");
    const declarations = rootManifest?.workspaces?.packages ?? rootManifest?.workspaces;
    const patterns: string[] = Array.isArray(declarations) ? [...declarations] : [];
    const pnpm = read("pnpm-workspace.yaml");
    if (pnpm) {
      const section = /^packages:\s*\n((?:[ \t]+[^\n]*\n?)+)/mu.exec(pnpm)?.[1];
      if (!section) return;
      for (const line of section.trimEnd().split("\n")) {
        const pattern = /^\s*-\s*['"]?([\w/*-]+)['"]?\s*$/u.exec(line)?.[1];
        if (!pattern) return;
        patterns.push(pattern);
      }
    }
    if (patterns.length > 12) return;
    for (const pattern of patterns) {
      if (typeof pattern !== "string") return;
      const wildcard = pattern.endsWith("/*");
      const parts = (wildcard ? pattern.slice(0, -2) : pattern).split("/");
      let dir = "";
      for (const part of parts) {
        if (!simple.test(part) || part === "node_modules") return;
        dir = path.join(dir, part);
        if (!fs.lstatSync(path.join(root, dir), { throwIfNoEntry: false })?.isDirectory()) return;
      }
      if (!wildcard) packages.add(dir);
      else {
        const handle = fs.opendirSync(path.join(root, dir));
        try {
          for (let entry = handle.readSync(); entry; entry = handle.readSync()) {
            if (entry.isSymbolicLink()) return;
            if (entry.isDirectory() && simple.test(entry.name) && entry.name !== "node_modules")
              packages.add(path.join(dir, entry.name));
            if (packages.size > 12) return;
          }
        } finally {
          handle.closeSync();
        }
      }
    }
    const choices: Workspace[] = [];
    for (const directory of packages) {
      const doc =
        directory === "."
          ? rootManifest
          : JSON.parse(read(path.join(directory, "package.json")) ?? "{}");
      const technologies = [...web, ...mobile].filter((name) =>
        ["dependencies", "devDependencies", "peerDependencies"].some((field) =>
          Object.hasOwn(doc?.[field] ?? {}, name),
        ),
      );
      if (!technologies.length) continue;
      const platform = technologies.some((name) => mobile.includes(name)) ? "mobile" : "web";
      choices.push({ directory, technologies, platform });
    }
    if (incomplete) return;
    const targets = text
      .split(/\s+/u)
      .map((word) => word.replaceAll("\\", "/").replace(/^\.\//, ""))
      .filter((word) => word !== "/" && word.includes("/") && !/^ui\/ux$/iu.test(word));
    if (!targets.length)
      for (const file of attachments) {
        const relative = path.relative(root, path.resolve(cwd, file)).split(path.sep).join("/");
        if (relative.includes("/")) targets.push(relative);
      }
    if (targets.some((target) => target.startsWith("/") || target.split("/").includes("..")))
      return;
    const explicit = choices.filter((c) => {
      const relative = c.directory.split(path.sep).join("/");
      return (
        relative !== "." && targets.some((t) => t === relative || t.startsWith(`${relative}/`))
      );
    });
    if (targets.length)
      return explicit.length === 1 &&
        targets.every((t) => {
          const relative = explicit[0]?.directory.split(path.sep).join("/");
          return t === relative || t.startsWith(`${relative}/`);
        })
        ? explicit[0]
        : undefined;
    const current = choices.filter(
      (c) =>
        c.directory !== "." &&
        (cwd === path.join(root, c.directory) ||
          cwd.startsWith(path.join(root, c.directory) + path.sep)),
    );
    if (current.length === 1) return current[0];
    return choices.length === 1 ? choices[0] : undefined;
  } catch {
    return;
  }
}

export function relatedIds(workspace: Workspace) {
  return workspace.platform === "web"
    ? [
        "better-ui",
        "better-accessibility",
        "web-design-guidelines",
        "ui-ux-pro-max",
        "frontend-design",
        "better-layout",
      ]
    : ["react-native", "better-accessibility", "better-ui", "ui-ux-pro-max"];
}
