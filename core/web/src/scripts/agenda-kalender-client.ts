import { mountAgendaKalender } from "./agenda-kalender";

const root = document.querySelector("[data-agenda-kalender]");
if (root instanceof HTMLDialogElement) {
  mountAgendaKalender(root);
}
