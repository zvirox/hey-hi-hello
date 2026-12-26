import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hookStatePath } from "../src/hook-state.js";
import {
  buildActivation,
  buildHookContext,
  formatAntigravityOutput,
  isTrivialPrompt,
  parseAntigravityHookEvent,
  parseHookEvent,
} from "../src/hook.js";
import { cleanup, makeTempDir, withoutConfigEnv, writeSkill } from "./helpers.js";

const PROMPT = "design an accessible settings dashboard";
const PROMPT_2 = "build accessible dashboards for settings screens";

let home: string;
let savedHome: string | undefined;
let savedUserProfile: string | undefined;

beforeEach(() => {
  home = makeTempDir("hhh-hook-session-");
  savedHome = process.env.HOME;
  savedUserProfile = process.env.USERPROFILE;
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  writeSkill(
    home,
    ".agents/skills/frontend-ui",
    "name: frontend-ui\ndescription: design accessible dashboards and settings screens",
  );
});

afterEach(() => {
  if (savedHome === undefined) Reflect.deleteProperty(process.env, "HOME");
  else process.env.HOME = savedHome;
  if (savedUserProfile === undefined) Reflect.deleteProperty(process.env, "USERPROFILE");
  else process.env.USERPROFILE = savedUserProfile;
  cleanup(home);
});

function withHome<T>(run: () => T): T {
  return withoutConfigEnv(run);
}

describe("short hook prompts", () => {
  it("routes a standalone review request when a skill matches", () => {
    writeSkill(home, ".agents/skills/review", "name: review\ndescription: review code and diffs");
    expect(withHome(() => buildHookContext("Review!", home))).toContain("- review —");
  });

  it.each(["hello", "thanks", "okay", "go ahead", "/review", "!test", "ready"])(
    "ignores %s",
    (prompt) => expect(isTrivialPrompt(prompt)).toBe(true),
  );
});

describe("parseHookEvent session id", () => {
  it("captures a sane session_id and ignores junk", () => {
    const base = { hook_event_name: "UserPromptSubmit", prompt: PROMPT, cwd: home };
    expect(parseHookEvent(JSON.stringify({ ...base, session_id: "ses-123" }))?.sessionId).toBe(
      "ses-123",
    );
    expect(parseHookEvent(JSON.stringify({ ...base, session_id: "  ses-pad  " }))?.sessionId).toBe(
      "ses-pad",
    );
    expect(parseHookEvent(JSON.stringify({ ...base, session_id: 42 }))?.sessionId).toBeUndefined();
    expect(
      parseHookEvent(JSON.stringify({ ...base, session_id: "x".repeat(201) }))?.sessionId,
    ).toBeUndefined();
    expect(parseHookEvent(JSON.stringify(base))?.sessionId).toBeUndefined();
  });
});

