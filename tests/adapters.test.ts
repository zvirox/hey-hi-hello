import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AGENT_ADAPTERS, HOOK_ADAPTER_LIST, getAgentAdapter } from "../src/adapters/index.js";
import { cleanup, makeTempDir } from "./helpers.js";

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-adapters-");
});

afterEach(() => {
  cleanup(home);
});

describe("agent adapter registry", () => {
  it("registers exactly the four hook-capable agents, in display order", () => {
    expect(HOOK_ADAPTER_LIST.map((adapter) => adapter.id)).toEqual([
      "claude",
      "codex",
      "opencode",
      "antigravity",
    ]);
    expect(Object.keys(AGENT_ADAPTERS).sort()).toEqual([
      "antigravity",
      "claude",
      "codex",
      "opencode",
    ]);
    for (const adapter of HOOK_ADAPTER_LIST) {
      expect(getAgentAdapter(adapter.id)).toBe(adapter);
    }
  });

  it("declares truthful capabilities per host contract", () => {
    expect(getAgentAdapter("claude").capabilities).toMatchObject({
      automatic: "command-stdout",
      manualFallback: "cli_directive",
      requiresTrustStep: false,
    });
    expect(getAgentAdapter("codex").capabilities).toMatchObject({
      automatic: "command-stdout",
      manualFallback: "cli_directive",
      requiresTrustStep: true,
    });
    expect(getAgentAdapter("opencode").capabilities).toMatchObject({
      automatic: "plugin-text-append",
      manualFallback: "cli_directive",
      requiresTrustStep: false,
    });
    expect(getAgentAdapter("antigravity").capabilities).toMatchObject({
      automatic: "command-json",
      manualFallback: "cli_directive",
      requiresTrustStep: false,
    });
    // No adapter implements direct_api; none may claim loaded_verified.
    for (const adapter of HOOK_ADAPTER_LIST) {
      expect(adapter.capabilities.automatic).not.toBe("direct_api");
    }
  });

  it("claude adapter installs, lists, and removes through the contract", () => {
    const adapter = getAgentAdapter("claude");
    expect(adapter.isInstalled(home)).toBe(false);
    expect(adapter.hasExistingHook(home)).toBe(false);

    const change = adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]);
    expect(change).toMatchObject({ status: "installed", agent: "claude" });
    expect(adapter.isInstalled(home)).toBe(true);
    expect(adapter.listCommands(home)).toEqual(["hey-hi-hello hook --agent claude"]);

    const removed = adapter.remove(home);
    expect(removed.status).toBe("removed");
    expect(adapter.isInstalled(home)).toBe(false);
  });

  it("codex adapter honors the hooks.json path and CODEX_HOME override", () => {
    const adapter = getAgentAdapter("codex");
    expect(adapter.hookPath(home)).toBe(path.join(home, ".codex/hooks.json"));
    expect(adapter.hookPath(home, { codexHome: "/custom/codex" })).toBe(
      path.join("/custom/codex/hooks.json"),
    );

    const change = adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]);
    expect(change).toMatchObject({ status: "installed", agent: "codex" });
    expect(adapter.listCommands(home)).toEqual(["hey-hi-hello hook --agent codex"]);
    expect(fs.existsSync(adapter.hookPath(home))).toBe(true);
  });

  it("opencode adapter installs the plugin package and reports foreign dirs as not ours", () => {
    const adapter = getAgentAdapter("opencode");
    expect(adapter.isInstalled(home)).toBe(false);
    expect(adapter.hasExistingHook(home)).toBe(false);

    const change = adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]);
    expect(change).toMatchObject({ status: "installed", agent: "opencode" });
    expect(adapter.isInstalled(home)).toBe(true);
    expect(adapter.hasExistingHook(home)).toBe(true);
    expect(adapter.listCommands(home)).toEqual([]);

    const removed = adapter.remove(home);
    expect(removed.status).toBe("removed");
    expect(adapter.isInstalled(home)).toBe(false);
  });

  it("antigravity adapter installs into ~/.gemini/config/hooks.json preserving foreign hooks", () => {
    const adapter = getAgentAdapter("antigravity");
    expect(adapter.hookPath(home)).toBe(path.join(home, ".gemini/config/hooks.json"));
    expect(adapter.isInstalled(home)).toBe(false);

    const hooksPath = adapter.hookPath(home);
    fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
    fs.writeFileSync(
      hooksPath,
      JSON.stringify(
        {
          "my-linter": {
            PostToolUse: [{ type: "command", command: "./lint.sh" }],
          },
          "hey-hi-hello": {
            SessionStart: [{ type: "command", command: "./session.sh" }],
          },
        },
        null,
        2,
      ),
    );

    const change = adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]);
    expect(change).toMatchObject({ status: "installed", agent: "antigravity" });
    expect(adapter.listCommands(home)).toEqual(["hey-hi-hello hook --agent antigravity"]);

    const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Record<
      string,
      Record<string, unknown>
    >;
    expect(parsed["my-linter"]).toBeDefined();
    expect(parsed["hey-hi-hello"]?.SessionStart).toBeDefined();
    expect(parsed["hey-hi-hello"]?.PreInvocation).toEqual([
      { type: "command", command: "hey-hi-hello hook --agent antigravity", timeout: 10 },
    ]);

    // Idempotent, then removal keeps the foreign entries.
    expect(adapter.install(home, "hey-hi-hello", ["hey-hi-hello"]).status).toBe("unchanged");
    expect(adapter.remove(home).status).toBe("removed");
    const after = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Record<string, unknown>;
    expect(after["my-linter"]).toBeDefined();
    expect((after["hey-hi-hello"] as Record<string, unknown>).PreInvocation).toBeUndefined();
    expect((after["hey-hi-hello"] as Record<string, unknown>).SessionStart).toBeDefined();
    expect(adapter.isInstalled(home)).toBe(false);
  });
});
