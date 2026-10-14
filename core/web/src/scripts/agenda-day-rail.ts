import { revealHeaderBeforeJump, SITE_HEADER_REVEAL } from "./site-header";

export const AGENDA_RAIL_DRAGGING_CLASS = "agenda-rail--dragging";
export const AGENDA_WOCHE_SCROLL_KEY = "agenda-woche-scroll";
export const AGENDA_WOCHE_INSTANT_CLASS = "agenda-woche-instant";
export const AGENDA_WOCHE_JUMP_CLASS = "agenda-woche-jump";

export function jumpScrollBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? "instant" : "smooth";
}

export function weekChangeScrollKind(scrollY: number): "smooth" | "instant" {
  return scrollY >= 8 ? "instant" : "smooth";
}

export function applyWocheScroll(): void {
  if (window.location.hash !== "#woche") {
    return;
  }
  let kind: string | null = "smooth";
  try {
    kind = sessionStorage.getItem(AGENDA_WOCHE_SCROLL_KEY);
    sessionStorage.removeItem(AGENDA_WOCHE_SCROLL_KEY);
  } catch {
    kind = "smooth";
  }
  const instant =
    kind === "instant" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add(AGENDA_WOCHE_JUMP_CLASS);
  if (instant) {
    document.documentElement.classList.add(AGENDA_WOCHE_INSTANT_CLASS);
  }
  const header = document.querySelector(".site-header");
  if (header instanceof HTMLElement) {
    header.classList.add("site-header--concealed");
  }
  document.getElementById("woche")?.scrollIntoView({
    block: "start",
    behavior: instant ? "instant" : "smooth",
  });
}

export function dialTFromAnchor(anchorY: number, tops: number[]): number {
  if (tops.length === 0) {
    return 0;
  }
  const last = tops.length - 1;
  if (anchorY <= tops[0]) {
    return 0;
  }
  if (anchorY >= tops[last]) {
    return last;
  }
  for (let i = 0; i < last; i++) {
    const start = tops[i];
    const end = tops[i + 1];
    if (anchorY < end) {
      const span = end - start;
      if (span <= 0) {
        return i;
      }
      return i + (anchorY - start) / span;
    }
  }
  return last;
}

export function anchorYFromDialT(dialT: number, tops: number[]): number {
  if (tops.length === 0) {
    return 0;
  }
  const last = tops.length - 1;
  const t = Math.min(last, Math.max(0, dialT));
  if (t >= last) {
    return tops[last];
  }
  const i = Math.floor(t);
  const frac = t - i;
  return tops[i] + frac * (tops[i + 1] - tops[i]);
}

export function grabOffsetFromClientX(
  clientX: number,
  railLeft: number,
  slot: number,
  currentDialT: number,
): number {
  if (slot <= 0) {
    return 0.5;
  }
  return (clientX - railLeft) / slot - currentDialT;
}

export function dialTFromClientX(
  clientX: number,
  railLeft: number,
  slot: number,
  grabOffset: number,
  lastIndex: number,
): number {
  if (slot <= 0 || lastIndex < 0) {
    return 0;
  }
  const t = (clientX - railLeft) / slot - grabOffset;
  return Math.min(lastIndex, Math.max(0, t));
}

function sectionTops(nav: HTMLElement): number[] {
  const links = [
    ...nav.querySelectorAll<HTMLAnchorElement>(".agenda-rail__track a"),
  ];
  return links.map((link) => {
    const id = link.hash.replace(/^#/, "");
    const section = document.getElementById(id);
    if (section === null) {
      return 0;
    }
    return section.getBoundingClientRect().top + window.scrollY;
  });
}

function daysBox(nav: HTMLElement): HTMLElement {
  return nav.querySelector<HTMLElement>(".agenda-rail__days") ?? nav;
}

function railCover(nav: HTMLElement): number {
  const rect = nav.getBoundingClientRect();
  const offset =
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--site-header-offset",
      ),
    ) || 0;
  return rect.top <= offset + 1 ? rect.bottom : rect.height;
}

function applyDial(nav: HTMLElement, dialT: number): void {
  const dial = nav.querySelector<HTMLElement>("[data-agenda-rail-dial]");
  const labels = nav.querySelector<HTMLElement>(".agenda-rail__dial-labels");
  if (dial === null || labels === null) {
    return;
  }
  const slot = daysBox(nav).clientWidth / 7;
  const x = dialT * slot;
  dial.style.transform = `translateX(${x}px)`;
  labels.style.transform = `translateX(${-x}px)`;
}

