import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installModel, modelStatus, removeModel } from "../src/model-installer.js";
import { loadProvider } from "../src/model-runtime.js";
import { cleanup, makeTempDir } from "./helpers.js";

let home: string;
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  home = makeTempDir("hhh-model-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  request.mockReset().mockRejectedValue(new Error("unexpected network access"));
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  cleanup(home);
});

describe("optional MiniLM installation", () => {
  it("discloses the pinned download without creating state or fetching on load", async () => {
    const status = modelStatus(home);
    expect(status).toMatchObject({
      installed: false,
      model: "sentence-transformers/all-MiniLM-L6-v2",
      revision: "1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
      downloadBytes: 102250131,
      license: "Apache-2.0",
    });
    expect(status.disclosure).toContain("onnxruntime-web@1.22.0");
    expect(status.disclosure).toContain("Apache-2.0");
    await expect(loadProvider(home)).rejects.toThrow(/not installed/i);
    removeModel(home);
    expect(fs.readdirSync(home)).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["short", new Uint8Array(349), /size/i],
    ["oversized", new Uint8Array(351), /size/i],
    ["tampered", new Uint8Array(350), /SHA-256/i],
  ] as const)("rejects a %s file before publishing anything", async (_, bytes, error) => {
    request.mockResolvedValueOnce(new Response(bytes));
    await expect(installModel(home)).rejects.toThrow(error);
    const status = modelStatus(home);
    expect(status.installed).toBe(false);
    expect(fs.readdirSync(path.dirname(status.directory))).toEqual([]);
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      `https://huggingface.co/${status.model}/resolve/${status.revision}/tokenizer_config.json`,
    );
    expect(options).toMatchObject({ redirect: "manual", signal: expect.any(AbortSignal) });
  });

  it("allows Hugging Face's relative cache redirect but refuses an unrelated origin", async () => {
    request
      .mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: "/api/resolve-cache/file" } }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://hf.co.example.org/file" },
        }),
      );
    await expect(installModel(home)).rejects.toThrow(/redirect/i);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("removes staging after a verified file if the next request fails", async () => {
    const config =
      '{"do_lower_case": true, "unk_token": "[UNK]", "sep_token": "[SEP]", "pad_token": "[PAD]", "cls_token": "[CLS]", "mask_token": "[MASK]", "tokenize_chinese_chars": true, "strip_accents": null, "name_or_path": "nreimers/MiniLM-L6-H384-uncased", "do_basic_tokenize": true, "never_split": null, "tokenizer_class": "BertTokenizer", "model_max_length": 512}';
    request
      .mockResolvedValueOnce(new Response(config))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(installModel(home)).rejects.toThrow(/503/);
    expect(fs.readdirSync(path.dirname(modelStatus(home).directory))).toEqual([]);
  });

  it("bounds redirects and stops reading an oversized stream immediately", async () => {
    request.mockImplementation(
      async () => new Response(null, { status: 307, headers: { location: "/again" } }),
    );
    await expect(installModel(home)).rejects.toThrow(/too many/i);
    expect(request).toHaveBeenCalledTimes(5);

    const cancel = vi.fn();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(350));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    request.mockResolvedValueOnce(new Response(stream));
    await expect(installModel(home)).rejects.toThrow(/size/i);
    expect(cancel).toHaveBeenCalledOnce();
    expect(fs.readdirSync(path.dirname(modelStatus(home).directory))).toEqual([]);
  });

  it("preserves unexpected files inside the model directory", () => {
    const { directory } = modelStatus(home);
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, "keep");
    fs.writeFileSync(file, "unrelated");
    expect(() => removeModel(home)).toThrow(/unexpected files/i);
    expect(fs.readFileSync(file, "utf8")).toBe("unrelated");
  });

  it("never loads or overwrites a corrupt installation and removes only the model", async () => {
    const { directory } = modelStatus(home);
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, "tokenizer_config.json");
    fs.writeFileSync(file, Buffer.alloc(350));
    const sibling = path.join(path.dirname(directory), "keep");
    fs.writeFileSync(sibling, "intact");
    expect(modelStatus(home).installed).toBe(false);
    await expect(loadProvider(home)).rejects.toThrow(/SHA-256/i);
    await expect(installModel(home)).rejects.toThrow(/remove/i);
    expect(fs.existsSync(file)).toBe(true);
    removeModel(home);
    removeModel(home);
    expect(fs.existsSync(directory)).toBe(false);
    expect(fs.readFileSync(sibling, "utf8")).toBe("intact");
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses to follow a state directory link, including for removal", async () => {
    const target = path.join(home, "outside");
    fs.mkdirSync(target);
    fs.symlinkSync(target, path.join(home, ".hey-hi-hello"), "junction");
    expect(modelStatus(home).installed).toBe(false);
    await expect(loadProvider(home)).rejects.toThrow();
    await expect(installModel(home)).rejects.toThrow();
    expect(() => removeModel(home)).toThrow();
    expect(fs.readdirSync(target)).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });
});
