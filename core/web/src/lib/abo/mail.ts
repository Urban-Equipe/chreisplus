import { LIST_HEADING } from "../liste/constants";
import {
  createSmtpTransport,
  type SmtpConnectionConfig,
  type SmtpTransport,
} from "../mail/smtp";
import type { EntityTypeKey } from "../theme/types";
import { bareEmailAddress } from "./batch-smtp";
import { DEFAULT_MAIL_BRAND, type MailBrand } from "./mail-brand";
import { ABO_CONFIRM_TTL_MS } from "./token";

/** A file sent inside the mail and shown in it by `cid:` (the logo). */
export type MailAttachment = {
  filename: string;
  content: Buffer;
  cid: string;
  contentType: string;
};

export type RenderedMail = {
  subject: string;
  text: string;
  html: string;
  attachments: MailAttachment[];
};

export type DigestAddition = {
  typeKey?: EntityTypeKey;
  typeLabel: string;
  title: string;
  context: string;
  detailUrl: string;
  sourceLabel: string;
  sourceUrl: string;
  /** Zurich wall clock as the source wrote it: `2026-12-13T11:00:00+01:00` or `2026-12-13`. */
  start?: string | null;
};

export type DigestMailInput = {
  scope: string;
  additions: DigestAddition[];
  totalAdditions: number;
  viewUrl: string;
  manageUrl: string;
  unsubscribeUrl: string;
  /** "wöchentlich" or "monatlich". */
  cadence?: string;
  /** The digest's Zurich date (YYYY-MM-DD): earlier starts are listed as running. */
  today?: string;
  brand?: MailBrand;
};

export type ConfirmationMailInput = {
  scope: string;
  cadence: string;
  confirmUrl: string;
  brand?: MailBrand;
};

export type ManagementMailInput = {
  scope: string;
  manageUrl: string;
  brand?: MailBrand;
};

export type AboMailMessage = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId: string;
  envelopeFrom?: string;
  attachments?: MailAttachment[];
};

export type AboMailSender = {
  send(message: AboMailMessage): Promise<void>;
};

type CreateAboMailSenderOptions = {
  transportFactory?: (config: SmtpConnectionConfig) => SmtpTransport;
};

