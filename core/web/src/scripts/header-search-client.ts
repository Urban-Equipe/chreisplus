import {
  filterBlurClose,
  nextFilterRowOpen,
  parseSucheScope,
  SUCHE_SCOPE_EVENT,
  type SucheScope,
} from "../lib/suche/filters";
import { movedPastTap } from "../lib/suche/tap";

const DESKTOP = "(min-width: 64rem)";

function scopeOf(option: HTMLButtonElement): SucheScope {
  return parseSucheScope(option.dataset.scope);
}

export function mountHeaderSearch(header: HTMLElement): void {
  const root = header.querySelector(".header-search");
  const toggle = header.querySelector(".header-search__toggle");
  const panel = header.querySelector(".header-search__panel");
  const form = header.querySelector("form.site-suche");
  const input = header.querySelector("#site-suche");
  const filters = header.querySelector(".site-suche__filters");
  const scopeInput = header.querySelector('input[name="typ"]');
  const menu = header.querySelector(".site-menu__toggle");
  if (
    !(root instanceof HTMLElement) ||
    !(toggle instanceof HTMLButtonElement) ||
    !(panel instanceof HTMLElement) ||
    !(form instanceof HTMLFormElement) ||
    !(input instanceof HTMLInputElement) ||
    !(filters instanceof HTMLElement) ||
    !(scopeInput instanceof HTMLInputElement) ||
    !(menu instanceof HTMLButtonElement)
  ) {
    return;
  }

  const desktop = window.matchMedia(DESKTOP);
  const options = [
    ...form.querySelectorAll<HTMLButtonElement>(".site-suche__option"),
  ];
  let closeTimer = 0;
  let menuJustClosed = false;

  const cancelBlurClose = () => {
    window.clearTimeout(closeTimer);
  };

  const syncInert = () => {
    const collapsed =
      !desktop.matches &&
      !filters.classList.contains("site-suche__filters--open");
    filters.toggleAttribute("inert", collapsed);
  };

  const setRow = (open: boolean) => {
    filters.classList.toggle("site-suche__filters--open", open);
    syncInert();
  };

  const applyScope = (scope: SucheScope, notify: boolean) => {
    scopeInput.value = scope;
    scopeInput.disabled = scope === "";
    for (const option of options) {
      option.setAttribute(
        "aria-pressed",
        scopeOf(option) === scope ? "true" : "false",
      );
    }
    if (notify) {
      form.dispatchEvent(new Event(SUCHE_SCOPE_EVENT, { bubbles: true }));
    }
  };

  const setOpen = (open: boolean) => {
    root.classList.toggle("header-search--open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  };

  const closePanel = () => {
    setOpen(false);
    toggle.focus();
  };

  const rule = header.querySelector(".site-header__rule");
  const placeBand = () => {
    if (!(rule instanceof HTMLElement)) return;
    const top =
      rule.getBoundingClientRect().bottom - header.getBoundingClientRect().top;
    header.style.setProperty("--header-search-top", `${top}px`);
    // The header box runs full bleed; the band's content keeps the shell column.
    const style = getComputedStyle(header);
    header.style.setProperty("--kopf-rand-start", style.paddingLeft);
    header.style.setProperty("--kopf-rand-end", style.paddingRight);
  };

  applyScope(
    parseSucheScope(new URLSearchParams(window.location.search).get("typ")),
    false,
  );
  syncInert();
  placeBand();
  desktop.addEventListener("change", () => {
    syncInert();
    placeBand();
  });
  new ResizeObserver(placeBand).observe(header);

  toggle.addEventListener("click", () => {
    const open = root.classList.contains("header-search--open");
    setOpen(!open);
    if (open) toggle.focus();
  });

  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !desktop.matches) return;
    if (!root.classList.contains("header-search--open")) return;
    event.preventDefault();
    closePanel();
  };
  toggle.addEventListener("keydown", onEscape);
  panel.addEventListener("keydown", onEscape);

  input.addEventListener("focusin", () => {
    if (desktop.matches) return;
    menuJustClosed = false;
    cancelBlurClose();
    setRow(nextFilterRowOpen("focus", input.value));
  });

  form.addEventListener("focusout", (event) => {
    if (desktop.matches) return;
    const next = event.relatedTarget;
    const relatedInside = next instanceof Node && form.contains(next);
    if (filterBlurClose(relatedInside, menuJustClosed) === "stay") return;
    cancelBlurClose();
    // Next turn: the option click runs first, then an empty field may close.
    closeTimer = window.setTimeout(() => {
      if (menuJustClosed || form.contains(document.activeElement)) return;
      setRow(nextFilterRowOpen("blur", input.value));
    });
  });

  new MutationObserver(() => {
    if (desktop.matches || menu.getAttribute("aria-expanded") === "true") {
      return;
    }
    menuJustClosed = true;
    cancelBlurClose();
    setRow(nextFilterRowOpen("menu-close", input.value));
  }).observe(menu, { attributes: true, attributeFilter: ["aria-expanded"] });

  for (const option of options) {
    let dragged = false;

    option.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      dragged = false;
      if (desktop.matches) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const pointerId = event.pointerId;

      const onMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) return;
        if (movedPastTap(startX, startY, move.clientX, move.clientY)) {
          dragged = true;
        }
      };
      const onEnd = (end: PointerEvent) => {
        if (end.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
        if (end.type === "pointercancel") dragged = true;
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    });

    option.addEventListener("click", (event) => {
      const wasDrag = dragged;
      dragged = false;
      if (wasDrag && event.detail > 0) return;
      cancelBlurClose();
      applyScope(scopeOf(option), true);
      // A tap would otherwise focus the option and count as leaving the field.
      if (!desktop.matches && event.detail > 0) input.focus();
    });
  }
}
