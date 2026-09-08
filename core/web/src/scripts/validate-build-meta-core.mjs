export const DEFAULT_TOLERANCE_MS = 1000;
export const MAX_TOLERANCE_MS = 300_000;
export const CANONICAL_UTC_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** @typedef {{ ok: true }} ValidateOk */
/** @typedef {{ ok: false, code: string }} ValidateErr */
/** @typedef {ValidateOk | ValidateErr} ValidateResult */

/**
 * @param {string} value
 * @returns {{ ok: true, ms: number } | { ok: false }}
 */
export function parseCanonicalUtcInstant(value) {
  if (!CANONICAL_UTC_INSTANT.test(value)) {
    return { ok: false };
  }

  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    return { ok: false };
  }

  if (new Date(ms).toISOString() !== value) {
    return { ok: false };
  }

  return { ok: true, ms };
}

/**
 * @param {string | undefined} raw
 * @returns {ValidateResult | { ok: true, value: number }}
 */
export function parseToleranceMs(raw) {
  if (raw === undefined || raw.trim() === "") {
    return { ok: true, value: DEFAULT_TOLERANCE_MS };
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, code: "INVALID_TOLERANCE" };
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > MAX_TOLERANCE_MS) {
    return { ok: false, code: "INVALID_TOLERANCE" };
  }

  return { ok: true, value };
}

/**
 * @param {{
 *   metaPath?: string;
 *   buildStartedAt?: string;
 *   toleranceMsRaw?: string;
 *   rawContent?: string;
 *   readFile?: (path: string) => string;
 *   nowMs?: number;
 * }} input
 * @returns {ValidateResult}
 */
export function validateBuildMeta(input) {
  const metaPath = input.metaPath?.trim();
  const buildStartedAtRaw = input.buildStartedAt?.trim();
  const nowMs = input.nowMs ?? Date.now();

  if (!metaPath) {
    return { ok: false, code: "MISSING_META_PATH" };
  }
  if (!buildStartedAtRaw) {
    return { ok: false, code: "MISSING_BUILD_STARTED_AT" };
  }

  const startedParsed = parseCanonicalUtcInstant(buildStartedAtRaw);
  if (!startedParsed.ok) {
    return { ok: false, code: "INVALID_BUILD_STARTED_AT" };
  }
  const startedAt = startedParsed.ms;

  const toleranceParsed = parseToleranceMs(input.toleranceMsRaw);
  if (!toleranceParsed.ok) {
    return toleranceParsed;
  }
  const toleranceMs = toleranceParsed.value;

  let raw = input.rawContent;
  if (raw === undefined) {
    if (!input.readFile) {
      return { ok: false, code: "FILE_READ_ERROR" };
    }
    try {
      raw = input.readFile(metaPath);
    } catch {
      return { ok: false, code: "FILE_READ_ERROR" };
    }
  }

  if (raw.trim() === "") {
    return { ok: false, code: "EMPTY_FILE" };
  }

  let doc;
  try {
    doc = JSON.parse(raw);
  } catch {
    return { ok: false, code: "MALFORMED_JSON" };
  }

  const buildInstant = doc?.buildInstant;
  if (typeof buildInstant !== "string" || buildInstant.trim() === "") {
    return { ok: false, code: "MISSING_BUILD_INSTANT" };
  }

  const instantParsed = parseCanonicalUtcInstant(buildInstant);
  if (!instantParsed.ok) {
    return { ok: false, code: "INVALID_BUILD_INSTANT" };
  }
  const instantMs = instantParsed.ms;

  if (instantMs + toleranceMs < startedAt) {
    return { ok: false, code: "STALE_BUILD_INSTANT" };
  }

  if (instantMs > nowMs + toleranceMs) {
    return { ok: false, code: "FUTURE_BUILD_INSTANT" };
  }

  return { ok: true };
}
