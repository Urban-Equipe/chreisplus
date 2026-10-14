import {
  dropWochePathHash,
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
  let concealed = headerStartsConcealed(
    window.scrollY,
    line,
    window.location.hash,
  );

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

  const dropWocheHash = () => {
    document.documentElement.classList.remove("agenda-woche-jump");
    if (!dropWochePathHash(window.location.hash)) {
      return;
    }
    if (document.getElementById("woche") === null) {
      return;
    }
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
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
    if (concealed && !next.concealed) {
      dropWocheHash();
    }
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

const header = document.querySelector(".site-header");
if (header instanceof HTMLElement) {
  mount(header);
}
