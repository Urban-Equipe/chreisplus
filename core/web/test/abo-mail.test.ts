import { describe, expect, it, vi } from "vitest";

import {
  createAboMailSender,
  renderConfirmationMail,
  renderDigestMail,
  renderMailHref,
  renderManagementMail,
} from "../src/lib/abo/mail";
import { DEFAULT_MAIL_BRAND } from "../src/lib/abo/mail-brand";

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function extractTextUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>]+/g);
  return matches ? [...matches].sort() : [];
}

function extractHtmlUrls(html: string): string[] {
  const matches = [...html.matchAll(/href="([^"]+)"/g)].map((match) =>
    decodeHtmlEntities(match[1]),
  );
  return matches.sort();
}

function digestFixtures(
  overrides: {
    additions?: Parameters<typeof renderDigestMail>[0]["additions"];
    totalAdditions?: number;
  } = {},
) {
  const additions =
    overrides.additions ??
    Array.from({ length: 10 }, (_, index) => ({
      typeLabel: "Aktivität",
      title: index === 0 ? "Offenes Atelier" : `Aktivität ${index + 1}`,
      context: "Wipkingen",
      detailUrl: `https://example.org/de/aktivitaet/eintrag-${index + 1}/`,
      sourceLabel: "Quartierverein",
      sourceUrl: `https://source.example/item/${index + 1}`,
    }));

  return {
    scope: "Aktivitäten – Essen",
    additions,
    totalAdditions: overrides.totalAdditions ?? 12,
    viewUrl: "https://example.org/de/liste/aktivitaet/kategorie/food/",
    manageUrl: "https://example.org/de/abo/verwalten/?token=m",
    unsubscribeUrl: "https://example.org/de/abo/beenden/?token=u",
  };
}

describe("renderMailHref", () => {
  it("accepts absolute http(s) URLs and HTML-escapes ampersands for attributes", () => {
    expect(renderMailHref("https://example.org/path?q=1&x=2")).toBe(
      "https://example.org/path?q=1&amp;x=2",
    );
  });

  it.each([
    '"><img src=x onerror=alert(1)>',
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "https://user:pass@example.org/",
    "https://example.org/\u0000",
    "https://example.org/\n",
    "not-a-url",
  ])("rejects unsafe URL %j", (url) => {
    expect(() => renderMailHref(url)).toThrow(/unsafe mail url/i);
  });
});

