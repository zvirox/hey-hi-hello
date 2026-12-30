// Opt-in Linux smoke. Every OpenCode process gets a disposable home and a loopback provider.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ENTRY_PROTOCOL, ESSENTIALS, pilotLocation } from "../../src/adapters/opencode-policy.js";
import { renderOpenCodePackageJson, renderOpenCodePlugin } from "../../src/opencode-hook.js";
import { hashPath, vaultMove, vaultRestore } from "../../src/vault.js";

const exe = process.argv[2];
assert(exe && path.isAbsolute(exe), "Pass an absolute OpenCode executable path");
const home = fs.mkdtempSync(path.join(tmpdir(), "hhh-demand-"));
const env = {
  OPENCODE_PASSWORD: crypto.randomUUID(),
  HOME: home,
  USERPROFILE: home,
  PATH: "/usr/bin:/bin",
  OPENCODE_DISABLE_MODELS_FETCH: "true",
};
const config = path.join(home, ".config/opencode");
const a = pilotLocation(home);
const cli = path.resolve("dist/cli.js");
async function setPolicy(action: string) {
  await run(
    process.execPath,
    [cli, "catalog", action, "--agent", "opencode", "--cwd", a, "--yes", "--json"],
    { env, cwd: a },
  );
}
const b = path.join(home, "b");
const run = promisify(execFile);
const requests: string[] = [];
const provider = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
    res.writeHead(404).end();
    return;
  }
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) raw += chunk;
  requests.push(JSON.stringify(JSON.parse(raw).messages));
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const result = {
    id: "a",
    object: "chat.completion.chunk",
    created: 1,
    model: "sample",
    choices: [{ index: 0, delta: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
  };
  res.end(`data: ${JSON.stringify(result)}\n\ndata: [DONE]\n\n`);
});
const flags = {
  transform: false,
  attach: false,
  isolated: false,
  reversible: false,
  denied: false,
  missing: false,
  restarted: false,
  vault: false,
};
const id = "quasar-photometry";
const visible = (s: string) => s.includes("DESCRIPTION-quasar-photometry");
const copies = (s: string) => s.split("BODY-quasar-photometry").length - 1;
const versions = { client: "", server: "" };
const observations: Record<string, unknown> = {};
let sequence = 0;
async function serve(
  check: (turn: (cwd: string, text: string) => Promise<string>) => Promise<void>,
) {
  const child = spawn(exe as string, ["serve", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: home,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  try {
    let session = "";
    const server = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("OpenCode readiness timeout")), 15000);
      const inspect = (chunk: Buffer) => {
        const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (url) {
          clearTimeout(timer);
          resolve(url);
        }
      };
      child.stdout.on("data", inspect);
      child.stderr.on("data", inspect);
      child.once("error", reject);
      child.once("close", () => {
        clearTimeout(timer);
        reject(new Error("OpenCode server stopped"));
      });
    });
    await check(async (cwd, text) => {
      const start = requests.length;
      const { stdout } = await run(
        exe as string,
        [
          "run",
          "--server",
          server,
          "-m",
          "fixture/sample",
          "--format",
          "json",
          ...(text.endsWith("to repeat") ? ["--session", session] : []),
          text,
        ],
        { cwd, env, timeout: 20000 },
      );
      if (text === "use skill quasar-photometry")
        session = stdout.match(/"sessionID":"([^"]+)"/)?.[1] ?? "";
      const matches = requests
        .slice(start)
        .filter(
          (request) => request.includes(text) && request.includes("DESCRIPTION-hey-hi-hello"),
        );
      const result = matches[0] ?? "";
      observations[`${++sequence}-${text}`] = {
        requests: matches.length,
        visible: visible(result),
        copies: copies(result),
        deniedAdvertised: result.includes("DESCRIPTION-denied-specialist"),
        deniedBody: requests.slice(start).some((r) => r.includes("BODY-denied-specialist")),
        error: stdout.match(/"message":"([^"]*)"/)?.[1],
      };
      assert(
        !requests
          .slice(start)
          .some((r) => r.includes("DESCRIPTION-manual-only") || r.includes("BODY-manual-only")),
      );
      assert.equal(matches.length, 1, stdout.slice(-450));
      return result;
    });
  } finally {
    child.kill();
    await closed;
  }
}
try {
  for (const dir of [a, b]) fs.mkdirSync(dir, { recursive: true });
  const plugin = path.join(config, "plugins/hey-hi-hello");
  fs.mkdirSync(plugin, { recursive: true });
  for (const name of [...ESSENTIALS, id, "manual-only", "denied-specialist"]) {
    const dir = path.join(config, "skills", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "SKILL.md"),
      `---\nname: ${name}\ndescription: DESCRIPTION-${name}\n${name === "manual-only" ? "disable-model-invocation: true\n" : ""}---\nBODY-${name}\n${name === "hey-hi-hello" ? ENTRY_PROTOCOL : ""}\n`,
    );
  }
  const skills = path.join(config, "skills");
  const hash = hashPath(skills);
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  const address = provider.address();
  assert(address && typeof address !== "string");
  fs.writeFileSync(
    path.join(config, "opencode.json"),
    JSON.stringify({
      enabled_providers: ["fixture"],
      provider: {
        fixture: {
          npm: "@ai-sdk/openai-compatible",
          name: "Fixture",
          options: { baseURL: `http://127.0.0.1:${address.port}/v1`, apiKey: "fixture" },
          models: { sample: { name: "Sample" } },
        },
      },
      model: "fixture/sample",
      permissions: [
        { action: "skill", resource: "*", effect: "allow" },
        { action: "skill", resource: "denied-specialist", effect: "deny" },
      ],
    }),
  );
  versions.client = (await run(exe, ["--version"], { cwd: a, env })).stdout.trim();
  fs.writeFileSync(path.join(plugin, "package.json"), renderOpenCodePackageJson());
  fs.writeFileSync(path.join(plugin, "index.ts"), renderOpenCodePlugin([process.execPath, cli]));
  await serve(async (turn) => {
    const initial = await turn(a, "probe-baseline");
    assert(visible(initial) && !copies(initial));
    await setPolicy("enable");
    const hidden = await turn(a, "probe-enable");
    flags.transform = !visible(hidden) && !copies(hidden);
    const attached = await turn(a, "use skill quasar-photometry");
    const repeated = await turn(a, "use skill quasar-photometry to repeat");
    assert.equal(copies(repeated), 1);
    await turn(a, "use skill manual-only");
    flags.attach = !visible(attached) && copies(attached) === 1;
    const other = await turn(b, "probe-other");
    flags.isolated = visible(other) && !copies(other);
    const denied = await turn(a, "use skill denied-specialist");
    const mixed = await turn(a, "use skill quasar-photometry; use skill denied-specialist");
    const missing = await turn(a, "use skill missing-specialist");
    flags.denied =
      !initial.includes("DESCRIPTION-denied-specialist") &&
      denied.includes("did not authorize") &&
      !denied.includes("BODY-") &&
      !mixed.includes("BODY-") &&
      mixed.includes("did not authorize") &&
      !requests.some((r) => r.includes("BODY-denied-specialist"));
    flags.missing = !missing.includes("BODY-");
  });
  await serve(async (turn) => {
    flags.restarted =
      !visible(await turn(a, "probe-enable")) &&
      copies(await turn(a, "use skill quasar-photometry")) === 1 &&
      visible(await turn(b, "probe-second"));
    await setPolicy("disable");
    const restored = await turn(a, "probe-undo");
    flags.reversible = visible(restored) && !copies(restored) && hashPath(skills) === hash;
  });
  const options = { homeDir: home, skillIds: [id], yes: true };
  assert.equal(vaultMove(options).changed, 1);
  await serve(async (turn) => {
    assert(!visible(await turn(a, "probe-vaulted")));
  });
  assert.equal(vaultRestore(options).changed, 1);
  await serve(async (turn) => {
    flags.vault = visible(await turn(a, "probe-restored")) && hashPath(skills) === hash;
  });
  const log = fs.readFileSync(path.join(home, ".local/share/opencode/log/opencode.log"), "utf8");
  versions.server =
    log
      .split("\n")
      .find((line) => line.includes("serve") && line.includes("version="))
      ?.match(/version=([^ ]+)/)?.[1] ?? "";
  assert(versions.server);
  assert(
    Object.values(flags).every(Boolean),
    "OpenCode admission checks failed. Keep the pilot disabled.",
  );
} finally {
  console.log(JSON.stringify({ versions, ...flags, observations }, null, 2));
  provider.close();
  fs.rmSync(home, { force: true, recursive: true });
}
