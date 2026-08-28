import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const WEB_ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const SCHEMAS_DIR = join(WEB_ROOT, "..", "schemas");

export function resolveInstanceDir(raw: string | undefined, cwd: string): string {
  if (raw === undefined || raw.trim() === "") {
    throw new Error("CHREISPLUS_INSTANCE is not set");
  }
  const resolved = resolve(cwd, raw);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error(`CHREISPLUS_INSTANCE is not a directory: ${resolved}`);
  }
  return resolved;
}
