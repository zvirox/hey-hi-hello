import { fork } from "node:child_process";
import { performance } from "node:perf_hooks";
import { type HybridResult, hybridOptions, reportRetrieval } from "./hybrid.js";
import { DEFAULT_MIN_SCORE, type RankOptions, rankSkills } from "./ranker.js";
import type { SkillRecord } from "./types.js";

export interface InferenceRequest {
  prompt: string;
  skills: SkillRecord[];
  options: RankOptions;
  homeDir: string;
  rebuild: boolean;
}

export type WorkerResponse =
  | { result: HybridResult }
  | { fallback: "model_unavailable" | "inference_error" | "timeout" };

// A child process gives the deadline control over synchronous native inference too.
// Prompt and inventory travel over private IPC, never argv or the environment.
function infer(request: InferenceRequest, deadlineMs: number): Promise<WorkerResponse> {
  return new Promise((resolve) => {
    const source = import.meta.url.endsWith(".ts");
    const worker = fork(
      new URL(source ? "./hybrid-worker.ts" : "./hybrid-worker.js", import.meta.url),
      [],
      {
        stdio: ["ignore", "ignore", "ignore", "ipc"],
        execArgv: source ? ["--import", "tsx"] : [],
      },
    );
    const timer = setTimeout(() => finish({ fallback: "timeout" }), deadlineMs);
    function finish(response: WorkerResponse) {
      clearTimeout(timer);
      if (worker.exitCode === null && !worker.killed) worker.kill("SIGKILL");
      resolve(response);
    }
    worker.once("message", finish);
    worker.once("error", () => finish({ fallback: "inference_error" }));
    worker.once("exit", () => finish({ fallback: "inference_error" }));
    worker.send(request, (err) => {
      if (err) finish({ fallback: "inference_error" });
    });
  });
}

export async function manualHybrid(
  request: InferenceRequest,
  deadlineMs = 10_000,
): Promise<HybridResult> {
  const started = performance.now();
  const response = await infer(request, deadlineMs).catch(() => ({
    fallback: "inference_error" as const,
  }));
  const { prompt, skills } = request;
  const options = hybridOptions(request.options);
  const result =
    "result" in response
      ? response.result
      : reportRetrieval(rankSkills(prompt, skills, options), {
          requested: "hybrid",
          used: "lexical",
          threshold: options.minScore ?? DEFAULT_MIN_SCORE,
          fallback: response.fallback,
        });
  result.inProcessRankMs = Number((performance.now() - started).toFixed(2));
  return result;
}
