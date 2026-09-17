import {
  createSmtpTransport,
  type SmtpConnectionConfig,
  smtpTransportOptions,
} from "../mail/smtp";

import type { ValidatedMeldung } from "./types";

export type SmtpConfig = SmtpConnectionConfig & {
  from: string;
  moderationEmail: string;
};

export type MailSender = {
  sendModerationNotify(input: { subject: string; text: string }): Promise<void>;
};

type MailTransport = {
  sendMail(input: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
};

type CreateSmtpMailSenderOptions = {
  transportFactory?: (config: SmtpConnectionConfig) => MailTransport;
};

export { smtpTransportOptions };

function formatOptionalField(label: string, value: string | null): string {
  if (value === null) return `${label}: —`;
  return `${label}: ${value}`;
}

/**
 * The moderation mail must not carry the reporter's address: moderators read
 * it in the PocketBase admin, where deletion on erledigt/abgelehnt applies.
 */
function formatKontakt(kontakt: string | null): string {
  return `Kontakt: ${kontakt === null ? "keine" : "vorhanden"}`;
}

export function moderationMailBody(
  meldung: ValidatedMeldung,
  adminUrl: string,
): { subject: string; text: string } {
  if (meldung.typ === "organisation") {
    return {
      subject: `Neue Meldung: ${meldung.typ}`,
      text: [
        `Typ: ${meldung.typ}`,
        `Organisationsname: ${meldung.organisation_name}`,
        `Website: ${meldung.quelle_url}`,
        `Kontaktperson: ${meldung.kontakt_name}`,
        formatOptionalField("Ergänzung", meldung.freitext),
        "Einwilligung Erfassung: true",
        "Einwilligung Spielregeln: true",
        formatKontakt(meldung.kontakt),
        "",
        `Admin: ${adminUrl}`,
      ].join("\n"),
    };
  }

  if (meldung.typ === "korrektur") {
    return {
      subject: `Neue Meldung: ${meldung.typ}`,
      text: [
        `Typ: ${meldung.typ}`,
        `Eintrag-ID: ${meldung.eintrag_id}`,
        `Titel: ${meldung.eintrag_titel}`,
        `Quelle: ${meldung.eintrag_source}`,
        `Stand: ${meldung.eintrag_stand}`,
        `Kategorie: ${meldung.kategorie}`,
        formatOptionalField("Ergänzung", meldung.freitext),
        formatKontakt(meldung.kontakt),
        "",
        `Admin: ${adminUrl}`,
      ].join("\n"),
    };
  }

  return {
    subject: `Neue Meldung: ${meldung.typ}`,
    text: [
      `Typ: ${meldung.typ}`,
      `Quellen-URL: ${meldung.quelle_url}`,
      formatOptionalField("Ergänzung", meldung.freitext),
      formatKontakt(meldung.kontakt),
      "",
      `Admin: ${adminUrl}`,
    ].join("\n"),
  };
}

export function createSmtpMailSender(
  config: SmtpConfig,
  options: CreateSmtpMailSenderOptions = {},
): MailSender {
  const transport = createSmtpTransport(config, options.transportFactory);

  return {
    async sendModerationNotify(input) {
      await transport.sendMail({
        from: config.from,
        to: config.moderationEmail,
        subject: input.subject,
        text: input.text,
      });
    },
  };
}
