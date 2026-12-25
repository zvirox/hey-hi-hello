import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ConfigError,
  DEFAULT_CONFIG,
  createTrustResolver,
  getConfigSchema,
  isInsideOrEqual,
  loadConfig,
  resolveConfigPath,
  resolveTrust,
  resolveVaultPath,
  resolveVisibility,
} from "../src/config.js";
import { cleanup, makeTempDir } from "./helpers.js";

let root: string;
let home: string;
const originalEnv = { ...process.env };

beforeEach(() => {
  root = makeTempDir("hhh-config-");
  home = path.join(root, "home");
  fs.mkdirSync(home, { recursive: true });
});

afterEach(() => {
  process.env = { ...originalEnv };
  cleanup(root);
});

function writeConfig(contents: string, name = "config.yaml"): string {
  const filePath = path.join(root, name);
  fs.writeFileSync(filePath, contents);
  return filePath;
}

describe("DEFAULT_CONFIG", () => {
  it("matches the PRD defaults", () => {
    expect(DEFAULT_CONFIG.mode).toBe("manual");
    expect(DEFAULT_CONFIG.ranking.minimum_score).toBe(55);
    expect(DEFAULT_CONFIG.ranking.primary_limit).toBe(5);
    expect(DEFAULT_CONFIG.ranking.max_context_tokens).toBe(12_000);
    expect(DEFAULT_CONFIG.safety.default_trust).toBe("unknown");
    expect(DEFAULT_CONFIG.safety.strict_trust).toBe(false);
    expect(DEFAULT_CONFIG.vault.enabled).toBe(true);
    expect(DEFAULT_CONFIG.privacy.external_embedding_api).toBe(false);
    expect(DEFAULT_CONFIG.dependencies).toEqual({});
  });

  it("accepts an empty document and fills every section", () => {
    const parsed = getConfigSchema().parse({});
    expect(parsed.safety.trusted_directories).toEqual([]);
    expect(parsed.ranking.strategy).toBe("lexical");
  });
});

