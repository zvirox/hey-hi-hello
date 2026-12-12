import path from "node:path";
import { pathToFileURL } from "node:url";
import { modelPins, verifiedModel } from "./model-installer.js";
import type { SemanticProvider } from "./semantic.js";

const DIMENSIONS = 384;
const MAX_TOKENS = 256;
const BATCH_SIZE = 8;

// The parent may validate a cache snapshot against these pins while the
// worker verifies the files. Only the worker imports the optional runtime.
export const miniLMIdentity = {
  model: modelPins.model,
  revision: modelPins.revision,
  tokenizer: `${modelPins.tokenizer}:wordpiece-256`,
  pooling: `masked-mean-l2:${modelPins.runtime}`,
  dimensions: DIMENSIONS,
} as const;

// Only the two pinned ESM bundles supply these APIs. No runtime dependency
// or package lookup through the project or its parent node_modules.
interface Encoder {
  encode(text: string): { ids: number[] };
}
interface Output {
  dims: number[];
  data: Float32Array;
}
interface Session {
  run(feeds: Record<string, unknown>): Promise<{ last_hidden_state: Output }>;
}
interface Runtime {
  env: { wasm: { numThreads: number; wasmBinary: Uint8Array } };
  Tensor: new (type: "int64", data: BigInt64Array, dims: number[]) => unknown;
  InferenceSession: {
    create(model: Uint8Array, options: { executionProviders: string[] }): Promise<Session>;
  };
}

function tokens(encoder: Encoder, text: string) {
  // Bound tokenizer work even for a single very long metadata field.
  const { ids } = encoder.encode(text.slice(0, 16384));
  if (ids.length > MAX_TOKENS) {
    ids.splice(MAX_TOKENS - 1, ids.length - MAX_TOKENS); // retain [SEP]
  }
  return ids;
}

async function embedBatch(ort: Runtime, session: Session, rows: number[][]) {
  const width = Math.max(...rows.map((row) => row.length));
  const shape = [rows.length, width];
  const ids = new BigInt64Array(rows.length * width);
  const mask = new BigInt64Array(ids.length);
  for (const [i, row] of rows.entries()) {
    ids.set(row.map(BigInt), i * width);
    mask.fill(1n, i * width, i * width + row.length);
  }
  const { last_hidden_state: output } = await session.run({
    input_ids: new ort.Tensor("int64", ids, shape),
    attention_mask: new ort.Tensor("int64", mask, shape),
    token_type_ids: new ort.Tensor("int64", new BigInt64Array(ids.length), shape),
  });
  if (
    output.dims.length !== 3 ||
    output.dims[0] !== rows.length ||
    output.dims[1] !== width ||
    output.dims[2] !== DIMENSIONS
  ) {
    throw new Error("Unexpected MiniLM output shape");
  }

  // Masked mean pooling followed by L2 normalization. The mean divisor
  // cancels in the normalization, so sum only non-padding positions.
  return rows.map((row, i) => {
    const vector = new Array<number>(DIMENSIONS).fill(0);
    for (let token = 0; token < row.length; token++) {
      const offset = (i * width + token) * DIMENSIONS;
      for (const [d, value] of vector.entries())
        vector[d] = value + (output.data[offset + d] ?? Number.NaN);
    }
    const length = Math.hypot(...vector);
    if (!Number.isFinite(length) || length === 0) throw new Error("Invalid MiniLM embedding");
    return vector.map((value) => value / length);
  });
}

export async function loadProvider(homeDir: string): Promise<SemanticProvider> {
  const { directory, files } = verifiedModel(homeDir);
  const local = (name: string) => pathToFileURL(path.join(directory, name)).href;
  const { Tokenizer } = await import(local("tokenizers.mjs"));
  const encoder: Encoder = new Tokenizer(
    JSON.parse(files["tokenizer.json"].toString()),
    JSON.parse(files["tokenizer_config.json"].toString()),
  );
  const ort: Runtime = await import(local("ort.wasm.bundle.min.mjs"));
  // One thread avoids worker creation. The adjacent verified .mjs loader
  // receives WASM bytes directly and the session receives the ONNX bytes.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = files["ort-wasm-simd-threaded.wasm"];
  const session = await ort.InferenceSession.create(files["model.onnx"], {
    executionProviders: ["wasm"],
  });
  return {
    ...miniLMIdentity,
    async embed(texts) {
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        const rows = texts.slice(i, i + BATCH_SIZE).map((text) => tokens(encoder, text));
        vectors.push(...(await embedBatch(ort, session, rows)));
      }
      return vectors;
    },
  };
}
