import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfigPath } from "../src/config.js";
import { runDoctor } from "../src/doctor.js";
import { packageVersion, parseEntryStamp, renderEntrySkill } from "../src/init.js";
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

describe("doctor entry skill version", () => {
  const template = (): string => fs.readFileSync(path.resolve("SKILL.md"), "utf8");
  const entryFile = (): string => path.join(home, ".claude/skills/hey-hi-hello/SKILL.md");

  function writeEntry(content: string): void {
    fs.mkdirSync(path.dirname(entryFile()), { recursive: true });
    fs.writeFileSync(entryFile(), content);
  }

  it("rendering resolves every placeholder and the stamp round-trips", () => {
    const rendered = renderEntrySkill(template(), "hey-hi-hello");
    expect(rendered).not.toContain("{{");
    expect(parseEntryStamp(rendered)).toBe(packageVersion());
    expect(parseEntryStamp("no stamp here")).toBeNull();
    expect(parseEntryStamp("<!-- hey-hi-hello v{{HEY_HI_HELLO_VERSION}} -->")).toBeNull();
  });

  it("rendering replaces the verbatim npx default with the local command", () => {
    expect(renderEntrySkill('npx -y hey-hi-hello rank "x"', "hey-hi-hello")).toBe(
      'hey-hi-hello rank "x"',
    );
    expect(renderEntrySkill('npx -y hey-hi-hello@9.9.9 rank "x"', "hey-hi-hello")).toBe(
      'hey-hi-hello rank "x"',
    );
  });

  it("is ok when the installed copy carries the current stamp", () => {
    writeEntry(renderEntrySkill(template(), "hey-hi-hello"));

    const report = runDoctor({ homeDir: home });
    const check = report.checks.find((entry) => entry.name === "entry skill version");

    expect(check?.status).toBe("ok");
    expect(check?.detail).toContain(`v${packageVersion()}`);
  });

  it("warns with the refresh fix for a stale stamp", () => {
    writeEntry(renderEntrySkill(template(), "hey-hi-hello").replace(packageVersion(), "0.0.0"));

    const report = runDoctor({ homeDir: home });
    const check = report.checks.find((entry) => entry.name === "entry skill version");

    expect(check?.status).toBe("warn");
    expect(check?.detail).toContain("stamp 0.0.0");
    expect(check?.detail).toContain("hey-hi-hello init --refresh");
  });

  it("warns for an unstamped copy (every pre-stamp install)", () => {
    writeEntry("# Hey-Hi-Hello\n\nno stamp, older render\n");

    const report = runDoctor({ homeDir: home });
    const check = report.checks.find((entry) => entry.name === "entry skill version");

    expect(check?.status).toBe("warn");
    expect(check?.detail).toContain("stamp missing");
    expect(check?.detail).toContain("hey-hi-hello init --refresh");
  });

  it("warns when no entry skill is installed", () => {
    const report = runDoctor({ homeDir: home });
    const check = report.checks.find((entry) => entry.name === "entry skill version");

    expect(check?.status).toBe("warn");
    expect(check?.detail).toContain("init --yes");
  });
});
