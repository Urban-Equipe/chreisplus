import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inspectConfirmation } from "../src/lib/abo/subscribe";
import { resolveBestaetigenView } from "../src/pages/de/abo/bestaetigen.handlers";

vi.mock("../src/lib/abo/subscribe", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/lib/abo/subscribe")>();
  return {
    ...actual,
    inspectConfirmation: vi.fn(),
    confirmAbo: vi.fn(),
  };
});

const pagesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src/pages/de/abo",
);
const bestaetigenSource = readFileSync(
  join(pagesDir, "bestaetigen.astro"),
  "utf8",
);
const verwaltenSource = readFileSync(join(pagesDir, "verwalten.astro"), "utf8");

describe("Abo interstitial page semantics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bestaetigen template exposes POST confirm form with hidden token for valid GET", () => {
    expect(bestaetigenSource).toContain('method="post"');
    expect(bestaetigenSource).toContain('type="hidden" name="token"');
    expect(bestaetigenSource).toContain("Mail-Abo bestätigen");
    expect(bestaetigenSource).not.toContain("client:");
  });

  it("verwalten template exposes labeled management forms without client directives", () => {
    expect(verwaltenSource).toContain('class="abo-form"');
    expect(verwaltenSource).toContain('name="frequenz"');
    expect(verwaltenSource).toContain('name="email"');
    expect(verwaltenSource).toContain('type="hidden" name="action"');
    expect(verwaltenSource).not.toContain("client:");
  });

  it("GET bestaetigen resolver leaves confirm state ready for non-mutating interstitial", async () => {
    vi.mocked(inspectConfirmation).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    });

    const view = await resolveBestaetigenView(
      new Request("https://stadt.example.org/de/abo/bestaetigen/?token=tok", {
        method: "GET",
      }),
      new URL("https://stadt.example.org/de/abo/bestaetigen/?token=tok"),
      {
        inspectConfirmation,
        confirmAbo: vi.fn(),
        confirmDeps: {} as never,
      },
    );

    expect(view).toEqual({
      state: "confirm",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    });
  });
});
