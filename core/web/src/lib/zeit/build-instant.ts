let cachedProcessEnvInstant: Date | null = null;

/** Clears the process.env build-instant cache (tests only). */
export function resetBuildInstantCache(): void {
  cachedProcessEnvInstant = null;
}

export function resolveBuildInstant(
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Date {
  const value = env.CHREISPLUS_BUILD_TIME;
  if (value !== undefined && value !== "") {
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) {
      throw new Error(`Invalid CHREISPLUS_BUILD_TIME: ${value}`);
    }
    return instant;
  }

  if (env === process.env) {
    if (cachedProcessEnvInstant === null) {
      cachedProcessEnvInstant = now();
    }
    return cachedProcessEnvInstant;
  }

  return now();
}
