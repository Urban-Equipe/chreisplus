import nodemailer from "nodemailer";

export type SmtpConnectionConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
};

export type SmtpTransport = {
  sendMail(input: Record<string, unknown>): Promise<unknown>;
};

export function smtpTransportOptions(config: SmtpConnectionConfig) {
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

export function createSmtpTransport(
  config: SmtpConnectionConfig,
  factory?: (config: SmtpConnectionConfig) => SmtpTransport,
): SmtpTransport {
  const transportFactory =
    factory ??
    ((smtpConfig: SmtpConnectionConfig) =>
      nodemailer.createTransport(smtpTransportOptions(smtpConfig)));

  return transportFactory(config);
}
