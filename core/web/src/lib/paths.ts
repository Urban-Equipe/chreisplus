import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** core/web — npm scripts and Vitest run with this as cwd. */
export const WEB_ROOT = process.cwd();

let cachedSchemasDir: string | null = null;

function schemasCandidates(): string[] {
  const out: string[] = [];
  const env = process.env.CHREISPLUS_SCHEMAS;
  if (env !== undefined && env.trim() !== "") {
    out.push(resolve(env));
  }
  if (typeof import.meta.url === "string") {
    const here = dirname(fileURLToPath(import.meta.url));
    // Source: core/web/src/lib → core/schemas
    out.push(join(here, "..", "..", "..", "schemas"));
    // Bundled SSR chunk: dist/server/chunks → dist/schemas
    out.push(join(here, "..", "..", "schemas"));
    // Server entry sibling: dist/server → dist/schemas
    out.push(join(here, "..", "schemas"));
  }
  out.push(join(WEB_ROOT, "..", "schemas"));
  out.push(join(WEB_ROOT, "schemas"));
  return out;
}

/** Clears cached schema dir resolution (tests only). */
export function resetSchemasDirCache(): void {
  cachedSchemasDir = null;
}

/** Fail fast when no schema directory can be resolved. */
export function requireSchemasDir(): string {
  if (cachedSchemasDir !== null) {
    return cachedSchemasDir;
  }
  for (const dir of schemasCandidates()) {
    if (existsSync(dir) && statSync(dir).isDirectory()) {
      cachedSchemasDir = dir;
      return dir;
    }
  }
  throw new Error(
    `SCHEMAS_DIR not found. Tried: ${schemasCandidates().join(", ")}. Set CHREISPLUS_SCHEMAS or ship core/schemas in the deploy bundle.`,
  );
}

export function resolveInstanceDir(
  raw: string | undefined,
  cwd: string,
): string {
  if (raw === undefined || raw.trim() === "") {
    throw new Error("CHREISPLUS_INSTANCE is not set");
  }
  const resolved = resolve(cwd, raw);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error(`CHREISPLUS_INSTANCE is not a directory: ${resolved}`);
  }
  return resolved;
}
