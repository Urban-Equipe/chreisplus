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

describe("Abo interstitial resolver semantics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