function containsUnsafeUrlChars(raw: string): boolean {
  for (const char of raw) {
    const code = char.charCodeAt(0);
    if (
      code <= 0x1f ||
      code === 0x7f ||
      char === '"' ||
      char === "<" ||
      char === ">" ||
      /\s/.test(char)
    ) {
      return true;
    }
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function assertMailUrl(raw: string): string {
  if (containsUnsafeUrlChars(raw)) {
    throw new Error("Unsafe mail URL");
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Unsafe mail URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Unsafe mail URL");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Unsafe mail URL");
  }

  return parsed.href;
}

export function renderMailHref(raw: string): string {
  return escapeHtml(assertMailUrl(raw));
}

// ---------------------------------------------------------------------------
// Layout. Mail clients ignore most CSS: every style is inline, layout uses
// presentation tables, and nothing is loaded from a server.

const FONT = "Roboto, Helvetica, Arial, sans-serif";
const CLIENT_GROUND = "#EDEDED";
/** Ink at 22% on paper, emitted solid for clients without alpha. */
const HAIRLINE = "#C7C7C7";

function presentationTable(inner: string, attrs = 'width="100%"'): string {
  return `<table role="presentation" ${attrs} cellpadding="0" cellspacing="0" border="0">${inner}</table>`;
}

function renderLogo(brand: MailBrand): string {
  if (brand.logo === null) {
    return "";
  }
  const { logo } = brand;
  const img = `<img src="cid:${escapeHtml(logo.cid)}" width="${logo.width}" height="${logo.height}" alt="${escapeHtml(logo.alt)}" style="display:block;border:0;width:${logo.width}px;height:${logo.height}px">`;
  return presentationTable(
    `<tr><td style="background:${brand.paper};border:2px solid ${brand.ink};padding:6px 10px">${img}</td></tr>`,
    "",
  );
}

/** The blue band: logo, heading, and a quarter circle cut by the corner. */
function renderHero(
  brand: MailBrand,
  heading: string,
  sub: string | null,
): string {
  const logo = renderLogo(brand);
  const headingTop = logo.length > 0 ? 22 : 0;
  const subHtml =
    sub === null
      ? ""
      : `<p style="margin:12px 0 0;font-family:${FONT};font-size:15px;line-height:1.4;color:${brand.ink}">${escapeHtml(sub)}</p>`;
  const text = `<td class="px" valign="top" style="padding:24px 32px 28px">${logo}<h1 class="h1" style="margin:${headingTop}px 0 0;font-family:${FONT};font-size:38px;line-height:0.95;font-weight:900;text-transform:uppercase;letter-spacing:-0.02em;color:${brand.ink}">${escapeHtml(heading)}</h1>${subHtml}</td>`;
  const circle = `<td width="96" valign="top" align="right" style="width:96px;padding:0"><div style="width:96px;height:96px;background:${brand.types.aktivitaet};border-radius:0 0 0 96px;font-size:0;line-height:0">&nbsp;</div></td>`;
  return `<tr><td style="background:${brand.primary};border-bottom:2px solid ${brand.ink};padding:0">${presentationTable(`<tr>${text}${circle}</tr>`)}</td></tr>`;
}

/** The light band closing every mail, with a half circle hanging from its rule. */
function renderFooter(brand: MailBrand, content: string): string {
  const credit =
    brand.credit === null
      ? ""
      : `<p style="margin:${content.length > 0 ? "14px 0 0;padding-top:12px;border-top:1px solid #A3B9C2" : "0"}">${escapeHtml(brand.credit)}</p>`;
  const text = `<td class="px" valign="top" style="padding:24px 32px;font-family:${FONT};font-size:13px;line-height:1.5;color:${brand.ink}">${content}${credit}</td>`;
  const circle = `<td width="80" valign="top" style="width:80px;padding:0 24px 0 0"><div style="width:56px;height:28px;background:${brand.types.ressource};border:2px solid ${brand.ink};border-top:0;border-radius:0 0 30px 30px;font-size:0;line-height:0">&nbsp;</div></td>`;
  return `<tr><td style="background:${brand.primaryLight};border-top:2px solid ${brand.ink};padding:0">${presentationTable(`<tr>${text}${circle}</tr>`)}</td></tr>`;
}

function renderButton(brand: MailBrand, href: string, label: string): string {
  return presentationTable(
    `<tr><td style="background:${brand.primary};border:2px solid ${brand.ink}"><a href="${renderMailHref(href)}" style="display:inline-block;padding:13px 20px;font-family:${FONT};font-size:15px;line-height:1.2;font-weight:900;color:${brand.ink};text-decoration:none">${escapeHtml(label)}</a></td></tr>`,
    "",
  );
}

function renderDocument(input: {
  brand: MailBrand;
  title: string;
  preheader: string;
  rows: string;
}): string {
  const { brand } = input;
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(input.title)}</title>
<style>
:root{color-scheme:light only}
body{margin:0;padding:0}
a{color:${brand.ink}}
@media (max-width:620px){.px{padding-left:18px !important;padding-right:18px !important}.h1{font-size:28px !important}}
</style>
</head>
<body style="margin:0;padding:0;background:${CLIENT_GROUND}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(input.preheader)}</div>
${presentationTable(
  `<tr><td align="center" style="padding:24px 12px">${presentationTable(
    input.rows,
    `width="600" style="width:100%;max-width:600px;background:${brand.paper};border:2px solid ${brand.ink}"`,
  )}</td></tr>`,
  `width="100%" style="background:${CLIENT_GROUND}"`,
)}
</body>
</html>`;
}

function attachmentsFor(brand: MailBrand): MailAttachment[] {
  if (brand.logo === null) {
    return [];
  }
  return [
    {
      filename: brand.logo.filename,
      content: brand.logo.content,
      cid: brand.logo.cid,
      contentType: "image/png",
    },
  ];
}

// ---------------------------------------------------------------------------
// Digest

const WEEKDAYS = [
  "Sonntag",
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
];
const MONTHS = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
const WALL_START = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;

type WallStart = { day: string; time: string | null };

function parseWallStart(raw: string | null | undefined): WallStart | null {
  if (typeof raw !== "string") {
    return null;
  }
  const match = WALL_START.exec(raw);
  if (match === null) {
    return null;
  }
  const [, year, month, day, hour, minute] = match;
  // A Zurich midnight start is how sources write an all-day event, as the list reads it.
  const timed = hour !== undefined && `${hour}:${minute}` !== "00:00";
  return {
    day: `${year}-${month}-${day}`,
    time: timed ? `${hour}:${minute}` : null,
  };
}

function dayLabel(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, date, 12)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${date}. ${MONTHS[month - 1]}`;
}

