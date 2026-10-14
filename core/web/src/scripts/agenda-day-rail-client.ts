import { applyWocheScroll, mountAgendaDayRail } from "./agenda-day-rail";

applyWocheScroll();

const nav = document.querySelector("[data-agenda-rail]");
if (nav instanceof HTMLElement) {
  mountAgendaDayRail(nav);
}
