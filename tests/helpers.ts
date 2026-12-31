import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function makeTempDir(prefix = "hhh-test-"): string {
  // Match the physical paths supplied by the hosts. TMPDIR can start with
  // /var on macOS or a Windows short name such as RUNNER~1.
  return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

export function writeSkill(
  home: string,
  relativeDir: string,
  frontmatter: string,
  body = "body",
  bom = false,
): string {
  const dir = path.join(home, relativeDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SKILL.md");
  fs.writeFileSync(file, `${bom ? "\uFEFF" : ""}---\n${frontmatter}\n---\n${body}\n`);
  return file;
}

export function cleanup(directory: string): void {
  fs.rmSync(directory, { recursive: true, force: true });
}

/**
 * Removes the config-location environment variables for the duration of `run`,
 * so a test that writes a config at the platform path is not redirected by a
 * `XDG_CONFIG_HOME` set on the machine (CI runners set it; desktops may too).
 * Returns whatever `run` returns.
 */
export function withoutConfigEnv<T>(run: () => T): T {
  const saved = {
    xdg: process.env.XDG_CONFIG_HOME,
    override: process.env.HEY_HI_HELLO_CONFIG,
  };
  Reflect.deleteProperty(process.env, "XDG_CONFIG_HOME");
  Reflect.deleteProperty(process.env, "HEY_HI_HELLO_CONFIG");
  try {
    return run();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      const name = key === "xdg" ? "XDG_CONFIG_HOME" : "HEY_HI_HELLO_CONFIG";
      if (value === undefined) {
        Reflect.deleteProperty(process.env, name);
      } else {
        process.env[name] = value;
      }
    }
  }
}