type DigestEntry = {
  addition: DigestAddition;
  /** Shown in the time column; null in groups without one. */
  time: string | null;
};

type DigestGroup = {
  label: string;
  color: string;
  timed: boolean;
  entries: DigestEntry[];
};

const TYPE_ORDER: EntityTypeKey[] = ["aktivitaet", "treffpunkt", "ressource"];

/**
 * Dated entries by day, earliest first; entries that started before the
 * digest under "Bereits laufend"; the rest by type.
 */
function groupAdditions(
  additions: DigestAddition[],
  today: string | undefined,
  brand: MailBrand,
): DigestGroup[] {
  const byDay = new Map<string, DigestEntry[]>();
  const running: DigestEntry[] = [];
  const byType = new Map<string, { color: string; entries: DigestEntry[] }>();

  const dated = additions
    .map((addition) => ({ addition, start: parseWallStart(addition.start) }))
    .sort((a, b) => {
      // Undated entries sort last, so every pair of dated ones compares.
      const ka =
        a.start === null ? "~" : `${a.start.day} ${a.start.time ?? ""}`;
      const kb =
        b.start === null ? "~" : `${b.start.day} ${b.start.time ?? ""}`;
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });

  for (const { addition, start } of dated) {
    if (start !== null && (today === undefined || start.day >= today)) {
      const entries = byDay.get(start.day) ?? [];
      entries.push({ addition, time: start.time ?? "Ganztags" });
      byDay.set(start.day, entries);
    } else if (start !== null) {
      running.push({ addition, time: null });
    } else {
      const key = addition.typeKey ?? addition.typeLabel;
      const group = byType.get(key) ?? {
        color:
          addition.typeKey !== undefined
            ? brand.types[addition.typeKey]
            : brand.primary,
        entries: [],
      };
      group.entries.push({ addition, time: null });
      byType.set(key, group);
    }
  }

  const groups: DigestGroup[] = [];
  for (const [day, entries] of [...byDay].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    groups.push({
      label: dayLabel(day),
      color: brand.types.aktivitaet,
      timed: true,
      entries,
    });
  }
  if (running.length > 0) {
    groups.push({
      label: "Bereits laufend",
      color: brand.types.aktivitaet,
      timed: false,
      entries: running,
    });
  }
  const typeKeys = [...byType.keys()].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a as EntityTypeKey);
    const ib = TYPE_ORDER.indexOf(b as EntityTypeKey);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  for (const key of typeKeys) {
    const group = byType.get(key);
    if (group === undefined) continue;
    const label =
      key in LIST_HEADING
        ? LIST_HEADING[key as EntityTypeKey]
        : group.entries[0].addition.typeLabel;
    groups.push({
      label,
      color: group.color,
      timed: false,
      entries: group.entries,
    });
  }
  return groups;
}

