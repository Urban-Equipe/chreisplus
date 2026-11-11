import { describe, expect, it } from "vitest";
import { buildMapFeatures, buildOrtKoepfe } from "../src/lib/karte/features";
import type { JoinedEntity } from "../src/lib/types";

function ent(partial: Record<string, unknown>): JoinedEntity {
  return {
    id: "x",
    external_id: "x",
    source: "s",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "aktivitaet",
    slug: "x",
    titel: { de: "X" },
    ...partial,
  } as JoinedEntity;
}

const park = ent({
  id: "tp_park",
  entitaet: "treffpunkt",
  slug: "park",
  titel: { de: "Park Affoltern" },
  adresse: "Parkweg 1, 8046 Zürich",
  quartier: "Affoltern",
  lat: 47.38,
  lon: 8.54,
});

// Thursday 09:30–11:30 in Zurich; first occurrence is 2026-10-29 (CET).
const weekly = ent({
  id: "ak_weekly",
  slug: "weekly",
  titel: { de: "Wöchentlich" },
  treffpunkt_id: "tp_park",
  start: "2026-10-29T09:30:00+01:00",
  ende: "2026-10-29T11:30:00+01:00",
  wiederholung: "FREQ=WEEKLY;BYDAY=TH",
});

const single = ent({
  id: "ak_single",
  slug: "single",
  titel: { de: "Einmalig" },
  treffpunkt_id: "tp_park",
  start: "2026-11-10T18:00:00+01:00",
});

const byId = new Map([park, weekly, single].map((e) => [e.id, e]));

function props(
  fc: ReturnType<typeof buildMapFeatures>,
  id: string,
): Record<string, unknown> {
  const feature = fc.features.find((f) => f.properties?.id === id);
  expect(feature).toBeDefined();
  return feature?.properties ?? {};
}

describe("buildMapFeatures bild", () => {
  it("carries the same local photo the Eintrags-Karte would show", () => {
    const place = ent({
      id: "tp_foto",
      entitaet: "treffpunkt",
      slug: "foto",
      lat: 47.38,
      lon: 8.54,
      bilder: [{ bild_url: "/bilder/park.jpg" }],
    });
    const here = ent({
      id: "ak_here",
      slug: "here",
      treffpunkt_id: "tp_foto",
      bilder: [{ bild_url: "/bilder/kurs.jpg" }],
    });
    const guest = ent({
      id: "ak_guest",
      slug: "guest",
      treffpunkt_id: "tp_foto",
    });
    const remote = ent({
      id: "tp_remote",
      entitaet: "treffpunkt",
      slug: "remote",
      lat: 47.39,
      lon: 8.55,
      bilder: [{ bild_url: "https://cdn.example/a.jpg" }],
    });
    const room = ent({
      id: "rs_room",
      entitaet: "ressource",
      slug: "room",
      lat: 47.37,
      lon: 8.53,
      bilder: [{ bild_url: "/bilder/room.jpg" }],
    });
    const ids = new Map(
      [place, here, guest, remote, room].map((entity) => [entity.id, entity]),
    );
    const fc = buildMapFeatures(
      [place, here, guest, remote, room],
      ids,
      "/app/",
    );
    expect(props(fc, "tp_foto").bild).toBe("/app/bilder/park.jpg");
    expect(props(fc, "ak_here").bild).toBe("/app/bilder/kurs.jpg");
    expect(props(fc, "ak_guest").bild).toBe("/app/bilder/park.jpg");
    expect(props(fc, "tp_remote").bild).toBeUndefined();
    expect(props(fc, "rs_room").bild).toBeUndefined();
  });
});

describe("buildMapFeatures ort", () => {
  it("gives two aktivitaeten at the same treffpunkt the same ort", () => {
    const fc = buildMapFeatures(
      [park, weekly, single],
      byId,
      "/",
      new Date("2026-11-03T12:00:00+01:00"),
    );
    expect(props(fc, "ak_weekly").ort).toBe("tp_park");
    expect(props(fc, "ak_single").ort).toBe("tp_park");
    expect(props(fc, "tp_park").ort).toBe("tp_park");
  });

  it("falls back to rounded resolved coordinates as geo key", () => {
    const loose = ent({
      id: "ak_loose",
      slug: "loose",
      lat: 47.34504012,
      lon: 8.5358401,
      treffpunkt_id: null,
    });
    const fc = buildMapFeatures(
      [loose],
      new Map([[loose.id, loose]]),
      "/",
      new Date("2026-11-03T12:00:00+01:00"),
    );
    expect(props(fc, "ak_loose").ort).toBe("geo:8.535840,47.345040");
  });

  it("treats an empty treffpunkt_id as absent", () => {
    const loose = ent({
      id: "ak_empty",
      slug: "empty",
      lat: 47.1,
      lon: 8.2,
      treffpunkt_id: "",
    });
    const fc = buildMapFeatures(
      [loose],
      new Map([[loose.id, loose]]),
      "/",
      new Date("2026-11-03T12:00:00+01:00"),
    );
    expect(props(fc, "ak_empty").ort).toBe("geo:8.200000,47.100000");
  });
});

