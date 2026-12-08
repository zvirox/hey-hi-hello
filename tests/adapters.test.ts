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
  it("registers exactly the three hook-capable agents, in display order", () => {
    expect(HOOK_ADAPTER_LIST.map((adapter) => adapter.id)).toEqual(["claude", "codex", "opencode"]);
    expect(Object.keys(AGENT_ADAPTERS).sort()).toEqual(["claude", "codex", "opencode"]);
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
    expect(adapter.listCommands(home)).toEqual(["hey-hi-hello hook"]);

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
    expect(adapter.listCommands(home)).toEqual(["hey-hi-hello hook"]);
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
});