function renderDigestEntryHtml(
  brand: MailBrand,
  entry: DigestEntry,
  timed: boolean,
): string {
  const { addition } = entry;
  const cell = `border-bottom:1px solid ${HAIRLINE}`;
  const time = timed
    ? `<td width="64" valign="top" style="width:64px;padding:14px 12px 14px 0;${cell};font-family:${FONT};font-size:15px;line-height:1.2;font-weight:900;color:${brand.ink};white-space:nowrap">${escapeHtml(entry.time ?? "")}</td>`
    : "";
  const body = `<td valign="top" style="padding:14px 0;${cell};font-family:${FONT};color:${brand.ink}"><a href="${renderMailHref(addition.detailUrl)}" style="font-size:17px;line-height:1.15;font-weight:900;text-transform:uppercase;color:${brand.ink};text-decoration:none">${escapeHtml(addition.title)}</a><div style="margin-top:8px;font-size:14px;line-height:1.4"><span style="background:${brand.primaryLight};padding:0 3px">${escapeHtml(addition.context)}</span></div></td>`;
  return `<tr>${time}${body}</tr>`;
}

function renderDigestGroupHtml(brand: MailBrand, group: DigestGroup): string {
  const rule = `<div style="border-bottom:4px solid ${group.color};padding-bottom:6px;font-family:${FONT};font-size:14px;line-height:1.2;font-weight:900;text-transform:uppercase;color:${brand.ink}">${escapeHtml(group.label)}</div>`;
  const rows = group.entries
    .map((entry) => renderDigestEntryHtml(brand, entry, group.timed))
    .join("");
  return `<tr><td class="px" style="padding:24px 32px 0">${rule}${presentationTable(rows)}</td></tr>`;
}

function countPhrase(count: number): string {
  return count === 1 ? "1 neuer Eintrag" : `${count} neue Einträge`;
}

/** “12 neue Aktivitäten im Kreis 5” where the scope starts with a type; else the scope. */
function digestHeading(scope: string, total: number): string {
  if (total < 2) return scope;
  const startsWithType = Object.values(LIST_HEADING).some(
    (plural) => scope === plural || scope.startsWith(`${plural} `),
  );
  return startsWithType ? `${total} neue ${scope}` : scope;
}

function aboNoun(cadence: string | undefined): string {
  if (cadence === "wöchentlich") return "Wochen-Abo";
  if (cadence === "monatlich") return "Monats-Abo";
  return "Mail-Abo";
}

export function renderDigestMail(input: DigestMailInput): RenderedMail {
  const brand = input.brand ?? DEFAULT_MAIL_BRAND;
  const renderedItems = input.additions.slice(0, 10);
  const remaining = Math.max(0, input.totalAdditions - renderedItems.length);
  const viewUrl = assertMailUrl(input.viewUrl);
  const manageUrl = assertMailUrl(input.manageUrl);
  const unsubscribeUrl = assertMailUrl(input.unsubscribeUrl);
  for (const addition of renderedItems) {
    assertMailUrl(addition.detailUrl);
    assertMailUrl(addition.sourceUrl);
  }

  const heading = digestHeading(input.scope, input.totalAdditions);
  const headingHasCount = heading !== input.scope;
  const sub = headingHasCount
    ? `Dein ${aboNoun(input.cadence)}`
    : `${countPhrase(input.totalAdditions)} | Dein ${aboNoun(input.cadence)}`;
  const subject = headingHasCount
    ? heading
    : `${countPhrase(input.totalAdditions)}: ${input.scope}`;
  const buttonLabel =
    remaining > 0
      ? `Alle ${input.totalAdditions} anzeigen`
      : "In der Liste ansehen";
  const groups = groupAdditions(renderedItems, input.today, brand);
  const subscription = input.cadence
    ? `${input.scope} | ${input.cadence}`
    : input.scope;

  const textLines = [heading, sub];
  for (const group of groups) {
    textLines.push("", group.label.toUpperCase());
    for (const { addition, time } of group.entries) {
      textLines.push(
        "",
        time === null ? addition.title : `${time}  ${addition.title}`,
        addition.context,
        assertMailUrl(addition.detailUrl),
      );
    }
  }
  textLines.push(
    "",
    remaining > 0
      ? `${buttonLabel} (${remaining} weitere): ${viewUrl}`
      : `${buttonLabel}: ${viewUrl}`,
    "",
    "--",
    `Dein Abo: ${subscription}`,
    `Abo verwalten: ${manageUrl}`,
    `Abo beenden: ${unsubscribeUrl}`,
  );
  if (brand.credit !== null) textLines.push("", brand.credit);

  const footerContent = `<p style="margin:0 0 8px;font-size:14px;font-weight:900;text-transform:uppercase">Dein Abo</p><p style="margin:0 0 12px">${escapeHtml(subscription)}</p><p style="margin:0"><a href="${renderMailHref(input.manageUrl)}" style="color:${brand.ink};font-weight:900">Abo verwalten</a> | <a href="${renderMailHref(input.unsubscribeUrl)}" style="color:${brand.ink};font-weight:900">Abo beenden</a></p>`;

  const rows = [
    renderHero(brand, heading, sub),
    `<tr><td style="padding:8px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>`,
    ...groups.map((group) => renderDigestGroupHtml(brand, group)),
    `<tr><td class="px" style="padding:28px 32px 36px">${renderButton(brand, input.viewUrl, buttonLabel)}</td></tr>`,
    renderFooter(brand, footerContent),
  ].join("\n");

  const first = groups[0]?.entries[0]?.addition.title;
  return {
    subject,
    text: textLines.join("\n"),
    html: renderDocument({
      brand,
      title: subject,
      preheader: first ? `Unter anderem: ${first}` : subject,
      rows,
    }),
    attachments: attachmentsFor(brand),
  };
}

