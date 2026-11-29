import { basePrefix } from "../lib/base-prefix";
import {
  hitInScope,
  parseSucheScope,
  SUCHE_SCOPE_EVENT,
  type SucheScope,
} from "../lib/suche/filters";
import { normalizeQuery } from "../lib/suche/query";
import {
  faktenTeile,
  GRUPPE_TITEL,
  GRUPPE_VORSCHAU,
  gruppiereTreffer,
  heuteIso,
  type Treffer,
  type TrefferGruppe,
  zeigeAuszug,
} from "../lib/suche/treffer";

type PagefindModule = {
  init: () => Promise<void>;
  search: (query: string) => Promise<{ results: PagefindSearchResult[] }>;
};

type PagefindSearchResult = {
  data: () => Promise<{
    url: string;
    excerpt: string;
    meta: Record<string, string>;
  }>;
};

type LoadedHit = Treffer;

let pagefindPromise: Promise<PagefindModule> | null = null;

function pagefindScriptUrl(base: string): string {
  const root = basePrefix(base);
  return new URL("pagefind/pagefind.js", `${window.location.origin}${root}`)
    .href;
}

function loadPagefind(base: string): Promise<PagefindModule> {
  if (!pagefindPromise) {
    const url = pagefindScriptUrl(base);
    pagefindPromise = import(/* @vite-ignore */ url)
      .then((mod) => mod as PagefindModule)
      .catch((err: unknown) => {
        pagefindPromise = null;
        throw err;
      });
  }
  return pagefindPromise;
}

function readQuery(): string {
  return normalizeQuery(new URLSearchParams(window.location.search).get("q"));
}

function setQueryInUrl(q: string, scope: SucheScope): void {
  const url = new URL(window.location.href);
  if (q === "") {
    url.searchParams.delete("q");
  } else {
    url.searchParams.set("q", q);
  }
  if (scope === "") {
    url.searchParams.delete("typ");
  } else {
    url.searchParams.set("typ", scope);
  }
  window.history.replaceState(null, "", url);
}

function scopeFromForm(form: HTMLFormElement): SucheScope {
  const field = form.elements.namedItem("typ");
  if (field instanceof HTMLInputElement) return parseSucheScope(field.value);
  return "";
}

const SVG_NS = "http://www.w3.org/2000/svg";

function pfeil(extern: boolean): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "suche-treffer__pfeil";
  span.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    extern ? "M7 17 17 7M9 7h8v8" : "M4 12h15M13 6l6 6-6 6",
  );
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "3");
  path.setAttribute("stroke-linecap", "square");
  svg.append(path);
  span.append(svg);
  return span;
}

function unsichtbar(text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "suche-unsichtbar";
  span.textContent = text;
  return span;
}

function trefferItem(hit: LoadedHit, heute: string): HTMLLIElement {
  const li = document.createElement("li");
  li.className = "suche-treffer__eintrag";
  const title = hit.meta.title ?? hit.url;
  const ziel = hit.meta.entitaet === "ressource" ? hit.meta.ziel : undefined;

  const h3 = document.createElement("h3");
  h3.className = "suche-treffer__titel";
  const a = document.createElement("a");
  a.href = ziel ?? hit.url;
  a.textContent = title;
  if (ziel !== undefined) a.append(unsichtbar(", externe Website"));
  h3.append(a);
  li.append(h3);

  const teile = faktenTeile(hit.meta, heute);
  if (teile.length > 0) {
    const p = document.createElement("p");
    p.className = "suche-treffer__fakten";
    teile.forEach((teil, index) => {
      if (index > 0) {
        const trenner = document.createElement("span");
        trenner.className = "suche-treffer__trenner";
        trenner.setAttribute("aria-hidden", "true");
        trenner.textContent = "|";
        p.append(trenner);
      }
      const span = document.createElement(index === 0 ? "strong" : "span");
      span.textContent = teil;
      p.append(span);
    });
    li.append(p);
  }

  if (hit.excerpt && zeigeAuszug(title, hit.excerpt)) {
    const ex = document.createElement("p");
    ex.className = "suche-treffer__auszug";
    ex.innerHTML = hit.excerpt;
    li.append(ex);
  }
  li.append(pfeil(ziel !== undefined));
  return li;
}

function trefferListe(hits: LoadedHit[], heute: string): HTMLUListElement {
  const ul = document.createElement("ul");
  ul.className = "suche-treffer";
  for (const hit of hits) ul.append(trefferItem(hit, heute));
  return ul;
}

function pressScope(form: HTMLFormElement, scope: SucheScope): void {
  const option = form.querySelector<HTMLButtonElement>(
    `.site-suche__option[data-scope="${scope === "" ? "all" : scope}"]`,
  );
  option?.click();
}

