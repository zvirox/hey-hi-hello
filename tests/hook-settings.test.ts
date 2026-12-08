import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  HookSettingsError,
  codexHooksPath,
  installClaudeHook,
  installCodexHook,
  isOurHookCommand,
  removeClaudeHook,
  removeCodexHook,
} from "../src/hook-settings.js";
import { cleanup, makeTempDir } from "./helpers.js";

interface TestHookGroup {
  hooks?: Array<{ command?: string }>;
  [key: string]: unknown;
}
interface TestSettings {
  hooks?: Record<string, TestHookGroup[]>;
  [key: string]: unknown;
}

let root: string;
let settingsPath: string;

beforeEach(() => {
  root = makeTempDir("hhh-hook-");
  settingsPath = path.join(root, ".claude/settings.json");
});

afterEach(() => {
  cleanup(root);
});

function readSettings(): TestSettings {
  return JSON.parse(fs.readFileSync(settingsPath, "utf8")) as TestSettings;
}

function hookCommands(): string[] {
  return (readSettings().hooks?.UserPromptSubmit ?? []).flatMap((group) =>
    (group.hooks ?? []).map((hook) => hook.command ?? ""),
  );
}

function backups(): string[] {
  try {
    return fs
      .readdirSync(path.dirname(settingsPath))
      .filter((file) => file.includes(".bak-"))
      .sort();
  } catch {
    return [];
  }
}

describe("isOurHookCommand", () => {
  it("recognizes both invocation forms and nothing else", () => {
    expect(isOurHookCommand("hey-hi-hello hook")).toBe(true);
    expect(isOurHookCommand('node "/opt/hey-hi-hello/dist/cli.js" hook')).toBe(true);
    expect(isOurHookCommand("hey-hi-hello hook --agent antigravity")).toBe(true);
    expect(isOurHookCommand('hey-hi-hello rank "design"')).toBe(false);
    expect(isOurHookCommand("other-tool hook")).toBe(false);
  });
});

describe("installClaudeHook", () => {
  it("creates a private settings file when none exists", () => {
    const change = installClaudeHook(settingsPath, "hey-hi-hello hook");

    expect(change.status).toBe("installed");
    expect(change.backupPath).toBeUndefined();
    expect(hookCommands()).toEqual(["hey-hi-hello hook"]);
    // Windows chmod only models the read-only bit, so the exact mode is POSIX-only.
    if (process.platform === "win32") {
      expect(fs.existsSync(settingsPath)).toBe(true);
    } else {
      expect(fs.statSync(settingsPath).mode & 0o777).toBe(0o600);
    }
  });

  it("merges into existing settings, keeps their shape, and backs the file up", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    const original = `${JSON.stringify(
      {
        model: "opus",
        hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "other-tool run" }] }] },
      },
      null,
      4,
    )}\n`;
    fs.writeFileSync(settingsPath, original);

    const change = installClaudeHook(settingsPath, "hey-hi-hello hook");

    expect(change.status).toBe("installed");
    expect(change.backupPath).toBeDefined();
    expect(fs.readFileSync(change.backupPath ?? "", "utf8")).toBe(original);
    expect(readSettings().model).toBe("opus");
    expect(hookCommands()).toEqual(["other-tool run", "hey-hi-hello hook"]);

    const written = fs.readFileSync(settingsPath, "utf8");
    expect(written).toContain('\n    "model"');
    expect(written.endsWith("\n")).toBe(true);
  });

  it("is idempotent and writes no extra backup when nothing changes", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, `${JSON.stringify({ model: "opus" }, null, 2)}\n`);

    expect(installClaudeHook(settingsPath, "hey-hi-hello hook").status).toBe("installed");
    const before = fs.readFileSync(settingsPath, "utf8");
    const second = installClaudeHook(settingsPath, "hey-hi-hello hook");

    expect(second.status).toBe("unchanged");
    expect(second.backupPath).toBeUndefined();
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
    expect(backups()).toHaveLength(1);
  });

  it("updates a stale command in place instead of adding another entry", () => {
    installClaudeHook(settingsPath, "hey-hi-hello hook");
    const change = installClaudeHook(settingsPath, 'node "/new/hey-hi-hello/dist/cli.js" hook');

    expect(change.status).toBe("updated");
    expect(hookCommands()).toEqual(['node "/new/hey-hi-hello/dist/cli.js" hook']);
  });

  it("collapses duplicate entries of ours", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          hooks: {
            UserPromptSubmit: [
              {
                hooks: [
                  { type: "command", command: "hey-hi-hello hook" },
                  { type: "command", command: "hey-hi-hello hook" },
                ],
              },
            ],
          },
        },
        null,
        2,
      ),
    );

    expect(installClaudeHook(settingsPath, "hey-hi-hello hook").status).toBe("updated");
    expect(hookCommands()).toEqual(["hey-hi-hello hook"]);
  });
});

