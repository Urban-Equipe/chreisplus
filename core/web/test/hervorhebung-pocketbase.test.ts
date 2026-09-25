import { describe, expect, it, vi } from "vitest";

import { createHervorhebungClient } from "../src/lib/hervorhebung/pocketbase";

const config = {
  baseUrl: "http://127.0.0.1:8090/",
  collection: "hervorhebungen",
  createToken: "superuser-token",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createHervorhebungClient", () => {
  it("filters one row and escapes quotes", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        items: [{ id: "row-1", status: "tipp", anzahl_tipps: 2 }],
      }),
    );
    const client = createHervorhebungClient(config, fetchImpl);

    const row = await client.findByEntity(
      'inst"ance',
      "aktivitaet",
      "id\\with",
    );

    expect(row).toEqual({ id: "row-1", status: "tipp", anzahl_tipps: 2 });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/collections/hervorhebungen/records");
    expect(parsed.searchParams.get("perPage")).toBe("2");
    expect(parsed.searchParams.get("filter")).toBe(
      'instance = "inst\\"ance" && entity_typ = "aktivitaet" && entity_id = "id\\\\with"',
    );
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.headers).toMatchObject({ Authorization: "superuser-token" });
  });

  it("returns null when the entry has no row", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ items: [] }));
    const client = createHervorhebungClient(config, fetchImpl);

    await expect(
      client.findByEntity("instance-zuerich", "treffpunkt", "tp_park"),
    ).resolves.toBeNull();
  });

  it("rejects two rows for the same entry", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        items: [
          { id: "a", status: "tipp", anzahl_tipps: 1 },
          { id: "b", status: "tipp", anzahl_tipps: 1 },
        ],
      }),
    );
    const client = createHervorhebungClient(config, fetchImpl);

    await expect(
      client.findByEntity("instance-zuerich", "treffpunkt", "tp_park"),
    ).rejects.toThrow(/duplicate/i);
  });

  it("reads a missing counter as zero and rejects an unknown status", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ items: [{ id: "row-1", status: "fixiert" }] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ items: [{ id: "row-2", status: "andere" }] }),
      );
    const client = createHervorhebungClient(config, fetchImpl);

    await expect(
      client.findByEntity("instance-zuerich", "ressource", "rs_kueche"),
    ).resolves.toEqual({ id: "row-1", status: "fixiert", anzahl_tipps: 0 });
    await expect(
      client.findByEntity("instance-zuerich", "ressource", "rs_kueche"),
    ).rejects.toThrow(/status/i);
  });

  it("posts exactly the create payload", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: "new-row" }));
    const client = createHervorhebungClient(config, fetchImpl);
    const payload = {
      instance: "instance-zuerich",
      entity_id: "tp_park",
      entity_typ: "treffpunkt" as const,
      status: "tipp" as const,
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 1,
    };

    await expect(client.create(payload)).resolves.toEqual({ id: "new-row" });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "http://127.0.0.1:8090/api/collections/hervorhebungen/records",
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(payload);
    expect(init.headers).toMatchObject({
      Authorization: "superuser-token",
      "Content-Type": "application/json",
    });
  });

  it("patches only the tip timestamp and the counter", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createHervorhebungClient(config, fetchImpl);
    const patch = {
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 2,
    };

    await client.update("row/1", patch);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "http://127.0.0.1:8090/api/collections/hervorhebungen/records/row%2F1",
    );
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual(patch);
  });
});
