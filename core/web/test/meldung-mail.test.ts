import { describe, expect, it, vi } from "vitest";

import {
  createSmtpMailSender,
  moderationMailBody,
  smtpTransportOptions,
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

  it("reports kontakt presence without leaking the address", () => {
    const withKontakt = moderationMailBody(
      {
        typ: "quelle",
        quelle_url: "https://example.org/x",
        freitext: null,
        kontakt: "person@example.org",
      },
      "https://atlas.example/pb/_/",
    );
    expect(withKontakt.text).toContain("Kontakt: vorhanden");
    expect(withKontakt.text).not.toContain("person@example.org");

    const withoutKontakt = moderationMailBody(
      {
        typ: "korrektur",
        eintrag_id: "entry-17",
        eintrag_titel: "Treffpunkt",
        eintrag_source: "source.yml",
        eintrag_stand: "2026-09-07",
        kategorie: "nicht_mehr",
        freitext: null,
        kontakt: null,
      },
      "https://atlas.example/pb/_/",
    );
    expect(withoutKontakt.text).toContain("Kontakt: keine");
  });

  it("lists organisation fields without leaking the email", () => {
    const { subject, text } = moderationMailBody(
      {
        typ: "organisation",
        organisation_name: "Quartierverein Beispiel",
        quelle_url: "https://example.org/verein",
        kontakt_name: "Alex Muster",
        kontakt: "alex@example.org",
        freitext: "Werkstatt und Treff",
        einwilligung_erfassung: true,
        einwilligung_spielregeln: true,
      },
      "https://atlas.example/pb/_/",
    );
    expect(subject).toBe("Neue Meldung: organisation");
    expect(text).toContain("Typ: organisation");
    expect(text).toContain("Organisationsname: Quartierverein Beispiel");
    expect(text).toContain("Website: https://example.org/verein");
    expect(text).toContain("Kontaktperson: Alex Muster");
    expect(text).toContain("Ergänzung: Werkstatt und Treff");
    expect(text).toContain("Einwilligung Erfassung: true");
    expect(text).toContain("Einwilligung Spielregeln: true");
    expect(text).toContain("Kontakt: vorhanden");
    expect(text).toContain("https://atlas.example/pb/_/");
    expect(text).not.toContain("alex@example.org");
  });
});

describe("smtpTransportOptions", () => {
  const base = {
    host: "mail.infomaniak.com",
    user: "smtp-user",
    pass: "smtp-pass",
    from: "noreply@example.org",
    moderationEmail: "mod@example.org",
  };

  it("requires STARTTLS on the submission port", () => {
    expect(smtpTransportOptions({ ...base, port: 587 })).toEqual({
      host: base.host,
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: base.user, pass: base.pass },
    });
  });

  it("uses implicit TLS on port 465", () => {
    const options = smtpTransportOptions({ ...base, port: 465 });
    expect(options.secure).toBe(true);
    expect(options.requireTLS).toBe(true);
  });

  it("uses secure only on port 465 and authenticates with configured credentials", () => {
    for (const port of [25, 587, 2525]) {
      expect(smtpTransportOptions({ ...base, port }).secure).toBe(false);
    }
    expect(smtpTransportOptions({ ...base, port: 465 }).secure).toBe(true);
    expect(smtpTransportOptions({ ...base, port: 587 }).requireTLS).toBe(true);
    expect(smtpTransportOptions({ ...base, port: 587 }).auth).toEqual({
      user: base.user,
      pass: base.pass,
    });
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
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty("html");
  });
});
