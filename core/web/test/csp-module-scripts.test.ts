import { describe, expect, it } from "vitest";

import { assertNoClientJs } from "./helpers/build-harness";

describe("assertNoClientJs CSP-compatible modules", () => {
  it("allows a hashed site-header client src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/Header.astro_astro_type_script_index_0_lang.BatuXECK.js"></script>`,
    );
  });

  it("allows a hashed agenda-day-rail-client src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/agenda-day-rail-client.abc123.js"></script>`,
    );
  });

  it("allows a hashed AgendaDayRail component-script src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/AgendaDayRail.astro_astro_type_script_index_0_lang.Cf1awKUA.js"></script>`,
    );
  });

  it("rejects processed inline rail bootstrap", () => {
    expect(() =>
      assertNoClientJs(
        `<script type="module">import { mountAgendaDayRail } from "./agenda-day-rail";
const nav = document.querySelector("[data-agenda-rail]");</script>`,
      ),
    ).toThrow();
  });

  it("allows a hashed suche-page-client src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/suche-page-client.def456.js"></script>`,
    );
  });

  it("allows a hashed SuchePageClient component-script src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/SuchePageClient.astro_astro_type_script_index_0_lang.Cqc6hfsp.js"></script>`,
    );
  });

  it("allows a hashed highlight-scroller src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/highlight-scroller-client.abc123.js"></script>`,
    );
  });

  it("allows a hashed HighlightBanner component-script src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/HighlightBanner.astro_astro_type_script_index_0_lang.abc123.js"></script>`,
    );
  });

  it("rejects an inline highlight bootstrap", () => {
    expect(() =>
      assertNoClientJs(
        `<script type="module">import { mountHighlightScroller } from "./highlight-scroller";</script>`,
      ),
    ).toThrow();
  });

  it("rejects processed inline suche bootstrap", () => {
    expect(() =>
      assertNoClientJs(
        `<script type="module">import { mountSuche } from "./suche-client";</script>`,
      ),
    ).toThrow();
  });

  it("allows a hashed HervorhebenForm component-script src", () => {
    assertNoClientJs(
      `<script type="module" src="/_astro/HervorhebenForm.astro_astro_type_script_index_0_lang.Bd-Nh7rA.js"></script>`,
    );
  });

  it("rejects processed inline hervorheben bootstrap", () => {
    expect(() =>
      assertNoClientJs(
        `<script type="module">document.querySelector("form[data-hervorheben]")</script>`,
      ),
    ).toThrow();
  });
});
