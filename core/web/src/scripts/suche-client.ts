import { basePrefix } from "../lib/base-prefix";
import {
  hitInScope,
  parseSucheScope,
  SUCHE_SCOPE_EVENT,
  type SucheScope,
} from "../lib/suche/filters";
import { entitaetLabel } from "../lib/suche/labels";
import { normalizeQuery } from "../lib/suche/query";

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

type LoadedHit = {
  url: string;
  excerpt: string;
  meta: Record<string, string>;
};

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

function renderResults(
  list: HTMLUListElement,
  noneEl: HTMLElement,
  emptyEl: HTMLElement,
  hits: LoadedHit[],
  q: string,
): void {
  list.replaceChildren();
  emptyEl.hidden = true;
  if (q === "") {
    noneEl.hidden = true;
    emptyEl.textContent = "";
    emptyEl.hidden = false;
    emptyEl.textContent = "Suchbegriff eingeben.";
    return;
  }
  if (hits.length === 0) {
    noneEl.hidden = false;
    noneEl.textContent = `Keine Treffer für „${q}".`;
    return;
  }
  noneEl.hidden = true;
  for (const hit of hits) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = hit.url;
    a.textContent = hit.meta.title ?? hit.url;
    li.append(a);
    const typ = entitaetLabel(hit.meta.entitaet);
    if (typ !== null) {
      const span = document.createElement("span");
      span.className = "suche-typ";
      span.textContent = typ;
      li.append(span);
    }
    if (hit.excerpt) {
      const ex = document.createElement("p");
      ex.innerHTML = hit.excerpt;
      li.append(ex);
    }
    list.append(li);
  }
}

export function mountSuche(opts: {
  base: string;
  form: HTMLFormElement;
  input: HTMLInputElement;
  results: HTMLUListElement;
  emptyEl: HTMLElement;
  noneEl: HTMLElement;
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
      renderResults(opts.results, opts.noneEl, opts.emptyEl, [], q);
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
      renderResults(opts.results, opts.noneEl, opts.emptyEl, hits, q);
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
