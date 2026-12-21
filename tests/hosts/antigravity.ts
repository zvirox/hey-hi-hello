// Opt-in real-client smoke, outside Vitest. See docs/ACTIVATION.md.
// Run from the checkout with the agy executable and a v1.2.0 dist/cli.js.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const [agy, previous] = process.argv.slice(2);
assert(agy && previous, "Expected paths to agy and the old dist/cli.js");
const current = path.resolve("dist/cli.js");
const home = mkdtempSync(path.join(tmpdir(), "hhh-antigravity-"));
const cwd = path.join(home, "project");
const env = {
  HOME: home,
  USERPROFILE: home,
  XDG_CONFIG_HOME: path.join(home, ".config"),
  XDG_CACHE_HOME: path.join(home, ".cache"),
  XDG_DATA_HOME: path.join(home, ".local/share"),
  PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
};
const task = "Calibrate quasar photometry for observatories";
const marker = "SYNTHETIC_QUASAR_BODY_137";
const turns: string[] = [];
const server = createServer(async (req, res) => {
  if (req.method !== "POST" || !req.url?.includes(":streamGenerateContent")) {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  req.setEncoding("utf8");
  for await (const part of req) body += part;
  // The system catalog can include skill names. Check the actual turn separately.
  turns.push(JSON.stringify(JSON.parse(body).contents));
  const result = {
    candidates: [
      { content: { role: "model", parts: [{ text: "OK" }] }, finishReason: "STOP", index: 0 },
    ],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 1, totalTokenCount: 11 },
  };
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(`data: ${JSON.stringify(result)}\n\n`);
});

async function init(cli: string, ...args: string[]) {
  const result = await run(process.execPath, [path.resolve(cli), "init", ...args, "--json"], {
    cwd,
    env,
    timeout: 15000,
  });
  const report: { hooks: { status: string }[] } = JSON.parse(result.stdout);
  return report.hooks[0]?.status;
}

try {
  mkdirSync(cwd);
  const config = path.join(home, ".gemini/antigravity-cli");
  const skill = path.join(home, ".gemini/config/skills/quasar-photometry");
  mkdirSync(config, { recursive: true });
  mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(config, "settings.json"), JSON.stringify({ modelProvider: "gemini" }));
  writeFileSync(
    path.join(skill, "SKILL.md"),
    `---\nname: quasar-photometry\ndescription: ${task}\n---\n${marker}\n`,
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  for (const stage of ["installed", "updated", "removed"]) {
    const status: string | undefined =
      stage === "installed"
        ? await init(previous, "--hook", "antigravity")
        : stage === "updated"
          ? await init(current, "--refresh")
          : await init(current, "--hook", "antigravity", "--remove");
    assert.equal(status, stage);
    for (const prefix of ["", "/quasar-photometry ", "/hey-hi-hello "]) {
      turns.length = 0;
      const result = await run(
        path.resolve(agy),
        ["--no-server", "--output-format", "stream-json", "-p", prefix + task],
        {
          cwd,
          timeout: 30000,
          env: {
            ...env,
            GEMINI_API_KEY: "local-fixture",
            GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${address.port}`,
          },
        },
      );
      assert.match(result.stdout, /"status":\s*"SUCCESS"/);
      const turn = turns.find((text) => text.includes(task));
      assert(turn, "No turn received at the loopback endpoint");
      assert.equal(turn.includes("Relevant skills for this task"), !prefix && stage !== "removed");
      assert.equal(turn.includes(marker), prefix === "/quasar-photometry ");
      assert.equal(turn.includes("Never invent skills"), prefix === "/hey-hi-hello ");
      if (prefix === "/hey-hi-hello ")
        assert.equal(turn.includes("--vault-id"), stage !== "installed");
      console.log(stage, prefix.trim() || "ordinary prompt", "passed");
    }
  }
} finally {
  server.close();
  rmSync(home, { recursive: true, force: true });
}
