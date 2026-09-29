import { describe, expect, it } from "vitest";

import {
  previewAgendaRows,
  relatedAktivitaetenRemaining,
} from "../src/lib/detail/related-agenda";
import type { JoinedEntity } from "../src/lib/types";
import type { AgendaRow } from "../src/lib/zeit/rows";

function ak(
  partial: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    entitaet: "aktivitaet",
    external_id: partial.id,
    slug: "x",
    source: "t",
    titel: { de: "X" },
    last_seen: null,
    ...partial,
  } as JoinedEntity;
}

describe("previewAgendaRows", () => {
  const row = (dayKey: string): AgendaRow =>
    ({
      dayKey,
      entity: ak({ id: `ak_${dayKey}` }),
      occurrence: { start: new Date(0), ende: new Date(0) },
    }) as AgendaRow;

  it("keeps a short list intact and hides nothing", () => {
    const rows = [row("2026-09-02"), row("2026-09-03")];
    expect(previewAgendaRows(rows)).toEqual({ preview: rows, rest: [] });
  });

  it("shows five occurrences and leaves the rest behind the disclosure", () => {
    const rows = ["02", "03", "04", "05", "06", "07", "08"].map((day) =>
      row(`2026-09-${day}`),
    );
    const split = previewAgendaRows(rows);
    expect(split.preview).toHaveLength(5);
    expect(split.rest.map((item) => item.dayKey)).toEqual([
      "2026-09-07",
      "2026-09-08",
    ]);
  });

  it("keeps the rest of the cut day with the preview", () => {
    const rows = [
      row("2026-09-02"),
      row("2026-09-03"),
      row("2026-09-04"),
      row("2026-09-05"),
      row("2026-09-06"),
      row("2026-09-06"),
      row("2026-09-07"),
    ];
    const split = previewAgendaRows(rows);
    expect(split.preview.map((item) => item.dayKey)).toEqual([
      "2026-09-02",
      "2026-09-03",
      "2026-09-04",
      "2026-09-05",
      "2026-09-06",
      "2026-09-06",
    ]);
    expect(split.rest.map((item) => item.dayKey)).toEqual(["2026-09-07"]);
  });
});

describe("relatedAktivitaetenRemaining", () => {
  const now = new Date("2026-09-01T10:30:00+02:00");

  it("keeps a one-off inside the next 28 days", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_soon", slug: "soon", start: "2026-09-10T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].dayKey).toBe("2026-09-10");
  });

  it("drops a one-off that is already past", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_old", slug: "old", start: "2026-08-20T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(0);
  });

  it("drops a one-off after the 28-day end", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_far", slug: "far", start: "2026-10-05T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(0);
  });

  it("explodes a weekly series inside the window", () => {
    const rows = relatedAktivitaetenRemaining(
      [
        ak({
          id: "ak_w",
          slug: "w",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "FREQ=WEEKLY;BYDAY=WE",
        }),
      ],
      now,
    );
    expect(rows.map((r) => r.dayKey)).toEqual([
      "2026-09-02",
      "2026-09-09",
      "2026-09-16",
      "2026-09-23",
    ]);
  });
});
