import { describe, expect, it } from "vitest";

import {
  bareEmailAddress,
  domainFromEmailAddress,
  formatSmtpTransportError,
  scrubBatchSummaryText,
} from "../src/lib/abo/batch-smtp";

describe("batch-smtp helpers", () => {
  it("extracts bare email addresses from formatted From headers", () => {
    expect(bareEmailAddress("Chreis+ <noreply@example.org>")).toBe(
      "noreply@example.org",
    );
    expect(bareEmailAddress("  person@example.org  ")).toBe(
      "person@example.org",
    );
  });

  it("derives the message-id domain from SMTP_FROM", () => {
    expect(domainFromEmailAddress("noreply@mail.example.org")).toBe(
      "mail.example.org",
    );
    expect(domainFromEmailAddress("invalid")).toBeNull();
  });

  it("scrubs addresses and at-signs from batch summary detail", () => {
    const detail = scrubBatchSummaryText(
      "EENVELOPE: 553 5.7.1 <person@example.org> Sender address rejected",
    );
    expect(detail).not.toContain("@");
    expect(detail).toContain("553");
    expect(detail).toContain("[address]");
  });

  it("redacts configured secrets from SMTP errors", () => {
    const error = Object.assign(new Error("Authentication failed"), {
      code: "EAUTH",
      response: "535 5.7.8 secret-token invalid",
    });
    expect(formatSmtpTransportError(error, ["secret-token"])).toBe(
      "EAUTH: 535 5.7.8 [redacted] invalid",
    );
  });
});
