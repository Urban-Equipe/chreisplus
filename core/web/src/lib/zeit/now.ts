export function resolveNow(
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Date {
  const raw = env.CHREISPLUS_NOW;
  if (raw === undefined || raw === "") {
    return now();
  }
  const instant = new Date(raw);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid CHREISPLUS_NOW: ${raw}`);
  }
  return instant;
}
