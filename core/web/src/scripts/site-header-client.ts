import { mountHeaderSearch } from "./header-search-client";
import {
  headerStartsConcealed,
  nextHeaderConcealed,
  SITE_HEADER_REVEAL,
} from "./site-header";

const RAIL_DRAGGING = "agenda-rail--dragging";

function stickLine(el: HTMLElement): number {
  const top = el.getBoundingClientRect().top;
  return top > 1 ? top + window.scrollY : 0;
}

function mount(header: HTMLElement): void {
  const line = stickLine(header);
  let anchor = window.scrollY;
  let concealed = headerStartsConcealed(window.scrollY, line);

  const apply = () => {
    const stuck = window.scrollY >= line;
    header.classList.toggle("site-header--concealed", concealed);
    header.classList.toggle("site-header--overlay", stuck && !concealed);
    document.documentElement.style.setProperty(
      "--site-header-offset",
      stuck && !concealed
        ? `${header.getBoundingClientRect().height}px`
        : "0px",
    );
  };

  const onScroll = () => {
    const y = window.scrollY;
    const next = nextHeaderConcealed(
      concealed,
      y,
      anchor,
      y >= line,
      header.contains(document.activeElement),
      document.documentElement.classList.contains(RAIL_DRAGGING),
    );
    concealed = next.concealed;
    anchor = next.anchor;
    apply();
  };

  header.addEventListener("focusin", () => {
    concealed = false;
    anchor = window.scrollY;
    apply();
  });

  document.addEventListener(SITE_HEADER_REVEAL, () => {
    concealed = false;
    anchor = window.scrollY;
    apply();
  });

  apply();
  window.addEventListener("scroll", onScroll, { passive: true });
  new ResizeObserver(() => apply()).observe(header);
}

function placeMenuOrigin(button: HTMLElement, panel: HTMLElement): void {
  const rect = button.getBoundingClientRect();
  panel.style.setProperty("--menu-x", `${rect.left + rect.width / 2}px`);
  panel.style.setProperty("--menu-y", `${rect.top + rect.height / 2}px`);
}

function mountMenu(header: HTMLElement): void {
  const button = header.querySelector(".site-menu__toggle");
  const panel = header.querySelector("#site-menu-panel");
  if (
    !(button instanceof HTMLButtonElement) ||
    !(panel instanceof HTMLElement)
  ) {
    return;
  }

  const setOpen = (open: boolean) => {
    placeMenuOrigin(button, panel);
    // Commit the origin while the radius is unchanged, then animate.
    panel.getBoundingClientRect();
    button.setAttribute("aria-expanded", open ? "true" : "false");
  };

  button.addEventListener("click", () => {
    setOpen(button.getAttribute("aria-expanded") !== "true");
  });

  document.addEventListener("keydown", (event) => {
    if (
      event.key !== "Escape" ||
      button.getAttribute("aria-expanded") !== "true"
    ) {
      return;
    }
    setOpen(false);
    button.focus();
  });

  placeMenuOrigin(button, panel);
}

const header = document.querySelector(".site-header");
if (header instanceof HTMLElement) {
  mount(header);
  mountMenu(header);
  mountHeaderSearch(header);
}
