import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = ["public-skills", "blind/prompts.json", "labeled-prompts.json"];

function filesAt(relative: string): string[] {
  const full = path.join(here, relative);
  const entry = fs.lstatSync(full);
  if (entry.isFile()) return [relative];
  if (!entry.isDirectory()) throw new Error(`Unexpected fixture entry: ${relative}`);
  return fs
    .readdirSync(full)
    .sort()
    .flatMap((child) => filesAt(`${relative}/${child}`));
}

export function v2FixtureDigests(): string[] {
  return FIXTURES.map((fixture) => {
    const hash = createHash("sha256");
    for (const relative of filesAt(fixture)) {
      hash.update(`${relative}\n`);
      hash.update(fs.readFileSync(path.join(here, relative)));
      hash.update("\n");
    }
    return `${hash.digest("hex")}  ${fixture}`;
  });
}

export function assertV2FixturesFrozen(): void {
  const recorded = fs
    .readFileSync(path.join(here, "V2-FIXTURES.sha256"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"));
  if (recorded.join("\n") !== v2FixtureDigests().join("\n")) {
    throw new Error(
      "V2 evaluation fixtures changed. Record the reason before updating V2-FIXTURES.sha256.",
    );
  }
}
