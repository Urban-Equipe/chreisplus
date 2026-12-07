import { filterQueryPath, readFilterQuery } from "../lib/filter/redirect";
import type { FilterState } from "../lib/filter/state";
import {
  LIST_HEADING,
  type ListType,
  TYPE_LABEL,
} from "../lib/liste/constants";

export type FilterIndexEntry = {
  t: string;
  k: readonly string[];
  q: string;
  e?: string;
};

export type FilterQuartierRef = { slug: string; kreis: number | null };

const countIndexLoaders = import.meta.glob("../lib/filter/count-index.ts");

/** Which Kreis's Quartier list to show for the checked Ort radio. */
export function quartierGroupKreis(
  ortValue: string | null,
  kreisByQuartierSlug: ReadonlyMap<string, number>,
): number | null {
  if (ortValue === null) return null;
  const kreis = /^kreis-(\d+)$/.exec(ortValue);
  if (kreis) return Number(kreis[1]);
  if (ortValue.startsWith("quartier-")) {
    return kreisByQuartierSlug.get(ortValue.slice("quartier-".length)) ?? null;
  }
  return null;
}

/** A filled custom day selects the “Anderes Datum” radio, which is a separate label. */
export function shouldCheckCustomDate(input: {
  type: string;
  value: string;
}): boolean {
  return input.type === "date" && input.value.length > 0;
}

/**
 * Filling the date selects the custom radio. Choosing Heute, Morgen, or
 * Wochenende clears the date so a later submit cannot treat the old day as chosen.
 */
export function customDateAction(input: {
  type: string;
  name: string;
  value: string;
}): "check-custom" | "clear-date" | "none" {
  if (
    input.name === "datum" &&
    input.type === "date" &&
    input.value.length > 0
  ) {
    return "check-custom";
  }
  if (input.name === "von" && input.type === "radio" && input.value !== "") {
    return "clear-date";
  }
  return "none";
}

export function syncQuartierGroups(form: HTMLFormElement): void {
  const checked = form.querySelector<HTMLInputElement>(
    'input[name="ort"]:checked',
  );
  const kreisBySlug = new Map<string, number>();
  const groups = [
    ...form.querySelectorAll<HTMLElement>(".filter-blatt__quartiere"),
  ];
  for (const group of groups) {
    const kreis = Number(group.dataset.kreis);
    if (!Number.isInteger(kreis)) continue;
    for (const input of group.querySelectorAll<HTMLInputElement>(
      'input[name="ort"]',
    )) {
      if (input.value.startsWith("quartier-")) {
        kreisBySlug.set(input.value.slice("quartier-".length), kreis);
      }
    }
  }
  const show = quartierGroupKreis(checked?.value ?? null, kreisBySlug);
  for (const group of groups) {
    const visible = show !== null && group.dataset.kreis === String(show);
    group.hidden = !visible;
    if (!visible) {
      for (const input of group.querySelectorAll<HTMLInputElement>(
        'input[name="ort"]',
      )) {
        input.checked = false;
      }
    }
  }
}

export function countFilterIndex(
  entries: readonly FilterIndexEntry[],
  state: FilterState,
  nowIso: string,
  quartiere: readonly FilterQuartierRef[],
): number {
  const kreisSlugs =
    state.kreis === null
      ? null
      : new Set(
          quartiere
            .filter((quartier) => quartier.kreis === state.kreis)
            .map((quartier) => quartier.slug),
        );
  const now = Date.parse(nowIso);
  let count = 0;
  for (const entry of entries) {
    if (state.typ !== null && entry.t !== state.typ) {
      continue;
    }
    if (
      state.kategorien.length > 0 &&
      !state.kategorien.some((key) => entry.k.includes(key))
    ) {
      continue;
    }
    if (state.quartier !== null && entry.q !== state.quartier) {
      continue;
    }
    if (kreisSlugs !== null && !kreisSlugs.has(entry.q)) {
      continue;
    }
    if (entry.t === "aktivitaet" && entry.e !== undefined) {
      const end = Date.parse(entry.e);
      if (Number.isFinite(end) && Number.isFinite(now) && end < now) {
        continue;
      }
    }
    count += 1;
  }
  return count;
}

type CountMatches = (
  entries: readonly FilterIndexEntry[],
  state: FilterState,
  nowIso: string,
  quartiere: readonly FilterQuartierRef[],
) => number;

export async function countSheetMatches(
  entries: readonly FilterIndexEntry[],
  state: FilterState,
  nowIso: string,
  quartiere: readonly FilterQuartierRef[],
): Promise<number> {
  const load = countIndexLoaders["../lib/filter/count-index.ts"];
  if (typeof load === "function") {
    try {
      const mod = (await load()) as { countMatches?: CountMatches };
      if (typeof mod.countMatches === "function") {
        return mod.countMatches(entries, state, nowIso, quartiere);
      }
    } catch {
      // Missing or broken index module: fall through to the local count.
    }
  }
  return countFilterIndex(entries, state, nowIso, quartiere);
}

