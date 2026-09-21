import { describe, expect, it } from "vitest";
import { indexById } from "../src/lib/detail/related";
import { effectiveQuartier } from "../src/lib/geo/effective";
import type { JoinedEntity } from "../src/lib/types";

function entity(
  over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    first_seen: "2026-08-28T12:00:00+02:00",
    last_seen: null,
    entitaet: "treffpunkt",
    slug: "s",
    titel: { de: "T" },
    ...over,
  };
}

describe("effectiveQuartier", () => {
  const place = entity({
    id: "tp_a",
    entitaet: "treffpunkt",
    quartier: "Altstadt",
  });
  const inherited = entity({
    id: "ak_a",
    entitaet: "aktivitaet",
    treffpunkt_id: "tp_a",
  });
  const own = entity({
    id: "ak_b",
    entitaet: "aktivitaet",
    quartier: "Enge",
    treffpunkt_id: "tp_a",
  });
  const missing = entity({
    id: "ak_c",
    entitaet: "aktivitaet",
    treffpunkt_id: "tp_missing",
  });
  const wrongRef = entity({
    id: "ak_wrong",
    entitaet: "aktivitaet",
    treffpunkt_id: "ak_other",
  });
  const otherAktivitaet = entity({
    id: "ak_other",
    entitaet: "aktivitaet",
    quartier: "Seefeld",
  });
  const byId = indexById([
    place,
    inherited,
    own,
    missing,
    wrongRef,
    otherAktivitaet,
  ]);

  it("resolves own, inherited, and missing treffpunkt quartier", () => {
    expect(effectiveQuartier(place, byId)).toBe("Altstadt");
    expect(effectiveQuartier(inherited, byId)).toBe("Altstadt");
    expect(effectiveQuartier(own, byId)).toBe("Enge");
    expect(effectiveQuartier(missing, byId)).toBeNull();
  });

  it("returns null when treffpunkt_id points at a non-treffpunkt entity", () => {
    expect(effectiveQuartier(wrongRef, byId)).toBeNull();
  });

  it("inherits organisation quartier when treffpunkt is missing", () => {
    const haus = entity({
      id: "og_haus",
      entitaet: "organisation",
      quartier: "Hottingen",
    });
    const kurs = entity({
      id: "ak_kurs",
      entitaet: "aktivitaet",
      organisation_id: "og_haus",
    });
    expect(effectiveQuartier(kurs, indexById([haus, kurs]))).toBe("Hottingen");
  });

  it("does not inherit organisation quartier when a treffpunkt is linked", () => {
    const park = entity({
      id: "tp_park",
      entitaet: "treffpunkt",
    });
    const haus = entity({
      id: "og_haus",
      entitaet: "organisation",
      quartier: "Hottingen",
    });
    const kurs = entity({
      id: "ak_kurs",
      entitaet: "aktivitaet",
      organisation_id: "og_haus",
      treffpunkt_id: "tp_park",
    });
    expect(effectiveQuartier(kurs, indexById([park, haus, kurs]))).toBeNull();
  });
});
