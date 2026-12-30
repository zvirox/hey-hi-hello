// Shared with the self-contained OpenCode plugin. Keep imports Node-only.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkDirectory, privateRead, privateReplace } from "../private-state.js";

export const ESSENTIALS = [
  "hey-hi-hello",
  "brainstorming",
  "systematic-debugging",
  "code-review-sensei",
  "frontend-design",
  "better-accessibility",
] as const;
export const ENTRY_PROTOCOL = "<!-- hey-hi-hello opencode-admission-v2 -->";
export function pilotLocation(home = os.homedir()) {
  return path.join(home, "Projects", "Mother Ship", "Mothership Vibe");
}

export interface Observation {
  registered: number;
  eligible: number;
  projectedVisible: number;
  bySource: Record<string, number>;
  estimatedTokens: number;
  observedAt: string;
}

function stateFile(location: string, create = false) {
  if (location !== pilotLocation()) return;
  const dir = path.join(os.homedir(), ".hey-hi-hello");
  const policy = path.join(dir, "opencode-policy");
  if (!checkDirectory(dir, create) || !checkDirectory(policy, create)) return;
  return path.join(policy, `${createHash("sha256").update(location).digest("hex")}.json`);
}

export function readPolicy(location: string) {
  const file = stateFile(location);
  if (!file) return;
  const data = privateRead(file, 4096);
  if (!data) return;
  const value = JSON.parse(data.toString());
  if (
    value?.version !== 2 ||
    value.location !== location ||
    typeof value.generation !== "string" ||
    !value.generation ||
    JSON.stringify(value.essentials) !== JSON.stringify(ESSENTIALS)
  )
    throw new Error("Invalid OpenCode policy");
  return { file, generation: value.generation as string, essentials: value.essentials as unknown };
}

export function changePolicy(location: string, enable: boolean) {
  if (location !== pilotLocation() || fs.realpathSync.native(location) !== location)
    throw new Error("Only the canonical Mothership Vibe pilot location can be changed.");
  const file = stateFile(location, enable);
  if (!file) return;
  const existing = privateRead(file, 4096);
  if (!enable) {
    if (existing) fs.unlinkSync(file);
    if (privateRead(`${file}.observed`, 4096)) fs.unlinkSync(`${file}.observed`);
    return;
  }
  if (existing && readPolicy(location)) return;
  privateReplace(
    file,
    JSON.stringify({ version: 2, location, generation: randomUUID(), essentials: ESSENTIALS }),
  );
}

export function policyStatus(location: string) {
  const policy = readPolicy(location);
  const raw = policy && privateRead(`${policy.file}.observed`, 4096);
  const record = raw && JSON.parse(raw.toString());
  const observed: Observation | null =
    record && record.generation === policy?.generation ? record.snapshot : null;
  return { enabled: !!policy, observed };
}

export function saveObservation(location: string, generation: string, snapshot: Observation) {
  const policy = readPolicy(location);
  if (policy?.generation === generation)
    privateReplace(`${policy.file}.observed`, JSON.stringify({ generation, snapshot }));
}
