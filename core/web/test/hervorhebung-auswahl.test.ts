import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { QuartierDef } from "../src/lib/export/load-config";
import type { HervorhebungConfig } from "../src/lib/hervorhebung/config";
import {
  highlightCards,
  TIPP,
  ZUFALLSTREFFER,
} from "../src/lib/hervorhebung/model";
import {
  rotationIntervalMs,
  selectBanner,
  selectHighlights,
} from "../src/lib/hervorhebung/select";
import {
  type HervorhebungenSnapshot,
  loadHervorhebungenSnapshot,
} from "../src/lib/hervorhebung/snapshot";
import { treffpunktSampleRank } from "../src/lib/kreis/landing";
import type { QuellenAktivSnapshot } from "../src/lib/quellen/aktiv";
import type { JoinedEntity } from "../src/lib/types";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

const quartiere: QuartierDef[] = [
  { name: "Hard", slug: "hard", kreis: 4 },
  { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
];

const config7: HervorhebungConfig = {
  plaetze: 7,
  zyklusStunden: 24,
  intervallMinMinuten: 15,
  tippLaufzeitTage: 3,
  aktivitaetVorlaufTage: 14,
  auswahl: "reihum",
};

const now = new Date("2026-09-24T18:00:00+02:00");
const buildInstant = new Date("2026-09-24T08:00:00.000Z");
const sichtbarAb = new Date("2026-09-24T06:00:00.000Z");
const gueltigBis = new Date("2026-09-27T06:00:00.000Z");

function place(
  slug: string,
  quartier: string | null = "Hard",
  source = "test",
): JoinedEntity {
  return {
    id: `tp_${slug}`,
    external_id: slug,
    source,
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "treffpunkt",
    slug,
    titel: { de: slug },
    bilder: [{ bild_url: `/bilder/${slug}.jpg`, bild_herkunft: "eigen" }],
    ...(quartier === null ? {} : { quartier }),
  } as JoinedEntity;
}

function activity(
  slug: string,
  start: string,
  extra: Record<string, unknown> = {},
): JoinedEntity {
  return {
    id: `ak_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "aktivitaet",
    slug,
    titel: { de: slug },
    quartier: "Hard",
    start,
    ...extra,
  } as JoinedEntity;
}

function row(
  entity: JoinedEntity,
  status: "tipp" | "fixiert" | "gesperrt" = "tipp",
  ab: Date | null = sichtbarAb,
  bis: Date | null = gueltigBis,
) {
  return {
    entityId: entity.id,
    entityTyp: entity.entitaet as "treffpunkt" | "aktivitaet" | "ressource",
    status,
    sichtbarAb: ab,
    gueltigBis: bis,
  };
}

function snapshot(
  eintraege: HervorhebungenSnapshot["eintraege"],
): HervorhebungenSnapshot {
  return { instance: "inst", eintraege };
}

function banner(
  entities: JoinedEntity[],
  hervorhebungen: HervorhebungenSnapshot | null,
  scope: "stadt" | number = "stadt",
  clock: Date = now,
  cfg: HervorhebungConfig = config7,
  quellenAktiv: QuellenAktivSnapshot | null = null,
) {
  return selectBanner({
    entities,
    quartiere,
    scope,
    now: clock,
    buildInstant,
    config: cfg,
    quellenAktiv,
    hervorhebungen,
  });
}

function slugs(
  entities: JoinedEntity[],
  hervorhebungen: HervorhebungenSnapshot | null,
  scope: "stadt" | number = "stadt",
  clock: Date = now,
  cfg: HervorhebungConfig = config7,
  quellenAktiv: QuellenAktivSnapshot | null = null,
): string[] {
  return banner(entities, hervorhebungen, scope, clock, cfg, quellenAktiv).map(
    (choice) => String(choice.entity.slug),
  );
}

function waitlistOrder(names: string[], scope: "stadt" | number): string[] {
  return [...names].sort((left, right) => {
    const diff =
      treffpunktSampleRank(buildInstant, scope, left) -
      treffpunktSampleRank(buildInstant, scope, right);
    return diff !== 0 ? diff : left.localeCompare(right);
  });
}

function ranked(
  names: string[],
  scope: "stadt" | number,
  clock: Date,
  cfg: HervorhebungConfig,
): string[] {
  const window = Math.floor(clock.getTime() / (cfg.zyklusStunden * HOUR_MS));
  return [...names].sort((left, right) => {
    const diff =
      treffpunktSampleRank(buildInstant, scope, `${left}\n${window}`) -
      treffpunktSampleRank(buildInstant, scope, `${right}\n${window}`);
    return diff !== 0 ? diff : left.localeCompare(right);
  });
}

describe("loadHervorhebungenSnapshot", () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  function instance(body: string | null): string {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-snap-"));
    dirs.push(dir);
    if (body !== null) {
      mkdirSync(join(dir, "state"));
      writeFileSync(join(dir, "state", "hervorhebungen.json"), body, "utf8");
    }
    return dir;
  }

  it("returns null when the file is missing", () => {
    expect(loadHervorhebungenSnapshot(instance(null))).toBeNull();
  });

  it("reads one stamped tip", () => {
    const dir = instance(
      `${JSON.stringify({
        instance: "inst",
        eintraege: [
          {
            entity_id: "tp_park",
            entity_typ: "treffpunkt",
            status: "tipp",
            sichtbar_ab: "2026-09-25T08:00:00.000Z",
            gueltig_bis: "2026-09-28T08:00:00.000Z",
          },
        ],
      })}\n`,
    );
    expect(loadHervorhebungenSnapshot(dir)).toEqual({
      instance: "inst",
      eintraege: [
        {
          entityId: "tp_park",
          entityTyp: "treffpunkt",
          status: "tipp",
          sichtbarAb: new Date("2026-09-25T08:00:00.000Z"),
          gueltigBis: new Date("2026-09-28T08:00:00.000Z"),
        },
      ],
    });
  });

  it("throws when instance is missing", () => {
    const dir = instance('{"eintraege":[]}\n');
    expect(() => loadHervorhebungenSnapshot(dir)).toThrow(/instance/);
  });
});

describe("selectBanner", () => {
  const many = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];

  it("keeps the stock draw when the snapshot is missing", () => {
    const pictured = many.map((slug) => place(slug));
    const imageless = place("ohne-bild");
    delete imageless.bilder;
    const skipped = [imageless];
    const entities = [...pictured, ...skipped];
    const choices = banner(entities, null);
    const slugs = choices.map((choice) => String(choice.entity.slug));
    expect(slugs).toEqual(ranked(many, "stadt", now, config7).slice(0, 7));
    for (const entity of skipped) {
      expect(slugs).not.toContain(String(entity.slug));
    }
    expect(slugs).toEqual(
      selectHighlights({
        entities,
        quartiere,
        scope: "stadt",
        now,
        buildInstant,
        config: config7,
        quellenAktiv: null,
      }).map((entity) => String(entity.slug)),
    );
    expect(choices.every((choice) => choice.label === ZUFALLSTREFFER)).toBe(
      true,
    );
  });

  it("draws a remote image and a ressource photo, and shows both", () => {
    const imageless = place("ohne-bild");
    delete imageless.bilder;
    const remote = place("fremd");
    remote.bilder = [
      { bild_url: "https://cdn.example/a.jpg", bild_herkunft: "quelle" },
    ];
    const ressource = place("raum");
    ressource.entitaet = "ressource";
    ressource.id = "rs_raum";
    const script = place("script");
    script.bilder = [
      { bild_url: "javascript:alert(1)", bild_herkunft: "quelle" },
    ];
    const entities = [imageless, remote, ressource, script];
    const choices = banner(entities, null);
    expect(choices.map((choice) => String(choice.entity.slug))).toEqual(
      ranked(["fremd", "raum"], "stadt", now, config7),
    );
    expect(choices.every((choice) => choice.label === ZUFALLSTREFFER)).toBe(
      true,
    );
    const cards = highlightCards(choices, [], "/");
    expect(cards.map((card) => card.imageSrc).sort()).toEqual([
      "/bilder/raum.jpg",
      "https://cdn.example/a.jpg",
    ]);
  });

  it("shows every tip and fills the rest at random when fewer tips than free slots", () => {
    const tips = ["t1", "t2"].map((slug) => place(slug));
    delete tips[0]?.bilder;
    const pool = many.map((slug) => place(slug));
    const entities = [...pool, ...tips];
    const hervorhebungen = snapshot(tips.map((entity) => row(entity)));
    const order = waitlistOrder(
      tips.map((entity) => String(entity.slug)),
      "stadt",
    );
    const random = ranked(many, "stadt", now, config7).slice(0, 5);
    const choices = banner(entities, hervorhebungen);
    expect(choices.map((choice) => String(choice.entity.slug))).toEqual([
      ...order,
      ...random,
    ]);
    expect(choices.map((choice) => choice.label)).toEqual([
      TIPP,
      TIPP,
      ZUFALLSTREFFER,
      ZUFALLSTREFFER,
      ZUFALLSTREFFER,
      ZUFALLSTREFFER,
      ZUFALLSTREFFER,
    ]);
    const later = new Date(now.getTime() + HOUR_MS);
    expect(slugs(entities, hervorhebungen, "stadt", later)).toEqual(
      slugs(entities, hervorhebungen),
    );
    const nextCycle = new Date(now.getTime() + 24 * HOUR_MS);
    const next = slugs(entities, hervorhebungen, "stadt", nextCycle);
    expect(next.slice(0, 2)).toEqual(order);
    expect(next.slice(2)).toEqual(
      ranked(many, "stadt", nextCycle, config7).slice(0, 5),
    );
  });

  it("rotates a longer waiting list once per group inside the cycle", () => {
    const names = ["t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7"];
    const tips = names.map((slug) => place(slug));
    const cfg = { ...config7, plaetze: 3 };
    const interval = rotationIntervalMs(cfg, names.length, cfg.plaetze);
    expect(interval).toBe((24 * HOUR_MS) / 3);
    const order = waitlistOrder(names, "stadt");
    const base = new Date(Math.floor(now.getTime() / interval) * interval);
    const origin = Math.floor(base.getTime() / interval);
    const seen = new Set<string>();
    for (let step = 0; step < 3; step += 1) {
      const start = ((origin + step) * 3) % names.length;
      const expected = [0, 1, 2].map(
        (offset) => order[(start + offset) % names.length],
      );
      const got = slugs(
        tips,
        snapshot(tips.map((entity) => row(entity))),
        "stadt",
        new Date(base.getTime() + step * interval),
        cfg,
      );
      expect(got).toEqual(expected);
      for (const slug of got) {
        seen.add(slug);
      }
    }
    expect([...seen].sort()).toEqual([...names].sort());
  });

  it("never rotates faster than the minimum interval", () => {
    const names = ["p", "q", "r", "s", "t"];
    const tips = names.map((slug) => place(slug));
    const cfg = {
      ...config7,
      plaetze: 1,
      zyklusStunden: 1,
      intervallMinMinuten: 15,
    };
    expect(rotationIntervalMs(cfg, names.length, 1)).toBe(15 * MINUTE_MS);
    const interval = 15 * MINUTE_MS;
    const base = new Date(Math.floor(now.getTime() / interval) * interval);
    const hervorhebungen = snapshot(tips.map((entity) => row(entity)));
    const first = slugs(tips, hervorhebungen, "stadt", base, cfg);
    expect(
      slugs(
        tips,
        hervorhebungen,
        "stadt",
        new Date(base.getTime() + 14 * MINUTE_MS),
        cfg,
      ),
    ).toEqual(first);
    expect(
      slugs(
        tips,
        hervorhebungen,
        "stadt",
        new Date(base.getTime() + interval),
        cfg,
      ),
    ).not.toEqual(first);
  });

  it("drops a tip that has expired or has not started", () => {
    const live = place("live");
    const expired = place("abgelaufen");
    const future = place("frueh");
    const entities = [live, expired, future, place("rest")];
    const hervorhebungen = snapshot([
      row(live),
      row(expired, "tipp", sichtbarAb, now),
      row(
        future,
        "tipp",
        new Date(now.getTime() + HOUR_MS),
        new Date(now.getTime() + 3 * 24 * HOUR_MS),
      ),
    ]);
    const choices = banner(entities, hervorhebungen);
    const tips = choices.filter((choice) => choice.label === TIPP);
    expect(tips.map((choice) => String(choice.entity.slug))).toEqual(["live"]);
    for (const slug of ["abgelaufen", "frueh"]) {
      const choice = choices.find((item) => String(item.entity.slug) === slug);
      if (choice !== undefined) {
        expect(choice.label).toBe(ZUFALLSTREFFER);
      }
    }
  });

  it("drops a tipped activity after its last date and keeps one outside the lead", () => {
    const past = activity("vergangen", "2026-09-20T10:00:00+02:00", {
      ende: "2026-09-20T12:00:00+02:00",
    });
    const later = activity("spaeter", "2026-10-20T10:00:00+02:00");
    const filler = place("rest");
    const entities = [past, later, filler];
    const choices = banner(entities, snapshot([row(past), row(later)]));
    expect(choices.map((choice) => String(choice.entity.slug))).not.toContain(
      "vergangen",
    );
    expect(choices).toContainEqual(
      expect.objectContaining({
        label: TIPP,
        entity: expect.objectContaining({ slug: "spaeter" }),
      }),
    );
    expect(
      selectHighlights({
        entities: [later],
        quartiere,
        scope: "stadt",
        now,
        buildInstant,
        config: config7,
        quellenAktiv: null,
      }),
    ).toEqual([]);
  });

  it("orders pinned entries before tips before the draw", () => {
    const pinned = place("pin");
    const tipped = place("tip");
    const pool = many.map((slug) => place(slug));
    const choices = banner(
      [pinned, tipped, ...pool],
      snapshot([row(pinned, "fixiert", null, null), row(tipped)]),
    );
    expect(choices[0]).toMatchObject({
      label: TIPP,
      entity: { slug: "pin" },
    });
    expect(choices[1]).toMatchObject({
      label: TIPP,
      entity: { slug: "tip" },
    });
    expect(choices[2]?.label).toBe(ZUFALLSTREFFER);
    expect(choices).toHaveLength(7);
  });

  it("uses only pinned entries when they already fill the banner", () => {
    const pins = ["p1", "p2", "p3"].map((slug) => place(slug));
    const tipped = place("tip");
    const cfg = { ...config7, plaetze: 2 };
    const got = slugs(
      [...pins, tipped],
      snapshot([
        ...pins.map((entity) => row(entity, "fixiert", null, null)),
        row(tipped),
      ]),
      "stadt",
      now,
      cfg,
    );
    expect(got).toEqual(
      waitlistOrder(
        pins.map((entity) => String(entity.slug)),
        "stadt",
      ).slice(0, 2),
    );
  });

  it("never draws a blocked entry", () => {
    const blocked = place("zu");
    const others = ["a", "b", "c"].map((slug) => place(slug));
    const cfg = { ...config7, plaetze: 20 };
    const got = slugs(
      [blocked, ...others],
      snapshot([row(blocked, "gesperrt", null, null)]),
      "stadt",
      now,
      cfg,
    );
    expect(got).not.toContain("zu");
    expect(got).toHaveLength(3);
  });

  it("keeps a tip without a quartier on the city page only", () => {
    const ohne = place("ohne", null);
    const hard = place("hard");
    const entities = [ohne, hard];
    const hervorhebungen = snapshot([row(ohne)]);
    expect(slugs(entities, hervorhebungen, "stadt").sort()).toEqual([
      "hard",
      "ohne",
    ]);
    expect(slugs(entities, hervorhebungen, 4)).toEqual(["hard"]);
  });

  it("does not spend a Kreis slot on another Kreis", () => {
    const outsider = place("other", "Escher Wyss");
    const hard = place("hard");
    const cfg = { ...config7, plaetze: 1 };
    expect(
      slugs([outsider, hard], snapshot([row(outsider)]), 4, now, cfg),
    ).toEqual(["hard"]);
  });

  it("drops a tip whose source is off", () => {
    const quiet = place("ruhend", "Hard", "ruhend");
    const live = place("sichtbar");
    const quellen: QuellenAktivSnapshot = {
      instance: "test",
      quellen: { ruhend: false },
    };
    expect(
      slugs(
        [quiet, live],
        snapshot([row(quiet)]),
        "stadt",
        now,
        config7,
        quellen,
      ),
    ).toEqual(["sichtbar"]);
  });
});

describe("highlight card label", () => {
  it("copies the tip label onto the card", () => {
    const entity = place("park");
    const [card] = highlightCards(
      [{ entity, label: TIPP }],
      [{ key: "meet", labelDe: "Treffen" }],
      "/",
    );
    expect(card?.label).toBe("Tipp");
    expect(card?.href).toBe("/de/treffpunkt/park/");
  });
});
