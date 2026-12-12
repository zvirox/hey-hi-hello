import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeCacheFile } from "../src/index.js";
import type { SemanticProvider } from "../src/semantic.js";
import type { SkillRecord } from "../src/types.js";
import { buildVectorIndex, vectorIndexPath } from "../src/vector-index.js";
import { cleanup, makeTempDir, writeSkill } from "./helpers.js";

let homeDir: string;
beforeEach(() => {
  homeDir = makeTempDir("hhh-vectors-");
});
afterEach(() => cleanup(homeDir));

function skill(id: string): SkillRecord {
  return {
    id,
    name: id,
    description: "Inspect a synthetic fixture",
    category: "diagnostics",
    tags: ["traces", "logs"],
    sourcePath: homeDir,
    skillFile: path.join(homeDir, "SKILL.md"),
    scope: "shared",
    trust: "trusted",
    estimatedTokens: 42,
    contentHash: `sha256:${"a".repeat(64)}`,
    extraFrontmatter: { notes: "secret instructions" },
  };
}

const provider: SemanticProvider = {
  model: "fixture",
  revision: "r1",
  tokenizer: "words",
  pooling: "mean",
  dimensions: 2,
  async embed(texts) {
    return texts.map((text) => {
      if (text.includes("diagonal")) return [30, 40];
      if (text.includes("opposite")) return [-2, 0];
      if (text.includes("vertical")) return [0, 1];
      return [1, 0];
    });
  },
};

function readCache() {
  return fs.readFileSync(vectorIndexPath(homeDir), "utf8");
}

