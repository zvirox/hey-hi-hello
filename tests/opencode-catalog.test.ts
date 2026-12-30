import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type CatalogRow,
  ESSENTIALS,
  admissionResponse,
  previewCatalog,
  projectCatalog,
} from "../src/adapters/opencode-catalog.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { parseSkillRequest } from "../src/skill-request.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let home: string;
let cwd: string;
beforeEach(() => {
  home = makeTempDir("hhh-catalog-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  cwd = path.join(home, "project");
  fs.mkdirSync(cwd);
  fs.mkdirSync(path.join(cwd, ".git"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  cleanup(home);
});

it("projects the approved catalog without editing flags or suppressing host registrations", () => {
  const rows: CatalogRow[] = Array.from({ length: 456 }, (_, i) => ({
    id: ESSENTIALS[i] ?? `specialist-${i}`,
    source: i >= 431 && i < 435 ? "host" : "local",
    path: `/skills/${i}/SKILL.md`,
    described: true,
    autoinvoke: i < 435,
  }));
  const before = JSON.stringify(rows);
  const plan = projectCatalog(rows, ESSENTIALS);
  expect(plan).toMatchObject({
    registered: 456,
    eligible: 435,
    projectedVisible: 10,
    bySource: { host: 4, local: 6 },
    issues: [],
  });
  expect(plan.hide).toHaveLength(425);
  expect(JSON.stringify(rows)).toBe(before);
  const first = rows[0];
  if (!first) throw new Error("Missing fixture");
  for (const invalid of [
    rows.slice(1),
    [...rows, first],
    [...rows, { ...first, id: "unclassified", source: "unknown" as const }],
  ]) {
    expect(projectCatalog(invalid, ESSENTIALS).hide).toEqual([]);
  }
});

function skill(id: string, extra = "") {
  return writeSkill(
    cwd,
    `.opencode/skills/${id}`,
    `name: ${id}\ndescription: useful ui skill\n${extra}`,
  );
}
function preview(text: string, config = DEFAULT_CONFIG) {
  return previewCatalog(cwd, config, text).request;
}
it("keeps the router wrapper out of matching, respects negatives and never uses unrelated substitutes", () => {
  skill("ui-ux-pro-max");
  skill("create-skill");
  skill("manual-only", "disable-model-invocation: true");
  for (const wrapper of ["", "@hey-hi-hello ", "[$hey-hi-hello](/untrusted/SKILL.md) "]) {
    for (const name of ["ux ui pro max", "ui ux pro max", "UI/UX Pro Max", "ui-ux-pro-max"]) {
      expect(
        preview(`${wrapper}use ${name} skill to analyse and polish ui of this app`)?.selectedIds,
      ).toEqual(["ui-ux-pro-max"]);
    }
  }
  for (const text of [
    "use skill unknown",
    "use skill manual-only",
    "use skill ui-ux-pro-max; don't use UI UX Pro Max",
    "Explain what “use skill ui-ux-pro-max” means",
    "`use skill ui-ux-pro-max`",
    "continue",
    "load the rest",
  ]) {
    expect(preview(text)?.selectedIds).toEqual([]);
  }
  expect(parseSkillRequest("load reletade ui skill to this project").kind).toBe("related");
  expect(
    preview("use skill ui-ux-pro-max", {
      ...DEFAULT_CONFIG,
      dependencies: { "ui-ux-pro-max": ["manual-only"] },
    })?.selectedIds,
  ).toEqual([]);
  expect(
    preview("use skill ui-ux-pro-max", {
      ...DEFAULT_CONFIG,
      safety: { ...DEFAULT_CONFIG.safety, strict_trust: true },
    })?.selectedIds,
  ).toEqual([]);
  expect(
    preview("use skill create-skill; use skill ui-ux-pro-max; use skill create-skill")?.selectedIds,
  ).toEqual(["create-skill", "ui-ux-pro-max"]);
  skill("ux-ui-pro-max");
  expect(preview("use ux ui pro max skill")?.selectedIds).toEqual([]);
});
it("chooses the web package from declared workspaces and asks when the target is ambiguous", () => {
  for (const id of [
    "better-ui",
    "better-accessibility",
    "web-design-guidelines",
    "ui-ux-pro-max",
    "react-native",
  ])
    skill(id);
  fs.writeFileSync(path.join(cwd, "pnpm-workspace.yaml"), "packages:\n  - 'apps/*'\n");
  function pkg(name: string, deps: object) {
    const dir = path.join(cwd, "apps", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ dependencies: deps, scripts: { build: "react-native" } }),
    );
  }
  pkg("web", { react: "*", vite: "*", tailwindcss: "*" });
  const prompt = "load all ui related skills for this project";
  expect(preview(prompt)?.selectedIds).toEqual([
    "better-ui",
    "better-accessibility",
    "web-design-guidelines",
  ]);
  pkg("mobile", { "react-native": "*" });
  expect(preview(prompt)?.selectedIds).toEqual([]);
  expect(preview(`${prompt} apps/web/src/app.tsx`)?.selectedIds).not.toContain("react-native");
  expect(preview(`${prompt} apps/mobile`)?.selectedIds).toContain("react-native");
  expect(
    preview(`${prompt} apps/mobile`, {
      ...DEFAULT_CONFIG,
      ranking: { ...DEFAULT_CONFIG.ranking, max_context_tokens: 0 },
    })?.selectedIds,
  ).toEqual([]);
});

it("prefers the case-sensitive folder ID, refuses ambiguity and never searches a vaulted copy", () => {
  writeSkill(cwd, ".opencode/skills/exact-label", "name: Display Name\ndescription: One");
  writeSkill(cwd, ".opencode/skills/alternate", "name: Display Name\ndescription: Two");
  expect(preview("use skill exact-label")?.selectedIds).toEqual(["exact-label"]);
  expect(preview("use Display Name skill")?.selectedIds).toEqual([]);
  skill("manual", "metadata:\n  opencode/autoinvoke: false");
  writeSkill(home, ".hey-hi-hello/vault/opencode/manual", "name: manual\ndescription: fallback");
  expect(preview("use skill manual")?.selectedIds).toEqual([]);
  writeSkill(home, ".config/opencode/skills/exact-label", "name: Different\ndescription: Other");
  expect(preview("use skill exact-label")?.selectedIds).toEqual([]);
});

it("asks for clarification on unbounded, external or ambiguous targets", () => {
  skill("better-ui");
  const prompt = "load related ui skills";
  const dir = path.join(cwd, "apps", "web");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "package.json");
  const root = path.join(cwd, "package.json");
  fs.writeFileSync(root, JSON.stringify({ workspaces: ["apps/*"] }));
  const manifest = JSON.stringify({ dependencies: { react: "*" } });
  fs.writeFileSync(file, manifest.padEnd(65536));
  expect(preview(prompt)?.selectedIds).toEqual(["better-ui"]);
  expect(preview(`${prompt} apps/missing`)?.selectedIds).toEqual([]);
  fs.appendFileSync(file, " ");
  expect(preview(prompt)?.selectedIds).toEqual([]);
  fs.writeFileSync(file, manifest);
  fs.writeFileSync(root, JSON.stringify({ workspaces: ["../outside"] }));
  expect(preview(prompt)?.selectedIds).toEqual([]);
  fs.writeFileSync(root, JSON.stringify({ workspaces: ["apps/*"] }));
  if (process.platform !== "win32") {
    fs.symlinkSync(home, path.join(cwd, "apps", "link"));
    expect(preview(prompt)?.selectedIds).toEqual([]);
    fs.unlinkSync(path.join(cwd, "apps", "link"));
  }
  for (let i = 0; i < 12; i++) {
    const pkg = path.join(cwd, "apps", `extra${i}`);
    fs.mkdirSync(pkg);
    fs.writeFileSync(path.join(pkg, "package.json"), i < 4 ? "{}".padEnd(65536) : "{}");
    if (i === 3) expect(preview(prompt)?.selectedIds).toEqual([]);
  }
  expect(preview(prompt)?.selectedIds).toEqual([]);
});

