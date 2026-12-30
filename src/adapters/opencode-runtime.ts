// This entry is bundled separately and embedded in the installed server plugin.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { admissionResponse } from "./opencode-catalog.js";
import {
  ENTRY_PROTOCOL,
  ESSENTIALS,
  pilotLocation,
  readPolicy,
  saveObservation,
} from "./opencode-policy.js";
import { type CatalogRow, projectCatalog } from "./opencode-projection.js";
import { SessionLedger } from "./opencode-session.js";

interface Definition {
  id: string;
  path: string;
  content: string;
  description: string;
  name: string;
  autoinvoke?: boolean;
}
interface Editor {
  list(): Definition[];
  update(id: string, edit: (skill: Definition) => void): void;
}
interface Registration {
  dispose(): Promise<void>;
}
interface Attachment {
  id: string;
  text?: string;
}
interface Prompt {
  sessionID: string;
  messageID: string;
  prompt: { text: string; skills?: Attachment[]; files?: { url?: string }[] };
}
interface Host {
  location: { directory: string };
  skill: {
    transform(fn: (editor: Editor) => void): Promise<Registration>;
    reload(): Promise<void>;
  };
  session: {
    context(opts: { sessionID: string }): Promise<{ type: string; skills?: Attachment[] }[]>;
    hook(name: string, fn: (e: Prompt) => void): Promise<unknown>;
  };
  permission: {
    assert(options: {
      sessionID: string;
      action: "skill";
      resources: string[];
      save: string[];
    }): Promise<void>;
  };
}
type Run = (text: string, cwd: string, session: string, options: object) => Promise<string>;
const digest = (s: string) => `sha256:${createHash("sha256").update(s).digest("hex")}`;
function source(file: string, location: string): CatalogRow["source"] {
  if (file.startsWith("skill://")) return "host";
  if (/^https?:\/\//.test(file)) return "remote";
  const roots = [
    path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "opencode/skills"),
    path.join(location, ".opencode/skills"),
    ...[os.homedir(), location].flatMap((dir) =>
      [".agents/skills", ".claude/skills"].map((s) => path.join(dir, s)),
    ),
  ];
  return roots.some((root) => file.startsWith(root + path.sep)) ? "local" : "unknown";
}
function body(text: string) {
  return text.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/u, "").trim();
}
function evidence(item: Attachment, dir: string, hash: string) {
  const prefix = `<skill_content name="${item.id}">\n# Skill: ${item.id}\n`;
  const end = `\nBase directory for this skill: ${dir}\n`;
  const text = item.text?.trimEnd();
  if (!text?.startsWith(prefix) || !text.endsWith("</skill_content>")) return false;
  const index = text.lastIndexOf(end);
  return index > prefix.length && digest(text.slice(prefix.length, index).trim()) === hash;
}

