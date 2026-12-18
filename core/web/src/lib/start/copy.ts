import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export type StartCopy = {
  titel: string;
  untertitel: string;
  empfohlen: string | null;
  /** Search-result title of the start page. Null keeps the default. */
  metaTitel: string | null;
  /** Meta description of the start page. Null falls back to `untertitel`. */
  metaBeschreibung: string | null;
};

/** Instance `start.yml`. Missing or incomplete copy means the start line stays the heading. */
export function loadStartCopy(instanceDir: string): StartCopy | null {
  const path = join(instanceDir, "start.yml");
  if (!existsSync(path)) {
    return null;
  }
  let raw: unknown;
  try {
    raw = parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const doc = raw as Record<string, unknown>;
  if (typeof doc.titel !== "string" || typeof doc.untertitel !== "string") {
    return null;
  }
  const titel = doc.titel.trim();
  const untertitel = doc.untertitel.trim();
  if (titel === "" || untertitel === "") {
    return null;
  }
  return {
    titel,
    untertitel,
    empfohlen: optionalText(doc.empfohlen),
    metaTitel: optionalText(doc.meta_titel),
    metaBeschreibung: optionalText(doc.meta_beschreibung),
  };
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