export function mountAgendaDayRail(nav: HTMLElement): () => void {
  const dial = nav.querySelector<HTMLElement>("[data-agenda-rail-dial]");
  const links = [
    ...nav.querySelectorAll<HTMLAnchorElement>(".agenda-rail__track a"),
  ];
  let dragging = false;
  let moved = false;
  let startX = 0;
  let grabOffset = 0.5;
  let lastAppliedX = Number.NaN;
  let tops = sectionTops(nav);
  let raf = 0;

  if (dial !== null) {
    dial.style.pointerEvents = "auto";
  }

  const applyFromScroll = () => {
    raf = 0;
    if (dragging) {
      return;
    }
    const anchorY = window.scrollY + railCover(nav);
    applyDial(nav, dialTFromAnchor(anchorY, tops));
  };

  const syncFromScroll = () => {
    if (dragging || raf !== 0) {
      return;
    }
    raf = requestAnimationFrame(applyFromScroll);
  };

  const onLayout = () => {
    tops = sectionTops(nav);
    if (raf !== 0) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    applyFromScroll();
  };

  const lastIndex = Math.max(0, links.length - 1);

  const dragToClientX = (clientX: number) => {
    if (!dragging) {
      return;
    }
    if (clientX === lastAppliedX) {
      return;
    }
    lastAppliedX = clientX;
    if (Math.abs(clientX - startX) > 4) {
      moved = true;
    }
    const rect = daysBox(nav).getBoundingClientRect();
    const slot = rect.width / 7;
    const dialT = dialTFromClientX(
      clientX,
      rect.left,
      slot,
      grabOffset,
      lastIndex,
    );
    applyDial(nav, dialT);
    const anchorY = anchorYFromDialT(dialT, tops);
    window.scrollTo({ top: anchorY - railCover(nav), behavior: "instant" });
  };

  const onSelectStart = (event: Event) => {
    event.preventDefault();
  };

  const setDragging = (next: boolean) => {
    dragging = next;
    document.documentElement.classList.toggle(AGENDA_RAIL_DRAGGING_CLASS, next);
    if (next) {
      document.addEventListener("selectstart", onSelectStart);
      window.getSelection()?.removeAllRanges();
      return;
    }
    document.removeEventListener("selectstart", onSelectStart);
  };

  const stopWindowDrag = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("touchend", onTouchEnd);
  };

  const finishDrag = (clientX: number, allowClick: boolean) => {
    if (!dragging) {
      return;
    }
    setDragging(false);
    lastAppliedX = Number.NaN;
    stopWindowDrag();
    if (allowClick && !moved) {
      const rect = daysBox(nav).getBoundingClientRect();
      const index = Math.min(
        lastIndex,
        Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 7)),
      );
      const href = links[index]?.getAttribute("href");
      if (href) {
        const id = href.replace(/^#/, "");
        const section = document.getElementById(id);
        if (section !== null) {
          if (
            revealHeaderBeforeJump(
              section.getBoundingClientRect().top,
              railCover(nav),
            )
          ) {
            document.dispatchEvent(new Event(SITE_HEADER_REVEAL));
          }
          const reduced = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
          ).matches;
          section.scrollIntoView({
            behavior: jumpScrollBehavior(reduced),
            block: "start",
          });
        }
        if (id !== "" && window.location.hash !== `#${id}`) {
          history.pushState(null, "", `#${id}`);
        }
      }
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    event.preventDefault();
    dragToClientX(event.clientX);
  };

  const onMouseMove = (event: MouseEvent) => {
    if (event.buttons === 0) {
      return;
    }
    dragToClientX(event.clientX);
  };

  const onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (touch === undefined) {
      return;
    }
    event.preventDefault();
    dragToClientX(touch.clientX);
  };

  const onPointerUp = (event: PointerEvent) => {
    finishDrag(event.clientX, true);
  };

  const onMouseUp = (event: MouseEvent) => {
    finishDrag(event.clientX, true);
  };

  const onTouchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    finishDrag(touch === undefined ? startX : touch.clientX, true);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (
      dial === null ||
      (event.pointerType === "mouse" && event.button !== 0)
    ) {
      return;
    }
    event.preventDefault();
    setDragging(true);
    moved = false;
    startX = event.clientX;
    lastAppliedX = Number.NaN;
    tops = sectionTops(nav);
    const rect = daysBox(nav).getBoundingClientRect();
    const slot = rect.width / 7;
    const current = dialTFromAnchor(window.scrollY + railCover(nav), tops);
    grabOffset = grabOffsetFromClientX(event.clientX, rect.left, slot, current);
    try {
      dial.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or unsupported pointers still work through window listeners.
    }
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
  };

  const layoutRoot = nav.parentElement;
  const resizeObserver =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onLayout);
  if (resizeObserver !== null && layoutRoot !== null) {
    resizeObserver.observe(layoutRoot);
  }

  const rememberWocheScroll = () => {
    try {
      sessionStorage.setItem(
        AGENDA_WOCHE_SCROLL_KEY,
        weekChangeScrollKind(window.scrollY),
      );
    } catch {
      // Private mode still gets the CSS default.
    }
  };

  const onWocheClick = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const link = target.closest("a[href]");
    if (link instanceof HTMLAnchorElement && link.hash === "#woche") {
      rememberWocheScroll();
    }
  };

  const datumForm = nav
    .closest(".page-shell")
    ?.querySelector("form.filter-bar__datum");
  datumForm?.addEventListener("submit", rememberWocheScroll);
  document.addEventListener("click", onWocheClick, true);

  window.addEventListener("scroll", syncFromScroll, { passive: true });
  window.addEventListener("resize", onLayout);
  window.addEventListener("load", onLayout);
  dial?.addEventListener("pointerdown", onPointerDown);
  applyFromScroll();

  return () => {
    stopWindowDrag();
    resizeObserver?.disconnect();
    datumForm?.removeEventListener("submit", rememberWocheScroll);
    document.removeEventListener("click", onWocheClick, true);
    window.removeEventListener("scroll", syncFromScroll);
    window.removeEventListener("resize", onLayout);
    window.removeEventListener("load", onLayout);
    dial?.removeEventListener("pointerdown", onPointerDown);
    setDragging(false);
    if (raf !== 0) {
      cancelAnimationFrame(raf);
    }
  };
}
