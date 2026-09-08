import { describe, expect, it, vi } from "vitest";

import { createAboClient } from "../src/lib/abo/pocketbase";
import type { AboPbConfig } from "../src/lib/abo/types";

const CONFIG: AboPbConfig = {
  baseUrl: "http://127.0.0.1:8090",
  collection: "abos",
  apiToken: "superuser-token",
};

function wireRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "abo-1",
    email: "a@example.org",
    filter_pfad: "/aktivitaet/",
    filter_version: 1,
    frequenz: "woechentlich",
    bestaetigt_am: null,
    letzte_pruefung_am: null,
    letzter_versand_am: null,
    naechster_lauf_am: null,
    hard_bounces: 0,
    letzter_versand_schluessel: "",
    letzter_hard_bounce_schluessel: "",
    versand_lease_token: "",
    versand_lease_bis: "",
    ersetzt_abo_id: "",
    created: "2026-09-08T10:00:00.000Z",
    updated: "2026-09-08T10:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function listPage(
  items: unknown[],
  page: number,
  totalPages: number,
): Record<string, unknown> {
  return { items, page, totalPages, perPage: 500, totalItems: items.length };
}

describe("createAboClient", () => {
  it("sends Authorization on every request and never exposes the token in errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: "a@example.org",
      filterVersion: 1,
      filterPath: "/",
      frequenz: "monatlich",
    });

    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "superuser-token",
    });

    fetchMock.mockResolvedValueOnce(
      new Response('{"email":"secret@example.org"}', { status: 500 }),
    );
    await expect(client.get("abo-1")).rejects.toSatisfy((error: unknown) => {
      expect(String(error)).toMatch(/status 500/);
      expect(String(error)).not.toMatch(/secret@example.org/);
      return true;
    });
  });

  it("escapes quotes and backslashes in filter values", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: String.raw`a"\@example.org`,
      filterVersion: 1,
      filterPath: String.raw`/path\"with\\slashes/`,
      frequenz: "woechentlich",
    });

    const filter = new URL(
      fetchMock.mock.calls[0][0] as string,
    ).searchParams.get("filter");
    expect(filter).toContain(String.raw`email = "a\"\\@example.org"`);
    expect(filter).toContain(
      String.raw`filter_pfad = "/path\\\"with\\\\slashes/"`,
    );
  });

  it("normalizes email with trim and lowercase on create and exact lookup", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(wireRecord()))
      .mockResolvedValueOnce(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.create({
      email: "  A@Example.ORG  ",
      filterPath: "/",
      filterVersion: 1,
      frequenz: "woechentlich",
    });
    await client.findExact({
      email: "  A@Example.ORG  ",
      filterVersion: 1,
      filterPath: "/",
      frequenz: "woechentlich",
    });

    const createBody = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(createBody.email).toBe("a@example.org");

    const filter = new URL(
      fetchMock.mock.calls[1][0] as string,
    ).searchParams.get("filter");
    expect(filter).toContain('email = "a@example.org"');
  });

  it("findExact filters on all four identity fields with filter_version 1", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: "a@example.org",
      filterVersion: 1,
      filterPath: "/aktivitaet/",
      frequenz: "woechentlich",
    });

    const filter = new URL(
      fetchMock.mock.calls[0][0] as string,
    ).searchParams.get("filter");
    expect(filter).toContain('email = "a@example.org"');
    expect(filter).toContain("filter_version = 1");
    expect(filter).toContain('filter_pfad = "/aktivitaet/"');
    expect(filter).toContain('frequenz = "woechentlich"');
  });

  it("create sends hard_bounces 0 explicitly for a normal pending row", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(wireRecord()));
    const client = createAboClient(CONFIG, fetchMock);

    await client.create({
      email: "subscriber@example.org",
      filterPath: "/aktivitaet/",
      filterVersion: 1,
      frequenz: "monatlich",
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(body.hard_bounces).toBe(0);
    expect(body.filter_version).toBe(1);
  });

  it("maps wire records to typed AboRecord with explicit snake_case fields", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(wireRecord({ id: "abo-42" })));
    const client = createAboClient(CONFIG, fetchMock);

    const record = await client.get("abo-42");
    expect(record).toEqual({
      id: "abo-42",
      email: "a@example.org",
      filterPath: "/aktivitaet/",
      filterVersion: 1,
      frequenz: "woechentlich",
      bestaetigtAm: null,
      letztePruefungAm: null,
      letzterVersandAm: null,
      naechsterLaufAm: null,
      hardBounces: 0,
      letzterVersandSchluessel: null,
      letzterHardBounceSchluessel: null,
      versandLeaseToken: null,
      versandLeaseBis: null,
      ersetztAboId: null,
      created: "2026-09-08T10:00:00.000Z",
      updated: "2026-09-08T10:00:00.000Z",
    });
  });

  it("listPendingBefore selects unconfirmed rows created before the cutoff", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.listPendingBefore(new Date("2026-09-01T00:00:00.000Z"));

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    const filter = url.searchParams.get("filter");
    expect(filter).toContain("bestaetigt_am = null");
    expect(filter).toContain('created < "2026-09-01 00:00:00.000Z"');
    expect(filter).not.toContain("T00:00:00");
    expect(url.searchParams.get("sort")).toBe("created,id");
  });

  it("listDue selects confirmed rows with naechster_lauf_am at or before now", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(listPage([], 1, 1)));
    const client = createAboClient(CONFIG, fetchMock);

    await client.listDue(new Date("2026-09-08T07:00:00.000Z"));

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    const filter = url.searchParams.get("filter");
    expect(filter).toContain("bestaetigt_am != null");
    expect(filter).toContain('naechster_lauf_am <= "2026-09-08 07:00:00.000Z"');
    expect(filter).not.toContain("T07:00:00");
    expect(url.searchParams.get("sort")).toBe("naechster_lauf_am,id");
  });

  it("paginates listPendingBefore through every PocketBase page", async () => {
    const page1 = Array.from({ length: 500 }, (_, index) =>
      wireRecord({ id: `pending-${index}` }),
    );
    const page2 = [wireRecord({ id: "pending-500" })];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(listPage(page1, 1, 2)))
      .mockResolvedValueOnce(jsonResponse(listPage(page2, 2, 2)));
    const client = createAboClient(CONFIG, fetchMock);

    const records = await client.listPendingBefore(
      new Date("2026-09-01T00:00:00.000Z"),
    );

    expect(records).toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      new URL(fetchMock.mock.calls[0][0] as string).searchParams.get("page"),
    ).toBe("1");
    expect(
      new URL(fetchMock.mock.calls[1][0] as string).searchParams.get("page"),
    ).toBe("2");
  });

  it("paginates listDue through every PocketBase page", async () => {
    const page1 = Array.from({ length: 500 }, (_, index) =>
      wireRecord({ id: `due-${index}` }),
    );
    const page2 = [wireRecord({ id: "due-500" })];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(listPage(page1, 1, 2)))
      .mockResolvedValueOnce(jsonResponse(listPage(page2, 2, 2)));
    const client = createAboClient(CONFIG, fetchMock);

    const records = await client.listDue(new Date("2026-09-08T07:00:00.000Z"));

    expect(records).toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("delete targets only the encoded record id path", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.delete("id/with/slash");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/collections/abos/records/id%2Fwith%2Fslash",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("DELETE");
  });

  it("confirm calls the transactional confirm endpoint with activation fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        activated: true,
        bestaetigt_am: "2026-09-08T10:00:00.000Z",
        letzte_pruefung_am: "2026-09-08T10:00:00.000Z",
        naechster_lauf_am: "2026-09-15T07:00:00.000Z",
        ersetzt_abo_id: "",
        frequenz: "woechentlich",
      }),
    );
    const client = createAboClient(CONFIG, fetchMock);

    const result = await client.confirm("abo-1", {
      bestaetigtAm: "2026-09-08T10:00:00.000Z",
      letztePruefungAm: "2026-09-08T10:00:00.000Z",
      naechsterLaufAm: "2026-09-15T07:00:00.000Z",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/confirm",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      bestaetigt_am: "2026-09-08T10:00:00.000Z",
      letzte_pruefung_am: "2026-09-08T10:00:00.000Z",
      naechster_lauf_am: "2026-09-15T07:00:00.000Z",
    });
    expect(result).toEqual({
      activated: true,
      bestaetigtAm: "2026-09-08T10:00:00.000Z",
      letztePruefungAm: "2026-09-08T10:00:00.000Z",
      naechsterLaufAm: "2026-09-15T07:00:00.000Z",
      ersetztAboId: null,
      frequenz: "woechentlich",
    });
  });

  it("acquireLease, renewLease, and releaseLease call the dedicated superuser lease endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ acquired: true }))
      .mockResolvedValueOnce(jsonResponse({ renewed: true }))
      .mockResolvedValueOnce(jsonResponse({ released: true }));
    const client = createAboClient(CONFIG, fetchMock);

    await expect(client.acquireLease("abo-1", "lease-token")).resolves.toEqual({
      acquired: true,
    });
    await expect(client.renewLease("abo-1", "lease-token")).resolves.toEqual({
      renewed: true,
    });
    await expect(client.releaseLease("abo-1", "lease-token")).resolves.toEqual({
      released: true,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/lease",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      action: "acquire",
      token: "lease-token",
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/lease",
    );
    expect(fetchMock.mock.calls[1][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string)).toEqual({
      action: "renew",
      token: "lease-token",
    });
    expect(fetchMock.mock.calls[2][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/lease",
    );
    expect(fetchMock.mock.calls[2][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[2][1]?.body as string)).toEqual({
      action: "release",
      token: "lease-token",
    });
  });

  it("applyHardBounce calls the transactional bounce endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ action: "incremented" }));
    const client = createAboClient(CONFIG, fetchMock);

    await expect(
      client.applyHardBounce("abo-1", "2026-09-08T10:00:00.000Z"),
    ).resolves.toEqual({ action: "incremented" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/bounce",
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      delivery_key: "2026-09-08T10:00:00.000Z",
    });
  });

  it("resetGraceStreak calls the transactional bounce-reset endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ reset: true }));
    const client = createAboClient(CONFIG, fetchMock);

    await expect(
      client.resetGraceStreak("abo-1", "2026-09-08T10:00:00.000Z"),
    ).resolves.toEqual({ reset: true });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/bounce-reset",
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      now: "2026-09-08T10:00:00.000Z",
    });
  });
});
