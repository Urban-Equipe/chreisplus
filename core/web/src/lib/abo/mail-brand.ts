import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

import { loadTheme } from "../theme/load-theme";
import type { EntityTypeKey } from "../theme/types";

/** An image that travels inside the mail (CID), so opening it loads nothing. */
export type MailLogo = {
  cid: string;
  filename: string;
  content: Buffer;
  alt: string;
  /** Display size in CSS px; the file itself may be larger for sharp screens. */
  width: number;
  height: number;
};

export type MailBrand = {
  ink: string;
  paper: string;
  primary: string;
  primaryLight: string;
  types: Record<EntityTypeKey, string>;
  logo: MailLogo | null;
  /** One line under every mail, e.g. who runs the project. */
  credit: string | null;
};

export const DEFAULT_MAIL_BRAND: MailBrand = {
  ink: "#000000",
  paper: "#FFFFFF",
  primary: "#7DC8E6",
  primaryLight: "#CBE9F5",
  types: {
    aktivitaet: "#FFF0A0",
    ressource: "#AF91B8",
    treffpunkt: "#AFC89B",
  },
  logo: null,
  credit: null,
};

const LOGO_DISPLAY_WIDTH = 92;
const LOGO_CID = "mail-logo";

function pngSize(content: Buffer): { width: number; height: number } | null {
  const signature = "89504e470d0a1a0a";
  if (
    content.length < 24 ||
    content.subarray(0, 8).toString("hex") !== signature
  ) {
    return null;
  }
  return { width: content.readUInt32BE(16), height: content.readUInt32BE(20) };
}

function readMailSection(instanceDir: string): Record<string, unknown> {
  const path = join(instanceDir, "theme.yml");
  if (!existsSync(path)) {
    return {};
  }
  const doc = parse(readFileSync(path, "utf8")) as unknown;
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
    return {};
  }
  const mail = (doc as Record<string, unknown>).mail;
  if (mail === null || typeof mail !== "object" || Array.isArray(mail)) {
    return {};
  }
  return mail as Record<string, unknown>;
}

function loadLogo(
  instanceDir: string,
  section: Record<string, unknown>,
): MailLogo | null {
  const path = section.logo;
  if (typeof path !== "string" || !path.endsWith(".png")) {
    return null;
  }
  const absolute = join(instanceDir, path);
  if (!existsSync(absolute)) {
    return null;
  }
  const content = readFileSync(absolute);
  const size = pngSize(content);
  if (size === null || size.width === 0) {
    return null;
  }
  return {
    cid: LOGO_CID,
    filename: "logo.png",
    content,
    alt: typeof section.logo_alt === "string" ? section.logo_alt : "",
    width: LOGO_DISPLAY_WIDTH,
    height: Math.round((LOGO_DISPLAY_WIDTH * size.height) / size.width),
  };
}

/**
 * Mail colours come from the instance theme; the logo and the credit line from
 * the optional `mail:` section of `theme.yml`.
 */
export function loadMailBrand(instanceDir: string): MailBrand {
  const theme = loadTheme(instanceDir);
  const section = readMailSection(instanceDir);
  return {
    ink: theme.neutrals.ink,
    paper: theme.neutrals.paper,
    primary: theme.primary,
    primaryLight: theme.primaryLight,
    types: {
      aktivitaet: theme.types.aktivitaet.fill,
      ressource: theme.types.ressource.fill,
      treffpunkt: theme.types.treffpunkt.fill,
    },
    logo: loadLogo(instanceDir, section),
    credit:
      typeof section.credit === "string" && section.credit.trim().length > 0
        ? section.credit.trim()
        : null,
  };
}
