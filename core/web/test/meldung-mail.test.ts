import { describe, expect, it, vi } from "vitest";

import {
  createSmtpMailSender,
  moderationMailBody,
} from "../src/lib/meldung/mail";

describe("moderationMailBody", () => {
  it("mentions typ and admin URL", () => {
    const { subject, text } = moderationMailBody(
      {
        typ: "quelle",
        quelle_url: "https://example.org/x",
        freitext: null,
        kontakt: null,
      },
      "https://atlas.example/pb/_/",
    );
    expect(subject).toMatch(/quelle/i);
    expect(text).toContain("https://example.org/x");
    expect(text).toContain("https://atlas.example/pb/_/");
  });
});

describe("createSmtpMailSender", () => {
  it("sends to moderationEmail via transport", async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    const config = {
      host: "mail.infomaniak.com",
      port: 587,
      user: "smtp-user",
      pass: "smtp-pass",
      from: "noreply@example.org",
      moderationEmail: "mod@example.org",
    };
    const sender = createSmtpMailSender(config, {
      transportFactory: () => ({ sendMail }),
    });

    await sender.sendModerationNotify({
      subject: "Neue Meldung: quelle",
      text: "Test body",
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: config.from,
      to: config.moderationEmail,
      subject: "Neue Meldung: quelle",
      text: "Test body",
    });
  });
});
