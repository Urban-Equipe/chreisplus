import {
  createSmtpTransport,
  type SmtpConnectionConfig,
  type SmtpTransport,
} from "../mail/smtp";

export type RenderedMail = { subject: string; text: string; html: string };

export type DigestAddition = {
  typeLabel: string;
  title: string;
  context: string;
  detailUrl: string;
  sourceLabel: string;
  sourceUrl: string;
};

export type DigestMailInput = {
  scope: string;
  additions: DigestAddition[];
  totalAdditions: number;
  viewUrl: string;
  manageUrl: string;
  unsubscribeUrl: string;
};

export type ConfirmationMailInput = {
  scope: string;
  cadence: string;
  confirmUrl: string;
};

export type ManagementMailInput = {
  scope: string;
  manageUrl: string;
};

export type AboMailMessage = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId: string;
  envelopeFrom?: string;
};

export type AboMailSender = {
  send(message: AboMailMessage): Promise<void>;
};

type CreateAboMailSenderOptions = {
  transportFactory?: (config: SmtpConnectionConfig) => SmtpTransport;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderHtmlDocument(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
</head>
<body>
${body}
</body>
</html>`;
}

function renderDigestItemHtml(addition: DigestAddition): string {
  return `<li>
<article>
<h2><a href="${addition.detailUrl}">${escapeHtml(addition.title)}</a></h2>
<p>${escapeHtml(addition.typeLabel)} · ${escapeHtml(addition.context)}</p>
<p>Quelle: <a href="${addition.sourceUrl}">${escapeHtml(addition.sourceLabel)}</a></p>
</article>
</li>`;
}

function renderDigestItemText(addition: DigestAddition): string {
  return [
    addition.title,
    `${addition.typeLabel} · ${addition.context}`,
    `Quelle: ${addition.sourceLabel} (${addition.sourceUrl})`,
    addition.detailUrl,
  ].join("\n");
}

export function renderDigestMail(input: DigestMailInput): RenderedMail {
  const subject = `Neu in: ${input.scope}`;
  const remaining = Math.max(0, input.totalAdditions - input.additions.length);
  const renderedItems = input.additions.slice(0, 10);

  const textItems = renderedItems.map(renderDigestItemText);
  const textSections = [
    subject,
    "",
    ...textItems.flatMap((item, index) => (index === 0 ? [item] : ["", item])),
  ];

  if (remaining > 0) {
    textSections.push("", `${remaining} weitere: ${input.viewUrl}`);
  }

  textSections.push(
    "",
    `Abo verwalten: ${input.manageUrl}`,
    `Abo beenden: ${input.unsubscribeUrl}`,
  );

  const htmlItems = renderedItems.map(renderDigestItemHtml).join("\n");
  const continuationHtml =
    remaining > 0
      ? `<p><a href="${input.viewUrl}">${remaining} weitere anzeigen</a></p>`
      : "";
  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<ul>
${htmlItems}
</ul>
${continuationHtml}
<footer>
<p><a href="${input.manageUrl}">Abo verwalten</a> · <a href="${input.unsubscribeUrl}">Abo beenden</a></p>
</footer>
</main>`;

  return {
    subject,
    text: textSections.join("\n"),
    html: renderHtmlDocument(subject, htmlBody),
  };
}

export function renderConfirmationMail(
  input: ConfirmationMailInput,
): RenderedMail {
  const subject = "Bitte bestätigen Sie Ihr Mail-Abo";
  const text = [
    `Sie haben ein Mail-Abo für «${input.scope}» (${input.cadence}) angefordert.`,
    "",
    "Bitte bestätigen Sie die Anmeldung über den folgenden Link:",
    input.confirmUrl,
    "",
    "Die Bestätigung erfolgt erst nach dem abschliessenden Schritt auf der Webseite.",
    "",
    "Falls Sie sich nicht angemeldet haben, ignorieren Sie diese E-Mail.",
  ].join("\n");

  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<p>Sie haben ein Mail-Abo für «${escapeHtml(input.scope)}» (${escapeHtml(input.cadence)}) angefordert.</p>
<p><a href="${input.confirmUrl}">Mail-Abo bestätigen</a></p>
<p>Die Bestätigung erfolgt erst nach dem abschliessenden Schritt auf der Webseite.</p>
<p>Falls Sie sich nicht angemeldet haben, ignorieren Sie diese E-Mail.</p>
</main>`;

  return {
    subject,
    text,
    html: renderHtmlDocument(subject, htmlBody),
  };
}

export function renderManagementMail(input: ManagementMailInput): RenderedMail {
  const subject = `Ihr Mail-Abo: ${input.scope}`;
  const text = [
    `Verwalten Sie Ihr Mail-Abo für «${input.scope}» über den folgenden Link:`,
    input.manageUrl,
  ].join("\n");

  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<p>Verwalten Sie Ihr Mail-Abo für «${escapeHtml(input.scope)}» über den folgenden Link:</p>
<p><a href="${input.manageUrl}">Mail-Abo verwalten</a></p>
</main>`;

  return {
    subject,
    text,
    html: renderHtmlDocument(subject, htmlBody),
  };
}

export function createAboMailSender(
  config: SmtpConnectionConfig & { from: string },
  options: CreateAboMailSenderOptions = {},
): AboMailSender {
  const transport = createSmtpTransport(config, options.transportFactory);

  return {
    async send(message) {
      await transport.sendMail({
        from: message.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        messageId: message.messageId,
        ...(message.envelopeFrom
          ? { envelope: { from: message.envelopeFrom } }
          : {}),
      });
    },
  };
}