describe("buildMapFeatures adresse and quartier", () => {
  const now = new Date("2026-11-03T12:00:00+01:00");

  it("carries both on a geo ort, which has no head", () => {
    const loose = ent({
      id: "ak_loose",
      slug: "loose",
      lat: 47.1,
      lon: 8.2,
      treffpunkt_id: null,
      adresse: "Seestrasse 1, 8002 Zürich",
      quartier: "Enge",
    });
    const fc = buildMapFeatures(
      [loose],
      new Map([[loose.id, loose]]),
      "/",
      now,
    );
    expect(props(fc, "ak_loose")).toMatchObject({
      adresse: "Seestrasse 1, 8002 Zürich",
      quartier: "Enge",
    });
  });

  it("leaves them off when the ort has a head", () => {
    const fc = buildMapFeatures([park, weekly], byId, "/", now);
    expect("adresse" in props(fc, "ak_weekly")).toBe(false);
    expect("quartier" in props(fc, "ak_weekly")).toBe(false);
    expect("adresse" in props(fc, "tp_park")).toBe(false);
  });

  it("omits what the entity does not have", () => {
    const loose = ent({
      id: "ak_bare",
      slug: "bare",
      lat: 47.1,
      lon: 8.2,
      treffpunkt_id: null,
    });
    const fc = buildMapFeatures(
      [loose],
      new Map([[loose.id, loose]]),
      "/",
      now,
    );
    expect("adresse" in props(fc, "ak_bare")).toBe(false);
    expect("quartier" in props(fc, "ak_bare")).toBe(false);
  });
});

describe("buildMapFeatures wann", () => {
  it("is the next occurrence, not the first of the series", () => {
    const fc = buildMapFeatures(
      [weekly],
      byId,
      "/",
      new Date("2026-11-03T12:00:00+01:00"),
    );
    expect(props(fc, "ak_weekly").wann).toEqual({
      tag: "Do 5.11.",
      zeit: "09:30–11:30",
      start: new Date("2026-11-05T09:30:00+01:00").toISOString(),
    });
  });

  it("skips an occurrence that has already started", () => {
    const fc = buildMapFeatures(
      [weekly],
      byId,
      "/",
      new Date("2026-11-05T10:00:00+01:00"),
    );
    expect(props(fc, "ak_weekly").wann).toMatchObject({
      tag: "Do 12.11.",
      start: new Date("2026-11-12T09:30:00+01:00").toISOString(),
    });
  });

  it("counts an occurrence that starts exactly now", () => {
    const fc = buildMapFeatures(
      [weekly],
      byId,
      "/",
      new Date("2026-11-05T09:30:00+01:00"),
    );
    expect(props(fc, "ak_weekly").wann).toMatchObject({ tag: "Do 5.11." });
  });

  it("shows only the start time when there is no end", () => {
    const fc = buildMapFeatures(
      [single],
      byId,
      "/",
      new Date("2026-11-03T12:00:00+01:00"),
    );
    expect(props(fc, "ak_single").wann).toEqual({
      tag: "Di 10.11.",
      zeit: "18:00",
      start: new Date("2026-11-10T18:00:00+01:00").toISOString(),
    });
  });

  it("omits wann when nothing is left, and for non-aktivitaeten", () => {
    const fc = buildMapFeatures(
      [park, single],
      byId,
      "/",
      new Date("2026-12-01T12:00:00+01:00"),
    );
    expect("wann" in props(fc, "ak_single")).toBe(false);
    expect("wann" in props(fc, "tp_park")).toBe(false);
  });
});

describe("buildOrtKoepfe", () => {
  it("builds one head per treffpunkt ort, even if the treffpunkt is not a feature", () => {
    const loose = ent({
      id: "ak_loose",
      slug: "loose",
      lat: 47.1,
      lon: 8.2,
      treffpunkt_id: null,
    });
    const koepfe = buildOrtKoepfe([weekly, single, loose], byId, "/");
    expect(koepfe).toEqual({
      tp_park: {
        titel: "Park Affoltern",
        adresse: "Parkweg 1, 8046 Zürich",
        quartier: "Affoltern",
        href: "/de/treffpunkt/park/",
      },
    });
  });

  it("uses null for missing adresse and quartier and skips geo keys", () => {
    const bare = ent({
      id: "tp_bare",
      entitaet: "treffpunkt",
      slug: "bare",
      titel: { de: "Bare" },
      lat: 47.2,
      lon: 8.3,
    });
    const koepfe = buildOrtKoepfe([bare], new Map([[bare.id, bare]]), "/");
    expect(koepfe).toEqual({
      tp_bare: {
        titel: "Bare",
        adresse: null,
        quartier: null,
        href: "/de/treffpunkt/bare/",
      },
    });
    expect(Object.keys(koepfe).some((k) => k.startsWith("geo:"))).toBe(false);
  });
});
