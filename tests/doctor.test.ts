import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runDoctor } from "../src/doctor.js";
import { vaultMove } from "../src/vault.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-doctor-");
});

afterEach(() => {
  cleanup(home);
});

describe("doctor vault check", () => {
  it("accepts a vaulted symlink whose shared target is vaulted too", () => {
    writeSkill(home, ".agents/skills/shared", "name: shared\ndescription: shared skill");
    fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
    fs.symlinkSync("../../.agents/skills/shared", path.join(home, ".claude/skills/shared-link"));
    vaultMove({ homeDir: home, all: true, yes: true });

    const report = runDoctor({ homeDir: home });
    const vault = report.checks.find((check) => check.name === "vault manifest");

    expect(vault?.status).toBe("ok");
    expect(vault?.detail).toContain("2 entries");
  });
});
