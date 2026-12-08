import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  installOpenCodeHook,
  opencodePluginDir,
  removeOpenCodeHook,
  renderOpenCodePlugin,
} from "../src/opencode-hook.js";
import { cleanup, makeTempDir } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-opencode-hook-");
});

afterEach(() => {
  cleanup(home);
});

describe("renderOpenCodePlugin", () => {
  it("renders a fail-silent prompt-admission plugin for the given command", () => {
    const source = renderOpenCodePlugin(["node", "/some/path/cli.js"]);

    expect(source).toContain('id: "hey-hi-hello"');
    expect(source).toContain('ctx.session.hook("prompt"');
    expect(source).toContain(JSON.stringify(["node", "/some/path/cli.js"]));
    expect(source).toContain("UserPromptSubmit");
    expect(source).toContain("session_id");
    expect(source).toContain("sessionID");
    expect(source).toContain("Relevant skills for this task (read before starting):");
    expect(source).toContain("event.prompt.text");
  });
});

describe("opencode plugin install/remove", () => {
  it("installs both files, is idempotent, and removes by renaming aside", () => {
    const change = installOpenCodeHook(home, ["hey-hi-hello"], "");
    expect(change).toMatchObject({ status: "installed", agent: "opencode" });

    const dir = opencodePluginDir(home, "");
    expect(dir).toBe(path.join(home, ".config/opencode/plugins/hey-hi-hello"));
    expect(fs.existsSync(path.join(dir, "index.ts"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(true);

    const again = installOpenCodeHook(home, ["hey-hi-hello"], "");
    expect(again.status).toBe("unchanged");
    expect(again.backupPath).toBeUndefined();

    const removed = removeOpenCodeHook(home, "");
    expect(removed).toMatchObject({ status: "removed", agent: "opencode" });
    expect(fs.existsSync(dir)).toBe(false);
    expect(removed.backupPath).toBeDefined();
    expect(fs.existsSync(path.join(removed.backupPath ?? "", "index.ts"))).toBe(true);

    expect(removeOpenCodeHook(home, "")).toMatchObject({ status: "absent" });
  });

  it("backs up a foreign plugin directory instead of clobbering it", () => {
    const dir = opencodePluginDir(home, "");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.ts"), "// someone else's plugin\n");

    const change = installOpenCodeHook(home, ["hey-hi-hello"], "");

    expect(change.status).toBe("updated");
    expect(change.backupPath).toBeDefined();
    expect(fs.readFileSync(path.join(change.backupPath ?? "", "index.ts"), "utf8")).toBe(
      "// someone else's plugin\n",
    );
    expect(fs.readFileSync(path.join(dir, "index.ts"), "utf8")).toContain('id: "hey-hi-hello"');
  });

  it("honors an XDG config home override", () => {
    const xdg = path.join(home, "xdg");
    expect(opencodePluginDir(home, xdg)).toBe(path.join(xdg, "opencode/plugins/hey-hi-hello"));

    const change = installOpenCodeHook(home, ["hey-hi-hello"], xdg);
    expect(change.path).toBe(path.join(xdg, "opencode/plugins/hey-hi-hello"));
    expect(fs.existsSync(path.join(change.path, "index.ts"))).toBe(true);
  });
});
