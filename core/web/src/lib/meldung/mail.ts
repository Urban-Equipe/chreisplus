import nodemailer from "nodemailer";

import type { ValidatedMeldung } from "./types";

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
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
  transportFactory?: (config: SmtpConfig) => MailTransport;
};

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
  const subject = `Neue Meldung: ${meldung.typ}`;
  const lines =
    meldung.typ === "korrektur"
      ? [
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
        ]
      : [
          `Typ: ${meldung.typ}`,
          `Quellen-URL: ${meldung.quelle_url}`,
          formatOptionalField("Ergänzung", meldung.freitext),
          formatKontakt(meldung.kontakt),
          "",
          `Admin: ${adminUrl}`,
        ];

  return { subject, text: lines.join("\n") };
}

export function smtpTransportOptions(config: SmtpConfig) {
  return {
    host: config.host,
    port: config.port,
    // Submission port 587 starts plaintext and upgrades via STARTTLS;
    // requireTLS refuses to send if the upgrade is unavailable.
    secure: config.port === 465,
    requireTLS: true,
    auth: { user: config.user, pass: config.pass },
  };
}

export function createSmtpMailSender(
  config: SmtpConfig,
  options: CreateSmtpMailSenderOptions = {},
): MailSender {
  const transportFactory =
    options.transportFactory ??
    ((smtpConfig: SmtpConfig) =>
      nodemailer.createTransport(smtpTransportOptions(smtpConfig)));

  const transport = transportFactory(config);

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
