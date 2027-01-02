import child from "node:child_process";
// Test harness only. Never launch a binary specified by a project.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Request, type ResultRow, compare, fields, validate } from "./reference.js";

export function frame(obj: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(obj));
  if (body.length > 1048576) throw Error("Request too large");
  return Buffer.concat([Buffer.from(`${body.length}\n`), body]);
}

export function readReply(buf: Buffer, input: Request): ResultRow[] {
  const i = buf.indexOf(10);
  const body = buf.subarray(i + 1);
  if (i < 1 || i > 5 || body.length > 65536 || buf.toString("utf8", 0, i) !== String(body.length))
    throw Error("Invalid frame");
  const value = JSON.parse(body.toString("utf8"));
  fields(value, ["schema", "model", "nonce", "rows"]);
  if (
    value?.schema !== input.schema ||
    value.model !== input.model ||
    value.nonce !== input.nonce ||
    !Array.isArray(value.rows) ||
    value.rows.length !== input.rows.length
  )
    throw Error("Wrong response");
  const pending = new Map(input.rows.map((row) => [row.id, row]));
  let previous: ResultRow | undefined;
  for (const row of value.rows as ResultRow[]) {
    fields(row, ["id", "nano", "score", "reason"]);
    const original = pending.get(row.id);
    if (
      !original ||
      !Number.isSafeInteger(row.nano) ||
      row.nano < 0 ||
      row.nano > 1e9 ||
      row.score !== Math.floor((row.nano + 5e6) / 1e7) ||
      row.reason !== (original.hits.length ? original.project + 1 : 0) ||
      (!original.hits.length && row.nano !== 0) ||
      (previous && compare(previous, row) > 0)
    )
      throw Error("Invalid result row");
    pending.delete(row.id);
    previous = row;
  }
  return value.rows;
}

export function runHelper(binary: string, input: Request, timeout = 50): ResultRow[] {
  if (!path.isAbsolute(binary)) throw Error("Expected absolute binary path");
  const deadline = performance.now() + timeout;
  function remaining() {
    const ms = deadline - performance.now();
    if (ms <= 0) throw Error("Scorer deadline exceeded");
    return Math.ceil(ms);
  }
  const request = structuredClone(input);
  validate(request);
  const buffer = frame(request);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hhh-helper-"));
  try {
    const result = child.spawnSync(binary, [], {
      input: buffer,
      cwd,
      env: {},
      timeout: remaining(),
      killSignal: "SIGKILL",
      maxBuffer: 65542,
    });
    if (result.error || result.status !== 0 || result.stderr.length)
      throw Error("Scorer failed", { cause: result.error });
    const reply = readReply(result.stdout, request);
    remaining();
    return reply;
  } finally {
    fs.rmdirSync(cwd);
  }
}
