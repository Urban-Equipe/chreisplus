import { describe, expect, it } from "vitest";

import { stripAgendaRailModuleScripts } from "./helpers/build-harness";

describe("stripAgendaRailModuleScripts", () => {
  it("strips an inline module whose body contains [data-agenda-rail]", () => {
    const html = `<html><script type="module">document.querySelector("[data-agenda-rail]")</script></html>`;
    expect(stripAgendaRailModuleScripts(html)).toBe("<html></html>");
  });

  it("strips src modules named AgendaDayRail or agenda-day-rail", () => {
    const hashed = `<script type="module" src="/_astro/AgendaDayRail.abc.js"></script>`;
    const chunk = `<script type="module" src="/_astro/agenda-day-rail.xyz.js"></script>`;
    expect(stripAgendaRailModuleScripts(hashed)).toBe("");
    expect(stripAgendaRailModuleScripts(chunk)).toBe("");
  });

  it("does not remove a preceding unrelated module when a later script has [data-agenda-rail]", () => {
    const html = [
      `<script type="module">console.log("leak")</script>`,
      `<script type="module">document.querySelector("[data-agenda-rail]")</script>`,
    ].join("");
    expect(stripAgendaRailModuleScripts(html)).toBe(
      `<script type="module">console.log("leak")</script>`,
    );
  });
});
