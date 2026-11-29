import { mountSuche } from "./suche-client";

const form = document.getElementById("suche-hauptform");
const input = document.getElementById("site-suche");
const results = document.getElementById("suche-ergebnisse");
const emptyEl = document.getElementById("suche-leer");
const noneEl = document.getElementById("suche-keine");
const hintEl = document.getElementById("suche-js-hinweis");
const statusEl = document.getElementById("suche-status");
if (
  form instanceof HTMLFormElement &&
  input instanceof HTMLInputElement &&
  results instanceof HTMLElement &&
  emptyEl instanceof HTMLElement &&
  noneEl instanceof HTMLElement &&
  hintEl instanceof HTMLElement &&
  statusEl instanceof HTMLElement
) {
  mountSuche({
    base: import.meta.env.BASE_URL,
    form,
    input,
    results,
    emptyEl,
    noneEl,
    hintEl,
    statusEl,
  });
}
