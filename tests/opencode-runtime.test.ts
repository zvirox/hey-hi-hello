import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { admissionResponse } from "../src/adapters/opencode-catalog.js";
import {
  ENTRY_PROTOCOL,
  ESSENTIALS,
  changePolicy,
  pilotLocation,
  policyStatus,
} from "../src/adapters/opencode-policy.js";
import { createPilot } from "../src/adapters/opencode-runtime.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { cleanup, makeTempDir } from "./helpers.js";

let home: string;
let cwd: string;
beforeEach(() => {
  home = makeTempDir("hhh-pilot-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  cwd = pilotLocation(home);
  fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
  changePolicy(cwd, true);
});
afterEach(() => {
  vi.unstubAllEnvs();
  cleanup(home);
});
function event(messageID = "m", sessionID = "s", text = "use ux ui pro max skill") {
  return {
    messageID,
    sessionID,
    prompt: { text, skills: [] as { id: string; offset?: number }[] },
  };
}
async function fixture(old = false, missingAPI = false) {
  const rows = [...ESSENTIALS, "ui-ux-pro-max", "manual-only"].map((id) => {
    const dir = path.join(cwd, ".opencode/skills", id);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "SKILL.md");
    const content = id === "hey-hi-hello" && !old ? ENTRY_PROTOCOL : "body";
    fs.writeFileSync(file, `---\nname: ${id}\ndescription: UI design\n---\n${content}\n`);
    return {
      path: file,
      id,
      name: id,
      description: "UI design",
      content,
      autoinvoke: id !== "manual-only",
    };
  });
  const history: { type: string; skills: { id: string; text: string }[] }[] = [];
  const context = vi.fn(async () => history);
  const assert = vi.fn(async () => {});
  const dispose = vi.fn(async () => {});
  const run = vi.fn(async (text: string, _cwd: string, _session: string, opts: object) =>
    JSON.stringify(admissionResponse(text, cwd, DEFAULT_CONFIG, opts)),
  );
  let compact = (_e: ReturnType<typeof event>) => {};
  const pilot = createPilot(
    {
      location: { directory: cwd },
      permission: { assert },
      session: {
        context,
        hook: async (_name, fn) => {
          compact = fn;
        },
      },
      skill: {
        transform: async (fn) => {
          fn({
            list: () => rows,
            update: (id, edit) => {
              const row = rows.find((r) => r.id === id);
              if (row) edit(row);
            },
          });
          return { dispose };
        },
        reload: async () => {
          if (missingAPI) throw new Error("reload failed");
        },
      },
    },
    run,
  );
  await pilot.install();
  return { pilot, assert, run, rows, dispose, history, context, compact };
}
it("serializes racing retries, preserves offsets and stops on compaction", async () => {
  const { pilot, assert, run, compact, dispose } = await fixture();
  const e = event();
  e.prompt.skills.push({ id: "hey-hi-hello", offset: 4 });
  await Promise.all([pilot.admit(e), pilot.admit(e)]);
  expect(run).toHaveBeenCalledTimes(1);
  expect(assert).toHaveBeenCalledWith({
    sessionID: "s",
    action: "skill",
    resources: ["ui-ux-pro-max"],
    save: [],
  });
  expect(e.prompt).toEqual({
    text: "use ux ui pro max skill",
    skills: [{ id: "hey-hi-hello", offset: 4 }, { id: "ui-ux-pro-max" }],
  });
  expect(policyStatus(cwd).observed?.projectedVisible).toBe(6);
  compact(e);
  const next = event("n");
  await pilot.admit(next);
  expect(next.prompt.skills).toEqual([]);
  changePolicy(cwd, false);
  expect(await pilot.admit(next)).toBe(false);
  expect(dispose).toHaveBeenCalledOnce();
});
it("does not attach or give paths after refusal, catalog edits or changed generation", async () => {
  const { pilot, assert, rows, run } = await fixture();
  assert.mockRejectedValueOnce(new Error("refused"));
  const refused = event();
  await pilot.admit(refused);
  expect(refused.prompt.skills).toEqual([]);
  expect(refused.prompt.text).not.toContain("SKILL.md");
  expect(run).toHaveBeenCalledOnce();
  assert.mockImplementationOnce(async () => {
    changePolicy(cwd, false);
    changePolicy(cwd, true);
  });
  const stale = event("n");
  await pilot.admit(stale);
  expect(stale.prompt.skills).toEqual([]);
  const file = rows.find((r) => r.id === "ui-ux-pro-max")?.path;
  if (!file) throw new Error("fixture");
  fs.appendFileSync(file, "stale");
  const edited = event("o");
  await pilot.admit(edited);
  expect(edited.prompt.skills).toEqual([]);
});
it("leaves an old entry, native choices and manual-only registrations alone", async () => {
  const old = await fixture(true);
  const retry = event();
  await old.pilot.admit(retry);
  const message = retry.prompt.text;
  await old.pilot.admit(retry);
  expect(retry.prompt.text).toBe(message);
  expect(old.run).not.toHaveBeenCalled();
  const { pilot, assert } = await fixture();
  const e = event();
  e.prompt.skills.push({ id: "ui-ux-pro-max", offset: 2 });
  await pilot.admit(e);
  expect(e.prompt.skills).toEqual([{ id: "ui-ux-pro-max", offset: 2 }]);
  const manual = event("b", "t", "use skill manual-only");
  await pilot.admit(manual);
  expect(manual.prompt.skills).toEqual([]);
  expect(manual.prompt.text).toContain("@manual-only");
  expect(assert).not.toHaveBeenCalled();
});
it("restores registration on reload failure", async () => {
  const { pilot, dispose } = await fixture(false, true);
  await expect(pilot.admit(event())).rejects.toThrow();
  expect(dispose).toHaveBeenCalledOnce();
});
it("suspends unknown sessions and refuses to treat truncated history as proof", async () => {
  const { history, pilot, run } = await fixture();
  await pilot.admit(event());
  history.push({ type: "user", skills: [{ id: "ui-ux-pro-max", text: "truncated" }] });
  const repeat = event("n");
  await pilot.admit(repeat);
  await pilot.admit(event("n", "new"));
  expect(repeat.prompt.skills).toEqual([]);
  expect(run).toHaveBeenCalledTimes(2);
});

it("suspends an existing session when history temporarily fails", async () => {
  const { pilot, run, context, history } = await fixture();
  history.push({ type: "user", skills: [] });
  context.mockRejectedValueOnce(new Error("context unavailable"));
  await pilot.admit(event()).catch(() => {});
  await pilot.admit(event("n"));
  expect(run).not.toHaveBeenCalled();
});
it("does not register transforms or ask the CLI without a native permission API", async () => {
  const transform = vi.fn();
  const run = vi.fn();
  const host = {
    location: { directory: cwd },
    skill: { transform, reload: vi.fn() },
    session: { context: vi.fn(), hook: vi.fn() },
  };
  const pilot = createPilot(host as unknown as Parameters<typeof createPilot>[0], run);
  await pilot.install();
  const e = event();
  await pilot.admit(e);
  expect(e.prompt.skills).toEqual([]);
  expect(e.prompt.text).toContain("manually");
  expect(transform).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});
it("rejects a policy directory redirected by a symlink", () => {
  const dir = path.join(home, ".hey-hi-hello", "opencode-policy");
  const other = path.join(home, "moved");
  fs.renameSync(dir, other);
  fs.symlinkSync(other, dir, process.platform === "win32" ? "junction" : "dir");
  expect(() => policyStatus(cwd)).toThrow("Unsafe private state");
  expect(() => changePolicy(cwd, true)).toThrow("Unsafe private state");
});
