import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  filterSentence,
  filterSummary,
  type SentencePart,
} from "../src/lib/filter/sentence";
import type { FilterState } from "../src/lib/filter/state";

const today = "2026-11-04";

const zuerichSatz = new Map<string, string>([
  ["essen", "zum Essen"],
  ["machen", "zum Machen"],
  ["lernen", "zum Lernen"],
  ["spielen", "zum Spielen"],
  ["treffen", "zum Treffen"],
]);

const quartierNames = new Map<string, string>([["enge", "Enge"]]);

const kreisByQuartier = new Map<string, number>([["enge", 2]]);

function bare(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

function textPart(text: string): SentencePart {
  return { kind: "text", text };
}

function valuePart(
  text: string,
  section: "ort" | "datum" | "kategorie",
  ariaLabel: string,
): SentencePart {
  return { kind: "value", text, section, ariaLabel };
}

describe("filterSentence", () => {
  it("treffpunkt, Enge, spielen, count 18", () => {
    expect(
      filterSentence({
        state: bare({
          typ: "treffpunkt",
          quartier: "enge",
          kategorien: ["spielen"],
        }),
        mount: "karte",
        count: 18,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
        kreisByQuartierSlug: kreisByQuartier,
      }),
    ).toEqual([
      textPart("18 Treffpunkte in "),
      valuePart("Enge", "ort", "Ort ändern: Enge, Kreis 2"),
      textPart(" zum "),
      valuePart("Spielen", "kategorie", "Kategorie ändern: Spielen"),
    ]);
  });

  it("aktivitaet, Kreis 2, no category, count 142", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet", kreis: 2 }),
        mount: "karte",
        count: 142,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("142 Aktivitäten im "),
      valuePart("Kreis 2", "ort", "Ort ändern: Kreis 2"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("agenda aktivitaet Kreis 2 without von", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet", kreis: 2 }),
        mount: "agenda",
        count: null,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Aktivitäten im "),
      valuePart("Kreis 2", "ort", "Ort ändern: Kreis 2"),
      textPart(" ab "),
      valuePart("heute", "datum", "Datum ändern: ab heute"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("agenda with von tomorrow", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet" }),
        mount: "agenda",
        count: null,
        von: "2026-11-05",
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" ab "),
      valuePart("morgen", "datum", "Datum ändern: ab morgen"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("agenda with von on a weekday", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet" }),
        mount: "agenda",
        count: null,
        von: "2026-11-05",
        today: "2026-11-01",
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" ab "),
      valuePart("Do, 5.11.", "datum", "Datum ändern: ab Do, 5.11."),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("agenda weekend choice as next Saturday", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet" }),
        mount: "agenda",
        count: null,
        von: "2026-11-07",
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" ab "),
      valuePart("Samstag, 7.11.", "datum", "Datum ändern: ab Samstag, 7.11."),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("no place uses ganz Zürich", () => {
    expect(
      filterSentence({
        state: bare({ typ: "treffpunkt", kategorien: ["spielen"] }),
        mount: "karte",
        count: 5,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("5 Treffpunkte in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" zum "),
      valuePart("Spielen", "kategorie", "Kategorie ändern: Spielen"),
    ]);
  });

  it("two categories", () => {
    expect(
      filterSentence({
        state: bare({
          typ: "aktivitaet",
          kategorien: ["essen", "spielen"],
        }),
        mount: "karte",
        count: 9,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("9 Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" zu "),
      valuePart("2 Themen", "kategorie", "Kategorie ändern: 2 Themen"),
    ]);
  });

  it("count 1 uses singular", () => {
    expect(
      filterSentence({
        state: bare({ typ: "treffpunkt" }),
        mount: "karte",
        count: 1,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("1 Treffpunkt in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("count 0 omits the digit", () => {
    expect(
      filterSentence({
        state: bare({ typ: "treffpunkt", kreis: 2 }),
        mount: "karte",
        count: 0,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Keine Treffpunkte im "),
      valuePart("Kreis 2", "ort", "Ort ändern: Kreis 2"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });

  it("appends zeit on karte as plain text", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet", zeit: "woche" }),
        mount: "karte",
        count: 3,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("3 Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
      textPart(" diese Woche"),
    ]);
  });

  it("does not append zeit on agenda", () => {
    expect(
      filterSentence({
        state: bare({ typ: "aktivitaet", zeit: "woche" }),
        mount: "agenda",
        count: null,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toEqual([
      textPart("Aktivitäten in "),
      valuePart("ganz Zürich", "ort", "Ort ändern: ganz Zürich"),
      textPart(" ab "),
      valuePart("heute", "datum", "Datum ändern: ab heute"),
      textPart(" zu "),
      valuePart("allen Themen", "kategorie", "Kategorie ändern: alle Themen"),
    ]);
  });
});

describe("filterSummary", () => {
  it("joins mount, place pieces, and category labels", () => {
    expect(
      filterSummary({
        state: bare({
          typ: "aktivitaet",
          kreis: 2,
          quartier: "enge",
          kategorien: ["spielen"],
        }),
        mount: "karte",
        count: 18,
        von: null,
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
        kreisByQuartierSlug: kreisByQuartier,
      }),
    ).toBe("Karte · Kreis 2 · Enge · Spielen");
  });

  it("joins multiple category labels in state order", () => {
    expect(
      filterSummary({
        state: bare({ kategorien: ["essen", "spielen"] }),
        mount: "agenda",
        count: null,
        von: "2026-11-05",
        today,
        satzByKey: zuerichSatz,
        quartierNameBySlug: quartierNames,
      }),
    ).toBe("Agenda · Essen · Spielen");
  });
});

describe("activeFilterCount", () => {
  it("counts place as one, categories, zeit, and von", () => {
    expect(activeFilterCount(bare(), null)).toBe(0);
    expect(activeFilterCount(bare({ kreis: 2, quartier: "enge" }), null)).toBe(
      1,
    );
    expect(activeFilterCount(bare({ kategorien: ["spielen"] }), null)).toBe(1);
    expect(activeFilterCount(bare({ zeit: "heute" }), null)).toBe(1);
    expect(activeFilterCount(bare({ typ: "aktivitaet" }), "2026-11-05")).toBe(
      1,
    );
    expect(
      activeFilterCount(
        bare({
          typ: "aktivitaet",
          kreis: 1,
          kategorien: ["essen"],
          zeit: "woche",
        }),
        "2026-11-05",
      ),
    ).toBe(4);
    expect(activeFilterCount(bare({ typ: "treffpunkt" }), null)).toBe(0);
  });
});
