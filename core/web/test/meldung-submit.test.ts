import { describe, expect, it, vi } from "vitest";

import { handleMeldungSubmit } from "../src/lib/meldung/handle-submit";
import { createMeldungClient } from "../src/lib/meldung/pocketbase";
import { hashIp } from "../src/lib/meldung/rate-limit";

const DANKE = { kind: "redirect", location: "/de/meldung/danke/" } as const;
const FEHLER = { kind: "redirect", location: "/de/meldung/fehler/" } as const;

function validQuelleFields(): Record<string, string> {
  return {
    typ: "quelle",
    quelle_url: "https://example.org/angebot",
    freitext: "Bitte prüfen",
    kontakt: "person@example.org",
  };
}

function validOrganisationFields(): Record<string, string> {
  return {
    typ: "organisation",
    organisation_name: "Quartierverein Beispiel",
    quelle_url: "https://example.org/verein",
    kontakt_name: "Alex Muster",
    kontakt: "alex@example.org",
    einwilligung_erfassung: "true",
    einwilligung_spielregeln: "true",
  };
}

function validNichtMehrFields(): Record<string, string> {
  return {
    typ: "korrektur",
    eintrag_id: "entry-17",
    eintrag_titel: "Treffpunkt",
    eintrag_source: "source.yml",
    eintrag_stand: "2026-09-07",
    kategorie: "nicht_mehr",
    freitext: "",
    kontakt: "",
  };
}

function createSubmitDeps(overrides: Record<string, unknown> = {}) {
  return {
    rateLimit: { hit: vi.fn().mockReturnValue(true) },
    rateLimitSalt: "test-salt",
    pb: {
      create: vi.fn().mockResolvedValue({ id: "meldung-new" }),
      listNichtMehrNonAbgelehnt: vi.fn().mockResolvedValue([]),
      setPriorisiert: vi.fn().mockResolvedValue(undefined),
    },
    mail: { sendModerationNotify: vi.fn().mockResolvedValue(undefined) },
    adminPublicUrl: "https://atlas.example/pb/_/",
    nowMs: () => Date.parse("2026-09-07T12:34:56.000Z"),
    ...overrides,
  };
}

