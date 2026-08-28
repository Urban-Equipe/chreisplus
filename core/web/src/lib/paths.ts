import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/** core/web — npm scripts and Vitest run with this as cwd. */
export const WEB_ROOT = process.cwd();
export const SCHEMAS_DIR = join(WEB_ROOT, "..", "schemas");

/** Fail fast when cwd is wrong (Astro bundles import.meta.url; WEB_ROOT stays process.cwd()). */
export function requireSchemasDir(): string {
  if (!existsSync(SCHEMAS_DIR) || !statSync(SCHEMAS_DIR).isDirectory()) {
    throw new Error(
      `SCHEMAS_DIR not found at ${SCHEMAS_DIR}. Expected cwd is core/web; schemas live at core/schemas.`,
    );
  }
  return SCHEMAS_DIR;
}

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
