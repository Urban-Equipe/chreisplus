export function resolveBuildInstant(
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Date {
  const value = env.CHREISPLUS_BUILD_TIME;
  if (value === undefined || value === "") {
    return now();
  }
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid CHREISPLUS_BUILD_TIME: ${value}`);
  }
  return instant;
}