describe("handleMeldungSubmit", () => {
  it("silently accepts a filled honeypot without writing to PocketBase", async () => {
    const deps = createSubmitDeps();

    const result = await handleMeldungSubmit(
      {
        fields: { ...validQuelleFields(), firma: "Spam GmbH" },
        ip: "192.0.2.10",
        base: "/atlas",
      },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.rateLimit.hit).not.toHaveBeenCalled();
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.mail.sendModerationNotify).not.toHaveBeenCalled();
  });

  it("rejects a rate-limited IP before validation or writes", async () => {
    const hit = vi.fn().mockReturnValue(false);
    const deps = createSubmitDeps({ rateLimit: { hit } });

    const result = await handleMeldungSubmit(
      { fields: validQuelleFields(), ip: "192.0.2.10", base: "" },
      deps,
    );

    expect(result).toEqual(FEHLER);
    expect(hit).toHaveBeenCalledWith(
      hashIp("192.0.2.10", "test-salt"),
      Date.parse("2026-09-07T12:34:56.000Z"),
    );
    expect(deps.pb.create).not.toHaveBeenCalled();
  });

  it("rejects invalid fields without writing to PocketBase", async () => {
    const deps = createSubmitDeps();

    const result = await handleMeldungSubmit(
      {
        fields: { ...validQuelleFields(), quelle_url: "not a URL" },
        ip: "192.0.2.10",
        base: "",
      },
      deps,
    );

    expect(result).toEqual(FEHLER);
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.mail.sendModerationNotify).not.toHaveBeenCalled();
  });

  it("stores a valid source, sends moderation mail, and accepts it", async () => {
    const deps = createSubmitDeps();

    const result = await handleMeldungSubmit(
      { fields: validQuelleFields(), ip: "192.0.2.10", base: "/atlas" },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.create).toHaveBeenCalledWith({
      typ: "quelle",
      quelle_url: "https://example.org/angebot",
      freitext: "Bitte prüfen",
      kontakt: "person@example.org",
      status: "eingereicht",
      priorisiert: false,
      eingegangen_am: "2026-09-07T12:34:56.000Z",
    });
    expect(deps.mail.sendModerationNotify).toHaveBeenCalledWith({
      subject: "Neue Meldung: quelle",
      text: expect.stringContaining("https://atlas.example/pb/_/"),
    });
  });

  it("stores an organisation request without touching priorisiert", async () => {
    const deps = createSubmitDeps();

    const result = await handleMeldungSubmit(
      {
        fields: validOrganisationFields(),
        ip: "192.0.2.10",
        base: "/atlas",
      },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.create).toHaveBeenCalledWith({
      typ: "organisation",
      organisation_name: "Quartierverein Beispiel",
      quelle_url: "https://example.org/verein",
      kontakt_name: "Alex Muster",
      kontakt: "alex@example.org",
      freitext: null,
      einwilligung_erfassung: true,
      einwilligung_spielregeln: true,
      status: "eingereicht",
      priorisiert: false,
      eingegangen_am: "2026-09-07T12:34:56.000Z",
    });
    expect(deps.pb.listNichtMehrNonAbgelehnt).not.toHaveBeenCalled();
    expect(deps.pb.setPriorisiert).not.toHaveBeenCalled();
    expect(deps.mail.sendModerationNotify).toHaveBeenCalledWith({
      subject: "Neue Meldung: organisation",
      text: expect.stringContaining("Quartierverein Beispiel"),
    });
  });

  it("prioritizes all three active nicht_mehr reports", async () => {
    const records = [
      {
        id: "meldung-old-1",
        eintrag_id: "entry-17",
        kategorie: "nicht_mehr",
        status: "eingereicht",
        priorisiert: false,
      },
      {
        id: "meldung-old-2",
        eintrag_id: "entry-17",
        kategorie: "nicht_mehr",
        status: "bestaetigt",
        priorisiert: false,
      },
      {
        id: "meldung-new",
        eintrag_id: "entry-17",
        kategorie: "nicht_mehr",
        status: "eingereicht",
        priorisiert: false,
      },
    ];
    const deps = createSubmitDeps();
    deps.pb.listNichtMehrNonAbgelehnt.mockResolvedValue(records);

    const result = await handleMeldungSubmit(
      { fields: validNichtMehrFields(), ip: "192.0.2.10", base: "" },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.listNichtMehrNonAbgelehnt).toHaveBeenCalledWith("entry-17");
    expect(deps.pb.setPriorisiert).toHaveBeenCalledWith(
      ["meldung-old-1", "meldung-old-2", "meldung-new"],
      true,
    );
  });

  it("still mails and accepts when the priority step fails", async () => {
    const priorityError = new Error("PocketBase unavailable");
    const deps = createSubmitDeps();
    deps.pb.listNichtMehrNonAbgelehnt.mockRejectedValue(priorityError);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const result = await handleMeldungSubmit(
      { fields: validNichtMehrFields(), ip: "192.0.2.10", base: "" },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.create).toHaveBeenCalledOnce();
    expect(deps.pb.setPriorisiert).not.toHaveBeenCalled();
    expect(deps.mail.sendModerationNotify).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to prioritize nicht_mehr Meldungen",
      priorityError,
    );
    consoleError.mockRestore();
  });

  it("accepts a stored report when best-effort mail delivery fails", async () => {
    const sendError = new Error("SMTP unavailable");
    const deps = createSubmitDeps({
      mail: { sendModerationNotify: vi.fn().mockRejectedValue(sendError) },
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const result = await handleMeldungSubmit(
      { fields: validQuelleFields(), ip: "192.0.2.10", base: "" },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.create).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to send Meldung moderation mail",
      sendError,
    );
    consoleError.mockRestore();
  });
});

describe("createMeldungClient", () => {
  const config = {
    baseUrl: "http://127.0.0.1:8090",
    collection: "meldungen",
    createToken: "secret-token",
  };

  it("creates a record through the PocketBase records API", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ id: "record-1" })));
    const client = createMeldungClient(config, fetchMock);
    const data = { typ: "quelle", status: "eingereicht" };

    await expect(client.create(data)).resolves.toEqual({ id: "record-1" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8090/api/collections/meldungen/records",
      {
        method: "POST",
        headers: {
          Authorization: "secret-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      },
    );
  });

  it("lists non-rejected nicht_mehr records for an entry", async () => {
    const records = [
      {
        id: "record-1",
        status: "eingereicht",
        priorisiert: false,
      },
    ];
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          page: 1,
          perPage: 500,
          totalItems: 1,
          items: records,
        }),
      ),
    );
    const client = createMeldungClient(config, fetchMock);

    await expect(
      client.listNichtMehrNonAbgelehnt('entry "quoted"'),
    ).resolves.toEqual(records);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    const requestUrl = new URL(String(url));
    expect(requestUrl.pathname).toBe("/api/collections/meldungen/records");
    expect(requestUrl.searchParams.get("filter")).toBe(
      'eintrag_id = "entry \\"quoted\\"" && kategorie = "nicht_mehr" && status != "abgelehnt"',
    );
    expect(requestUrl.searchParams.get("perPage")).toBe("500");
    expect(init).toEqual({
      headers: { Authorization: "secret-token" },
    });
  });

  it("sets priorisiert on every supplied record", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({})));
    const client = createMeldungClient(config, fetchMock);

    await client.setPriorisiert(["record-1", "record-2"], true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:8090/api/collections/meldungen/records/record-1",
      {
        method: "PATCH",
        headers: {
          Authorization: "secret-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ priorisiert: true }),
      },
    );
  });

  it("throws when PocketBase rejects a request", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("denied", { status: 403 }));
    const client = createMeldungClient(config, fetchMock);

    await expect(client.create({ typ: "quelle" })).rejects.toThrow(
      /PocketBase.*403/,
    );
  });
});
