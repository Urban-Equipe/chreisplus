import {
  createSmtpTransport,
  type SmtpConnectionConfig,
  type SmtpTransport,
} from "../mail/smtp";
import { bareEmailAddress } from "./batch-smtp";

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
  headers?: Record<string, string>;
  envelopeFrom?: string;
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
<h2><a href="${renderMailHref(addition.detailUrl)}">${escapeHtml(addition.title)}</a></h2>
<p>${escapeHtml(addition.typeLabel)} | ${escapeHtml(addition.context)}</p>
<p>Quelle: <a href="${renderMailHref(addition.sourceUrl)}">${escapeHtml(addition.sourceLabel)}</a></p>
</article>
</li>`;
}

function renderDigestItemText(
  addition: DigestAddition,
  urls: { detailUrl: string; sourceUrl: string },
): string {
  return [
    addition.title,
    `${addition.typeLabel} | ${addition.context}`,
    `Quelle: ${addition.sourceLabel} (${urls.sourceUrl})`,
    urls.detailUrl,
  ].join("\n");
}

export function renderDigestMail(input: DigestMailInput): RenderedMail {
  const subject = `Neu in: ${input.scope}`;
  const renderedItems = input.additions.slice(0, 10);
  const remaining = Math.max(0, input.totalAdditions - renderedItems.length);
  const viewUrl = assertMailUrl(input.viewUrl);
  const manageUrl = assertMailUrl(input.manageUrl);
  const unsubscribeUrl = assertMailUrl(input.unsubscribeUrl);

  const textItems = renderedItems.map((addition) =>
    renderDigestItemText(addition, {
      detailUrl: assertMailUrl(addition.detailUrl),
      sourceUrl: assertMailUrl(addition.sourceUrl),
    }),
  );
  const textSections = [
    subject,
    "",
    ...textItems.flatMap((item, index) => (index === 0 ? [item] : ["", item])),
  ];

  if (remaining > 0) {
    textSections.push("", `${remaining} weitere: ${viewUrl}`);
  }

  textSections.push(
    "",
    `Abo verwalten: ${manageUrl}`,
    `Abo beenden: ${unsubscribeUrl}`,
  );

  const htmlItems = renderedItems.map(renderDigestItemHtml).join("\n");
  const continuationHtml =
    remaining > 0
      ? `<p><a href="${renderMailHref(input.viewUrl)}">${remaining} weitere anzeigen</a></p>`
      : "";
  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<ul>
${htmlItems}
</ul>
${continuationHtml}
<footer>
<p><a href="${renderMailHref(input.manageUrl)}">Abo verwalten</a> <span aria-hidden="true">|</span> <a href="${renderMailHref(input.unsubscribeUrl)}">Abo beenden</a></p>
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
  const confirmUrl = assertMailUrl(input.confirmUrl);
  const text = [
    `Sie haben ein Mail-Abo für «${input.scope}» (${input.cadence}) angefordert.`,
    "",
    "Bitte bestätigen Sie die Anmeldung über den folgenden Link:",
    confirmUrl,
    "",
    "Die Bestätigung erfolgt erst nach dem abschliessenden Schritt auf der Webseite.",
    "",
    "Falls Sie sich nicht angemeldet haben, ignorieren Sie diese E-Mail.",
  ].join("\n");

  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<p>Sie haben ein Mail-Abo für «${escapeHtml(input.scope)}» (${escapeHtml(input.cadence)}) angefordert.</p>
<p><a href="${renderMailHref(input.confirmUrl)}">Mail-Abo bestätigen</a></p>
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
  const manageUrl = assertMailUrl(input.manageUrl);
  const text = [
    `Verwalten Sie Ihr Mail-Abo für «${input.scope}» über den folgenden Link:`,
    manageUrl,
  ].join("\n");

  const htmlBody = `<main>
<h1>${escapeHtml(subject)}</h1>
<p>Verwalten Sie Ihr Mail-Abo für «${escapeHtml(input.scope)}» über den folgenden Link:</p>
<p><a href="${renderMailHref(input.manageUrl)}">Mail-Abo verwalten</a></p>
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
      const to = bareEmailAddress(message.to);
      await transport.sendMail({
        from: message.from.trim(),
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        messageId: message.messageId,
        ...(message.headers ? { headers: message.headers } : {}),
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
