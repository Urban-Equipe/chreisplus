import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { resolveInstanceDir } from "../paths";

let cachedProcessEnvInstant: Date | null = null;
let cachedMetaInstant: Date | null = null;

/** Clears build-instant caches (tests only). */
export function resetBuildInstantCache(): void {
  cachedProcessEnvInstant = null;
  cachedMetaInstant = null;
}

function buildInstantFromMeta(instanceDir: string): Date | null {
  const metaPath = join(instanceDir, "state", "build-meta.json");
  if (!existsSync(metaPath)) {
    return null;
  }
  const doc = JSON.parse(readFileSync(metaPath, "utf8")) as { buildInstant?: string };
  const value = doc.buildInstant;
  if (value === undefined || value === "") {
    return null;
  }
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid buildInstant in ${metaPath}: ${value}`);
  }
  return instant;
}

export function resolveBuildInstant(
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Date {
  const envValue = env.CHREISPLUS_BUILD_TIME;
  if (envValue !== undefined && envValue !== "") {
    const instant = new Date(envValue);
    if (Number.isNaN(instant.getTime())) {
      throw new Error(`Invalid CHREISPLUS_BUILD_TIME: ${envValue}`);
    }
    return instant;
  }

  const rawInstance = env.CHREISPLUS_INSTANCE;
  if (rawInstance !== undefined && rawInstance.trim() !== "") {
    if (env === process.env && cachedMetaInstant !== null) {
      return cachedMetaInstant;
    }
    try {
      const instanceDir = resolveInstanceDir(rawInstance, process.cwd());
      const fromMeta = buildInstantFromMeta(instanceDir);
      if (fromMeta !== null) {
        if (env === process.env) {
          cachedMetaInstant = fromMeta;
        }
        return fromMeta;
      }
    } catch {
      // Instance dir unavailable — fall through to dev default.
    }
  }

  const requireFrozen =
    env.NODE_ENV === "production" || env.CHREISPLUS_REQUIRE_BUILD_INSTANT === "1";
  if (requireFrozen) {
    throw new Error(
      "buildInstant unavailable in production: set CHREISPLUS_BUILD_TIME or ship state/build-meta.json with the instance",
    );
  }

  if (env === process.env) {
    if (cachedProcessEnvInstant === null) {
      cachedProcessEnvInstant = now();
    }
    return cachedProcessEnvInstant;
  }

  return now();
}