describe("offline vector index", () => {
  it("waits for verification before pruning or returning a warm snapshot", async () => {
    const inventory = [skill("first"), skill("second")];
    await buildVectorIndex(inventory, provider, { homeDir });
    const before = readCache();
    const unavailable = {
      ...provider,
      async ready() {
        throw new Error("Model verification failed");
      },
    };
    for (const subset of [inventory, inventory.slice(0, 1)]) {
      await expect(buildVectorIndex(subset, unavailable, { homeDir })).rejects.toThrow(
        "Model verification failed",
      );
      expect(readCache()).toBe(before);
    }
  });

  it("reports successful writes and complete warm hits as persisted", async () => {
    const inventory = [skill("alpha")];
    const cold = await buildVectorIndex(inventory, provider, { homeDir });
    expect(cold.persisted).toBe(true);
    const warm = await buildVectorIndex(inventory, provider, { homeDir });
    expect(warm).toMatchObject({ persisted: true, reused: 1 });
    const rebuilt = await buildVectorIndex(inventory, provider, { homeDir, rebuild: true });
    expect(rebuilt).toMatchObject({ persisted: true, embedded: 1 });
    const empty = await buildVectorIndex([], provider, { homeDir, rebuild: true });
    expect(empty.persisted).toBe(true);
    expect(JSON.parse(readCache()).entries).toEqual([]);
  });

  it("reports oversized writes without replacing the prior generation", async () => {
    await buildVectorIndex([skill("first")], provider, { homeDir });
    const original = readCache();
    expect(writeCacheFile(vectorIndexPath(homeDir), { entries: [] }, 8)).toBe(false);
    expect(readCache()).toBe(original);
  });

  it("keeps a rebuild searchable without replacing a linked cache file", async () => {
    const file = vectorIndexPath(homeDir);
    const target = path.join(homeDir, "target");
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(target, "untouched");
    fs.symlinkSync(target, file, "file");
    const index = await buildVectorIndex([skill("alpha")], provider, { homeDir, rebuild: true });
    expect(index.persisted).toBe(false);
    expect(index.search([1, 0], 1)).toEqual([{ id: "alpha", similarity: 1 }]);
    expect(fs.lstatSync(file).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(target, "utf8")).toBe("untouched");
  });

  it("embeds only named metadata fields and never persists input text or search queries", async () => {
    const item = skill("example");
    item.skillFile = writeSkill(homeDir, "private-source", "name: example", "private body");
    const inputs: string[] = [];
    const index = await buildVectorIndex(
      [item],
      {
        ...provider,
        async embed(texts) {
          inputs.push(...texts);
          return provider.embed(texts);
        },
      },
      { homeDir },
    );
    expect(inputs).toHaveLength(1);
    for (const field of [item.name, item.description, "diagnostics", ...item.tags]) {
      expect(inputs[0]).toContain(field);
    }
    expect(inputs[0]).not.toMatch(/private|secret|hhh-vectors|SKILL.md|sha256/);
    const original = readCache();
    expect(original).not.toMatch(/private|secret|hhh-vectors|Inspect|diagnostics|traces/);
    index.search([123456, 789012], 1);
    expect(readCache()).toBe(original);
    const file = vectorIndexPath(homeDir);
    expect(path.dirname(file)).toBe(path.join(homeDir, ".hey-hi-hello"));
    if (process.platform !== "win32") expect(fs.statSync(file).mode & 0o077).toBe(0);
  });

  it("uses exact cosine on cold and cached vectors with stable ID ties before limiting", async () => {
    const skills = ["diagonal", "opposite", "vertical", "zulu", "alpha"].map(skill);
    for (const inventory of [skills, [...skills].reverse()]) {
      const index = await buildVectorIndex(inventory, provider, { homeDir });
      const expected = [
        { id: "alpha", similarity: 1 },
        { id: "zulu", similarity: 1 },
        { id: "diagonal", similarity: expect.closeTo(0.6, 12) },
        { id: "vertical", similarity: 0 },
        { id: "opposite", similarity: -1 },
      ];
      expect(index.search([7, 0], 100)).toEqual(expected);
      expect(index.search([7, 0], 1)).toEqual(expected.slice(0, 1));
      expect(index.search([7, 0], 0)).toEqual([]);
    }
  });

  it("handles very large and subnormal finite values without overflowing the norm", async () => {
    const index = await buildVectorIndex(
      [skill("extreme")],
      {
        ...provider,
        async embed() {
          return [[Number.MAX_VALUE, Number.MAX_VALUE]];
        },
      },
      { homeDir },
    );
    expect(index.search([Number.MIN_VALUE, Number.MIN_VALUE], 1)[0]?.similarity).toBeCloseTo(1, 12);
  });

  it("batches misses, reuses unchanged IDs and prunes removed entries", async () => {
    const inventory = Array.from({ length: 101 }, (_, i) => skill(`sample-${i}`));
    const batches: number[] = [];
    const recording: SemanticProvider = {
      ...provider,
      async embed(texts) {
        batches.push(texts.length);
        return provider.embed(texts);
      },
    };
    const cold = await buildVectorIndex(inventory, recording, { homeDir });
    expect(cold).toMatchObject({ embedded: 101, reused: 0 });
    expect(batches.length).toBeGreaterThan(1);
    expect(Math.max(...batches)).toBeGreaterThan(1);
    batches.length = 0;
    const subset = [skill("sample-7"), skill("sample-2")];
    const warm = await buildVectorIndex(subset, recording, { homeDir });
    expect(warm).toMatchObject({ embedded: 0, reused: 2 });
    expect(batches).toEqual([]);
    expect(warm.search([1, 0], 50).map((hit) => hit.id)).toEqual(["sample-2", "sample-7"]);
    expect(readCache()).not.toContain("sample-99");
    const changed = { ...skill("sample-7"), contentHash: `sha256:${"b".repeat(64)}` };
    const next = [changed, skill("sample-2"), skill("sample-99")];
    expect(await buildVectorIndex(next, recording, { homeDir })).toMatchObject({
      embedded: 2,
      reused: 1,
    });
    expect(batches).toEqual([2]);
    expect(await buildVectorIndex(next, provider, { homeDir, rebuild: true })).toMatchObject({
      embedded: 3,
      reused: 0,
    });
    const empty = await buildVectorIndex([], recording, { homeDir });
    expect(empty.search([1, 0], 1)).toEqual([]);
    expect(readCache()).not.toContain("sample-");
  });

  it.each(["model", "revision", "tokenizer", "pooling"] as const)(
    "invalidates a changed %s",
    async (field) => {
      const items = [skill("alpha")];
      await buildVectorIndex(items, provider, { homeDir });
      const next = await buildVectorIndex(
        items,
        { ...provider, [field]: "different" },
        { homeDir },
      );
      expect(next).toMatchObject({ embedded: 1, reused: 0 });
    },
  );

  it("never mixes dimensions or reuses changed embedded text under the same ID and hash", async () => {
    const item = skill("alpha");
    await buildVectorIndex([item], provider, { homeDir });
    const changed = await buildVectorIndex([{ ...item, description: "vertical" }], provider, {
      homeDir,
    });
    expect(changed.search([0, 1], 1)).toEqual([{ id: "alpha", similarity: 1 }]);
    const larger = await buildVectorIndex(
      [item],
      {
        ...provider,
        dimensions: 3,
        async embed() {
          return [[1, 0, 0]];
        },
      },
      { homeDir },
    );
    expect(larger.embedded).toBe(1);
    expect(larger.search([1, 0, 0], 1)).toEqual([{ id: "alpha", similarity: 1 }]);
  });

  it("rebuilds malformed, stale, duplicate and invalid cached records", async () => {
    const items = [skill("alpha")];
    await buildVectorIndex(items, provider, { homeDir });
    const saved = JSON.parse(readCache());
    const entry = saved.entries[0];
    for (const bad of [
      "{",
      JSON.stringify({ ...saved, version: -1 }),
      JSON.stringify({ ...saved, entries: [entry, entry] }),
      JSON.stringify({ ...saved, entries: [null] }),
      ...[[0, 0], [1], ["1", 0], [null, 1], [-1, 0]].map((vector) =>
        JSON.stringify({ ...saved, entries: [{ ...entry, vector }] }),
      ),
    ]) {
      fs.writeFileSync(vectorIndexPath(homeDir), bad);
      const fixed = await buildVectorIndex(items, provider, { homeDir });
      expect(fixed.embedded).toBe(1);
      expect(fixed.search([1, 0], 1)).toEqual([{ id: "alpha", similarity: 1 }]);
      expect((await buildVectorIndex(items, provider, { homeDir })).reused).toBe(1);
    }
  });

  it("does not publish duplicate IDs or a partially successful rebuild", async () => {
    const item = skill("original");
    await buildVectorIndex([item], provider, { homeDir });
    const saved = readCache();
    await expect(buildVectorIndex([item, item], provider, { homeDir })).rejects.toThrow(
      /duplicate/i,
    );
    const inventory = Array.from({ length: 101 }, (_, i) => skill(`replacement-${i}`));
    let batches = 0;
    const failing: SemanticProvider = {
      ...provider,
      async embed(texts) {
        if (++batches === 2) throw new Error("inference failure");
        return provider.embed(texts);
      },
    };
    await expect(buildVectorIndex(inventory, failing, { homeDir })).rejects.toThrow(
      "inference failure",
    );
    expect(readCache()).toBe(saved);
  });

  it("rejects invalid dimensions, missing or extra rows and malformed vectors before publication", async () => {
    const items = [skill("alpha")];
    await buildVectorIndex(items, provider, { homeDir });
    const saved = readCache();
    for (const dimensions of [0, -1, 1.5, Number.NaN]) {
      await expect(
        buildVectorIndex([], { ...provider, dimensions }, { homeDir }),
      ).rejects.toThrow();
    }
    for (const rows of [
      [],
      [
        [1, 0],
        [0, 1],
      ],
      [[1]],
      [[0, 0]],
      [[Number.NaN, 1]],
      [[1, Number.POSITIVE_INFINITY]],
      [new Array<number>(2)],
    ]) {
      await expect(
        buildVectorIndex(
          items,
          {
            ...provider,
            async embed() {
              return rows;
            },
          },
          { homeDir, rebuild: true },
        ),
      ).rejects.toThrow();
      expect(readCache()).toBe(saved);
    }
  });

  it("validates queries even for an empty inventory and rejects invalid limits", async () => {
    const index = await buildVectorIndex([], provider, { homeDir });
    for (const query of [
      [1],
      [0, 0],
      [1, Number.POSITIVE_INFINITY],
      [Number.NaN, 1],
      new Array<number>(2),
    ]) {
      expect(() => index.search(query, 5)).toThrow();
    }
    for (const limit of [-1, 0.5, Number.POSITIVE_INFINITY, Number.NaN])
      expect(() => index.search([1, 0], limit)).toThrow();
  });

  it("preserves the previous generation on cancellation before or during embedding", async () => {
    await buildVectorIndex([skill("first")], provider, { homeDir });
    const saved = readCache();
    const controller = new AbortController();
    const options = { homeDir, signal: controller.signal };
    await expect(
      buildVectorIndex(
        [skill("second")],
        {
          ...provider,
          async embed(texts) {
            controller.abort();
            return provider.embed(texts);
          },
        },
        options,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    await expect(buildVectorIndex([skill("first")], provider, options)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(readCache()).toBe(saved);
  });

  it("keeps each in-memory snapshot isolated when a faster build publishes first", async () => {
    await buildVectorIndex([skill("first")], provider, { homeDir });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = buildVectorIndex(
      [skill("slow")],
      {
        ...provider,
        async embed(texts) {
          await gate;
          return provider.embed(texts);
        },
      },
      { homeDir, rebuild: true },
    );
    const fast = await buildVectorIndex([skill("vertical")], provider, { homeDir });
    release();
    const delayed = await slow;
    expect(delayed.persisted).toBe(false);
    expect(fast.persisted).toBe(true);
    expect(delayed.search([1, 0], 1)).toEqual([{ id: "slow", similarity: 1 }]);
    expect(fast.search([0, 1], 1)).toEqual([{ id: "vertical", similarity: 1 }]);
    expect((await buildVectorIndex([skill("vertical")], provider, { homeDir })).reused).toBe(1);
    const file = vectorIndexPath(homeDir);
    expect(fs.readdirSync(path.dirname(file))).toEqual([path.basename(file)]);
  });

  it("does not read or update a redirected state directory", async () => {
    const elsewhere = path.join(homeDir, "elsewhere");
    await buildVectorIndex([skill("alpha")], provider, { homeDir: elsewhere });
    const target = path.dirname(vectorIndexPath(elsewhere));
    const original = fs.readFileSync(vectorIndexPath(elsewhere), "utf8");
    fs.symlinkSync(target, path.dirname(vectorIndexPath(homeDir)), "dir");
    const built = await buildVectorIndex([skill("alpha"), skill("beta")], provider, { homeDir });
    expect(built.embedded).toBe(2);
    expect(built.persisted).toBe(false);
    expect(built.search([1, 0], 2)).toHaveLength(2);
    expect(fs.readFileSync(vectorIndexPath(elsewhere), "utf8")).toBe(original);
  });
});