function renderGruppe(
  gruppe: TrefferGruppe,
  scope: SucheScope,
  heute: string,
  form: HTMLFormElement,
): HTMLElement {
  const section = document.createElement("section");
  section.className = `suche-gruppe suche-gruppe--${gruppe.typ}`;
  const headingId = `suche-gruppe-${gruppe.typ}`;
  section.setAttribute("aria-labelledby", headingId);

  const total = gruppe.kommend.length + gruppe.vergangen.length;
  const h2 = document.createElement("h2");
  h2.id = headingId;
  h2.tabIndex = -1;
  h2.className = "suche-gruppe__titel";
  h2.append(GRUPPE_TITEL[gruppe.typ]);
  const zahl = document.createElement("span");
  zahl.className = "suche-gruppe__zahl";
  zahl.textContent = String(total);
  zahl.append(unsichtbar(" Treffer"));
  h2.append(zahl);
  section.append(h2);

  const vorschau = scope === "";
  const sichtbar = vorschau
    ? gruppe.kommend.slice(0, GRUPPE_VORSCHAU)
    : gruppe.kommend;
  if (sichtbar.length > 0) {
    section.append(trefferListe(sichtbar, heute));
  } else {
    const leer = document.createElement("p");
    leer.className = "suche-gruppe__leer";
    leer.textContent = "Keine kommenden Termine.";
    section.append(leer);
  }

  if (gruppe.vergangen.length > 0) {
    const details = document.createElement("details");
    details.className = "suche-vorbei";
    const summary = document.createElement("summary");
    summary.textContent =
      gruppe.vergangen.length === 1
        ? "1 vergangene anzeigen"
        : `${gruppe.vergangen.length} vergangene anzeigen`;
    details.append(summary, trefferListe(gruppe.vergangen, heute));
    section.append(details);
  }

  if (vorschau && gruppe.kommend.length > sichtbar.length) {
    const alle = document.createElement("button");
    alle.type = "button";
    alle.className = "suche-gruppe__alle";
    alle.textContent = `Alle ${total} ${GRUPPE_TITEL[gruppe.typ]} anzeigen`;
    alle.addEventListener("click", () => {
      pendingFocus = headingId;
      pressScope(form, gruppe.typ);
    });
    section.append(alle);
  }
  return section;
}

/** Heading to focus after a group's “Alle … anzeigen” re-renders the list. */
let pendingFocus: string | null = null;

function renderResults(
  opts: {
    results: HTMLElement;
    noneEl: HTMLElement;
    emptyEl: HTMLElement;
    statusEl: HTMLElement;
    form: HTMLFormElement;
  },
  hits: LoadedHit[],
  q: string,
  scope: SucheScope,
): void {
  const { results, noneEl, emptyEl, statusEl, form } = opts;
  results.replaceChildren();
  emptyEl.hidden = true;
  statusEl.textContent = "";
  if (q === "") {
    noneEl.hidden = true;
    emptyEl.hidden = false;
    emptyEl.textContent = "Suchbegriff eingeben.";
    return;
  }
  if (hits.length === 0) {
    noneEl.hidden = false;
    noneEl.textContent = `Keine Treffer für „${q}“.`;
    return;
  }
  noneEl.hidden = true;
  const heute = heuteIso(new Date());
  const gruppen = gruppiereTreffer(hits, heute);
  const total = gruppen.reduce(
    (sum, g) => sum + g.kommend.length + g.vergangen.length,
    0,
  );
  statusEl.textContent =
    total === 1 ? `1 Treffer für „${q}“` : `${total} Treffer für „${q}“`;

  if (scope !== "") {
    const zurueck = document.createElement("button");
    zurueck.type = "button";
    zurueck.className = "suche-zurueck";
    zurueck.textContent = "In allem suchen";
    zurueck.addEventListener("click", () => {
      pendingFocus =
        gruppen[0] === undefined ? null : `suche-gruppe-${gruppen[0].typ}`;
      pressScope(form, "");
    });
    results.append(zurueck);
  }
  for (const gruppe of gruppen) {
    results.append(renderGruppe(gruppe, scope, heute, form));
  }
  if (pendingFocus !== null) {
    document.getElementById(pendingFocus)?.focus();
    pendingFocus = null;
  }
}

export function mountSuche(opts: {
  base: string;
  form: HTMLFormElement;
  input: HTMLInputElement;
  results: HTMLElement;
  emptyEl: HTMLElement;
  noneEl: HTMLElement;
  statusEl: HTMLElement;
  hintEl: HTMLElement;
}): void {
  opts.hintEl.closest("main")?.classList.add("suche-ist-aktiv");

  let debounce: ReturnType<typeof setTimeout> | undefined;
  let searchGeneration = 0;

  async function runSearch(q: string, scope: SucheScope): Promise<void> {
    const generation = ++searchGeneration;
    opts.input.value = q;
    if (q === "") {
      if (generation !== searchGeneration) return;
      renderResults(opts, [], q, scope);
      return;
    }
    try {
      const pf = await loadPagefind(opts.base);
      if (generation !== searchGeneration) return;
      await pf.init();
      if (generation !== searchGeneration) return;
      const { results } = await pf.search(q);
      if (generation !== searchGeneration) return;
      const hits = (
        await Promise.all(results.map(async (result) => result.data()))
      ).filter((hit) => hitInScope(hit.meta.entitaet, scope));
      if (generation !== searchGeneration) return;
      renderResults(opts, hits, q, scope);
    } catch {
      if (generation !== searchGeneration) return;
      if (opts.results.childElementCount === 0 && opts.noneEl.hidden) {
        opts.hintEl.closest("main")?.classList.remove("suche-ist-aktiv");
      }
    }
  }

  const params = new URLSearchParams(window.location.search);
  const initial = readQuery();
  const initialScope = parseSucheScope(params.get("typ"));
  void runSearch(initial, initialScope);

  const searchNow = () => {
    const q = normalizeQuery(opts.input.value);
    const scope = scopeFromForm(opts.form);
    setQueryInUrl(q, scope);
    void runSearch(q, scope);
  };

  opts.input.addEventListener("input", () => {
    clearTimeout(debounce);
    debounce = setTimeout(searchNow, 200);
  });

  opts.form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    clearTimeout(debounce);
    debounce = undefined;
    searchNow();
  });

  opts.form.addEventListener(SUCHE_SCOPE_EVENT, () => {
    clearTimeout(debounce);
    debounce = undefined;
    searchNow();
  });
}
