import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertV2FixturesFrozen } from "./eval/frozen-fixtures.js";

/**
 * The 28 synthetic fixtures in tests/eval/skills are frozen as of the
 * V2-P0 baseline freeze (2026-12-09). Their vocabulary was edited after
 * prompts were seen during earlier tuning, so the corpora are in-sample
 * by construction; freezing prevents silent drift from here on. A
 * deliberate fixture change updates FIXTURES.sha256 in the same commit
 * with the decision recorded in the commit message.
 */
describe("eval fixture freeze", () => {
  it("freezes the V2 labeled and release-gate fixtures", () => {
    expect(assertV2FixturesFrozen).not.toThrow();
  });

  it("matches the recorded content hash", () => {
    const root = path.resolve("tests/eval/skills");
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs
        .readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) files.push(full);
      }
    };
    walk(root);

    const hash = createHash("sha256");
    for (const file of files) {
      hash.update(path.relative(root, file).split(path.sep).join("/"));
      hash.update("\n");
      hash.update(fs.readFileSync(file));
      hash.update("\n");
    }

    const record = fs.readFileSync(path.resolve("tests/eval/FIXTURES.sha256"), "utf8");
    const recorded = record
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.startsWith("#"))
      ?.split(/\s+/)[0];

    expect(recorded, "FIXTURES.sha256 must contain a hash line").toBeDefined();
    expect(
      hash.digest("hex"),
      "eval fixtures changed since the freeze; update FIXTURES.sha256 and record the decision in the commit message",
    ).toBe(recorded);
    expect(files).toHaveLength(28);
  });
});
