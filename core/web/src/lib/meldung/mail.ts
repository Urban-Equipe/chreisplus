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
  sendModerationNotify(input: {
    subject: string;
    text: string;
  }): Promise<void>;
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
          formatOptionalField("Kontakt", meldung.kontakt),
          "",
          `Admin: ${adminUrl}`,
        ]
      : [
          `Typ: ${meldung.typ}`,
          `Quellen-URL: ${meldung.quelle_url}`,
          formatOptionalField("Ergänzung", meldung.freitext),
          formatOptionalField("Kontakt", meldung.kontakt),
          "",
          `Admin: ${adminUrl}`,
        ];

  return { subject, text: lines.join("\n") };
}

export function createSmtpMailSender(
  config: SmtpConfig,
  options: CreateSmtpMailSenderOptions = {},
): MailSender {
  const transportFactory =
    options.transportFactory ??
    ((smtpConfig: SmtpConfig) =>
      nodemailer.createTransport({
        host: smtpConfig.host,
        port: smtpConfig.port,
        secure: false,
        auth: { user: smtpConfig.user, pass: smtpConfig.pass },
      }));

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
