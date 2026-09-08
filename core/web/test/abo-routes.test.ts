import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";
import {
  confirmAbo,
  handleSubscribe,
  inspectConfirmation,
} from "../src/lib/abo/subscribe";
import {
  handleAnmeldenRequest,
  logAnmeldenFailure,
} from "../src/pages/de/abo/anmelden";
import {
  type BestaetigenView,
  resolveBestaetigenView,
} from "../src/pages/de/abo/bestaetigen.handlers";

const BESTAETIGEN_ASTRO = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src/pages/de/abo/bestaetigen.astro",
);
const bestaetigenSource = readFileSync(BESTAETIGEN_ASTRO, "utf8");

vi.mock("../src/lib/abo/subscribe", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/lib/abo/subscribe")>();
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

  it("logs only a fixed safe failure marker on anmelden errors", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logAnmeldenFailure(new Error("secret@example.org token=abc"));
    expect(errorSpy).toHaveBeenCalledOnce();
    expect(errorSpy.mock.calls[0]?.join(" ")).toBe("abo_anmelden_failed");
    expect(errorSpy.mock.calls[0]?.join(" ")).not.toMatch(/secret|token|@/);
    errorSpy.mockRestore();
  });

  it("bestaetigen.astro branches on Astro.request.method and renders markup", () => {
    expect(bestaetigenSource).toMatch(
      /Astro\.request\.method\s*===\s*["']POST["']/,
    );
    expect(bestaetigenSource).toMatch(/resolveBestaetigenView/);
    expect(bestaetigenSource).toMatch(/view\.state\s*===\s*["']confirm["']/);
    expect(bestaetigenSource).toMatch(/view\.state\s*===\s*["']confirmed["']/);
    expect(bestaetigenSource).not.toMatch(
      /export\s+async\s+function\s+(GET|POST)\s*\(/,
    );
  });

  it("GET bestaetigen inspects without mutating", async () => {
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
        confirmAbo,
        confirmDeps: {} as never,
      },
    );

    expect(view).toEqual({
      state: "confirm",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    } satisfies BestaetigenView);
    expect(inspectConfirmation).toHaveBeenCalledWith("tok", expect.any(Object));
    expect(confirmAbo).not.toHaveBeenCalled();
  });

  it("POST bestaetigen confirms via view resolver", async () => {
    vi.mocked(confirmAbo).mockResolvedValue({
      kind: "confirmed",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
    });

    const form = new FormData();
    form.set("token", "tok");

    const view = await resolveBestaetigenView(
      new Request("https://stadt.example.org/de/abo/bestaetigen/", {
        method: "POST",
        body: form,
      }),
      new URL("https://stadt.example.org/de/abo/bestaetigen/"),
      {
        inspectConfirmation,
        confirmAbo,
        confirmDeps: {} as never,
      },
    );

    expect(view).toEqual({
      state: "confirmed",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
    } satisfies BestaetigenView);
    expect(confirmAbo).toHaveBeenCalledWith("tok", expect.any(Object));
  });
});