export function createPilot(ctx: Host, run: Run) {
  const location = ctx.location.directory;
  const ledger = new SessionLedger();
  let generation = "";
  let registration: Registration | undefined;
  let entries = new Map<string, { file: string; bodyHash: string }>();
  let manual = new Set<string>();
  let registered: string[] = [];
  let supported = false;
  let sync = Promise.resolve();
  const queues = new Map<string, Promise<void>>();
  async function install() {
    if (
      location !== pilotLocation() ||
      !ctx.skill?.transform ||
      !ctx.skill.reload ||
      !ctx.permission?.assert ||
      !ctx.session.context
    )
      return;
    try {
      await ctx.session.hook("compaction", ({ sessionID }) => ledger.suspend(sessionID));
      supported = true;
    } catch {
      /* Older versions keep the full catalog. */
    }
  }
  async function refresh(next: string) {
    if (registration && generation === next) return;
    if (registration) {
      await registration.dispose();
      registration = undefined;
      generation = "";
      entries.clear();
      await ctx.skill.reload();
    }
    if (!next || !supported) return;
    registration = await ctx.skill.transform((editor) => {
      entries = new Map();
      const definitions = editor.list();
      if (!definitions.find((s) => s.id === "hey-hi-hello")?.content.includes(ENTRY_PROTOCOL))
        return;
      registered = definitions.map((s) => s.id);
      manual = new Set(definitions.filter((s) => s.autoinvoke === false).map((s) => s.id));
      const rows = definitions.map((s) => ({
        id: s.id,
        name: s.name,
        path: s.path,
        description: s.description,
        described: !!s.description,
        autoinvoke: s.autoinvoke !== false,
        source: source(s.path, location),
      }));
      const { hide, issues, ...snapshot } = projectCatalog(rows, ESSENTIALS);
      if (issues.length) return;
      const local = new Map<string, { file: string; bodyHash: string }>();
      for (const s of definitions) {
        if (source(s.path, location) === "local" && s.autoinvoke !== false && s.content?.trim())
          local.set(s.id, { file: s.path, bodyHash: digest(s.content.trim()) });
      }
      for (const id of hide)
        editor.update(id, (s) => {
          s.autoinvoke = false;
        });
      entries = local;
      try {
        saveObservation(location, next, { ...snapshot, observedAt: new Date().toISOString() });
      } catch {
        /* Best effort diagnostics. */
      }
    });
    try {
      await ctx.skill.reload();
      generation = next;
    } catch (error) {
      await registration.dispose();
      registration = undefined;
      entries.clear();
      await ctx.skill.reload().catch(() => {});
      throw error;
    }
  }
  async function decide({ sessionID, messageID, prompt }: Prompt, expected: string) {
    if (!messageID || !sessionID || !entries.size || generation !== expected) return;
    const first = !ledger.known(sessionID);
    if (ledger.reserve(sessionID, messageID, "decision", 0) !== "reserved") return;
    const context = await Promise.resolve()
      .then(() => ctx.session.context({ sessionID }))
      .catch(() => undefined);
    if (!Array.isArray(context) || (first && context.length)) {
      ledger.suspend(sessionID);
      return;
    }
    const snapshot = entries;
    const existing = prompt.skills ?? [];
    const userIds = existing.map((s) => s.id);
    const files = (prompt.files ?? [])
      .slice(0, 12)
      .flatMap((f) => (f.url?.startsWith("file:") ? [fileURLToPath(f.url)] : []));
    const raw = await run(prompt.text, location, sessionID, {
      generation: expected,
      remaining: ledger.remaining(sessionID),
      userIds,
      registered,
      files,
      continuation: ledger.continuation(sessionID),
    });
    const decision: ReturnType<typeof admissionResponse> = JSON.parse(raw);
    if (decision.version !== 2 || !Array.isArray(decision.selected) || decision.selected.length > 3)
      return;
    const { selected, kind } = decision;
    if (kind !== "ordinary") ledger.defer(sessionID);
    const ids = selected.map((s) => s.id);
    const valid = () =>
      entries === snapshot &&
      ledger.remaining(sessionID) > 0 &&
      readPolicy(location)?.generation === expected;
    const hint = (text: string) => {
      if (
        valid() &&
        ledger.reserve(sessionID, messageID, "hint", Math.ceil((text.length * 1.1) / 4) + 2) ===
          "reserved"
      )
        prompt.text += `\n\n${text}`;
    };
    const originalManual = [...ids, ...decision.blocked.map((b) => b.name)].find(
      (id) => manual.has(id) && /^[a-zA-Z0-9_-]{1,128}$/.test(id),
    );
    if (originalManual) {
      hint(`Manual selection required. Choose @${originalManual} in OpenCode if permitted.`);
      return;
    }
    if (decision.conflict) {
      hint(
        "Check your native skill selections against project exclusions and the request budget. No additional skill requested.",
      );
      return;
    }
    if (!ids.length) {
      if (decision.clarification) hint("Specify the workspace or name the skills to load.");
      else if (decision.vaultOnly)
        hint("This skill is vault-only. Native delivery is unavailable. No file was attached.");
      else if (
        decision.blocked?.some(
          (b) => b.reason === "ambiguous name" || b.reason === "conflicting copies",
        )
      )
        hint("Choose a unique skill ID or resolve the conflicting copies before loading.");
      else if (decision.deferred[0]?.reason === "token_budget")
        hint(
          `Skill group deferred. Needs about ${decision.deferred[0].requiredTokens} tokens with ${decision.deferred[0].remainingTokens} available.`,
        );
      else if (decision.blocked?.length || decision.deferred?.length)
        hint(
          "No skill added. Check the requested name, policy and budget. Do not retry or read alternate copies.",
        );
      return;
    }
    if (
      !valid() ||
      ids.some(
        (id) => !snapshot.has(id) || userIds.includes(id) || !/^[a-zA-Z0-9_-]{1,128}$/.test(id),
      )
    )
      return;
    // Direct prompt attachments can otherwise bypass the host's native tool check.
    try {
      await ctx.permission.assert({ sessionID, action: "skill", resources: ids, save: [] });
    } catch {
      hint("OpenCode did not authorize this request. Do not retry or read alternate copies.");
      return;
    }
    if (!valid()) return;
    const additions: Attachment[] = [];
    const identities = [];
    for (const item of selected) {
      const entry = snapshot.get(item.id);
      if (!entry) return;
      const file = fs.realpathSync.native(entry.file);
      if (
        !item.paths.some((p) => fs.realpathSync.native(p) === file) ||
        fs.statSync(file).size > 262144
      )
        return;
      const text = fs.readFileSync(file, "utf8");
      if (digest(text) !== item.hash || digest(body(text)) !== entry.bodyHash) return;
      const previous = context
        .flatMap((e) => (e.type === "user" ? (e.skills ?? []) : []))
        .filter((s) => s.id === item.id);
      if (previous.some((s) => evidence(s, path.dirname(entry.file), entry.bodyHash))) continue;
      if (previous.length) {
        hint("Previous skill content could not be verified. Select it manually if still needed.");
        return;
      }
      identities.push([location, file, item.hash]);
      additions.push({ id: item.id });
    }
    if (kind === "ordinary") {
      if (additions.length === 1) hint(`If relevant, use the native skill tool for ${ids[0]}.`);
      return;
    }
    if (additions.length) {
      if (
        ledger.reserve(
          sessionID,
          messageID,
          JSON.stringify(identities),
          decision.estimatedTokens ?? -1,
        ) !== "reserved"
      )
        return;
      prompt.skills = [...existing, ...additions];
    }
    ledger.defer(sessionID, decision.next);
    if (decision.next)
      hint(
        "More UI skills were deferred by the batch limit. Ask to “load the rest” for another batch.",
      );
  }
  async function admit(event: Prompt) {
    if (location !== pilotLocation()) return false;
    const next = readPolicy(location)?.generation ?? "";
    const refreshTask = sync.then(() => refresh(next));
    sync = refreshTask.catch(() => {});
    await refreshTask;
    if (!next) return false;
    if (!supported || !entries.size) {
      const fallback = "\n\nOn-demand routing unavailable. Select skills manually in OpenCode.";
      if (
        !event.prompt.skills?.some((s) => s.id === "hey-hi-hello") &&
        ledger.reserve(
          event.sessionID,
          event.messageID,
          "decision",
          Math.ceil((fallback.length * 1.1) / 4),
        ) === "reserved"
      )
        event.prompt.text += fallback;
      ledger.suspend(event.sessionID);
      return true;
    }
    const id = event.sessionID;
    const work = (queues.get(id) ?? Promise.resolve()).then(() => decide(event, next));
    queues.set(id, work);
    try {
      await work;
    } finally {
      if (queues.get(id) === work) queues.delete(id);
    }
    return true;
  }
  return { install, admit };
}
