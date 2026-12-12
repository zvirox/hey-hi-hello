import { rankHybrid } from "./hybrid.js";
import type { InferenceRequest, WorkerResponse } from "./manual-rank.js";
import { loadProvider } from "./model-runtime.js";

async function route(request: InferenceRequest): Promise<WorkerResponse> {
  const { prompt, skills, options, homeDir, rebuild } = request;
  const provider = await loadProvider(homeDir).catch(() => undefined);
  if (!provider) return { fallback: "model_unavailable" };
  const result = await rankHybrid(prompt, skills, options, provider, { homeDir, rebuild });
  return { result };
}

process.once("message", async (request: InferenceRequest) => {
  const response = await route(request).catch(() => ({ fallback: "inference_error" }));
  process.send?.(response);
});
