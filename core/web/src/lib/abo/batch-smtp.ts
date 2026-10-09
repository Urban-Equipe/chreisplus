const EMAIL_IN_TEXT =
  /[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?/gi;

const MAX_BATCH_SMTP_DETAIL_CHARS = 280;

export function bareEmailAddress(input: string): string {
  const trimmed = input.trim();
  const bracket = trimmed.match(/<([^>]+)>/);
  return (bracket?.[1] ?? trimmed).trim();
}

export function domainFromEmailAddress(input: string): string | null {
  const email = bareEmailAddress(input);
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) {
    return null;
  }
  return email.slice(at + 1).toLowerCase();
}

export function scrubBatchSummaryText(
  input: string,
  secrets: string[] = [],
): string {
  let out = input;
  for (const secret of secrets) {
    if (secret.length > 0) {
      out = out.split(secret).join("[redacted]");
    }
  }
  out = out.replace(EMAIL_IN_TEXT, "[address]");
  out = out.replace(/@/g, " at ");
  if (out.length > MAX_BATCH_SMTP_DETAIL_CHARS) {
    return out.slice(0, MAX_BATCH_SMTP_DETAIL_CHARS);
  }
  return out;
}

type NodemailerLikeError = Error & {
  code?: string;
  response?: string;
  responseCode?: number;
  command?: string;
};

export function formatSmtpTransportError(
  error: unknown,
  secrets: string[] = [],
): string {
  if (!(error instanceof Error)) {
    return scrubBatchSummaryText(String(error), secrets);
  }

  const err = error as NodemailerLikeError;
  const parts: string[] = [];
  if (err.code) {
    parts.push(err.code);
  }
  if (err.responseCode !== undefined) {
    parts.push(String(err.responseCode));
  }
  if (typeof err.response === "string" && err.response.trim() !== "") {
    parts.push(err.response.trim());
  } else if (err.message.trim() !== "") {
    parts.push(err.message.trim());
  }
  if (err.command) {
    parts.push(`during ${err.command}`);
  }

  const joined = parts.length > 0 ? parts.join(": ") : "smtp send failed";
  return scrubBatchSummaryText(joined, secrets);
}