describe("loadConfig", () => {
  it("normalizes existing bm25 configuration without rewriting it", () => {
    const yaml = "ranking:\n  strategy: bm25\n  minimum_score: 68\n";
    const file = writeConfig(yaml);
    const { config } = loadConfig({ path: file, homeDir: home });
    expect(config.ranking.strategy).toBe("lexical");
    expect(config.ranking.minimum_score).toBe(68);
    expect(fs.readFileSync(file, "utf8")).toBe(yaml);
  });

  it("returns defaults when the file is absent", () => {
    const loaded = loadConfig({ path: path.join(root, "missing.yaml"), homeDir: home });

    expect(loaded.exists).toBe(false);
    expect(loaded.config.ranking.minimum_score).toBe(55);
  });

  it("parses a valid file and applies defaults to missing sections", () => {
    const filePath = writeConfig("ranking:\n  minimum_score: 70\n");
    const loaded = loadConfig({ path: filePath, homeDir: home });

    expect(loaded.exists).toBe(true);
    expect(loaded.config.ranking.minimum_score).toBe(70);
    expect(loaded.config.ranking.primary_limit).toBe(5);
    expect(loaded.config.safety.default_trust).toBe("unknown");
  });

  it.each([0, 201, 1.5])("rejects an out-of-range hook session cap of %s", (limit) => {
    const filePath = writeConfig(`hooks:\n  session_max_injections: ${limit}\n`);
    expect(() => loadConfig({ path: filePath, homeDir: home })).toThrow(
      /hooks.session_max_injections/,
    );
  });

  it("parses declared dependencies", () => {
    const filePath = writeConfig(
      "dependencies:\n  rust-development:\n    - testing-strategy\n    - error-handling\n",
    );
    const loaded = loadConfig({ path: filePath, homeDir: home });

    expect(loaded.config.dependencies).toEqual({
      "rust-development": ["testing-strategy", "error-handling"],
    });
  });

  it("rejects a reserved dependency key", () => {
    const filePath = writeConfig('dependencies:\n  "__proto__":\n    - prototype\n');
    const loaded = () => loadConfig({ path: filePath, homeDir: home });

    expect(loaded).toThrow(ConfigError);
    expect(loaded).toThrow(/dependencies/);
  });

  it("coerces quoted numeric strings from YAML", () => {
    const filePath = writeConfig('ranking:\n  minimum_score: "80"\n  primary_limit: "3"\n');
    const loaded = loadConfig({ path: filePath, homeDir: home });

    expect(loaded.config.ranking.minimum_score).toBe(80);
    expect(loaded.config.ranking.primary_limit).toBe(3);
  });

  it("rejects invalid YAML with a CONFIG-class error", () => {
    const filePath = writeConfig("ranking: [unclosed\n");

    expect(() => loadConfig({ path: filePath, homeDir: home })).toThrow(ConfigError);
    expect(() => loadConfig({ path: filePath, homeDir: home })).toThrow(/Invalid YAML/);
  });

  it("rejects a schema violation and names the offending path", () => {
    const filePath = writeConfig("ranking:\n  minimum_score: 150\n");

    let message = "";
    try {
      loadConfig({ path: filePath, homeDir: home });
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    expect(message).toContain("ranking.minimum_score");
  });

  it("honors HEY_HI_HELLO_CONFIG", () => {
    const filePath = writeConfig("mode: automatic\n");
    process.env.HEY_HI_HELLO_CONFIG = filePath;

    const loaded = loadConfig({ homeDir: home });

    expect(loaded.exists).toBe(true);
    expect(loaded.config.mode).toBe("automatic");
  });

  it("rejects a config file over the size cap", () => {
    const filePath = path.join(root, "big.yaml");
    fs.writeFileSync(filePath, `# ${"x".repeat(70 * 1024)}`);

    expect(() => loadConfig({ path: filePath, homeDir: home })).toThrow(/exceeds/);
  });

  it("reports a recursive YAML structure as a config error", () => {
    const filePath = writeConfig("example: &group\n  same_group: *group\n");
    expect(() => loadConfig({ path: filePath, homeDir: home })).toThrow(/recursive YAML alias/);
  });
});

it("applies disabled directory rules below a component beginning with two dots", () => {
  const parent = path.join(home, "skills");
  const child = path.join(parent, "..notes", "skill");
  fs.mkdirSync(child, { recursive: true });
  const config = {
    ...DEFAULT_CONFIG,
    safety: { ...DEFAULT_CONFIG.safety, disabled_directories: [parent] },
  };
  expect(resolveTrust(config, { sourcePath: child }, { homeDir: home })).toBe("disabled");
});

describe("resolveConfigPath", () => {
  /** Run with the named variables removed, restoring the whole env afterwards. */
  function withoutEnv(names: string[], run: () => void): void {
    const saved = { ...process.env };
    process.env = { ...process.env };
    for (const name of names) {
      Reflect.deleteProperty(process.env, name);
    }
    try {
      run();
    } finally {
      process.env = saved;
    }
  }

  it("uses XDG_CONFIG_HOME on Linux", { skip: process.platform !== "linux" }, () => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = "/tmp/xdg-config";

    try {
      withoutEnv(["HEY_HI_HELLO_CONFIG"], () => {
        // No home given: this machine's conventions apply, so XDG wins.
        expect(resolveConfigPath()).toBe("/tmp/xdg-config/hey-hi-hello/config.yaml");
        // A home was given by the caller, and it wins.
        expect(resolveConfigPath(home)).toBe(path.join(home, ".config/hey-hi-hello/config.yaml"));
      });
    } finally {
      if (previous === undefined) {
        Reflect.deleteProperty(process.env, "XDG_CONFIG_HOME");
      } else {
        process.env.XDG_CONFIG_HOME = previous;
      }
    }
  });

  it("uses ~/Library/Application Support on macOS", { skip: process.platform !== "darwin" }, () => {
    withoutEnv(["XDG_CONFIG_HOME", "HEY_HI_HELLO_CONFIG"], () => {
      expect(resolveConfigPath(home)).toBe(
        path.join(home, "Library/Application Support/hey-hi-hello/config.yaml"),
      );
    });
  });

  it("uses %APPDATA% on Windows", { skip: process.platform !== "win32" }, () => {
    withoutEnv(["XDG_CONFIG_HOME", "HEY_HI_HELLO_CONFIG"], () => {
      expect(resolveConfigPath(home)).toBe(
        path.join(home, "AppData/Roaming/hey-hi-hello/config.yaml"),
      );
    });
  });

  it("falls back to ~/.config when XDG is unset", { skip: process.platform !== "linux" }, () => {
    const run = (): void => {
      expect(resolveConfigPath(home)).toBe(path.join(home, ".config/hey-hi-hello/config.yaml"));
    };

    withoutEnv(["XDG_CONFIG_HOME", "HEY_HI_HELLO_CONFIG"], run);
  });
});

