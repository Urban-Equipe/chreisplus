import { describe, expect, it, vi } from "vitest";

import {
  createAboMailSender,
  renderConfirmationMail,
  renderDigestMail,
  renderManagementMail,
} from "../src/lib/abo/mail";

function extractTextUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>]+/g);
  return matches ? [...matches].sort() : [];
}

function extractHtmlUrls(html: string): string[] {
  const matches = [...html.matchAll(/href="([^"]+)"/g)].map(
    (match) => match[1],
  );
  return matches.sort();
}

describe("renderDigestMail", () => {
  const additions = Array.from({ length: 10 }, (_, index) => ({
    typeLabel: "Aktivität",
    title: index === 0 ? "Offenes Atelier" : `Aktivität ${index + 1}`,
    context: "Wipkingen",
    detailUrl: `https://example.org/de/aktivitaet/eintrag-${index + 1}/`,
    sourceLabel: "Quartierverein",
    sourceUrl: `https://source.example/item/${index + 1}`,
  }));

  it("renders supplied items, continuation count, and safe HTML", () => {
    const mail = renderDigestMail({
      scope: "Aktivitäten – Essen",
      additions,
      totalAdditions: 12,
      viewUrl: "https://example.org/de/liste/aktivitaet/kategorie/food/",
      manageUrl: "https://example.org/de/abo/verwalten/?token=m",
      unsubscribeUrl: "https://example.org/de/abo/beenden/?token=u",
    });

    expect(mail.text).toContain("Offenes Atelier");
    expect(mail.text).toContain("2 weitere");
    expect(mail.html).toContain("Offenes Atelier");
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
    expect(mail.html).not.toMatch(/<table/i);
  });

  it("escapes interpolated entity, source, and scope strings in HTML", () => {
    const mail = renderDigestMail({
      scope: 'Aktivitäten & <Essen> "Spezial"',
      additions: [
        {
          typeLabel: "Typ & <script>",
          title: "Titel \"<'>'\"",
          context: "Ort & <script>",
          detailUrl: "https://example.org/de/aktivitaet/safe/",
          sourceLabel: "Quelle & <evil>",
          sourceUrl: "https://source.example/item?q=1&x=2",
        },
      ],
      totalAdditions: 1,
      viewUrl: "https://example.org/de/liste/aktivitaet/kategorie/food/",
      manageUrl: "https://example.org/de/abo/verwalten/?token=m",
      unsubscribeUrl: "https://example.org/de/abo/beenden/?token=u",
    });

    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<evil>");
    expect(mail.html).toContain("&amp;");
    expect(mail.html).toContain("&lt;");
    expect(mail.html).toContain("&gt;");
    expect(mail.html).toContain("&quot;");
    expect(mail.html).toContain("&#39;");
  });

  it("keeps equivalent link inventories in text and HTML", () => {
    const mail = renderDigestMail({
      scope: "Aktivitäten – Essen",
      additions: additions.slice(0, 2),
      totalAdditions: 2,
      viewUrl: "https://example.org/de/liste/aktivitaet/kategorie/food/",
      manageUrl: "https://example.org/de/abo/verwalten/?token=m",
      unsubscribeUrl: "https://example.org/de/abo/beenden/?token=u",
    });

    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
  });
});

describe("renderConfirmationMail", () => {
  it("includes scope, cadence, confirmation link, and ignore guidance", () => {
    const mail = renderConfirmationMail({
      scope: "Treffpunkte & <Zürich>",
      cadence: "wöchentlich",
      confirmUrl: "https://example.org/de/abo/bestaetigen/?token=confirm-token",
    });

    expect(mail.subject).toMatch(/bestätig/i);
    expect(mail.text).toContain("Treffpunkte");
    expect(mail.text).toContain("wöchentlich");
    expect(mail.text).toContain(
      "https://example.org/de/abo/bestaetigen/?token=confirm-token",
    );
    expect(mail.text).toMatch(/ignorier/i);
    expect(mail.html).not.toContain("<script>");
    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
  });
});

describe("renderManagementMail", () => {
  it("includes only the exact-Abo management link", () => {
    const mail = renderManagementMail({
      scope: "Aktivitäten – Essen",
      manageUrl: "https://example.org/de/abo/verwalten/?token=manage",
    });

    expect(mail.text).toContain(
      "https://example.org/de/abo/verwalten/?token=manage",
    );
    expect(mail.text).not.toMatch(/beenden|unsubscribe/i);
    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
    expect(extractHtmlUrls(mail.html)).toEqual([
      "https://example.org/de/abo/verwalten/?token=manage",
    ]);
  });
});

describe("createAboMailSender", () => {
  it("passes messageId and envelope.from without tracking options", async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    const sender = createAboMailSender(
      {
        host: "mail.infomaniak.com",
        port: 587,
        user: "smtp-user",
        pass: "smtp-pass",
        from: "noreply@example.org",
      },
      {
        transportFactory: () => ({ sendMail }),
      },
    );

    await sender.send({
      from: "noreply@example.org",
      to: "person@example.org",
      subject: "Neu in: Aktivitäten",
      text: "Plain text body",
      html: "<p>HTML body</p>",
      messageId: "<abo-digest-abc123@example.org>",
      envelopeFrom: "bounce+token@bounce.example.org",
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: "noreply@example.org",
      to: "person@example.org",
      subject: "Neu in: Aktivitäten",
      text: "Plain text body",
      html: "<p>HTML body</p>",
      messageId: "<abo-digest-abc123@example.org>",
      envelope: { from: "bounce+token@bounce.example.org" },
    });
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty("trackOpens");
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty("trackClicks");
  });
});
