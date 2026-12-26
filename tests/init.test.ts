import fs from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { runInit } from "../src/init.js";
import { cleanup, makeTempDir } from "./helpers.js";

it("publishes no partial entry when the first install runs out of space", () => {
  const homeDir = makeTempDir();
  const install = () => runInit({ homeDir, agents: ["codex"] });
  const file = path.join(homeDir, ".agents/skills/hey-hi-hello/SKILL.md");
  try {
    const write = fs.writeFileSync;
    vi.spyOn(fs, "writeFileSync").mockImplementationOnce((fd) => {
      write(fd, "---\nname:");
      throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
    });
    expect(install).toThrow(/disk full/);
    expect(fs.readdirSync(path.dirname(file))).toEqual([]);
    expect(install().installed[0]?.status).toBe("installed");
    expect(fs.readFileSync(file, "utf8")).toContain("rank --stdin");
  } finally {
    vi.restoreAllMocks();
    cleanup(homeDir);
  }
});
