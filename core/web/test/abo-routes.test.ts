import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";
import {
  changeFrequency,
  deleteAbo,
  inspectManagedAbo,
  inspectUnsubscribe,
  startEmailReplacement,
} from "../src/lib/abo/manage";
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
  type BeendenView,
  resolveBeendenView,
} from "../src/pages/de/abo/beenden.handlers";
import {
  type BestaetigenView,
  resolveBestaetigenView,
} from "../src/pages/de/abo/bestaetigen.handlers";
import {
  resolveVerwaltenView,
  type VerwaltenView,
} from "../src/pages/de/abo/verwalten.handlers";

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
const beendenSource = readFileSync(join(pagesDir, "beenden.astro"), "utf8");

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

vi.mock("../src/lib/abo/manage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/abo/manage")>();
  return {
    ...actual,
    inspectManagedAbo: vi.fn(),
    changeFrequency: vi.fn(),
    startEmailReplacement: vi.fn(),
    inspectUnsubscribe: vi.fn(),
    deleteAbo: vi.fn(),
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

  it("verwalten.astro branches on Astro.request.method and renders markup", () => {
    expect(verwaltenSource).toMatch(
      /Astro\.request\.method\s*===\s*["']POST["']/,
    );
    expect(verwaltenSource).toMatch(/resolveVerwaltenView/);
    expect(verwaltenSource).toMatch(/view\.state\s*===\s*["']manage["']/);
    expect(verwaltenSource).toMatch(/view\.state\s*===\s*["']collision["']/);
    expect(verwaltenSource).not.toMatch(
      /export\s+async\s+function\s+(GET|POST)\s*\(/,
    );
  });

  it("GET verwalten inspects without mutating", async () => {
    vi.mocked(inspectManagedAbo).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      email: "person@example.org",
      token: "tok",
      unsubscribeToken: "unsub",
    });

    const view = await resolveVerwaltenView(
      new Request("https://stadt.example.org/de/abo/verwalten/?token=tok", {
        method: "GET",
      }),
      new URL("https://stadt.example.org/de/abo/verwalten/?token=tok"),
      {
        inspectManagedAbo,
        changeFrequency,
        startEmailReplacement,
        manageDeps: {} as never,
        publicOrigin: "https://stadt.example.org",
      },
    );

    expect(view).toEqual({
      state: "manage",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      email: "person@example.org",
      token: "tok",
      unsubscribeUrl: "https://stadt.example.org/de/abo/beenden/?token=unsub",
    } satisfies VerwaltenView);
    expect(changeFrequency).not.toHaveBeenCalled();
    expect(startEmailReplacement).not.toHaveBeenCalled();
  });

  it("POST verwalten frequency updates via view resolver", async () => {
    vi.mocked(changeFrequency).mockResolvedValue({
      kind: "updated",
      scope: "Aktivitäten – Essen",
      cadence: "monatlich",
      email: "person@example.org",
    });
    vi.mocked(inspectManagedAbo).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "monatlich",
      email: "person@example.org",
      token: "tok",
      unsubscribeToken: "unsub",
    });

    const form = new FormData();
    form.set("token", "tok");
    form.set("action", "frequency");
    form.set("frequenz", "monatlich");

    const view = await resolveVerwaltenView(
      new Request("https://stadt.example.org/de/abo/verwalten/", {
        method: "POST",
        body: form,
      }),
      new URL("https://stadt.example.org/de/abo/verwalten/"),
      {
        inspectManagedAbo,
        changeFrequency,
        startEmailReplacement,
        manageDeps: {} as never,
        publicOrigin: "https://stadt.example.org",
      },
    );

    expect(view.state).toBe("updated");
    expect(changeFrequency).toHaveBeenCalledWith(
      "tok",
      "monatlich",
      expect.any(Object),
    );
  });

  it("beenden.astro branches on method and renders markup", () => {
    expect(beendenSource).toMatch(
      /Astro\.request\.method\s*===\s*["']POST["']/,
    );
    expect(beendenSource).toMatch(/resolveBeendenView/);
    expect(beendenSource).toMatch(/view\.state\s*===\s*["']confirm["']/);
    expect(beendenSource).toMatch(/view\.state\s*===\s*["']deleted["']/);
    expect(beendenSource).not.toMatch(
      /export\s+async\s+function\s+(GET|POST)\s*\(/,
    );
  });

  it("GET beenden inspects without deleting", async () => {
    vi.mocked(inspectUnsubscribe).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    });

    const view = await resolveBeendenView(
      new Request("https://stadt.example.org/de/abo/beenden/?token=tok", {
        method: "GET",
      }),
      new URL("https://stadt.example.org/de/abo/beenden/?token=tok"),
      {
        inspectUnsubscribe,
        deleteAbo,
        manageDeps: {} as never,
      },
    );

    expect(view).toEqual({
      state: "confirm",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    } satisfies BeendenView);
    expect(deleteAbo).not.toHaveBeenCalled();
  });

  it("POST beenden deletes via view resolver", async () => {
    vi.mocked(inspectUnsubscribe).mockResolvedValue({
      kind: "valid",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
      token: "tok",
    });
    vi.mocked(deleteAbo).mockResolvedValue({ kind: "deleted" });

    const form = new FormData();
    form.set("token", "tok");

    const view = await resolveBeendenView(
      new Request("https://stadt.example.org/de/abo/beenden/", {
        method: "POST",
        body: form,
      }),
      new URL("https://stadt.example.org/de/abo/beenden/"),
      {
        inspectUnsubscribe,
        deleteAbo,
        manageDeps: {} as never,
      },
    );

    expect(view).toEqual({
      state: "deleted",
      scope: "Aktivitäten – Essen",
      cadence: "wöchentlich",
    } satisfies BeendenView);
    expect(deleteAbo).toHaveBeenCalledWith("tok", expect.any(Object));
  });
});
