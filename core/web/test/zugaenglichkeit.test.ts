import { describe, expect, it } from "vitest";
import { zugaenglichkeitModel } from "../src/lib/detail/zugaenglichkeit";

describe("zugaenglichkeitModel", () => {
  it("draws one row per need with a status marker for the known words", () => {
    const model = zugaenglichkeitModel([
      { label: "Rollstuhl", values: ["Zugänglich"] },
      { label: "Gehbehinderung", values: ["Teilweise zugänglich"] },
    ]);
    expect(model?.bedarfe).toEqual([
      {
        label: "Rollstuhl",
        icon: "rollstuhl",
        werte: [
          { parts: [{ kind: "text", text: "Zugänglich" }], status: "ja" },
        ],
      },
      {
        label: "Gehbehinderung",
        icon: "gehen",
        werte: [
          {
            parts: [{ kind: "text", text: "Teilweise zugänglich" }],
            status: "teilweise",
          },
        ],
      },
    ]);
    expect(model?.rollstuhlgaengig).toBe(true);
  });

  it("lists «Vor Ort» as facts and a bare address as a link button", () => {
    const model = zugaenglichkeitModel([
      { label: "Zugang", values: ["Hindernisfrei"] },
      {
        label: "Vor Ort",
        values: [
          "Parkplatz für Menschen mit Behinderung",
          "Rollstuhlgängiges WC",
        ],
      },
      {
        label: "Weitere Angaben",
        values: ["https://www.ginto.guide/entries/af64fd3d"],
      },
    ]);
    expect(model?.bedarfe.map((bedarf) => bedarf.label)).toEqual(["Zugang"]);
    expect(model?.vorOrt).toEqual([
      "Parkplatz für Menschen mit Behinderung",
      "Rollstuhlgängiges WC",
    ]);
    expect(model?.links).toEqual([
      {
        href: "https://www.ginto.guide/entries/af64fd3d",
        label: "Ausführlich auf ginto.guide",
      },
    ]);
    expect(model?.rollstuhlgaengig).toBe(true);
  });

  it("shows the title-strip hint only on a clear yes", () => {
    const teilweise = zugaenglichkeitModel([
      { label: "Rollstuhl", values: ["Teilweise zugänglich"] },
      { label: "Vor Ort", values: ["Rollstuhlgängiges WC"] },
    ]);
    expect(teilweise?.rollstuhlgaengig).toBe(false);
    const gehen = zugaenglichkeitModel([
      { label: "Gehbehinderung", values: ["Zugänglich"] },
    ]);
    expect(gehen?.rollstuhlgaengig).toBe(false);
  });

  it("keeps free text from other sources as a row without icon or marker", () => {
    const model = zugaenglichkeitModel([
      {
        label: "Hindernisfreiheit",
        values: ["Rampe beim Seiteneingang (https://example.org/plan)"],
      },
    ]);
    expect(model?.bedarfe).toEqual([
      {
        label: "Hindernisfreiheit",
        icon: null,
        werte: [
          {
            parts: [
              { kind: "text", text: "Rampe beim Seiteneingang (" },
              {
                kind: "link",
                href: "https://example.org/plan",
                label: "example.org/plan",
              },
              { kind: "text", text: ")" },
            ],
            status: null,
          },
        ],
      },
    ]);
    expect(model?.rollstuhlgaengig).toBe(false);
  });

  it("is absent without any information, so the section is left out", () => {
    expect(zugaenglichkeitModel([])).toBeNull();
  });
});
