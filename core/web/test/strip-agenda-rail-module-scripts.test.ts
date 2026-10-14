import { describe, expect, it } from "vitest";

import { stripAgendaRailModuleScripts } from "./helpers/build-harness";

describe("stripAgendaRailModuleScripts", () => {
  it("does not strip an inline module whose body contains [data-agenda-rail]", () => {
    const html = `<html><script type="module">document.querySelector("[data-agenda-rail]")</script></html>`;
    expect(stripAgendaRailModuleScripts(html)).toBe(html);
  });

  it("strips src modules named AgendaDayRail or agenda-day-rail", () => {
    const hashed = `<script type="module" src="/_astro/AgendaDayRail.abc.js"></script>`;
    const chunk = `<script type="module" src="/_astro/agenda-day-rail.xyz.js"></script>`;
    expect(stripAgendaRailModuleScripts(hashed)).toBe("");
    expect(stripAgendaRailModuleScripts(chunk)).toBe("");
    expect(
      stripAgendaRailModuleScripts(
        `<script type="module" src="/_astro/agenda-kalender.xyz.js"></script>`,
      ),
    ).toBe("");
  });

  it("leaves a preceding unrelated module and an inline rail script untouched", () => {
    const html = [
      `<script type="module">console.log("leak")</script>`,
      `<script type="module">document.querySelector("[data-agenda-rail]")</script>`,
    ].join("");
    expect(stripAgendaRailModuleScripts(html)).toBe(html);
  });
});
