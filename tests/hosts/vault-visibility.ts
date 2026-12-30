// Opt-in Linux probe, outside CI. Each observation launches a fresh client.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { agentSkillRoots } from "../../src/init.js";
import { hashPath, vaultMove, vaultRestore } from "../../src/vault.js";

const [host, bin] = process.argv.slice(2);
assert(host === "claude" || host === "codex" || host === "antigravity");
assert(bin && path.isAbsolute(bin), "Supply the absolute executable");
const home = fs.mkdtempSync(path.join(tmpdir(), "hhh-visibility-"));
const cwd = path.join(home, "project");
const env = {
  HOME: home,
  USERPROFILE: home,
  CODEX_HOME: path.join(home, ".codex"),
  PATH: "/usr/bin:/bin",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
};
const id = "quasar-photometry";
const marker = "DISCOVERY_QUASAR_431";
const prompt = "Reply with OK";
const turns: string[] = [];
const server = createServer(async (req, res) => {
  let raw = "";
  req.setEncoding("utf8");
  for await (const part of req) raw += part;
  if (req.method !== "POST") {
    res.writeHead(404).end();
    return;
  }
  if (raw.includes(prompt)) turns.push(raw);
  if (host === "antigravity") {
    const message = {
      candidates: [
        { content: { role: "model", parts: [{ text: "OK" }] }, finishReason: "STOP", index: 0 },
      ],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 1, totalTokenCount: 11 },
    };
    res
      .writeHead(200, { "content-type": "text/event-stream" })
      .end(`data: ${JSON.stringify(message)}\n\n`);
    return;
  }
  const result = {
    id: "msg_01",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-5",
    content: [{ type: "text", text: "OK" }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 1 },
  };
  if (!JSON.parse(raw).stream) {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result));
    return;
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const e of [
    { type: "message_start", message: { ...result, content: [], stop_reason: null } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "OK" } },
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: "end_turn", stop_sequence: null },
      usage: { output_tokens: 1 },
    },
    { type: "message_stop" },
  ]) {
    res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  }
  res.end();
});
async function codex(exe: string) {
  const child = spawn(exe, ["app-server"], { cwd, env, timeout: 15000, killSignal: "SIGKILL" });
  const closed = once(child, "close");
  try {
    child.stdin.write(
      `${JSON.stringify({ id: 1, method: "initialize", params: { clientInfo: { name: "probe", version: "1.0.0" } } })}\n`,
    );
    for await (const line of createInterface({ input: child.stdout })) {
      const msg = JSON.parse(line);
      if (msg.id === 1) {
        assert(msg.result);
        child.stdin.write('{"method":"initialized"}\n');
        child.stdin.write(
          `${JSON.stringify({ id: 2, method: "skills/list", params: { cwds: [cwd], forceReload: true } })}\n`,
        );
      }
      if (msg.id === 2) {
        const data = msg.result.data[0];
        assert.equal(data.cwd, cwd);
        assert(Array.isArray(data.skills));
        assert(!data.errors?.length);
        return data.skills.some(
          (s: { name: string; description: string }) => s.name === id && s.description === marker,
        );
      }
    }
    throw new Error("No Codex catalog response");
  } finally {
    child.stdin.end();
    const timer = setTimeout(() => child.kill("SIGKILL"), 2000);
    await closed;
    clearTimeout(timer);
  }
}
try {
  fs.mkdirSync(cwd);
  fs.mkdirSync(env.CODEX_HOME);
  const root = agentSkillRoots(home).find((r) => r.agent === host);
  assert(root);
  const dir = path.join(root.skillsDir, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "SKILL.md"),
    `---\nname: ${id}\ndescription: ${marker}\n---\nSynthetic only\n`,
  );
  const original = hashPath(dir);
  const settings = path.join(home, ".gemini/antigravity-cli");
  fs.mkdirSync(settings, { recursive: true });
  fs.writeFileSync(
    path.join(settings, "settings.json"),
    JSON.stringify({ modelProvider: "gemini" }),
  );
  if (host !== "codex") {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }
  const observed: boolean[] = [];
  const options = { homeDir: home, skillIds: [id], yes: true };
  for (const stage of ["baseline", "moved", "restored"]) {
    if (stage === "moved") assert.equal(vaultMove(options).changed, 1);
    if (stage === "restored") assert.equal(vaultRestore(options).changed, 1);
    if (host === "codex") observed.push(await codex(bin));
    else {
      const address = server.address();
      assert(address && typeof address !== "string");
      const url = `http://127.0.0.1:${address.port}`;
      turns.length = 0;
      await promisify(execFile)(
        bin,
        host === "claude"
          ? [
              "--model",
              "claude-sonnet-4-5",
              "--verbose",
              "--output-format",
              "stream-json",
              "-p",
              prompt,
            ]
          : ["--no-server", "--output-format", "stream-json", "-p", prompt],
        {
          cwd,
          env: {
            ...env,
            GEMINI_API_KEY: "fixture",
            GOOGLE_GEMINI_BASE_URL: url,
            ANTHROPIC_API_KEY: "fixture",
            ANTHROPIC_BASE_URL: url,
          },
          timeout: 30000,
        },
      );
      assert(turns.length > 0, "No provider request");
      observed.push(turns.some((t) => t.includes(marker) && t.includes(id)));
    }
    console.log(host, stage, observed.at(-1));
  }
  assert.equal(hashPath(dir), original);
  assert.deepEqual(observed, [true, false, true]);
} finally {
  server.close();
  fs.rmSync(home, { recursive: true, force: true });
}
