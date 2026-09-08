import { describe, expect, it, vi } from "vitest";

import { handleAnmeldenRequest } from "../src/pages/de/abo/anmelden";
import {
  handleBestaetigenGet,
  handleBestaetigenPost,
} from "../src/pages/de/abo/bestaetigen.handlers";
import {
  confirmAbo,
  handleSubscribe,
  inspectConfirmation,
} from "../src/lib/abo/subscribe";

vi.mock("../src/lib/abo/subscribe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/abo/subscribe")>();
  return {
    ...actual,
    handleSubscribe: vi.fn(),
    inspectConfirmation: vi.fn(),
    confirmAbo: vi.fn(),
  };
});

describe("abo routes", () => {
  it("POST anmelden redirects generically to hinweis without logging fields", async () => {
    vi.mocked(handleSubscribe).mockResolvedValue({ kind: "generic-success" });

    const form = new FormData();
    form.set("email", "person@example.org");
    form.set("frequenz", "woechentlich");
    form.set("filter_pfad", "/aktivitaet/kategorie/food/");
    form.set("filter_version", "1");

    const response = await handleAnmeldenRequest(
      new Request("https://stadt.example.org/de/abo/anmelden/", {
        method: "POST",
        body: form,
        headers: { "x-forwarded-for": "203.0.113.10" },
      }),
      new URL("https://stadt.example.org/de/abo/anmelden/"),
      {
        handleSubscribe,
        subscribeDeps: {} as never,
        publicOrigin: "https://stadt.example.org",
      },
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("/de/abo/hinweis/");
    expect(handleSubscribe).toHaveBeenCalledWith(
      expect.objectContaining({ ip: "203.0.113.10" }),
      expect.any(Object),
    );
  });

  it("GET bestaetigen inspects without mutating", async () => {
    vi.mocked(inspectConfirmation).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    });

    const html = await handleBestaetigenGet(
      new URL("https://stadt.example.org/de/abo/bestaetigen/?token=tok"),
      {
        inspectConfirmation,
        confirmAbo,
        confirmDeps: {} as never,
      },
    );

    expect(html).toContain("Aktivitäten – Essen");
    expect(html).toContain('name="token"');
    expect(inspectConfirmation).toHaveBeenCalledWith("tok", expect.any(Object));
    expect(confirmAbo).not.toHaveBeenCalled();
  });

  it("POST bestaetigen confirms via POST handler", async () => {
    vi.mocked(confirmAbo).mockResolvedValue({
      kind: "confirmed",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
    });

    const form = new FormData();
    form.set("token", "tok");

    const html = await handleBestaetigenPost(
      new Request("https://stadt.example.org/de/abo/bestaetigen/", {
        method: "POST",
        body: form,
      }),
      {
        inspectConfirmation,
        confirmAbo,
        confirmDeps: {} as never,
      },
    );

    expect(html).toContain("Aktivitäten – Essen");
    expect(confirmAbo).toHaveBeenCalledWith("tok", expect.any(Object));
  });
});