const SECTIONS = new Set(["ort", "datum", "kategorie"]);
const SECTION_CONTROL = 'input:not([type="hidden"]):not(:disabled)';
const SHEET_OPENER = "a[href='#filter-blatt'], a[href$='#filter-blatt']";

function focusFilterSection(section: ParentNode): void {
  const checked = section.querySelector<HTMLElement>(
    "input:checked:not(:disabled)",
  );
  (checked ?? section.querySelector<HTMLElement>(SECTION_CONTROL))?.focus();
}

/**
 * The section a sentence dropdown points at, or null for the full sheet
 * (the bottom-bar Filter button carries no section).
 */
export function fokusSection(source: Element, form: ParentNode): string | null {
  const section = source.getAttribute("data-filter-section");
  if (section === null || !SECTIONS.has(section)) return null;
  return form.querySelector(`[data-filter-section="${CSS.escape(section)}"]`)
    ? section
    : null;
}

/** Puts one section back to its default: whole city, today, all themes. */
export function resetFilterSection(
  form: HTMLFormElement,
  section: string,
): void {
  const inputs = (selector: string) => [
    ...form.querySelectorAll<HTMLInputElement>(selector),
  ];
  if (section === "ort") {
    for (const input of inputs('input[name="ort"]')) {
      input.checked = input.value === "stadt";
    }
  }
  if (section === "datum") {
    for (const input of inputs('input[name="von"]')) {
      input.checked = input.value === "heute";
    }
    for (const input of inputs('input[name="datum"]')) {
      input.value = "";
    }
  }
  if (section === "kategorie") {
    for (const input of inputs('input[name="kategorie"]')) {
      input.checked = false;
    }
  }
  form.dispatchEvent(new Event("change", { bubbles: true }));
}

function sheetOpeners(doc: Document, dialog: HTMLElement): HTMLElement[] {
  return [...doc.querySelectorAll<HTMLElement>(SHEET_OPENER)].filter(
    (link) => !dialog.contains(link),
  );
}

function setSheetExpanded(
  doc: Document,
  dialog: HTMLElement,
  open: boolean,
): void {
  const value = open ? "true" : "false";
  for (const link of sheetOpeners(doc, dialog)) {
    link.setAttribute("aria-expanded", value);
  }
}

type SheetMeta = {
  keys: string[];
  quartiere: FilterQuartierRef[];
  kreise: number[];
};

export function withKarteVoll(path: string, search: string): string {
  const current = new URLSearchParams(search.replace(/^\?/, ""));
  if (current.get("karte") !== "voll") {
    return path;
  }
  const url = new URL(path, "http://local");
  url.searchParams.set("karte", "voll");
  return `${url.pathname}${url.search}`;
}

function sheetMeta(doc: Document): SheetMeta {
  const raw = doc.getElementById("filter-blatt-meta")?.textContent;
  if (raw === undefined || raw.trim() === "") {
    return { keys: [], quartiere: [], kreise: [] };
  }
  const parsed = JSON.parse(raw) as SheetMeta;
  return {
    keys: parsed.keys ?? [],
    quartiere: parsed.quartiere ?? [],
    kreise: parsed.kreise ?? [],
  };
}

function formParams(form: HTMLFormElement): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) {
    if (typeof value === "string") {
      params.append(key, value);
    }
  }
  return params;
}

function redirectContext(form: HTMLFormElement, meta: SheetMeta) {
  return {
    base: form.dataset.base ?? "/",
    now: new Date(),
    allowedKeys: new Set(meta.keys),
    quartierSlugs: new Set(meta.quartiere.map((entry) => entry.slug)),
    allowedKreis: new Set(meta.kreise),
  };
}

export function filterSheetPath(form: HTMLFormElement, search: string): string {
  const meta = sheetMeta(form.ownerDocument);
  const query = readFilterQuery(formParams(form), redirectContext(form, meta));
  return withKarteVoll(
    filterQueryPath(query, form.dataset.base ?? "/"),
    search,
  );
}

function submitLabel(typ: ListType | null, count: number): string {
  if (count === 0) {
    return "Keine Treffer";
  }
  if (typ === null) {
    return count === 1 ? "1 Eintrag anzeigen" : `${count} Einträge anzeigen`;
  }
  const noun = count === 1 ? TYPE_LABEL[typ] : LIST_HEADING[typ];
  return `${count} ${noun} anzeigen`;
}