describe("trust resolution", () => {
  it("marks skills inside a trusted directory", () => {
    const skillsRoot = path.join(home, ".agents/skills");
    fs.mkdirSync(path.join(skillsRoot, "foo"), { recursive: true });
    const trust = resolveTrust(
      {
        ...DEFAULT_CONFIG,
        safety: { ...DEFAULT_CONFIG.safety, trusted_directories: [skillsRoot] },
      },
      { sourcePath: path.join(skillsRoot, "foo") },
      { homeDir: home },
    );

    expect(trust).toBe("trusted");
  });

  it("matches nested skills from a parent directory entry", () => {
    const skillsRoot = path.join(home, ".agents/skills");
    fs.mkdirSync(path.join(skillsRoot, "foo"), { recursive: true });
    const skillsRoot2 = path.join(home, ".custom/skills");
    fs.mkdirSync(path.join(skillsRoot2, "nested", "deep"), { recursive: true });

    const trust = resolveTrust(
      {
        ...DEFAULT_CONFIG,
        safety: { ...DEFAULT_CONFIG.safety, trusted_directories: ["~/.custom/skills"] },
      },
      { sourcePath: path.join(skillsRoot2, "nested", "deep") },
      { homeDir: home },
    );

    expect(trust).toBe("trusted");
  });

  it("lets a disabled subtree override a broader trusted directory", () => {
    const skillsRoot = path.join(home, ".agents/skills");
    fs.mkdirSync(path.join(skillsRoot, "blocked"), { recursive: true });

    const trust = resolveTrust(
      {
        ...DEFAULT_CONFIG,
        safety: {
          ...DEFAULT_CONFIG.safety,
          trusted_directories: [skillsRoot],
          disabled_directories: [path.join(skillsRoot, "blocked")],
        },
      },
      { sourcePath: path.join(skillsRoot, "blocked") },
      { homeDir: home },
    );

    expect(trust).toBe("disabled");
  });

  it("falls back to default_trust for unmatched directories", () => {
    const trust = resolveTrust(
      { ...DEFAULT_CONFIG, safety: { ...DEFAULT_CONFIG.safety, default_trust: "disabled" } },
      { sourcePath: path.join(home, ".agents/skills/foo") },
      { homeDir: home },
    );

    expect(trust).toBe("disabled");
  });

  it("matches a symlinked skill directory through its real path", () => {
    const real = path.join(root, "real-skills");
    fs.mkdirSync(path.join(real, "linked"), { recursive: true });
    const linked = path.join(home, ".agents/skills/linked");
    fs.mkdirSync(path.join(home, ".agents/skills"), { recursive: true });
    fs.symlinkSync(real, path.join(home, ".agents/skills/real-link"), "dir");

    const resolver = createTrustResolver(
      {
        ...DEFAULT_CONFIG,
        safety: { ...DEFAULT_CONFIG.safety, trusted_directories: [real] },
      },
      { homeDir: home },
    );

    expect(resolver({ sourcePath: path.join(home, ".agents/skills/real-link/linked") })).toBe(
      "trusted",
    );
  });

  it("returns unknown when no directories are configured", () => {
    expect(resolveTrust(DEFAULT_CONFIG, { sourcePath: "/nowhere" }, { homeDir: home })).toBe(
      "unknown",
    );
  });
});

describe("resolveVisibility", () => {
  it("honors the individual switches at transparent", () => {
    const config = {
      ...DEFAULT_CONFIG,
      visibility: {
        ...DEFAULT_CONFIG.visibility,
        show_scores: true,
        show_reasons: false,
        show_activation_status: false,
        show_trust: false,
      },
    };

    expect(resolveVisibility(config)).toEqual({
      showScores: true,
      showReasons: false,
      showActivationStatus: false,
      showTrust: false,
    });
  });

  it("hides all detail at minimal and shows all at verbose", () => {
    const minimal = resolveVisibility({
      ...DEFAULT_CONFIG,
      visibility: { ...DEFAULT_CONFIG.visibility, level: "minimal", show_scores: true },
    });
    const verbose = resolveVisibility({
      ...DEFAULT_CONFIG,
      visibility: {
        ...DEFAULT_CONFIG.visibility,
        level: "verbose",
        show_scores: false,
        show_reasons: false,
      },
    });

    expect(minimal).toEqual({
      showScores: false,
      showReasons: false,
      showActivationStatus: false,
      showTrust: false,
    });
    expect(verbose).toEqual({
      showScores: true,
      showReasons: true,
      showActivationStatus: true,
      showTrust: true,
    });
  });
});

describe("resolveVaultPath", () => {
  it("expands ~ and relative paths against home", () => {
    expect(resolveVaultPath(DEFAULT_CONFIG, home)).toBe(path.join(home, ".hey-hi-hello/vault"));

    const relative = {
      ...DEFAULT_CONFIG,
      vault: { ...DEFAULT_CONFIG.vault, path: "parked/skills" },
    };
    expect(resolveVaultPath(relative, home)).toBe(path.join(home, "parked/skills"));
  });

  it("keeps an absolute path as written", () => {
    const custom = path.join(root, "custom-vault");
    expect(
      resolveVaultPath(
        { ...DEFAULT_CONFIG, vault: { ...DEFAULT_CONFIG.vault, path: custom } },
        home,
      ),
    ).toBe(custom);
  });
});

describe("isInsideOrEqual", () => {
  it("matches identical paths with different casing on win32", () => {
    const original = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    try {
      expect(isInsideOrEqual("c:/users/me/skills", "C:/Users/Me/skills")).toBe(true);
      expect(isInsideOrEqual("c:/users/me/skills", "C:/Users/Me/skills/alpha")).toBe(true);
      expect(isInsideOrEqual("c:/users/me/skills", "C:/Users/Me/skills-other")).toBe(false);
    } finally {
      if (original) Object.defineProperty(process, "platform", original);
    }
  });
});
