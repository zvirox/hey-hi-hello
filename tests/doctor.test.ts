import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfigPath } from "../src/config.js";
import { runDoctor } from "../src/doctor.js";
import { vaultMove } from "../src/vault.js";
import { cleanup, makeTempDir, withoutConfigEnv, writeSkill } from "./helpers.js";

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

describe("doctor config reporting", () => {
  it("reports the config source and warns when privacy switches are on", () => {
    withoutConfigEnv(() => {
      const configPath = resolveConfigPath(home);
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(
        configPath,
        "privacy:\n  external_embedding_api: true\n  store_prompt_content: true\n",
      );

      const report = runDoctor({ homeDir: home });
      const privacy = report.checks.find((check) => check.name === "privacy");

      expect(report.config).toEqual({ path: configPath, exists: true });
      expect(privacy?.status).toBe("warn");
      expect(privacy?.detail).toContain("external_embedding_api");
      expect(privacy?.detail).toContain("store_prompt_content");
      expect(privacy?.detail).toContain("not implemented");
    });
  });

  it("warns when vaulted skills are hidden by vault.enabled=false", () => {
    writeSkill(home, ".agents/skills/alpha", "name: alpha\ndescription: alpha skill");
    vaultMove({ homeDir: home, all: true, yes: true });
    withoutConfigEnv(() => {
      const configPath = resolveConfigPath(home);
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, "vault:\n  enabled: false\n");

      const report = runDoctor({ homeDir: home });
      const vault = report.checks.find((check) => check.name === "vault manifest");

      expect(vault?.status).toBe("warn");
      expect(vault?.detail).toContain("will not be discovered");
    });
  });
});
