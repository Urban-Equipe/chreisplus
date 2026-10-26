import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export type StartCopy = {
  titel: string;
  untertitel: string;
  empfohlen: string | null;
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
  const empfohlen =
    typeof doc.empfohlen === "string" && doc.empfohlen.trim() !== ""
      ? doc.empfohlen.trim()
      : null;
  return { titel, untertitel, empfohlen };
}