describe("removeClaudeHook", () => {
  it("removes only our entry and reports absent the second time", () => {
    installClaudeHook(settingsPath, "hey-hi-hello hook");

    expect(removeClaudeHook(settingsPath).status).toBe("removed");
    expect(readSettings().hooks).toBeUndefined();
    expect(removeClaudeHook(settingsPath).status).toBe("absent");
  });

  it("keeps other hooks and other events", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          hooks: {
            UserPromptSubmit: [{ hooks: [{ type: "command", command: "other-tool run" }] }],
            Notification: [{ hooks: [{ type: "command", command: "notify-send hi" }] }],
          },
        },
        null,
        2,
      ),
    );
    installClaudeHook(settingsPath, "hey-hi-hello hook");

    expect(removeClaudeHook(settingsPath).status).toBe("removed");
    expect(hookCommands()).toEqual(["other-tool run"]);
    expect(readSettings().hooks?.Notification).toBeDefined();
  });

  it("does not touch a file with no hook of ours", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    const original = `${JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ command: "other-tool run" }] }] } }, null, 2)}\n`;
    fs.writeFileSync(settingsPath, original);

    expect(removeClaudeHook(settingsPath).status).toBe("absent");
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(original);
    expect(backups()).toHaveLength(0);
  });
});

describe("settings safety", () => {
  it("writes through a symlinked settings file without replacing the link", () => {
    const realDir = path.join(root, "dotfiles");
    fs.mkdirSync(realDir, { recursive: true });
    const realFile = path.join(realDir, "claude-settings.json");
    fs.writeFileSync(realFile, `${JSON.stringify({ model: "opus" }, null, 2)}\n`);
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.symlinkSync(realFile, settingsPath);

    expect(installClaudeHook(settingsPath, "hey-hi-hello hook").status).toBe("installed");

    expect(fs.lstatSync(settingsPath).isSymbolicLink()).toBe(true);
    const target = JSON.parse(fs.readFileSync(realFile, "utf8")) as TestSettings;
    expect(target.model).toBe("opus");
    expect(target.hooks?.UserPromptSubmit?.[0]?.hooks?.[0]?.command).toBe("hey-hi-hello hook");
  });

  it("refuses invalid JSON and leaves the file untouched", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, "{oops");

    expect(() => installClaudeHook(settingsPath, "hey-hi-hello hook")).toThrow(HookSettingsError);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe("{oops");
    expect(backups()).toHaveLength(0);
  });

  it("removes the backup again when the write itself fails", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    const original = `${JSON.stringify({ model: "opus" }, null, 2)}\n`;
    fs.writeFileSync(settingsPath, original);
    // Block the temp file the atomic write uses, so the backup is created
    // but the update fails. A backup must not outlive an unchanged file.
    fs.mkdirSync(`${settingsPath}.${process.pid}.tmp`, { recursive: true });

    expect(() => installClaudeHook(settingsPath, "hey-hi-hello hook")).toThrow();
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(original);
    expect(backups()).toHaveLength(0);
  });

  it("refuses a malformed hooks section instead of replacing it", () => {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify({ hooks: { UserPromptSubmit: {} } }));

    expect(() => installClaudeHook(settingsPath, "hey-hi-hello hook")).toThrow(/must be an array/);
    expect(JSON.parse(fs.readFileSync(settingsPath, "utf8"))).toEqual({
      hooks: { UserPromptSubmit: {} },
    });
  });
});

describe("codex hooks.json", () => {
  const codexPath = (): string => path.join(root, ".codex/hooks.json");

  const codexCommands = (): string[] => {
    const parsed = JSON.parse(fs.readFileSync(codexPath(), "utf8")) as TestSettings;
    return (parsed.hooks?.UserPromptSubmit ?? []).flatMap((group) =>
      (group.hooks ?? []).map((hook) => hook.command ?? ""),
    );
  };

  const codexBackups = (): string[] => {
    try {
      return fs
        .readdirSync(path.dirname(codexPath()))
        .filter((file) => file.includes(".bak-"))
        .sort();
    } catch {
      return [];
    }
  };

  it("installs, merges, backs up, is idempotent, and removes", () => {
    fs.mkdirSync(path.dirname(codexPath()), { recursive: true });
    const original = `${JSON.stringify(
      {
        hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "other-tool run" }] }] },
      },
      null,
      2,
    )}\n`;
    fs.writeFileSync(codexPath(), original);

    const change = installCodexHook(codexPath(), "hey-hi-hello hook");
    expect(change).toMatchObject({ status: "installed", agent: "codex" });
    expect(codexCommands()).toEqual(["other-tool run", "hey-hi-hello hook"]);
    expect(codexBackups()).toHaveLength(1);
    expect(
      fs.readFileSync(path.join(path.dirname(codexPath()), codexBackups()[0] ?? ""), "utf8"),
    ).toBe(original);

    expect(installCodexHook(codexPath(), "hey-hi-hello hook")).toMatchObject({
      status: "unchanged",
      agent: "codex",
    });

    expect(removeCodexHook(codexPath())).toMatchObject({ status: "removed", agent: "codex" });
    expect(codexCommands()).toEqual(["other-tool run"]);
    expect(removeCodexHook(codexPath())).toMatchObject({ status: "absent", agent: "codex" });
  });

  it("refuses invalid JSON and leaves the file untouched", () => {
    fs.mkdirSync(path.dirname(codexPath()), { recursive: true });
    fs.writeFileSync(codexPath(), "{oops");

    expect(() => installCodexHook(codexPath(), "hey-hi-hello hook")).toThrow(HookSettingsError);
    expect(fs.readFileSync(codexPath(), "utf8")).toBe("{oops");
    expect(codexBackups()).toHaveLength(0);
  });

  it("resolves the hooks path from CODEX_HOME or ~/.codex", () => {
    expect(codexHooksPath("/home/x", "/codex-home")).toBe(path.join("/codex-home", "hooks.json"));
    expect(codexHooksPath("/home/x", "")).toBe(path.join("/home/x", ".codex/hooks.json"));
  });
});
