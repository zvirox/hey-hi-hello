import { fork } from "node:child_process";
import { performance } from "node:perf_hooks";
import { type HybridResult, hybridOptions, rankHybrid, reportRetrieval } from "./hybrid.js";
import { miniLMIdentity } from "./model-runtime.js";
import { DEFAULT_MIN_SCORE, type RankOptions, rankSkills } from "./ranker.js";
import type { SemanticProvider } from "./semantic.js";
import { maskQuotedOperands } from "./task-envelope.js";
import type { RetrievalReport, SkillRecord } from "./types.js";

export interface InferenceRequest {
  prompt: string;
  skills: SkillRecord[];
  options: RankOptions;
  homeDir: string;
  rebuild: boolean;
}

type Fallback = NonNullable<RetrievalReport["fallback"]>;
export type WorkerResponse = { ready: true } | { vectors: number[][] } | { fallback: Fallback };

class EncoderFailure extends Error {
  constructor(readonly reason: Fallback) {
    super(reason);
  }
}

// Keep synchronous WASM in a killable child. The parent scores lexical
// candidates and validates cached vectors while the child loads MiniLM.
function startEncoder(homeDir: string, deadlineMs: number) {
  const source = import.meta.url.endsWith(".ts");
  const worker = fork(
    new URL(source ? "./hybrid-worker.ts" : "./hybrid-worker.js", import.meta.url),
    [],
    {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: source ? ["--import", "tsx"] : [],
    },
  );
  let pending: ((reply: WorkerResponse) => void) | undefined;
  let failure: Fallback | undefined;
  function receive(reply: WorkerResponse) {
    const resolve = pending;
    pending = undefined;
    resolve?.(reply);
  }
  function stop(reason: Fallback) {
    failure ??= reason;
    receive({ fallback: failure });
    if (worker.exitCode === null && !worker.killed) worker.kill("SIGKILL");
  }
  worker.on("message", receive);
  worker.once("error", () => stop("inference_error"));
  worker.once("exit", () => stop("inference_error"));
  const timer = setTimeout(() => stop("timeout"), deadlineMs);

  function send(input: string | readonly string[]): Promise<WorkerResponse> {
    if (failure) return Promise.resolve({ fallback: failure });
    if (pending) throw new Error("Concurrent encoder requests");
    return new Promise((resolve) => {
      pending = resolve;
      worker.send(input, (err) => {
        if (err) stop("inference_error");
      });
    });
  }

  const started = send(homeDir);
  const provider: SemanticProvider = {
    ...miniLMIdentity,
    async ready() {
      const reply = await started;
      if ("fallback" in reply) throw new EncoderFailure(reply.fallback);
      if (!("ready" in reply)) throw new Error("Unexpected worker response");
    },
    async embed(texts) {
      const reply = await send(texts);
      if ("fallback" in reply) throw new EncoderFailure(reply.fallback);
      if (!("vectors" in reply)) throw new Error("Unexpected worker response");
      return reply.vectors;
    },
  };
  return {
    provider,
    close() {
      clearTimeout(timer);
      if (worker.exitCode === null && !worker.killed) worker.kill("SIGKILL");
    },
  };
}

export async function manualHybrid(
  request: InferenceRequest,
  deadlineMs = 10_000,
): Promise<HybridResult> {
  const started = performance.now();
  const { prompt, skills, options, homeDir, rebuild } = request;
  let encoder: ReturnType<typeof startEncoder> | undefined;
  function start() {
    encoder = startEncoder(homeDir, deadlineMs);
    return encoder.provider;
  }
  try {
    return await rankHybrid(prompt, skills, options, start, { homeDir, rebuild });
  } catch (err) {
    const fallback = err instanceof EncoderFailure ? err.reason : "inference_error";
    const lexical = hybridOptions(options);
    const result = reportRetrieval(rankSkills(prompt, skills, lexical), {
      requested: "hybrid",
      used: "lexical",
      ...(maskQuotedOperands(prompt) !== prompt && { quotedTextMasked: true }),
      threshold: lexical.minScore ?? DEFAULT_MIN_SCORE,
      fallback,
    });
    result.inProcessRankMs = Number((performance.now() - started).toFixed(2));
    return result;
  } finally {
    encoder?.close();
  }
}
