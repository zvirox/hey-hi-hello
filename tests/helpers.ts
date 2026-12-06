import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function makeTempDir(prefix = "hhh-test-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function writeSkill(
  home: string,
  relativeDir: string,
  frontmatter: string,
  body = "body",
  bom = false,
): string {
  const dir = path.join(home, relativeDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SKILL.md");
  fs.writeFileSync(file, `${bom ? "\uFEFF" : ""}---\n${frontmatter}\n---\n${body}\n`);
  return file;
}

export function cleanup(directory: string): void {
  fs.rmSync(directory, { recursive: true, force: true });
}