describe("renderDigestMail", () => {
  it("renders supplied items, continuation count, and safe HTML", () => {
    const mail = renderDigestMail(digestFixtures());

    expect(mail.text).toContain("Offenes Atelier");
    expect(mail.text).toContain("2 weitere");
    expect(mail.html).toContain("Offenes Atelier");
    expect(mail.html).toContain("Alle 12 anzeigen");
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
    // Layout tables only: screen readers skip them.
    for (const table of mail.html.match(/<table[^>]*>/g) ?? []) {
      expect(table).toContain('role="presentation"');
    }
    expect(mail.attachments).toEqual([]);
  });

  it("computes continuation from rendered item count after slicing to ten", () => {
    const twelveSupplied = renderDigestMail(
      digestFixtures({
        additions: Array.from({ length: 12 }, (_, index) => ({
          typeLabel: "Aktivität",
          title: `Aktivität ${index + 1}`,
          context: "Wipkingen",
          detailUrl: `https://example.org/de/aktivitaet/eintrag-${index + 1}/`,
          sourceLabel: "Quartierverein",
          sourceUrl: `https://source.example/item/${index + 1}`,
        })),
        totalAdditions: 12,
      }),
    );
    expect(twelveSupplied.text).toContain("2 weitere");
    expect(
      twelveSupplied.html.match(/eintrag-\d+\/" style="font-size:17px/g)
        ?.length,
    ).toBe(10);

    const elevenSupplied = renderDigestMail(
      digestFixtures({
        additions: Array.from({ length: 11 }, (_, index) => ({
          typeLabel: "Aktivität",
          title: `Aktivität ${index + 1}`,
          context: "Wipkingen",
          detailUrl: `https://example.org/de/aktivitaet/eintrag-${index + 1}/`,
          sourceLabel: "Quartierverein",
          sourceUrl: `https://source.example/item/${index + 1}`,
        })),
        totalAdditions: 12,
      }),
    );
    expect(elevenSupplied.text).toContain("2 weitere");
    expect(elevenSupplied.text).not.toContain("1 weitere");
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
    // The source is not part of the mail.
    expect(mail.html).not.toContain("source.example");
    expect(mail.text).not.toContain("source.example");
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
  });

  it("keeps equivalent link inventories in text and HTML for every href", () => {
    const mail = renderDigestMail(digestFixtures({ totalAdditions: 12 }));

    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
    expect(extractHtmlUrls(mail.html)).toEqual([
      "https://example.org/de/abo/beenden/?token=u",
      "https://example.org/de/abo/verwalten/?token=m",
      "https://example.org/de/aktivitaet/eintrag-1/",
      "https://example.org/de/aktivitaet/eintrag-10/",
      "https://example.org/de/aktivitaet/eintrag-2/",
      "https://example.org/de/aktivitaet/eintrag-3/",
      "https://example.org/de/aktivitaet/eintrag-4/",
      "https://example.org/de/aktivitaet/eintrag-5/",
      "https://example.org/de/aktivitaet/eintrag-6/",
      "https://example.org/de/aktivitaet/eintrag-7/",
      "https://example.org/de/aktivitaet/eintrag-8/",
      "https://example.org/de/aktivitaet/eintrag-9/",
      "https://example.org/de/liste/aktivitaet/kategorie/food/",
    ]);
  });

  it("rejects unsafe URLs before rendering", () => {
    expect(() =>
      renderDigestMail({
        ...digestFixtures({ totalAdditions: 1 }),
        additions: [
          {
            typeLabel: "Aktivität",
            title: "Unsafe",
            context: "Zürich",
            detailUrl: 'https://example.org/"><img src=x>',
            sourceLabel: "Quelle",
            sourceUrl: "https://source.example/item",
          },
        ],
      }),
    ).toThrow(/unsafe mail url/i);
  });
});

describe("renderConfirmationMail", () => {
  it("includes scope, cadence, confirmation link, and ignore guidance", () => {
    const mail = renderConfirmationMail({
      scope: "Treffpunkte & <Zürich>",
      cadence: "wöchentlich",
      confirmUrl:
        "https://example.org/de/abo/bestaetigen/?token=confirm-token&next=1",
    });

    expect(mail.subject).toMatch(/bestätig/i);
    expect(mail.text).toContain("Treffpunkte");
    expect(mail.text).toContain("wöchentlich");
    expect(mail.text).toContain(
      "https://example.org/de/abo/bestaetigen/?token=confirm-token&next=1",
    );
    expect(mail.text).toMatch(/ignorier/i);
    expect(mail.html).not.toContain("<script>");
    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
    expect(extractHtmlUrls(mail.html)).toEqual([
      "https://example.org/de/abo/bestaetigen/?token=confirm-token&next=1",
    ]);
    expect(mail.html).toContain(
      'href="https://example.org/de/abo/bestaetigen/?token=confirm-token&amp;next=1"',
    );
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
  });

  it("rejects unsafe confirmation URLs", () => {
    expect(() =>
      renderConfirmationMail({
        scope: "Treffpunkte",
        cadence: "wöchentlich",
        confirmUrl: "javascript:alert(1)",
      }),
    ).toThrow(/unsafe mail url/i);
  });
});

