import { describe, expect, it } from "vitest";

import { relatedAktivitaetenRemaining } from "../src/lib/detail/related-agenda";
import type { JoinedEntity } from "../src/lib/types";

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