it("counts identical local copies once and blocks differing trust or content", () => {
  skill("ui-ux-pro-max");
  const copy = writeSkill(
    home,
    ".agents/skills/ui-ux-pro-max",
    "name: ui-ux-pro-max\ndescription: useful ui skill\n",
  );
  const prompt = "use ux ui pro max skill";
  expect(preview(prompt)?.selectedIds).toEqual(["ui-ux-pro-max"]);
  expect(
    preview(prompt, {
      ...DEFAULT_CONFIG,
      safety: { ...DEFAULT_CONFIG.safety, disabled_directories: [path.dirname(copy)] },
    })?.selectedIds,
  ).toEqual([]);
  fs.appendFileSync(copy, "changed");
  expect(preview(prompt)?.selectedIds).toEqual([]);
});

it("accepts the paired UI request without interpreting the separator as a path", () => {
  skill("better-ui");
  fs.writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ dependencies: { vite: "*" } }));
  expect(
    preview(
      "i need no improve ui of this app so load all ui related skills / load reletade ui skill to this project",
    )?.selectedIds,
  ).toEqual(["better-ui"]);
  expect(preview("load the rest")?.kind).toBe("more");
});

it("excludes native roots redirected to the vault before traversal", () => {
  const root = path.join(home, ".config/opencode");
  const vault = path.join(home, ".hey-hi-hello/vault/opencode");
  writeSkill(vault, "vault-only", "name: vault-only\ndescription: private");
  fs.mkdirSync(root, { recursive: true });
  fs.symlinkSync(
    vault,
    path.join(root, "skills"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(preview("use skill vault-only")?.selectedIds).toEqual([]);
});

it("resumes a bounded UI batch only when the inventory and target still match", () => {
  const web = path.join(cwd, "apps/web");
  const mobile = path.join(cwd, "apps/native");
  fs.mkdirSync(web, { recursive: true });
  fs.mkdirSync(mobile);
  fs.writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ workspaces: ["apps/*"] }));
  fs.writeFileSync(
    path.join(web, "package.json"),
    JSON.stringify({ dependencies: { react: "*" } }),
  );
  fs.writeFileSync(
    path.join(mobile, "package.json"),
    JSON.stringify({ dependencies: { expo: "*" } }),
  );
  for (const id of [
    "better-ui",
    "better-accessibility",
    "web-design-guidelines",
    "frontend-design",
    "ui-ux-pro-max",
    "react-native",
  ])
    skill(id);
  const request = "load all ui related skills";
  const batch = admissionResponse(request, cwd, DEFAULT_CONFIG, {
    files: [path.join(web, "src/main.ts")],
  });
  expect(batch.selectedIds).toEqual(["better-ui", "better-accessibility", "web-design-guidelines"]);
  expect(
    admissionResponse(`${request} apps/native`, cwd, DEFAULT_CONFIG, {
      files: [path.join(web, "src/main.ts")],
    }).selectedIds[0],
  ).toBe("react-native");
  if (!batch.next) throw new Error("expected deferred batch");
  const continuation = batch.next;
  const more = () => admissionResponse("load the rest", cwd, DEFAULT_CONFIG, { continuation });
  expect(more().selectedIds).toEqual(["ui-ux-pro-max", "frontend-design"]);
  expect(admissionResponse("continue", cwd, DEFAULT_CONFIG, { continuation }).selectedIds).toEqual(
    [],
  );
  expect(
    admissionResponse(`${request} apps/web`, cwd, DEFAULT_CONFIG, { remaining: 1 }).selectedIds,
  ).toEqual([]);
  expect(
    admissionResponse("load the rest", cwd, DEFAULT_CONFIG, {
      continuation,
      files: [path.join(mobile, "App.tsx")],
    }),
  ).toMatchObject({ selectedIds: [], clarification: expect.any(String) });
  fs.appendFileSync(path.join(cwd, ".opencode/skills/frontend-design/SKILL.md"), "modified");
  expect(more().selectedIds).toEqual([]);
  expect(more().clarification).toBeTruthy();
});
it("only looks up a vault-only exact name when no native registration exists", () => {
  writeSkill(home, ".hey-hi-hello/vault/opencode/poster", "name: poster\ndescription: layout");
  const config = { ...DEFAULT_CONFIG, vault: { ...DEFAULT_CONFIG.vault, enabled: true } };
  const request = "use skill poster";
  const opens = vi.spyOn(fs, "openSync");
  const denied = admissionResponse(request, cwd, config, { registered: ["poster"] });
  const vaultReads = opens.mock.calls.filter(([file]) =>
    String(file).includes(path.join(".hey-hi-hello", "vault")),
  );
  opens.mockRestore();
  expect(vaultReads).toEqual([]);
  expect(denied.vaultOnly).toBe(false);
  expect(denied.selectedIds).toEqual([]);
  expect(admissionResponse(request, cwd, config, { registered: [] })).toMatchObject({
    vaultOnly: true,
    selected: [],
  });
});
it("stops when an existing selection conflicts with the user's exclusion", () => {
  skill("better-ui");
  skill("frontend-design");
  const result = admissionResponse(
    "use skill better-ui; skip frontend-design",
    cwd,
    DEFAULT_CONFIG,
    { userIds: ["frontend-design"] },
  );
  expect(result.conflict).toBe(true);
  expect(result.selectedIds).toEqual([]);
});

it("never substitutes a reviewed alias for a registered ID absent from local discovery", () => {
  skill("ui-ux-pro-max");
  const decision = admissionResponse("use skill ux-ui-pro-max", cwd, DEFAULT_CONFIG, {
    registered: ["ux-ui-pro-max", "ui-ux-pro-max"],
  });
  expect(decision.selectedIds).toEqual([]);
  expect(decision.vaultOnly).toBe(false);
});
