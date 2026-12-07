import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type InitWizardResult,
  type WizardConfirmOptions,
  type WizardMultiselectOptions,
  type WizardPrompter,
  runInitWizard,
} from "../src/wizard.js";
import { cleanup, makeTempDir } from "./helpers.js";

const CANCEL = Symbol("clack-cancel");

class ScriptedPrompter implements WizardPrompter {
  readonly intros: string[] = [];
  readonly outros: string[] = [];
  readonly notes: Array<{ message: string; title: string }> = [];
  readonly multiselects: WizardMultiselectOptions[] = [];
  readonly confirms: WizardConfirmOptions[] = [];
  readonly cancels: string[] = [];
  private readonly selected: unknown;
  private readonly answers: unknown[];

  constructor(selected: unknown, answers: unknown[]) {
    this.selected = selected;
    this.answers = [...answers];
  }

  intro(message: string): void {
    this.intros.push(message);
  }

  outro(message: string): void {
    this.outros.push(message);
  }

  note(message: string, title: string): void {
    this.notes.push({ message, title });
  }

  async multiselect(options: WizardMultiselectOptions): Promise<unknown> {
    this.multiselects.push(options);
    return this.selected;
  }

  async confirm(options: WizardConfirmOptions): Promise<unknown> {
    this.confirms.push(options);
    return this.answers.shift();
  }

  isCancel(value: unknown): boolean {
    return value === CANCEL;
  }

  cancel(message: string): void {
    this.cancels.push(message);
  }
}

let home: string;

beforeEach(() => {
  home = makeTempDir("hhh-wizard-");
});

afterEach(() => {
  cleanup(home);
});

function detect(agent: "claude" | "codex" | "opencode" | "cursor"): void {
  const directory =
    agent === "claude"
      ? ".claude"
      : agent === "codex"
        ? ".agents"
        : agent === "opencode"
          ? ".config/opencode"
          : ".cursor";
  fs.mkdirSync(path.join(home, directory), { recursive: true });
}

describe("runInitWizard", () => {
  it("preselects detected agents and maps every answer", async () => {
    detect("claude");
    detect("codex");
    const prompter = new ScriptedPrompter(["claude", "codex"], [true, true, true]);

    const result: InitWizardResult | undefined = await runInitWizard({
      homeDir: home,
      prompter,
    });

    expect(result).toEqual({ agents: ["claude", "codex"], vault: true, hook: "claude" });
    expect(prompter.intros).toEqual(["hey-hi-hello"]);
    expect(prompter.multiselects[0]?.initialValues).toEqual(["claude", "codex"]);
    expect(prompter.multiselects[0]?.required).toBe(true);
    expect(prompter.multiselects[0]?.options).toEqual([
      { value: "claude", label: "Claude", hint: "detected" },
      { value: "codex", label: "Codex", hint: "detected" },
      { value: "opencode", label: "Opencode", hint: "not detected" },
      { value: "cursor", label: "Cursor", hint: "not detected" },
    ]);
    expect(prompter.confirms.map((confirm) => confirm.message)).toEqual([
      "Create the optional skill vault directory?",
      "Wire the automatic Claude Code prompt hook?",
      "Install now?",
    ]);
    expect(prompter.notes[0]?.message).toContain("agents: Claude, Codex");
    expect(prompter.notes[0]?.message).toContain("vault:  create");
    expect(prompter.notes[0]?.message).toContain("hook:   claude UserPromptSubmit");
    expect(prompter.outros).toEqual(["Installing."]);
  });

  it("skips the hook question when claude is not selected", async () => {
    detect("codex");
    const prompter = new ScriptedPrompter(["codex"], [false, true]);

    const result = await runInitWizard({ homeDir: home, prompter });

    expect(result).toEqual({ agents: ["codex"], vault: false, hook: undefined });
    expect(prompter.confirms).toHaveLength(2);
    expect(prompter.notes[0]?.message).toContain("hook:   not wired");
  });

  it("preselects vault creation when asked", async () => {
    detect("claude");
    const prompter = new ScriptedPrompter(["claude"], [true, false, true]);

    await runInitWizard({ homeDir: home, prompter, vault: true });

    expect(prompter.confirms[0]?.initialValue).toBe(true);
  });

  it("returns undefined without touching anything when the agent list is cancelled", async () => {
    detect("claude");
    const prompter = new ScriptedPrompter(CANCEL, []);

    const result = await runInitWizard({ homeDir: home, prompter });

    expect(result).toBeUndefined();
    expect(prompter.cancels).toEqual(["Installation cancelled."]);
    expect(prompter.outros).toEqual([]);
    expect(prompter.notes).toEqual([]);
  });

  it("returns undefined when no agent is selected", async () => {
    const prompter = new ScriptedPrompter([], []);

    const result = await runInitWizard({ homeDir: home, prompter });

    expect(result).toBeUndefined();
    expect(prompter.cancels).toEqual(["Select at least one agent."]);
  });

  it("returns undefined when a confirm is cancelled", async () => {
    detect("claude");
    const prompter = new ScriptedPrompter(["claude"], [CANCEL]);

    const result = await runInitWizard({ homeDir: home, prompter });

    expect(result).toBeUndefined();
    expect(prompter.cancels).toEqual(["Installation cancelled."]);
  });

  it("returns undefined when the final confirmation is declined", async () => {
    detect("claude");
    const prompter = new ScriptedPrompter(["claude"], [false, false, false]);

    const result = await runInitWizard({ homeDir: home, prompter });

    expect(result).toBeUndefined();
    expect(prompter.cancels).toEqual(["Installation cancelled."]);
    expect(prompter.outros).toEqual([]);
  });
});
