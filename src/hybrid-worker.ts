import type { WorkerResponse } from "./manual-rank.js";
import { loadProvider } from "./model-runtime.js";

function reply(response: WorkerResponse) {
  process.send?.(response);
}

process.once("message", async (homeDir: string) => {
  const provider = await loadProvider(homeDir).catch(() => undefined);
  if (!provider) return reply({ fallback: "model_unavailable" });

  // One batch in flight at a time. No paths, trust data, or skill bodies
  // are needed to embed the supplied metadata and query facets.
  process.on("message", async (texts: string[]) => {
    try {
      reply({ vectors: await provider.embed(texts) });
    } catch {
      reply({ fallback: "inference_error" });
    }
  });
  reply({ ready: true });
});
