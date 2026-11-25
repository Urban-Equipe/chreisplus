/**
 * Zugänglichkeit section of a Treffpunkt (canvas «Chreis+ Detailseiten»,
 * row «Z · Zugänglichkeit»). The Quelle mapping already turns source codes
 * into plain words; this module only sorts the merkmale into the three parts
 * the section draws and picks a status marker for the known words.
 *
 * - one row per need («Rollstuhl», «Zugang», …) with a status in words,
 * - «Vor Ort» as a list of facts that are there (WC, parking),
 * - values that are a bare web address as a «Ausführlich auf …» button.
 *
 * Missing information never shows: the mapping drops it, and a merkmal with
 * no usable value never reaches this module.
 */
import {
  formatMerkmalValueParts,
  type MerkmalValuePart,
  type TreffpunktLink,
} from "./treffpunkt-model";

export type ZugangStatus = "ja" | "teilweise";

export type ZugangIconKey =
  | "rollstuhl"
  | "gehen"
  | "sehen"
  | "hoeren"
  | "zugang";

export type ZugangBedarf = {
  label: string;
  icon: ZugangIconKey | null;
  werte: { parts: MerkmalValuePart[]; status: ZugangStatus | null }[];
};

export type ZugaenglichkeitModel = {
  bedarfe: ZugangBedarf[];
  vorOrt: string[];
  links: TreffpunktLink[];
  /** The title strip shows «Rollstuhlgängig» only on a clear yes. */
  rollstuhlgaengig: boolean;
};

const VOR_ORT = "vor ort";

const ICON_BY_LABEL: Readonly<Record<string, ZugangIconKey>> = {
  rollstuhl: "rollstuhl",
  gehbehinderung: "gehen",
  blind: "sehen",
  sehbehinderung: "sehen",
  gehörlos: "hoeren",
  schwerhörig: "hoeren",
  zugang: "zugang",
};

const STATUS_BY_VALUE: Readonly<Record<string, ZugangStatus>> = {
  zugänglich: "ja",
  hindernisfrei: "ja",
  vorhanden: "ja",
  "teilweise zugänglich": "teilweise",
};

/**
 * Ink stroke pictograms on a 48 × 48 grid, stroke 3, square caps, like the
 * Treffpunkt type icons.
 */
export const ZUGANG_ICONS: Readonly<Record<ZugangIconKey, string>> = {
  rollstuhl:
    "M16.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M20 15v13h11l5 11h4M20 21h10M14 24a11 11 0 1 0 16 13",
  gehen:
    "M17.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M21 15l-3 13 6 5v9M18 28l-5 14M21 17l9 6M30 23v19",
  sehen:
    "M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24zM19 24a5 5 0 1 0 10 0a5 5 0 1 0-10 0",
  hoeren:
    "M14 18a10 10 0 0 1 20 0c0 7-7 9-7 15a6 6 0 0 1-11 3M20 18a4 4 0 0 1 8 0c0 3-3 4-4 6",
  zugang: "M8 42V8h22v34M30 42h12M4 42h4M24 26v2",
};

function key(text: string): string {
  return text.trim().toLocaleLowerCase("de-CH");
}

function statusOf(value: string): ZugangStatus | null {
  return STATUS_BY_VALUE[key(value)] ?? null;
}

function hostLabel(href: string): string {
  return new URL(href).hostname.replace(/^www\./u, "");
}

function soleLink(value: string): TreffpunktLink | null {
  const parts = formatMerkmalValueParts(value);
  const [only] = parts;
  if (parts.length !== 1 || only === undefined || only.kind !== "link") {
    return null;
  }
  return { href: only.href, label: `Ausführlich auf ${hostLabel(only.href)}` };
}

export function zugaenglichkeitModel(
  merkmale: readonly { label: string; values: readonly string[] }[],
): ZugaenglichkeitModel | null {
  const bedarfe: ZugangBedarf[] = [];
  const vorOrt: string[] = [];
  const links: TreffpunktLink[] = [];
  for (const merkmal of merkmale) {
    if (key(merkmal.label) === VOR_ORT) {
      for (const value of merkmal.values) {
        if (!vorOrt.includes(value)) {
          vorOrt.push(value);
        }
      }
      continue;
    }
    const werte: ZugangBedarf["werte"] = [];
    for (const value of merkmal.values) {
      const link = soleLink(value);
      if (link !== null) {
        if (!links.some((seen) => seen.href === link.href)) {
          links.push(link);
        }
        continue;
      }
      werte.push({
        parts: formatMerkmalValueParts(value),
        status: statusOf(value),
      });
    }
    if (werte.length > 0) {
      bedarfe.push({
        label: merkmal.label,
        icon: ICON_BY_LABEL[key(merkmal.label)] ?? null,
        werte,
      });
    }
  }
  if (bedarfe.length === 0 && vorOrt.length === 0 && links.length === 0) {
    return null;
  }
  const rollstuhlgaengig = bedarfe.some(
    (bedarf) =>
      (bedarf.icon === "rollstuhl" || bedarf.icon === "zugang") &&
      bedarf.werte.some((wert) => wert.status === "ja"),
  );
  return { bedarfe, vorOrt, links, rollstuhlgaengig };
}