describe("renderManagementMail", () => {
  it("includes only the exact-Abo management link", () => {
    const mail = renderManagementMail({
      scope: "Aktivitäten – Essen",
      manageUrl: "https://example.org/de/abo/verwalten/?token=manage&q=1&x=2",
    });

    expect(mail.text).toContain(
      "https://example.org/de/abo/verwalten/?token=manage&q=1&x=2",
    );
    expect(mail.text).not.toMatch(/beenden|unsubscribe/i);
    expect(extractTextUrls(mail.text)).toEqual(extractHtmlUrls(mail.html));
    expect(extractHtmlUrls(mail.html)).toEqual([
      "https://example.org/de/abo/verwalten/?token=manage&q=1&x=2",
    ]);
    expect(mail.html).toContain(
      'href="https://example.org/de/abo/verwalten/?token=manage&amp;q=1&amp;x=2"',
    );
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
  });

  it("rejects unsafe management URLs", () => {
    expect(() =>
      renderManagementMail({
        scope: "Aktivitäten",
        manageUrl: "data:text/html,hello",
      }),
    ).toThrow(/unsafe mail url/i);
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
      envelope: {
        from: "bounce+token@bounce.example.org",
        to: ["person@example.org"],
      },
    });
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty("trackOpens");
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty("trackClicks");
  });

  it("sets envelope from and to on streamTransport without mocking sendMail options", async () => {
    const nodemailer = await import("nodemailer");
    const baseTransport = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: "unix",
    });
    let lastInfo:
      | {
          envelope?: {
            from?: string;
            to?: string | string[];
          };
        }
      | undefined;
    const sender = createAboMailSender(
      {
        host: "mail.infomaniak.com",
        port: 587,
        user: "smtp-user",
        pass: "smtp-pass",
        from: "noreply@example.org",
      },
      {
        transportFactory: () => ({
          sendMail: async (options: unknown) => {
            lastInfo = (await baseTransport.sendMail(
              options as Parameters<typeof baseTransport.sendMail>[0],
            )) as typeof lastInfo;
          },
        }),
      },
    );

    await sender.send({
      from: "noreply@example.org",
      to: "person@example.org",
      subject: "Neu in: Aktivitäten",
      text: "Plain text body",
      html: "<p>HTML body</p>",
      messageId: "<abo-digest-abc123@example.org>",
      envelopeFrom: "bounce+b1.tag@bounce.example.org",
    });

    expect(lastInfo?.envelope?.from).toBe("bounce+b1.tag@bounce.example.org");
    expect(lastInfo?.envelope?.to).toEqual(["person@example.org"]);
  });

  it("normalizes formatted recipient addresses before SMTP envelope delivery", async () => {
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
      to: "Person <person@example.org>",
      subject: "Neu in: Aktivitäten",
      text: "Plain text body",
      html: "<p>HTML body</p>",
      messageId: "<abo-digest-abc123@example.org>",
      envelopeFrom: "bounce+token@bounce.example.org",
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "person@example.org",
        envelope: {
          from: "bounce+token@bounce.example.org",
          to: ["person@example.org"],
        },
      }),
    );
  });
});

