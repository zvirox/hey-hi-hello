import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfigPath } from "../src/config.js";
import { checkRunnable, runDoctor } from "../src/doctor.js";
import { parseInvocation } from "../src/executable.js";
import {
  packageVersion,
  parseEntryStamp,
  renderEntrySkill,
  resolveInvocationCommand,
} from "../src/init.js";
import { vaultMove } from "../src/vault.js";
import { cleanup, makeTempDir, withoutConfigEnv, writeSkill } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-doctor-");
});

afterEach(() => {
  cleanup(home);
});

describe("doctor launch checks", () => {
  it("accepts the installed entry invocation without PATH", () => {
    expect(checkRunnable(`${resolveInvocationCommand()} rank --stdin`, "")).toMatchObject({
      ok: true,
    });
  });

  it("accepts the legacy quoted Node invocation of this CLI", () => {
    const cli = path.resolve("dist/cli.js");
    const pathEnv = path.dirname(process.execPath);
    expect(checkRunnable(`node ${JSON.stringify(cli)} hook`, pathEnv, home)).toMatchObject({
      ok: true,
      argv: [fs.realpathSync.native(process.execPath), fs.realpathSync.native(cli), "hook"],
    });
  });

  it("parses both JSON-escaped and native backslashes in legacy Windows entries", () => {
    const cli = "C:\\Program Files\\hey-hi-hello\\dist\\cli.js";
    for (const quoted of [JSON.stringify(cli), `"${cli}"`]) {
      expect(parseInvocation(`node ${quoted} rank --stdin`)).toMatchObject({
        launcher: "node",
        operand: cli,
        action: "rank",
      });
    }
  });

  it("refuses an unrelated Node script even when the file exists", () => {
    const script = path.join(home, "hey-hi-hello-notes.js");
    fs.writeFileSync(script, "export const title = 'Notes';\n");

    expect(checkRunnable(`node ${JSON.stringify(script)} hook`)).toMatchObject({ ok: false });
  });

  it("reports an unpinned legacy hook and directs the user to refresh", () => {
    const settings = path.join(home, ".claude", "settings.json");
    fs.mkdirSync(path.dirname(settings));
    fs.writeFileSync(
      settings,
      JSON.stringify({
        hooks: { UserPromptSubmit: [{ hooks: [{ command: "npx -y hey-hi-hello hook" }] }] },
      }),
    );

    const report = runDoctor({ homeDir: home, pathEnv: "" });
    expect(report.checks.find((check) => check.name === "hook")).toMatchObject({
      status: "fail",
      detail: expect.stringContaining("init --refresh"),
    });
  });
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

  it("fails vault check when a stale lock or pending transaction exists", () => {
    const vaultDir = path.join(home, ".hey-hi-hello/vault");
    fs.mkdirSync(path.join(vaultDir, ".vault-lock"), { recursive: true });
    const stale = runDoctor({ homeDir: home }).checks.find((c) => c.name === "vault manifest");
    expect(stale?.status).toBe("fail");
    expect(stale?.detail).toContain("vault recover");

    fs.rmdirSync(path.join(vaultDir, ".vault-lock"));
    fs.writeFileSync(path.join(vaultDir, ".transaction.json"), "{}");
    const pending = runDoctor({ homeDir: home }).checks.find((c) => c.name === "vault manifest");
    expect(pending?.status).toBe("fail");
    expect(pending?.detail).toContain("unfinished transaction");
  });

  it("reports unreadable entry skills as fail instead of crashing", () => {
    fs.mkdirSync(path.join(home, ".claude/skills/hey-hi-hello/SKILL.md"), { recursive: true });
    const report = runDoctor({ homeDir: home });
    const check = report.checks.find((entry) => entry.name === "entry skill");
    expect(check?.status).toBe("fail");
    expect(check?.detail).toContain("unreadable entry skill");
  });
});

describe("doctor config reporting", () => {
  it("distinguishes offline routing from both explicit network commands", () => {
    withoutConfigEnv(() => {
      const report = runDoctor({ homeDir: home });
      const privacy = report.checks.find((check) => check.name === "privacy");
      expect(privacy?.status).toBe("ok");
      expect(privacy?.detail).toContain("update");
      expect(privacy?.detail).toContain("model install --yes");
    });
  });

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
