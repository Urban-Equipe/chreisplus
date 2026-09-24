import { describe, expect, it } from "vitest";

import { indexById } from "../src/lib/detail/related";
import type { QuartierDef } from "../src/lib/export/load-config";
import type { JoinedEntity } from "../src/lib/types";
import {
  kreisLandingPath,
  parseKreisKnr,
  selectKreisPlaces,
  treffpunktSampleRank,
} from "../src/lib/kreis/landing";

describe("parseKreisKnr", () => {
  const allowed = new Set([0, 4]);

  it("accepts a known number and the number 0", () => {
    expect(parseKreisKnr("4", allowed)).toBe(4);
    expect(parseKreisKnr("0", allowed)).toBe(0);
  });

  it("rejects leading zeros, unknown numbers, and non-digits", () => {
    expect(parseKreisKnr("04", allowed)).toBeNull();
    expect(parseKreisKnr("00", allowed)).toBeNull();
    expect(parseKreisKnr("99", allowed)).toBeNull();
    expect(parseKreisKnr("4a", allowed)).toBeNull();
    expect(parseKreisKnr("", allowed)).toBeNull();
    expect(parseKreisKnr(undefined, allowed)).toBeNull();
  });
});

describe("kreisLandingPath", () => {
  it("builds /de/kreis/{n}/ with the base prefix", () => {
    expect(kreisLandingPath(4, "/")).toBe("/de/kreis/4/");
    expect(kreisLandingPath(4, "/app")).toBe("/app/de/kreis/4/");
  });
});

const quartiere: QuartierDef[] = [
  { name: "Hard", slug: "hard", kreis: 4 },
  { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
];

function place(slug: string, quartier = "Hard"): JoinedEntity {
  return {
    id: `tp_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "treffpunkt",
    slug,
    titel: { de: slug },
    quartier,
  } as JoinedEntity;
}

describe("selectKreisPlaces", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const publishA = new Date("2026-09-24T08:00:00.000Z");
  const publishB = new Date("2026-01-01T00:00:00.000Z");
  const slugs = ["a", "b", "c", "d", "e", "f", "g", "h"];

  function sample(buildInstant: Date, extra: JoinedEntity[] = []) {
    const entities = [...slugs.map((slug) => place(slug)), ...extra];
    return selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant,
    }).map((entity) => entity.slug);
  }

  it("ranks with FNV-1a and keeps at most six, stable for one publish", () => {
    const first = sample(publishA);
    const second = sample(publishA);
    expect(first).toEqual(["b", "c", "a", "f", "g", "d"]);
    expect(second).toEqual(first);
    expect(first).toEqual(
      [...slugs]
        .sort((left, right) => {
          const diff =
            treffpunktSampleRank(publishA, 4, left) -
            treffpunktSampleRank(publishA, 4, right);
          return diff !== 0 ? diff : left.localeCompare(right);
        })
        .slice(0, 6),
    );
  });

  it("can change with the next publish", () => {
    expect(sample(publishB)).toEqual(["h", "e", "d", "g", "f", "a"]);
  });

  it("returns every candidate when the Kreis has fewer than six", () => {
    const entities = [place("a"), place("b")];
    const picked = selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant: publishA,
    });
    expect(picked.map((entity) => entity.slug).sort()).toEqual(["a", "b"]);
  });

  it("ignores another Kreis even when entity.kreis is set", () => {
    const outsider = place("other", "Escher Wyss");
    (outsider as { kreis: number }).kreis = 4;
    expect(sample(publishA, [outsider])).not.toContain("other");
  });
});