describe("digest layout", () => {
  const brand = {
    ...DEFAULT_MAIL_BRAND,
    logo: {
      cid: "mail-logo",
      filename: "logo.png",
      content: Buffer.from("png"),
      alt: "Logo",
      width: 92,
      height: 50,
    },
    credit: "Ein Projekt von Beispiel & Partner",
  };

  function item(title: string, start: string | null, typeKey = "aktivitaet") {
    return {
      typeKey: typeKey as "aktivitaet" | "treffpunkt" | "ressource",
      typeLabel: typeKey === "treffpunkt" ? "Treffpunkt" : "Aktivität",
      title,
      context: "Wipkingen",
      detailUrl: `https://example.org/de/x/${encodeURIComponent(title)}/`,
      sourceLabel: "Quelle",
      sourceUrl: `https://source.example/${encodeURIComponent(title)}`,
      start,
    };
  }

  it("groups dated entries by day, earliest first, with times", () => {
    const mail = renderDigestMail({
      ...digestFixtures(),
      scope: "Aktivitäten im Kreis 5",
      cadence: "wöchentlich",
      today: "2026-12-11",
      totalAdditions: 3,
      additions: [
        item("Später", "2026-12-14T17:00:00+01:00"),
        item("Früher", "2026-12-13T11:00:00+01:00"),
        item("Ganzer Tag", "2026-12-13"),
      ],
    });

    expect(mail.subject).toBe("3 neue Aktivitäten im Kreis 5");
    expect(mail.text).toContain("Dein Wochen-Abo");
    const order = [
      "SONNTAG, 13. DEZEMBER",
      "Ganztags  Ganzer Tag",
      "11:00  Früher",
      "MONTAG, 14. DEZEMBER",
      "17:00  Später",
    ].map((needle) => mail.text.indexOf(needle));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(mail.text).toContain("Aktivitäten im Kreis 5 | wöchentlich");
  });

  it("keeps times in order when undated entries sit between dated ones", () => {
    const mail = renderDigestMail({
      ...digestFixtures(),
      today: "2026-12-11",
      totalAdditions: 3,
      additions: [
        item("Abend", "2026-12-13T19:00:00+01:00"),
        item("Quartiertreff", null, "treffpunkt"),
        item("Morgen", "2026-12-13T09:00:00+01:00"),
      ],
    });

    expect(mail.text.indexOf("09:00  Morgen")).toBeGreaterThan(-1);
    expect(mail.text.indexOf("09:00  Morgen")).toBeLessThan(
      mail.text.indexOf("19:00  Abend"),
    );
  });

  it("shows a Zurich midnight start as Ganztags", () => {
    const mail = renderDigestMail({
      ...digestFixtures(),
      today: "2026-12-11",
      totalAdditions: 1,
      additions: [item("Markt", "2026-12-13T00:00:00+01:00")],
    });

    expect(mail.text).toContain("Ganztags  Markt");
    expect(mail.text).not.toContain("00:00");
  });

  it("lists entries that started before the digest as running, and undated ones by type", () => {
    const mail = renderDigestMail({
      ...digestFixtures(),
      scope: "Alles im Kreis 5",
      today: "2026-12-11",
      totalAdditions: 2,
      additions: [
        item("Seit November", "2026-11-20T10:00:00+01:00"),
        item("Quartiertreff", null, "treffpunkt"),
      ],
    });

    expect(mail.subject).toBe("2 neue Einträge: Alles im Kreis 5");
    expect(mail.text).toContain("BEREITS LAUFEND");
    expect(mail.text).toContain("TREFFPUNKTE");
    expect(mail.html).toContain(
      `border-bottom:4px solid ${DEFAULT_MAIL_BRAND.types.treffpunkt}`,
    );
  });

  it("shows the logo only as an embedded attachment and adds the credit line", () => {
    const mail = renderDigestMail({ ...digestFixtures(), brand });

    expect([...mail.html.matchAll(/src="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "cid:mail-logo",
    ]);
    expect(mail.attachments).toEqual([
      {
        filename: "logo.png",
        content: Buffer.from("png"),
        cid: "mail-logo",
        contentType: "image/png",
      },
    ]);
    expect(mail.html).toContain("Ein Projekt von Beispiel &amp; Partner");
    expect(mail.text).toContain("Ein Projekt von Beispiel & Partner");
  });

  it("embeds the logo in confirmation and management mails too", () => {
    const confirmation = renderConfirmationMail({
      scope: "Treffpunkte",
      cadence: "monatlich",
      confirmUrl: "https://example.org/de/abo/bestaetigen/?token=t",
      brand,
    });
    const management = renderManagementMail({
      scope: "Treffpunkte",
      manageUrl: "https://example.org/de/abo/verwalten/?token=t",
      brand,
    });

    for (const mail of [confirmation, management]) {
      expect(mail.html).toContain('src="cid:mail-logo"');
      expect(mail.attachments).toHaveLength(1);
      expect(mail.text).toContain("Ein Projekt von Beispiel & Partner");
    }
    expect(confirmation.text).toContain("7 Tage gültig");
  });
});

describe("createAboMailSender attachments", () => {
  it("sends attachments inline so the logo shows without loading anything", async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    const sender = createAboMailSender(
      {
        host: "smtp.example.org",
        port: 587,
        user: "u",
        pass: "p",
        from: "noreply@example.org",
      },
      { transportFactory: () => ({ sendMail }) },
    );

    await sender.send({
      from: "noreply@example.org",
      to: "person@example.org",
      subject: "s",
      text: "t",
      html: "<p>h</p>",
      messageId: "<m@example.org>",
      attachments: [
        {
          filename: "logo.png",
          content: Buffer.from("png"),
          cid: "mail-logo",
          contentType: "image/png",
        },
      ],
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          {
            filename: "logo.png",
            content: Buffer.from("png"),
            cid: "mail-logo",
            contentType: "image/png",
            contentDisposition: "inline",
          },
        ],
      }),
    );
  });
});
