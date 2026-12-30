import fs from "node:fs";
import path from "node:path";

const MAX_MANIFEST_BYTES = 64 * 1024;

export function readBoundedFile(file: string, limit = MAX_MANIFEST_BYTES): string | undefined {
  let fd: number | undefined;
  try {
    const entry = fs.lstatSync(file);
    if (!entry.isFile() || entry.size > limit) return undefined;
    fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0),
    );
    const opened = fs.fstatSync(fd);
    if (
      !opened.isFile() ||
      opened.size !== entry.size ||
      opened.dev !== entry.dev ||
      opened.ino !== entry.ino
    )
      return undefined;
    const buffer = Buffer.alloc(opened.size);
    let read = 0;
    while (read < buffer.length) {
      const count = fs.readSync(fd, buffer, read, buffer.length - read, null);
      if (count === 0) break;
      read += count;
    }
    if (read !== opened.size || fs.fstatSync(fd).size !== opened.size) return undefined;
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      buffer.subarray(0, read),
    );
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function nodeSignals(content: string): string[] {
  try {
    const manifest = JSON.parse(content);
    const known = [
      "typescript",
      "react",
      "next",
      "vue",
      "svelte",
      "vite",
      "vitest",
      "eslint",
      "express",
      "jest",
    ];
    return known.filter((name) =>
      ["dependencies", "devDependencies", "peerDependencies"].some(
        (field) => manifest?.[field] && Object.hasOwn(manifest[field], name),
      ),
    );
  } catch {
    return [];
  }
}

const MANIFESTS = [
  { name: "package.json", technologies: "JavaScript Node.js" },
  { name: "Cargo.toml", technologies: "Rust Cargo" },
  { name: "pyproject.toml", technologies: "Python" },
  { name: "go.mod", technologies: "Go" },
  { name: "build.gradle.kts", technologies: "Gradle" },
];

export function readProjectSignals(
  cwd: string,
  baseline: boolean,
  tokenize: (text: string) => string[],
): Set<string> {
  const result = new Set<string>();
  const manifests = baseline ? MANIFESTS.slice(0, 4) : MANIFESTS;
  for (const { name, technologies } of manifests) {
    const content = readBoundedFile(path.join(cwd, name));
    if (content === undefined) continue;
    const context = baseline
      ? content
      : [
          technologies,
          ...(name === "package.json" ? nodeSignals(content) : []),
          ...(name === "build.gradle.kts" && /\bkotlin\s*\(|org\.jetbrains\.kotlin/u.test(content)
            ? ["Kotlin"]
            : []),
        ].join(" ");
    for (const token of tokenize(context)) result.add(token);
  }
  return result;
}