describe("session-scoped routing state", () => {
  it("suppresses an identical prompt re-admitted in the same session", () => {
    withHome(() => {
      const first = buildHookContext(PROMPT, home, "ses-1");
      expect(first).toContain("frontend-ui");
      expect(buildHookContext(PROMPT, home, "ses-1")).toBe("");
      // A different prompt in the same session still routes.
      expect(buildHookContext(PROMPT_2, home, "ses-1")).toContain("frontend-ui");
      // The same prompt in a different session routes again.
      expect(buildHookContext(PROMPT, home, "ses-2")).toContain("frontend-ui");
    });
  });

  it("keeps legacy stateless behavior without a session id", () => {
    withHome(() => {
      expect(buildHookContext(PROMPT, home)).toContain("frontend-ui");
      expect(buildHookContext(PROMPT, home)).toContain("frontend-ui");
    });
  });

  it("keeps the cap when a caller deliberately retries a prompt", () => {
    const config = writeHookConfig("hooks:\n  session_max_injections: 2\n");
    const saved = process.env.HEY_HI_HELLO_CONFIG;
    process.env.HEY_HI_HELLO_CONFIG = config;
    try {
      expect(buildActivation(PROMPT, home, "retry", "codex").skillIds).toContain("frontend-ui");
      expect(buildActivation(PROMPT, home, "retry", "codex").skillIds).toEqual([]);
      expect(buildActivation(PROMPT, home, "retry", "codex", true).skillIds).toContain(
        "frontend-ui",
      );
      expect(buildActivation(PROMPT, home, "retry", "codex", true).skillIds).toEqual([]);
    } finally {
      if (saved === undefined) Reflect.deleteProperty(process.env, "HEY_HI_HELLO_CONFIG");
      else process.env.HEY_HI_HELLO_CONFIG = saved;
    }
  });

  it("separates the same session across hosts and workspace directories", () => {
    const other = path.join(home, "other");
    fs.mkdirSync(other);
    withHome(() => {
      expect(buildActivation(PROMPT, home, "shared", "codex").skillIds).toContain("frontend-ui");
      expect(buildActivation(PROMPT, home, "shared", "claude").skillIds).toContain("frontend-ui");
      expect(buildActivation(PROMPT, other, "shared", "codex").skillIds).toContain("frontend-ui");
      expect(buildActivation(PROMPT, home, "shared", "codex").skillIds).toEqual([]);
    });
  });

  it("shares the session between working directories in one checkout", () => {
    const project = path.join(home, "repo");
    const nested = path.join(project, "nested");
    fs.mkdirSync(path.join(project, ".git"), { recursive: true });
    fs.mkdirSync(nested);
    withHome(() => {
      expect(buildActivation(PROMPT, project, "checkout", "codex").skillIds).toContain(
        "frontend-ui",
      );
      expect(buildActivation(PROMPT, nested, "checkout", "codex").skillIds).toEqual([]);
    });
  });

  it("preserves corrupt state and gives the host an empty response", () => {
    withHome(() => {
      const file = hookStatePath(home, "ses-bad", home, "unknown");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "garbage{", { mode: 0o600 });

      expect(buildHookContext(PROMPT, home, "ses-bad")).toBe("");
      expect(fs.readFileSync(file, "utf8")).toBe("garbage{");
    });
  });

  it("records unique event IDs and keyed fingerprints without storing prompt text", () => {
    withHome(() => {
      expect(buildHookContext(PROMPT, home, "ses-ids")).toContain("frontend-ui");
      expect(buildHookContext(PROMPT_2, home, "ses-ids")).toContain("frontend-ui");

      const file = hookStatePath(home, "ses-ids", home, "unknown");
      const keyFile = path.join(home, ".hey-hi-hello", "hook-key");
      if (process.platform !== "win32") {
        expect(fs.statSync(file).mode & 0o777).toBe(0o600);
        expect(fs.statSync(keyFile).mode & 0o777).toBe(0o600);
      }
      const raw = fs.readFileSync(file, "utf8");
      expect(raw).not.toContain("dashboard");
      const { events } = JSON.parse(raw) as { events: Array<{ id: string; promptHash: string }> };
      expect(events).toHaveLength(2);
      const key = fs.readFileSync(keyFile);
      expect(key).toHaveLength(32);
      expect(new Set(events.map((event) => event.id)).size).toBe(2);
      expect(events[0]?.promptHash).toBe(
        createHmac("sha256", key)
          .update(JSON.stringify([path.basename(file), PROMPT]))
          .digest("hex"),
      );
    });
  });

  it("renews an expired session and avoids pruning a session with an active writer", () => {
    withHome(() => {
      expect(buildHookContext(PROMPT, home, "expiring")).toContain("frontend-ui");
      const file = hookStatePath(home, "expiring", home, "unknown");
      const state = JSON.parse(fs.readFileSync(file, "utf8")) as {
        version: number;
        events: Array<{ at: number }>;
      };
      const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      for (const event of state.events) event.at = old.getTime();
      fs.writeFileSync(file, JSON.stringify(state));
      fs.utimesSync(file, old, old);

      fs.mkdirSync(`${file}.lock`);
      expect(buildHookContext(PROMPT, home, "other-session")).toContain("frontend-ui");
      expect(fs.existsSync(file)).toBe(true);
      expect(buildHookContext(PROMPT, home, "expiring")).toBe("");
      fs.rmdirSync(`${file}.lock`);

      expect(buildHookContext(PROMPT, home, "expiring")).toContain("frontend-ui");
      expect(buildHookContext(PROMPT, home, "expiring")).toBe("");
    });
  });

  it("buildActivation reports the prompt_injection result shape", () => {
    withHome(() => {
      const result = buildActivation(PROMPT, home, "ses-shape");
      expect(result.mode).toBe("prompt_injection");
      expect(result.skillIds).toContain("frontend-ui");
      expect(result.text).toContain("frontend-ui");
    });
  });
});