function mountFilterBlatt(doc: Document): void {
  const form = doc.getElementById("filter-blatt");
  if (!(form instanceof HTMLFormElement) || form.closest("dialog") !== null) {
    return;
  }
  // why: Safari before 15.4 has no <dialog>; keep the inline no-JS sheet there.
  if (typeof HTMLDialogElement !== "function") {
    return;
  }

  const dialog = doc.createElement("dialog");
  dialog.className = "filter-blatt-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  // why: the visible title names the type ("Aktivitäten filtern"); the dialog says the same.
  const titel =
    form.querySelector(".filter-blatt__titel")?.textContent?.trim() || "Filter";
  dialog.setAttribute("aria-label", titel);
  form.replaceWith(dialog);
  dialog.append(form);

  let opener: HTMLElement | null = null;

  const openFrom = (source: HTMLElement) => {
    opener = source;
    const view = doc.defaultView;
    const scrollY = view?.scrollY ?? 0;
    const section = fokusSection(source, form);
    const target =
      section === null
        ? null
        : form.querySelector<HTMLElement>(
            `[data-filter-section="${CSS.escape(section)}"]`,
          );
    if (section === null || target === null) {
      delete form.dataset.fokus;
      dialog.setAttribute("aria-label", titel);
    } else {
      form.dataset.fokus = section;
      // The legend is the title here, and it already says "… filtern".
      const legend = target
        .querySelector(":scope > legend")
        ?.textContent?.trim();
      dialog.setAttribute("aria-label", legend || titel);
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    setSheetExpanded(doc, dialog, true);
    if (target !== null) {
      target.scrollIntoView({ block: "nearest" });
      focusFilterSection(target);
    }
    if (view !== null && view.scrollY !== scrollY) {
      view.scrollTo(0, scrollY);
    }
  };

  doc.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const link = target.closest(SHEET_OPENER);
    if (!(link instanceof HTMLElement) || dialog.contains(link)) {
      return;
    }
    event.preventDefault();
    openFrom(link);
  });

  dialog.addEventListener("close", () => {
    // why: the close event is queued; a quick reopen must not be undone by it.
    if (dialog.open) return;
    setSheetExpanded(doc, dialog, false);
    const back = opener;
    queueMicrotask(() => {
      back?.focus();
    });
  });

  form
    .querySelector(".filter-blatt__reset--abschnitt")
    ?.addEventListener("click", () => {
      const section = form.dataset.fokus;
      if (section !== undefined) resetFilterSection(form, section);
    });

  form
    .querySelector(".filter-blatt__schliessen")
    ?.addEventListener("click", () => {
      dialog.close();
    });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });

  const applyCustomDate = (action: "check-custom" | "clear-date" | "none") => {
    if (action === "check-custom") {
      const custom = form.querySelector<HTMLInputElement>(
        'input[name="von"][value=""]',
      );
      if (custom) custom.checked = true;
    }
    if (action === "clear-date") {
      const date = form.querySelector<HTMLInputElement>('input[name="datum"]');
      if (date) date.value = "";
    }
  };

  form.addEventListener("submit", (event) => {
    const date = form.querySelector<HTMLInputElement>('input[name="datum"]');
    if (date) applyCustomDate(customDateAction(date));
    event.preventDefault();
    const view = doc.defaultView;
    if (view === null) {
      return;
    }
    view.location.assign(filterSheetPath(form, view.location.search));
  });

  form.addEventListener("change", (event) => {
    syncQuartierGroups(form);
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    applyCustomDate(customDateAction(target));
  });

  const submit = form.querySelector("button[type='submit']");
  if (
    !(submit instanceof HTMLButtonElement) ||
    form.dataset.mount !== "karte"
  ) {
    return;
  }

  let index: FilterIndexEntry[] | null = null;
  let failed = false;

  const refresh = async () => {
    if (failed) {
      submit.textContent = "Anzeigen";
      submit.disabled = false;
      return;
    }
    if (index === null) {
      try {
        const base = form.dataset.base ?? "/";
        const url = new URL(
          "karte/filter-index.json",
          new URL(base, doc.baseURI),
        );
        const response = await fetch(url);
        if (!response.ok) {
          failed = true;
          submit.textContent = "Anzeigen";
          submit.disabled = false;
          return;
        }
        const body: unknown = await response.json();
        if (!Array.isArray(body)) {
          failed = true;
          submit.textContent = "Anzeigen";
          submit.disabled = false;
          return;
        }
        index = body as FilterIndexEntry[];
      } catch {
        failed = true;
        submit.textContent = "Anzeigen";
        submit.disabled = false;
        return;
      }
    }
    const meta = sheetMeta(doc);
    const query = readFilterQuery(
      formParams(form),
      redirectContext(form, meta),
    );
    const count = await countSheetMatches(
      index,
      query.state,
      new Date().toISOString(),
      meta.quartiere,
    );
    submit.textContent = submitLabel(query.state.typ, count);
    submit.disabled = count === 0;
  };

  form.addEventListener("change", () => {
    void refresh();
  });
  void refresh();
}

if (typeof document !== "undefined") {
  mountFilterBlatt(document);
}