// ---------------------------------------------------------------------------
// Confirmation and management

function renderSummaryBox(
  brand: MailBrand,
  fields: { label: string; value: string }[],
): string {
  const cells = fields
    .map(
      ({ label, value }) =>
        `<td valign="top" style="padding:14px 28px 14px 14px;font-family:${FONT};color:${brand.ink}"><div style="font-size:12px;line-height:1.3">${escapeHtml(label)}</div><div style="margin-top:2px;font-size:17px;line-height:1.15;font-weight:900;text-transform:uppercase">${escapeHtml(value)}</div></td>`,
    )
    .join("");
  return presentationTable(
    `<tr><td style="border:2px solid ${brand.ink};padding:0">${presentationTable(`<tr>${cells}</tr>`, "")}</td></tr>`,
  );
}

function paragraph(
  brand: MailBrand,
  html: string,
  top: number,
  size = 16,
): string {
  return `<p style="margin:${top}px 0 0;font-family:${FONT};font-size:${size}px;line-height:1.4;color:${brand.ink}">${html}</p>`;
}

function aside(brand: MailBrand, html: string): string {
  return `<div style="margin-top:32px;padding-top:18px;border-top:1px solid ${HAIRLINE};font-family:${FONT};font-size:14px;line-height:1.4;color:${brand.ink}">${html}</div>`;
}

export function renderConfirmationMail(
  input: ConfirmationMailInput,
): RenderedMail {
  const brand = input.brand ?? DEFAULT_MAIL_BRAND;
  const subject = "Bitte bestätige dein Mail-Abo";
  const confirmUrl = assertMailUrl(input.confirmUrl);
  const days = Math.round(ABO_CONFIRM_TTL_MS / 86_400_000);
  const validity = `Er ist ${days} Tage gültig.`;

  const text = [
    "Bitte bestätige dein Abo",
    "",
    "Du hast dieses Mail-Abo angefordert:",
    `Was: ${input.scope}`,
    `Wie oft: ${input.cadence}`,
    "",
    "Bestätige die Anmeldung über diesen Link:",
    confirmUrl,
    "",
    `Der Link öffnet die Webseite. Dort schliesst du die Anmeldung mit einem letzten Klick ab. ${validity}`,
    "",
    "Nicht angemeldet? Dann ignoriere diese E-Mail. Ohne Bestätigung erhältst du nichts, und deine Adresse wird gelöscht.",
    ...(brand.credit !== null ? ["", "--", brand.credit] : []),
  ].join("\n");

  const body = [
    paragraph(brand, "Du hast dieses Mail-Abo angefordert:", 0),
    `<div style="margin-top:20px">${renderSummaryBox(brand, [
      { label: "Was", value: input.scope },
      { label: "Wie oft", value: input.cadence },
    ])}</div>`,
    `<div style="margin-top:28px">${renderButton(brand, input.confirmUrl, "Mail-Abo bestätigen →")}</div>`,
    paragraph(
      brand,
      `Der Link öffnet die Webseite. Dort schliesst du die Anmeldung mit einem letzten Klick ab. ${validity}`,
      14,
      14,
    ),
    aside(
      brand,
      "<strong>Nicht angemeldet?</strong> Dann ignoriere diese E-Mail. Ohne Bestätigung erhältst du nichts, und deine Adresse wird gelöscht.",
    ),
    paragraph(
      brand,
      `Funktioniert der Button nicht? Kopiere diesen Link in deinen Browser:<br><span style="word-break:break-all">${escapeHtml(confirmUrl)}</span>`,
      18,
      12,
    ),
  ].join("");

  const rows = [
    renderHero(brand, "Bitte bestätige dein Abo", null),
    `<tr><td class="px" style="padding:32px 32px 36px">${body}</td></tr>`,
    renderFooter(brand, ""),
  ].join("\n");

  return {
    subject,
    text,
    html: renderDocument({
      brand,
      title: subject,
      preheader: "Ein Klick, dann ist dein Abo aktiv.",
      rows,
    }),
    attachments: attachmentsFor(brand),
  };
}

