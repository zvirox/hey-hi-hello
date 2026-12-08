import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { runInNewContext } from "node:vm";
import ts from "typescript";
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

async function registerPromptHook(
  directory: string,
  runCli: (input: string) => { error?: Error; stdout?: string },
) {
  type PromptEvent = { sessionID: string; prompt: { text: string } };
  const handlers = new Map<string, (event: PromptEvent) => Promise<void>>();
  const exports: Record<string, unknown> = {};
  const execFile = (
    _command: string,
    _args: string[],
    _options: object,
    callback: (error: Error | null, stdout: string) => void,
  ) => {
    const stdin = new PassThrough().setEncoding("utf8");
    let input = "";
    stdin.on("data", (chunk: string) => {
      input += chunk;
    });
    stdin.on("end", () => {
      const result = runCli(input);
      callback(result.error ?? null, result.stdout ?? "");
    });
    return { stdin };
  };
  const source = ts.transpileModule(renderOpenCodePlugin(["hey-hi-hello"]), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(source, {
    exports,
    process,
    require: (name: string) =>
      name === "@opencode/plugin"
        ? { Plugin: { define: (definition: unknown) => definition } }
        : { execFile },
  });
  const plugin = exports.default as {
    setup(ctx: {
      location: { directory: string };
      session: { hook(name: string, handler: (event: PromptEvent) => Promise<void>): void };
    }): Promise<void>;
  };
  await plugin.setup({
    location: { directory },
    session: { hook: (name, handler) => void handlers.set(name, handler) },
  });
  const hook = handlers.get("prompt");
  if (hook === undefined) throw new Error("The plugin did not register a prompt hook");
  return hook;
}

describe("renderOpenCodePlugin", () => {
  it("appends hook output using the OpenCode session location and ID", async () => {
    const hook = await registerPromptHook(home, (input) => ({ stdout: input }));
    const event = { sessionID: "ses_test", prompt: { text: "Route this project task" } };
    await hook(event);

    const [text, payload] = event.prompt.text.split("\n\n");
    expect(text).toBe("Route this project task");
    expect(JSON.parse(payload ?? "{}")).toEqual({
      hook_event_name: "UserPromptSubmit",
      prompt: "Route this project task",
      cwd: home,
      session_id: "ses_test",
    });
  });

  it("skips blank prompts and prompts with an existing routing hint", async () => {
    const hook = await registerPromptHook(home, () => ({ stdout: "unexpected extra hint" }));
    const prompts = ["  ", "Relevant skills for this task (read before starting):"];
    for (const text of prompts) {
      const event = { sessionID: "ses_test", prompt: { text } };
      await hook(event);
      expect(event.prompt.text).toBe(text);
    }
  });

  it("leaves the prompt intact when the hook command fails", async () => {
    const hook = await registerPromptHook(home, () => ({
      error: new Error("hook command failed"),
      stdout: "partial hint",
    }));
    const event = { sessionID: "ses_test", prompt: { text: "Route this project task" } };
    await hook(event);

    expect(event.prompt.text).toBe("Route this project task");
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
