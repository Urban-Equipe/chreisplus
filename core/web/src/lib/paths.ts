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

/** Canonical `core/schemas` — never `CHREISPLUS_SCHEMAS` or `dist/schemas`. */
function sourceSchemasCandidates(): string[] {
  const out: string[] = [];
  if (typeof import.meta.url === "string") {
    const here = dirname(fileURLToPath(import.meta.url));
    out.push(join(here, "..", "..", "..", "schemas"));
  }
  out.push(join(WEB_ROOT, "..", "schemas"));
  return out;
}

function isExistingDir(dir: string): boolean {
  return existsSync(dir) && statSync(dir).isDirectory();
}

/** Clears cached schema dir resolution (tests only). */
export function resetSchemasDirCache(): void {
  cachedSchemasDir = null;
}

/**
 * Source JSON schemas for shipping into `dist/schemas`.
 * Ignores `CHREISPLUS_SCHEMAS`, which deploy scripts set to the dest path
 * before `astro build` (that dest is empty until this copy runs).
 */
export function requireSourceSchemasDir(): string {
  for (const dir of sourceSchemasCandidates()) {
    if (isExistingDir(dir)) {
      return dir;
    }
  }
  throw new Error(
    `Source SCHEMAS_DIR not found. Tried: ${sourceSchemasCandidates().join(", ")}.`,
  );
}

/** Fail fast when no schema directory can be resolved. */
export function requireSchemasDir(): string {
  if (cachedSchemasDir !== null) {
    return cachedSchemasDir;
  }
  for (const dir of schemasCandidates()) {
    if (isExistingDir(dir)) {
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