export function renderManagementMail(input: ManagementMailInput): RenderedMail {
  const brand = input.brand ?? DEFAULT_MAIL_BRAND;
  const subject = `Dein Mail-Abo: ${input.scope}`;
  const manageUrl = assertMailUrl(input.manageUrl);

  const text = [
    "Dein Abo verwalten",
    "",
    "Du hast einen Link angefordert, um dieses Mail-Abo zu ändern:",
    input.scope,
    "",
    "Auf der Seite kannst du die Häufigkeit ändern oder dich abmelden:",
    manageUrl,
    "",
    "Nicht angefordert? Dann ignoriere diese E-Mail. An deinem Abo ändert sich nichts.",
    ...(brand.credit !== null ? ["", "--", brand.credit] : []),
  ].join("\n");

  const body = [
    paragraph(
      brand,
      "Du hast einen Link angefordert, um dieses Mail-Abo zu ändern:",
      0,
    ),
    `<div style="margin-top:20px">${renderSummaryBox(brand, [
      { label: "Was", value: input.scope },
    ])}</div>`,
    paragraph(
      brand,
      "Auf der Seite kannst du die Häufigkeit ändern oder dich abmelden.",
      24,
    ),
    `<div style="margin-top:20px">${renderButton(brand, input.manageUrl, "Mail-Abo verwalten →")}</div>`,
    aside(
      brand,
      "<strong>Nicht angefordert?</strong> Dann ignoriere diese E-Mail. An deinem Abo ändert sich nichts.",
    ),
  ].join("");

  const rows = [
    renderHero(brand, "Dein Abo verwalten", null),
    `<tr><td class="px" style="padding:32px 32px 36px">${body}</td></tr>`,
    renderFooter(brand, ""),
  ].join("\n");

  return {
    subject,
    text,
    html: renderDocument({
      brand,
      title: subject,
      preheader: "Häufigkeit ändern oder abmelden",
      rows,
    }),
    attachments: attachmentsFor(brand),
  };
}

export function createAboMailSender(
  config: SmtpConnectionConfig & { from: string },
  options: CreateAboMailSenderOptions = {},
): AboMailSender {
  const transport = createSmtpTransport(config, options.transportFactory);

  return {
    async send(message) {
      const to = bareEmailAddress(message.to);
      await transport.sendMail({
        from: message.from.trim(),
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        messageId: message.messageId,
        ...(message.attachments && message.attachments.length > 0
          ? {
              attachments: message.attachments.map((attachment) => ({
                filename: attachment.filename,
                content: attachment.content,
                cid: attachment.cid,
                contentType: attachment.contentType,
                contentDisposition: "inline",
              })),
            }
          : {}),
        ...(message.envelopeFrom
          ? {
              envelope: {
                from: message.envelopeFrom,
                to: [to],
              },
            }
          : {}),
      });
    },
  };
}
