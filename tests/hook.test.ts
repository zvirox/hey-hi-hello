import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_SESSION_EVENTS,
  buildActivation,
  buildHookContext,
  formatAntigravityOutput,
  hookStatePath,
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

  it("suppresses after the per-session injection cap", () => {
    withHome(() => {
      const file = hookStatePath(home, "ses-cap");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const events = Array.from({ length: MAX_SESSION_EVENTS }, (_, index) => ({
        id: `seed-${index}`,
        promptHash: createHash("sha256").update(`other-${index}`).digest("hex"),
        at: Date.now(),
      }));
      fs.writeFileSync(file, JSON.stringify({ version: 1, events }));

      expect(buildHookContext(PROMPT, home, "ses-cap")).toBe("");
    });
  });

  it("tolerates a corrupt state file and rewrites it validly", () => {
    withHome(() => {
      const file = hookStatePath(home, "ses-bad");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "garbage{");

      expect(buildHookContext(PROMPT, home, "ses-bad")).toContain("frontend-ui");
      const stored = JSON.parse(fs.readFileSync(file, "utf8")) as {
        version: number;
        events: Array<{ id: string; promptHash: string }>;
      };
      expect(stored.version).toBe(1);
      expect(stored.events).toHaveLength(1);
    });
  });

  it("records unique event ids and prompt hashes (never prompt text)", () => {
    withHome(() => {
      buildHookContext(PROMPT, home, "ses-ids");
      buildHookContext(PROMPT_2, home, "ses-ids");

      const stored = JSON.parse(fs.readFileSync(hookStatePath(home, "ses-ids"), "utf8")) as {
        events: Array<{ id: string; promptHash: string }>;
      };
      expect(stored.events).toHaveLength(2);
      expect(new Set(stored.events.map((event) => event.id)).size).toBe(2);
      for (const event of stored.events) {
        expect(event.promptHash).toMatch(/^[0-9a-f]{64}$/);
        expect(event.promptHash).not.toContain("dashboard");
      }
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
