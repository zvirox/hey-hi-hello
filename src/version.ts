import fs from "node:fs";
import { fileURLToPath } from "node:url";

let cachedPackageVersion: string | undefined;

/** This package's own version, from its package.json (works from src/ and dist/). */
export function packageVersion(): string {
  if (cachedPackageVersion !== undefined) return cachedPackageVersion;
  try {
    const raw = fs.readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    cachedPackageVersion = typeof parsed.version === "string" ? parsed.version : "0.0.0";
  } catch {
    cachedPackageVersion = "0.0.0";
  }
  return cachedPackageVersion;
}
