import { parseAboFilter } from "./canonical-filter";
import type { AboFilterVersion, AboFrequenz } from "./types";

export type SubscribeValidationConfig = {
  allowedKeys: Set<string>;
  quartierSlugs: Set<string>;
  allowedKreis: Set<number>;
};

export type SubscribeInput = {
  email: string;
  frequenz: AboFrequenz;
  filterPath: string;
  filterVersion: AboFilterVersion;
};

const ALLOWED_FIELD_KEYS = new Set([
  "email",
  "frequenz",
  "filter_pfad",
  "filter_version",
  "firma",
]);

const FREQUENZEN = new Set<AboFrequenz>(["woechentlich", "monatlich"]);

export const MAX_SUBSCRIBE_EMAIL_LENGTH = 254;
export const MAX_SUBSCRIBE_FILTER_PATH_LENGTH = 512;

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function validateSubscribeForm(
  fields: Record<string, string>,
  config: SubscribeValidationConfig,
): { ok: true; value: SubscribeInput } | { ok: false; error: string } {
  for (const key of Object.keys(fields)) {
    if (!ALLOWED_FIELD_KEYS.has(key)) {
      return { ok: false, error: "unknown_field" };
    }
  }

  const emailRaw = fields.email?.trim().toLowerCase() ?? "";
  if (
    emailRaw === "" ||
    emailRaw.length > MAX_SUBSCRIBE_EMAIL_LENGTH ||
    !isEmail(emailRaw)
  ) {
    return { ok: false, error: "email" };
  }

  const frequenz = fields.frequenz?.trim() as AboFrequenz | undefined;
  if (frequenz === undefined || !FREQUENZEN.has(frequenz)) {
    return { ok: false, error: "frequenz" };
  }

  const filterPathRaw = fields.filter_pfad ?? "";
  if (
    filterPathRaw === "" ||
    filterPathRaw.length > MAX_SUBSCRIBE_FILTER_PATH_LENGTH
  ) {
    return { ok: false, error: "filter_pfad" };
  }

  const versionRaw = fields.filter_version?.trim() ?? "";
  if (!/^\d+$/.test(versionRaw)) {
    return { ok: false, error: "filter_version" };
  }
  const filterVersion = Number(versionRaw);
  if (!Number.isInteger(filterVersion)) {
    return { ok: false, error: "filter_version" };
  }

  const parsed = parseAboFilter(
    filterVersion,
    filterPathRaw,
    config.allowedKeys,
    config.quartierSlugs,
    config.allowedKreis,
  );
  if (parsed === null) {
    return { ok: false, error: "filter_pfad" };
  }

  return {
    ok: true,
    value: {
      email: emailRaw,
      frequenz,
      filterPath: filterPathRaw,
      filterVersion: filterVersion as AboFilterVersion,
    },
  };
}
