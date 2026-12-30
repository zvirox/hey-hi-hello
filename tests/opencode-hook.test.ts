import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { PassThrough } from "node:stream";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  native?: { list: () => unknown; handlers: Map<string, (event: unknown) => void> },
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
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  runInNewContext(source, {
    exports,
    process,
    setTimeout,
    clearTimeout,
    require: (name: string) =>
      name === "@opencode/plugin"
        ? { Plugin: { define: (definition: unknown) => definition } }
        : name === "node:child_process"
          ? { execFile }
          : createRequire(import.meta.url)(name),
  });
  const plugin = exports.default as {
    setup(ctx: {
      location: { directory: string };
      session: { hook(name: string, handler: (event: PromptEvent) => Promise<void>): void };
    }): Promise<void>;
  };
  await plugin.setup({
    ...(native && {
      skill: { list: native.list },
      tool: {
        hook: (name: string, handler: (event: unknown) => void) =>
          native.handlers.set(name, handler),
      },
    }),
    location: { directory },
    session: { hook: (name, handler) => void handlers.set(name, handler) },
  });
  const hook = handlers.get("prompt");
  if (hook === undefined) throw new Error("The plugin did not register a prompt hook");
  return hook;
}

describe("renderOpenCodePlugin", () => {
  it("appends hook output using the OpenCode session location and ID", async () => {
    const hook = await registerPromptHook(home, (input) => ({
      stdout: JSON.stringify({ text: input, candidates: [] }),
    }));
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

  it("keeps the existing plugin intact when staging the update fails", () => {
    const first = installOpenCodeHook(home, ["hey-hi-hello"], "");
    const dir = first.path;
    const before = fs.readFileSync(path.join(dir, "index.ts"), "utf8");
    const write = fs.writeFileSync;
    vi.spyOn(fs, "writeFileSync").mockImplementation((file, data, opts) => {
      if (String(file).endsWith("index.ts")) throw new Error("ENOSPC");
      return write(file, data, opts);
    });
    try {
      expect(() => installOpenCodeHook(home, ["node", "/new/cli.js"], "")).toThrow("ENOSPC");
      expect(fs.readFileSync(path.join(dir, "index.ts"), "utf8")).toBe(before);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("honors an XDG config home override", () => {
    const xdg = path.join(home, "xdg");
    expect(opencodePluginDir(home, xdg)).toBe(path.join(xdg, "opencode/plugins/hey-hi-hello"));

    const change = installOpenCodeHook(home, ["hey-hi-hello"], xdg);
    expect(change.path).toBe(path.join(xdg, "opencode/plugins/hey-hi-hello"));
    expect(fs.existsSync(path.join(change.path, "index.ts"))).toBe(true);
  });
});

describe("OpenCode native skill evidence", () => {
  async function setup(catalog?: { id: string; path: string }[]) {
    const skill = { id: "quasar", path: path.join(home, "quasar", "SKILL.md") };
    const handlers = new Map<string, (event: unknown) => void>();
    const hook = await registerPromptHook(
      home,
      () => ({ stdout: JSON.stringify({ text: "read file", candidates: [skill] }) }),
      { handlers, list: () => ({ data: catalog ?? [skill] }) },
    );
    const prompt = { sessionID: "s1", prompt: { text: "measure quasar" } };
    await hook(prompt);
    const call = {
      tool: "skill",
      sessionID: "s1",
      messageID: "m1",
      id: "c1",
      input: { id: "quasar" },
    };
    const directory = path.dirname(skill.path);
    const result = () => ({
      ...call,
      status: "completed",
      result: {
        output: {
          directory,
          content:
            '<skill_content name="quasar">\n# Skill: quasar\n\nSynthetic instructions\n</skill_content>',
        },
        metadata: { name: "quasar", directory, truncated: false },
      },
    });
    const onRequest = handlers.get("execute.before");
    const onResult = handlers.get("execute.after");
    if (!onRequest || !onResult) throw new Error("Missing native tool observer");
    return {
      hook,
      prompt,
      call,
      result,
      onRequest,
      onResult,
    };
  }

  it("requires a paired host invocation and reports one load in tool metadata", async () => {
    const { prompt, call, result, onRequest, onResult } = await setup();
    expect(prompt.prompt.text).toContain("native skill tool");
    expect(prompt.prompt.text).not.toContain("verified");
    onRequest(call);
    const completed = result();
    onResult(completed);
    expect(completed.result.metadata).toMatchObject({
      name: "quasar",
      heyHiHello: {
        skillId: "quasar",
        activation: [
          { state: "discovered" },
          { state: "selected" },
          { state: "invocation_requested" },
          {
            state: "loaded_verified",
            evidence: "skill_tool_result",
            timestamp: expect.any(String),
          },
        ],
      },
    });
    const replay = result();
    onResult(replay);
    expect(replay.result.metadata).not.toHaveProperty("heyHiHello");
  });
  it("falls back to the file hint for a shadowed native ID", async () => {
    const { prompt, call, result, onRequest, onResult } = await setup([
      { id: "quasar", path: path.join(home, "other", "SKILL.md") },
    ]);
    expect(prompt.prompt.text).toBe("measure quasar\n\nread file");
    onRequest(call);
    const completed = result();
    onResult(completed);
    expect(completed.result.metadata).not.toHaveProperty("heyHiHello");
  });
  it.each([
    "no-before",
    "wrong-session",
    "wrong-call",
    "wrong-message",
    "wrong-tool",
    "wrong-input",
    "error",
    "directory",
    "empty-output",
    "empty-wrapper",
    "header-only",
    "truncated",
    "new-prompt",
  ])("never verifies %s", async (kind) => {
    const { hook, call, result, onRequest, onResult } = await setup();
    if (kind !== "no-before") onRequest(call);
    const event = result();
    switch (kind) {
      case "wrong-session":
        event.sessionID = "s2";
        break;
      case "wrong-call":
        event.id = "c2";
        break;
      case "wrong-message":
        event.messageID = "m2";
        break;
      case "wrong-tool":
        event.tool = "read";
        break;
      case "wrong-input":
        event.input = { id: "other" };
        break;
      case "error":
        event.status = "error";
        break;
      case "directory":
        event.result.metadata.directory = home;
        break;
      case "empty-output":
        event.result.output.content = "";
        break;
      case "empty-wrapper":
        event.result.output.content = '<skill_content name="quasar">  </skill_content>';
        break;
      case "header-only":
        event.result.output.content =
          '<skill_content name="quasar">\n# Skill: quasar\n\nBase directory for this skill: /tmp\n</skill_content>';
        break;
      case "truncated":
        event.result.metadata.truncated = true;
        break;
      case "new-prompt":
        await hook({ sessionID: call.sessionID, prompt: { text: "next turn" } });
        break;
    }
    onResult(event);
    expect(JSON.stringify(event)).not.toContain("loaded_verified");
  });
});
