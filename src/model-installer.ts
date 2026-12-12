import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveStateDir } from "./index.js";

const model = "sentence-transformers/all-MiniLM-L6-v2";
const revision = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41";
const hub = `https://huggingface.co/${model}/resolve/${revision}`;
const runtime = "onnxruntime-web@1.22.0";
const tokenizer = "@huggingface/tokenizers@0.2.0";
export const modelPins = { model, revision, runtime, tokenizer } as const;
const ort = `https://cdn.jsdelivr.net/npm/${runtime}/dist`;

// Pin the individual files from the npm tarballs. No package resolution,
// lifecycle scripts, remote manifest or platform-specific binaries.
const assets = [
  {
    name: "tokenizer_config.json",
    base: hub,
    bytes: 350,
    sha256: "acb92769e8195aabd29b7b2137a9e6d6e25c476a4f15aa4355c233426c61576b",
  },
  {
    name: "tokenizer.json",
    base: hub,
    bytes: 466247,
    sha256: "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
  },
  {
    name: "tokenizers.mjs",
    base: `https://cdn.jsdelivr.net/npm/${tokenizer}/dist`,
    bytes: 98937,
    sha256: "1c4a848f86156201c033d6cd08c4cf81ae1088552acec3367f31ef086edf5af0",
  },
  {
    name: "ort.wasm.bundle.min.mjs",
    base: ort,
    bytes: 48273,
    sha256: "e53392ea5f0e654acf1866c16564b340661ed5d238f692c3c2bd40b940f924a2",
  },
  {
    name: "ort-wasm-simd-threaded.mjs",
    base: ort,
    bytes: 20856,
    sha256: "30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8",
  },
  {
    name: "ort-wasm-simd-threaded.wasm",
    base: ort,
    bytes: 11210254,
    sha256: "71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4",
  },
  {
    name: "model.onnx",
    base: `${hub}/onnx`,
    bytes: 90405214,
    sha256: "6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452",
  },
] as const;
type Asset = (typeof assets)[number];
const downloadBytes = assets.reduce((sum, file) => sum + file.bytes, 0);

function modelDirectory(homeDir: string) {
  return path.join(resolveStateDir(homeDir), "models", "all-MiniLM-L6-v2");
}

// Check each component under the supplied home before following it.
function hasDirectory(directory: string, create = false): boolean {
  const stat = fs.lstatSync(directory, { throwIfNoEntry: false });
  if (!stat) {
    if (!create) return false;
    fs.mkdirSync(directory, { mode: 0o700 });
    return true;
  }
  if (!stat.isDirectory()) throw new Error(`Unsafe model directory: ${directory}`);
  return true;
}

function hasModel(homeDir: string, createParents = false) {
  const directory = modelDirectory(homeDir);
  return (
    hasDirectory(resolveStateDir(homeDir), createParents) &&
    hasDirectory(path.dirname(directory), createParents) &&
    hasDirectory(directory)
  );
}

function verify(asset: Asset, size: number, digest: string) {
  if (size !== asset.bytes) throw new Error(`Unexpected size for ${asset.name}`);
  if (digest !== asset.sha256) throw new Error(`SHA-256 mismatch for ${asset.name}`);
}

type ModelFiles = Record<Asset["name"], Buffer>;

// Status checks hash the same bytes as inference without retaining the model.
function checkInstallation(homeDir: string, files?: ModelFiles) {
  if (!hasModel(homeDir)) throw new Error("MiniLM is not installed");
  const directory = modelDirectory(homeDir);
  const scratch = files ? undefined : Buffer.allocUnsafe(1024 * 1024);
  for (const asset of assets) {
    const file = path.join(directory, asset.name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size !== asset.bytes)
      throw new Error(`Invalid model file: ${asset.name}`);
    const hash = createHash("sha256");
    const buffer = scratch ?? Buffer.allocUnsafe(asset.bytes);
    const fd = fs.openSync(file, "r");
    let size = 0;
    try {
      while (size < asset.bytes) {
        const offset = files ? size : 0;
        const count = fs.readSync(
          fd,
          buffer,
          offset,
          Math.min(buffer.length, asset.bytes - size),
          null,
        );
        if (!count) break;
        hash.update(buffer.subarray(offset, offset + count));
        size += count;
      }
    } finally {
      fs.closeSync(fd);
    }
    verify(asset, size, hash.digest("hex"));
    if (files) files[asset.name] = buffer;
  }
  return directory;
}

/** Verify executable code as well as data, before importing any optional module. */
export function verifiedModel(homeDir: string) {
  const files = {} as ModelFiles;
  const directory = checkInstallation(homeDir, files);
  return { directory, ...modelPins, files };
}

export function modelStatus(homeDir: string) {
  let installed = false;
  try {
    checkInstallation(homeDir);
    installed = true;
  } catch {
    // Missing, partial, linked and corrupt installations are all unavailable.
  }
  return {
    installed,
    directory: modelDirectory(homeDir),
    model,
    revision,
    license: "Apache-2.0",
    runtime,
    tokenizer,
    downloadBytes,
    disclosure: `${model} @ ${revision} (Apache-2.0), ${tokenizer} (Apache-2.0), ${runtime} (MIT, WebAssembly). ${downloadBytes} bytes from huggingface.co and cdn.jsdelivr.net. Inference runs offline.`,
  };
}

async function download(asset: Asset, directory: string) {
  let url = new URL(`${asset.base}/${asset.name}`);
  const signal = AbortSignal.timeout(180_000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await fetch(url, { signal, redirect: "manual" });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location || !asset.base.startsWith(hub)) throw new Error("Unexpected download redirect");
      url = new URL(location, url);
      if (
        url.protocol !== "https:" ||
        url.port ||
        url.username ||
        url.password ||
        !(url.hostname === "huggingface.co" || url.hostname.endsWith(".hf.co"))
      ) {
        throw new Error("Unsafe download redirect");
      }
      continue;
    }
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      throw new Error(`Could not download ${asset.name} (HTTP ${response.status})`);
    }
    const hash = createHash("sha256");
    let size = 0;
    const fd = fs.openSync(path.join(directory, asset.name), "wx", 0o600);
    try {
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > asset.bytes) throw new Error(`Unexpected size for ${asset.name}`);
        hash.update(chunk);
        fs.writeFileSync(fd, chunk);
      }
      verify(asset, size, hash.digest("hex"));
    } finally {
      fs.closeSync(fd);
    }
    return;
  }
  throw new Error("Too many download redirects");
}

export async function installModel(homeDir: string): Promise<void> {
  if (hasModel(homeDir, true)) {
    if (modelStatus(homeDir).installed) return;
    throw new Error(
      "Invalid MiniLM installation. Preview 'hey-hi-hello model remove', then use --yes to remove it before reinstalling.",
    );
  }
  const directory = modelDirectory(homeDir);
  const stage = fs.mkdtempSync(path.join(path.dirname(directory), ".minilm-"));
  try {
    for (const asset of assets) await download(asset, stage);
    fs.renameSync(stage, directory);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

export function removeModel(homeDir: string): void {
  if (!hasModel(homeDir)) return;
  const directory = modelDirectory(homeDir);
  for (const name of fs.readdirSync(directory)) {
    if (
      !assets.some((asset) => asset.name === name) ||
      !fs.lstatSync(path.join(directory, name)).isFile()
    ) {
      throw new Error("Refusing to remove unexpected files in the model directory");
    }
  }
  fs.rmSync(directory, { recursive: true });
}
