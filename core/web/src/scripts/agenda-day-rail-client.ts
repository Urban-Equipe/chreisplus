import { mountAgendaDayRail } from "./agenda-day-rail";

const nav = document.querySelector("[data-agenda-rail]");
if (nav instanceof HTMLElement) {
  mountAgendaDayRail(nav);
}
