import { mountHeaderSearch } from "./header-search-client";

function stickLine(el: HTMLElement): number {
  const top = el.getBoundingClientRect().top;
  return top > 1 ? top + window.scrollY : 0;
}

/* The header stays in view at every scroll position (decided 2026-11-30,
   after the ZVV header): it never slides away, so the top edge and the
   status bar always sit on paper. Only the stuck state is tracked. */
function mount(header: HTMLElement): void {
  const line = stickLine(header);

  const apply = () => {
    const stuck = window.scrollY >= line;
    const height = `${header.getBoundingClientRect().height}px`;
    header.classList.toggle("site-header--overlay", stuck);
    document.documentElement.style.setProperty(
      "--site-header-offset",
      stuck ? height : "0px",
    );
    // Stuck or not: the full-screen map starts under it.
    document.documentElement.style.setProperty("--site-header-hoehe", height);
  };

  apply();
  window.addEventListener("scroll", apply, { passive: true });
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
