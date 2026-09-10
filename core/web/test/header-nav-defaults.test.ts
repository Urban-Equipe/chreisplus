import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("Header default views", () => {
  const header = readFileSync(
    join(webRoot, "src/components/Header.astro"),
    "utf8",
  );

  it("opens Aktivitäten links on agenda and Treffpunkte links on karte", () => {
    expect(header).toContain("agendaFilterPath");
    expect(header).toContain("karteFilterPath");
    expect(header).toMatch(
      /aktivitaet[\s\S]*agendaFilterPath|agendaFilterPath[\s\S]*aktivitaet/,
    );
    expect(header).toMatch(
      /treffpunkt[\s\S]*karteFilterPath|karteFilterPath[\s\S]*treffpunkt/,
    );
    expect(header).toContain("filterPagePath");
  });
});
