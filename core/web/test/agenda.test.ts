import { describe, expect, it } from "vitest";

import type { FilterState } from "../src/lib/filter/state";
import { agendaFilterPath, agendaHubPath } from "../src/lib/agenda/paths";
import {
  toggleAgendaHref,
  toggleKarteHref,
  toggleListeHref,
} from "../src/lib/karte/paths";

describe("agenda paths", () => {
  it("builds the hub and a time-filtered page-one path", () => {
    const today: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      zeit: "heute",
      page: 4,
    };

    expect(agendaHubPath("/")).toBe("/de/agenda/");
    expect(agendaHubPath("/app")).toBe("/app/de/agenda/");
    expect(agendaFilterPath(today, "/")).toBe("/de/agenda/zeit/heute/");
  });

  it("preserves all filters across the three view toggles and resets the page", () => {
    const state: FilterState = {
      typ: "aktivitaet",
      kategorien: ["bildung", "familie"],
      quartier: "altstetten",
      zeit: "woche",
      page: 3,
    };
    const suffix =
      "aktivitaet/kategorie/bildung+familie/quartier/altstetten/zeit/woche/";

    expect(toggleListeHref(state, "/")).toBe(`/de/liste/${suffix}`);
    expect(toggleKarteHref(state, "/")).toBe(`/de/karte/${suffix}`);
    expect(toggleAgendaHref(state, "/")).toBe(`/de/agenda/${suffix}`);
  });
});