function writeHookConfig(contents: string): string {
  const file = path.join(home, "hook-config.yaml");
  fs.writeFileSync(file, contents);
  return file;
}

function runHookProcess(input: string, config: string, ...extraArgs: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.resolve("dist/cli.js"), "hook", "--agent", "codex", ...extraArgs],
      {
        env: { ...process.env, VITEST: "", HEY_HI_HELLO_CONFIG: config },
        stdio: "pipe",
      },
    );
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0 || errors) reject(new Error(`Hook exited ${code}: ${errors}`));
      else resolve(output);
    });
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}

function submit(prompt: string, session: string): string {
  return JSON.stringify({ prompt, session_id: session, cwd: home });
}

describe("hook subprocess state", () => {
  it("admits one of several concurrent copies of the same prompt", async () => {
    const config = writeHookConfig("{}");
    const results = await Promise.all(
      Array.from({ length: 6 }, () => runHookProcess(submit(PROMPT, "same"), config)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toContain("frontend-ui");
    expect(await runHookProcess(submit(PROMPT, "same"), config, "--retry")).toContain(
      "frontend-ui",
    );
  });

  it("enforces the cap across concurrent distinct matching prompts", async () => {
    const config = writeHookConfig("hooks:\n  session_max_injections: 2\n");
    const results = await Promise.all(
      [PROMPT, PROMPT_2, `${PROMPT} please`, `${PROMPT} now`].map((prompt) =>
        runHookProcess(submit(prompt, "cap"), config),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(2);
    expect(await runHookProcess(submit(PROMPT, "cap"), config, "--retry")).toBe("");
  });

  it("reports a budget refusal only in opt-in diagnostics", async () => {
    const config = writeHookConfig(
      "hooks:\n  diagnostics: true\nranking:\n  max_context_tokens: 1\n",
    );
    expect(await runHookProcess(submit(PROMPT, "budget"), config)).toBe("");
    const diagnostic = JSON.parse(
      fs.readFileSync(path.join(home, ".hey-hi-hello/hook-diagnostics.json"), "utf8"),
    );
    expect(diagnostic.outcome).toBe("token_budget");
    expect(diagnostic.activation[0]).toMatchObject({ state: "skipped", evidence: "token_budget" });
  });

  it("records only opt-in diagnostic data in a private file and keeps errors silent", async () => {
    const diagnostic = path.join(home, ".hey-hi-hello", "hook-diagnostics.json");
    const disabled = writeHookConfig("{}");
    expect(await runHookProcess(submit(PROMPT, "silent"), disabled)).toContain("frontend-ui");
    expect(fs.existsSync(diagnostic)).toBe(false);

    const enabled = writeHookConfig("hooks:\n  diagnostics: true\n");
    expect(await runHookProcess(submit(PROMPT, "private-session"), enabled)).toContain(
      "frontend-ui",
    );
    const text = fs.readFileSync(diagnostic, "utf8");
    expect(JSON.parse(text)).toEqual({
      version: 1,
      agent: "codex",
      outcome: "injected",
      durationMs: expect.any(Number),
      skillIds: ["frontend-ui"],
      activation: [
        { state: "discovered", evidence: "inventory", timestamp: expect.any(String) },
        { state: "selected", evidence: "ranking", timestamp: expect.any(String) },
        { state: "not_verifiable", evidence: "prompt_hint", timestamp: expect.any(String) },
      ],
    });
    expect(text).not.toContain("private-session");
    expect(text).not.toContain(PROMPT);
    if (process.platform !== "win32") expect(fs.statSync(diagnostic).mode & 0o777).toBe(0o600);

    expect(await runHookProcess("{malformed private input", enabled)).toBe("");
    expect(JSON.parse(fs.readFileSync(diagnostic, "utf8"))).toMatchObject({
      outcome: "error",
      activation: [{ state: "failed", evidence: "error" }],
      errorCategory: "invalid_input",
      skillIds: [],
    });
    expect(fs.readFileSync(diagnostic, "utf8")).not.toContain("private input");
  });

  it("keeps unauthorized skills out when strict trust is enabled", async () => {
    const config = writeHookConfig("safety:\n  strict_trust: true\n");
    expect(await runHookProcess(submit(PROMPT, "strict"), config)).toBe("");
  });

  it("does not follow a linked session state directory", async () => {
    const config = writeHookConfig("hooks:\n  diagnostics: true\n");
    const outside = makeTempDir("hhh-hook-outside-");
    try {
      const state = path.join(home, ".hey-hi-hello");
      fs.mkdirSync(state);
      fs.symlinkSync(outside, path.join(state, "hook-state"), "junction");
      expect(await runHookProcess(submit(PROMPT, "linked"), config)).toBe("");
      expect(fs.readdirSync(outside)).toEqual([]);
      expect(
        JSON.parse(fs.readFileSync(path.join(state, "hook-diagnostics.json"), "utf8")),
      ).toMatchObject({
        outcome: "state_unavailable",
        errorCategory: "state_unavailable",
      });
    } finally {
      cleanup(outside);
    }
  });
});

describe("antigravity hook contract", () => {
  it("parses a PreInvocation event (lastUserInput + conversationId)", () => {
    const event = parseAntigravityHookEvent(
      JSON.stringify({
        hookEventName: "PreInvocation",
        invocationNum: 0,
        lastUserInput: PROMPT,
        cwd: home,
        conversationId: "conv-1",
      }),
    );
    expect(event?.prompt).toBe(PROMPT);
    expect(event?.sessionId).toBe("conv-1");
  });

  it("ignores other events and falls back to a prompt field", () => {
    expect(
      parseAntigravityHookEvent(
        JSON.stringify({ hookEventName: "Stop", lastUserInput: PROMPT, cwd: home }),
      ),
    ).toBeNull();
    const event = parseAntigravityHookEvent(JSON.stringify({ prompt: PROMPT, cwd: home }));
    expect(event?.prompt).toBe(PROMPT);
  });

  it("formats hint text as injectSteps JSON and empty as {}", () => {
    const parsed = JSON.parse(formatAntigravityOutput("hint line\n")) as {
      injectSteps: Array<{ systemMessage: { systemMessage: string } }>;
    };
    expect(parsed.injectSteps[0]?.systemMessage.systemMessage).toBe("hint line");
    expect(formatAntigravityOutput("")).toBe("{}\n");
    expect(formatAntigravityOutput("   \n")).toBe("{}\n");
  });
});

it("recovers from a stale lock directory left behind by a killed hook", () => {
  withHome(() => {
    const file = hookStatePath(home, "stale-lock", home, "codex");
    const sessionLock = `${file}.lock`;
    const keyLock = path.join(home, ".hey-hi-hello", "hook-key.lock");
    fs.mkdirSync(sessionLock, { recursive: true });
    fs.mkdirSync(keyLock, { recursive: true });
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(sessionLock, old, old);
    fs.utimesSync(keyLock, old, old);

    expect(buildActivation(PROMPT, home, "stale-lock", "codex").skillIds).toContain("frontend-ui");
    expect(fs.existsSync(sessionLock)).toBe(false);
    expect(fs.existsSync(keyLock)).toBe(false);
  });
});

it("avoids duplicate native Codex hints without hiding an explicitly named vault path", () => {
  withHome(() => {
    expect(buildActivation(`$frontend-ui ${PROMPT}`, home, undefined, "codex").skillIds).toEqual(
      [],
    );
    expect(buildActivation(`$frontend-ui ${PROMPT}`, home, undefined, "claude").skillIds).toContain(
      "frontend-ui",
    );
    for (const name of ["hey-hi-hello", "frontend-ui"]) {
      const linked = `[$${name}](${home}/my skills/${name}/SKILL.md) ${PROMPT}`;
      expect(buildActivation(linked, home, undefined, "codex").skillIds).toEqual([]);
    }
    expect(buildActivation(`$hey-hi-hello ${PROMPT}`, home, undefined, "codex").skillIds).toEqual(
      [],
    );
    writeSkill(
      home,
      ".hey-hi-hello/vault/codex/quasar",
      "name: quasar\ndescription: calibrate quasar photometry",
    );
    expect(
      buildActivation("$quasar calibrate quasar photometry", home, undefined, "codex").skillIds,
    ).toContain("quasar");
  });
});
