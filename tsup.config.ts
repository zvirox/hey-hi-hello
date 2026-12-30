import { build, defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts", "src/hybrid-worker.ts"],
  format: ["esm"],
  target: "node20",
  clean: true,
  minify: false,
  sourcemap: true,
  banner: {
    js: "#!/usr/bin/env node",
  },
  // The generated plugin is copied outside dist and must have no shared chunks.
  onSuccess: async () => {
    await build({
      config: false,
      entry: ["src/adapters/opencode-runtime.ts"],
      format: ["esm"],
      target: "node20",
      clean: false,
      splitting: false,
    });
  },
});
