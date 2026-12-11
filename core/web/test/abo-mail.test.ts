import { describe, expect, it, vi } from "vitest";

import {
  createAboMailSender,
  renderConfirmationMail,
  renderDigestMail,
  renderMailHref,
  renderManagementMail,
} from "../src/lib/abo/mail";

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
    expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
    expect(mail.html).not.toMatch(/src\s*=/i);
    expect(mail.html).not.toMatch(/<table/i);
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
    expect(twelveSupplied.html.match(/<li>/g)?.length).toBe(10);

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
    expect(mail.html).toContain(
      'href="https://source.example/item?q=1&amp;x=2"',
    );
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
      "https://source.example/item/1",
      "https://source.example/item/10",
      "https://source.example/item/2",
      "https://source.example/item/3",
      "https://source.example/item/4",
      "https://source.example/item/5",
      "https://source.example/item/6",
      "https://source.example/item/7",
      "https://source.example/item/8",
      "https://source.example/item/9",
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
      envelopeFrom: "bounce@bounce.example.org",
      headers: { "X-Chreisplus-Bounce-Tag": "b1.token" },
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: "noreply@example.org",
      to: "person@example.org",
      subject: "Neu in: Aktivitäten",
      text: "Plain text body",
      html: "<p>HTML body</p>",
      messageId: "<abo-digest-abc123@example.org>",
      headers: { "X-Chreisplus-Bounce-Tag": "b1.token" },
      envelope: {
        from: "bounce@bounce.example.org",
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
