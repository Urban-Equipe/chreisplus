import { uiOnFill } from "../lib/theme/wcag-ratio";

export const HIGHLIGHT_ADVANCE_MS = 4000;
const SCROLL_END_FALLBACK_MS = 100;

export function stepIndex(
  current: number,
  direction: -1 | 1,
  count: number,
): number {
  if (count <= 1) {
    return 0;
  }
  return (current + direction + count) % count;
}

export function timerRuns(state: {
  count: number;
  pointerInside: boolean;
  focusInside: boolean;
  reducedMotion: boolean;
  paused?: boolean;
}): boolean {
  return (
    state.count >= 2 &&
    !state.pointerInside &&
    !state.focusInside &&
    !state.reducedMotion &&
    state.paused !== true
  );
}

export function domIndexForReal(realIndex: number, count: number): number {
  if (count < 2) {
    return realIndex;
  }
  return realIndex + 1;
}

export function realIndexFromDom(domIndex: number, count: number): number {
  if (count < 2) {
    return 0;
  }
  if (domIndex <= 0) {
    return count - 1;
  }
  if (domIndex >= count + 1) {
    return 0;
  }
  return domIndex - 1;
}

export function highlightSide(
  domIndex: number,
  centeredDom: number,
): "before" | "center" | "after" {
  if (domIndex < centeredDom) {
    return "before";
  }
  if (domIndex > centeredDom) {
    return "after";
  }
  return "center";
}

export function highlightScrollBehavior(
  reducedMotion: boolean,
): ScrollBehavior {
  return reducedMotion ? "instant" : "smooth";
}

function itemSnaps(track: Element, items: readonly HTMLElement[]): number[] {
  const viewportWidth = track.clientWidth;
  const maxScroll = Math.max(0, track.scrollWidth - viewportWidth);
  const trackRect = track.getBoundingClientRect();
  const viewportCenter = trackRect.left + viewportWidth / 2;
  const scrollLeft = track.scrollLeft;
  return items.map((item) => {
    const rect = item.getBoundingClientRect();
    const ideal = scrollLeft + (rect.left + rect.width / 2 - viewportCenter);
    return Math.min(maxScroll, Math.max(0, ideal));
  });
}

function indexForSnaps(
  snaps: readonly number[],
  scrollLeft: number,
  maxScroll: number,
): number {
  let nearest = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestSnap = snaps[0] ?? 0;
  for (let i = 0; i < snaps.length; i++) {
    const snapped = snaps[i] ?? 0;
    const distance = Math.abs(snapped - scrollLeft);
    const tiedAtEnd =
      distance === nearestDistance &&
      maxScroll > 0 &&
      snapped === maxScroll &&
      nearestSnap === maxScroll;
    if (distance < nearestDistance || tiedAtEnd) {
      nearest = i;
      nearestDistance = distance;
      nearestSnap = snapped;
    }
  }
  return nearest;
}

function watchLayout(track: Element, onLayout: () => void): void {
  const view = track.ownerDocument?.defaultView;
  view?.addEventListener("resize", onLayout);
  const Observer = view?.ResizeObserver;
  if (typeof Observer !== "function") {
    return;
  }
  const observer = new Observer(onLayout);
  observer.observe(track);
}

function visibleItemIndex(
  track: Element,
  items: readonly HTMLElement[],
): { index: number; snaps: number[] } {
  if (items.length === 0 || track.clientWidth <= 0) {
    return { index: 0, snaps: items.map(() => 0) };
  }
  const snaps = itemSnaps(track, items);
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  return {
    index: indexForSnaps(snaps, track.scrollLeft, maxScroll),
    snaps,
  };
}

type HighlightClick = {
  target: EventTarget | null;
  preventDefault: () => void;
};

function isItem(value: unknown): value is HTMLElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "setAttribute" in value &&
    "getAttribute" in value
  );
}

function itemFromEvent(
  event: HighlightClick,
  items: readonly HTMLElement[],
): HTMLElement | null {
  const target = event.target as {
    closest?: (selector: string) => unknown;
  } | null;
  if (target !== null && typeof target.closest === "function") {
    const found = target.closest("[data-highlight-item]");
    if (isItem(found) && items.includes(found)) {
      return found;
    }
  }
  if (isItem(target) && items.includes(target)) {
    return target;
  }
  return null;
}

function sectionFromRoot(root: ParentNode): Element | null {
  if (typeof Element !== "undefined" && root instanceof Element) {
    return root;
  }
  if (
    typeof root === "object" &&
    root !== null &&
    "setAttribute" in root &&
    "addEventListener" in root
  ) {
    return root as unknown as Element;
  }
  return null;
}

function supportsScrollEnd(view: Window): boolean {
  return "onscrollend" in view;
}

function cssColorToHex(color: string): string | null {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color);
  if (match === null) {
    return /^#[0-9a-f]{6}$/i.test(color) ? color : null;
  }
  const hex = [match[1], match[2], match[3]]
    .map((channel) => Number(channel).toString(16).padStart(2, "0"))
    .join("");
  return `#${hex}`;
}

function paintControlColors(
  section: Element | null,
  view: Window | undefined,
  items: readonly HTMLElement[],
  centeredDom: number,
): void {
  const style = (
    section as {
      style?: { setProperty?: (name: string, value: string) => void };
    } | null
  )?.style;
  if (
    section === null ||
    view === undefined ||
    typeof style?.setProperty !== "function" ||
    typeof view.getComputedStyle !== "function"
  ) {
    return;
  }
  const host = view.getComputedStyle(section);
  const ink = host.getPropertyValue("--color-ink").trim() || "#231F20";
  const paper = host.getPropertyValue("--color-paper").trim() || "#FFFFFF";
  const setSide = (name: string, item: HTMLElement | undefined) => {
    if (item === undefined) {
      return;
    }
    const fill = cssColorToHex(view.getComputedStyle(item).backgroundColor);
    if (fill === null) {
      return;
    }
    style.setProperty(name, uiOnFill(fill, ink, paper));
  };
  setSide("--highlight-prev-on", items[centeredDom - 1]);
  setSide("--highlight-next-on", items[centeredDom + 1]);
}

function realSlides(root: ParentNode): HTMLElement[] {
  const marked = [
    ...root.querySelectorAll<HTMLElement>(
      "[data-highlight-item]:not([data-highlight-clone])",
    ),
  ];
  if (marked.length > 0) {
    return marked;
  }
  return [
    ...root.querySelectorAll<HTMLElement>("[data-highlight-item]"),
  ].filter((item) => !item.hasAttribute("data-highlight-clone"));
}

export function mountHighlightScroller(
  root: ParentNode,
  reducedMotion: boolean,
): void {
  const section = sectionFromRoot(root);
  const track = root.querySelector<HTMLElement>(".highlight-track");
  const initial = realSlides(root);
  const count = initial.length;
  if (track === null || count === 0) {
    return;
  }

  if (count >= 2) {
    const leading = initial[count - 1]?.cloneNode(true);
    const trailing = initial[0]?.cloneNode(true);
    for (const clone of [leading, trailing]) {
      if (!isItem(clone)) {
        continue;
      }
      clone.setAttribute("data-highlight-clone", "");
      clone.setAttribute("aria-hidden", "true");
      clone.querySelector("a")?.removeAttribute("href");
    }
    if (isItem(leading) && initial[0] !== undefined) {
      track.insertBefore(leading, initial[0]);
    }
    if (isItem(trailing)) {
      track.append(trailing);
    }
  }

  const items = [
    ...root.querySelectorAll<HTMLElement>("[data-highlight-item]"),
  ];
  let real = 0;
  let pendingDom: number | null = null;
  let pointerInside = false;
  let focusInside = false;
  let paused = false;
  let timer: number | null = null;
  const pauseButton = section?.querySelector("[data-highlight-pause]");
  const prevButton = section?.querySelector("[data-highlight-prev]");
  const nextButton = section?.querySelector("[data-highlight-next]");
  let placed = count < 2;
  let placing = false;
  let scrollEndTimer: number | null = null;
  let pointerDown = false;
  let snapLock: number | null = null;
  let finishingSnap = false;
  let cloneJumpRequested = false;
  const view = track.ownerDocument?.defaultView ?? undefined;
  const scrollEndSupported = view !== undefined && supportsScrollEnd(view);

  const syncStatus = () => {
    if (
      pauseButton !== null &&
      pauseButton !== undefined &&
      "setAttribute" in pauseButton
    ) {
      pauseButton.setAttribute("aria-pressed", paused ? "true" : "false");
      pauseButton.setAttribute("aria-label", paused ? "Abspielen" : "Pause");
    }
  };

  const mark = () => {
    section?.setAttribute("data-highlight-ready", "");
    syncStatus();
    const centeredDom = domIndexForReal(real, count);
    items.forEach((item, domIndex) => {
      const side = highlightSide(domIndex, centeredDom);
      const link = item.querySelector("a");
      const clone = item.hasAttribute("data-highlight-clone");
      if (side === "center" && !clone) {
        item.setAttribute("data-highlight-centered", "");
        item.removeAttribute("data-highlight-side");
        item.removeAttribute("aria-hidden");
        link?.setAttribute("tabindex", "0");
        return;
      }
      item.removeAttribute("data-highlight-centered");
      item.setAttribute(
        "data-highlight-side",
        side === "center" ? "after" : side,
      );
      item.setAttribute("aria-hidden", "true");
      link?.setAttribute("tabindex", "-1");
    });
    paintControlColors(section, view, items, centeredDom);
  };

  const clearTimer = () => {
    if (timer !== null) {
      view?.clearTimeout(timer);
      timer = null;
    }
  };

  const arm = () => {
    clearTimer();
    if (
      view === undefined ||
      !timerRuns({
        count,
        pointerInside,
        focusInside,
        reducedMotion,
        paused,
      })
    ) {
      return;
    }
    timer = view.setTimeout(() => {
      timer = null;
      scrollToReal(
        stepIndex(real, 1, count),
        highlightScrollBehavior(reducedMotion),
      );
    }, HIGHLIGHT_ADVANCE_MS);
  };

  const scrollTrackTo = (domIndex: number, behavior: ScrollBehavior) => {
    if (track.clientWidth <= 0) {
      return;
    }
    const left = itemSnaps(track, items)[domIndex];
    if (left === undefined) {
      return;
    }
    if (behavior === "smooth") {
      const scroller = track as HTMLElement & {
        scrollTo?: (options: ScrollToOptions) => void;
      };
      if (typeof scroller.scrollTo === "function") {
        scroller.scrollTo({ left, behavior: "smooth" });
        return;
      }
    }
    track.scrollLeft = left;
  };

  const scrollTargetDom = (fromReal: number, toReal: number): number => {
    if (count >= 2 && fromReal === count - 1 && toReal === 0) {
      return count + 1;
    }
    if (count >= 2 && fromReal === 0 && toReal === count - 1) {
      return 0;
    }
    return domIndexForReal(toReal, count);
  };

  const clearScrollEndFallback = () => {
    if (scrollEndTimer !== null) {
      view?.clearTimeout(scrollEndTimer);
      scrollEndTimer = null;
    }
  };

  const placementLanded = (): boolean => {
    if (track.clientWidth <= 0) {
      return false;
    }
    if (placed) {
      return true;
    }
    const target = domIndexForReal(0, count);
    if (visibleItemIndex(track, items).index !== target) {
      if (!placing) {
        placing = true;
        snapLock = null;
        scrollTrackTo(target, "instant");
        placing = false;
      }
      if (visibleItemIndex(track, items).index !== target) {
        return false;
      }
    }
    placed = true;
    return true;
  };

  const cloneJumpInProgress = (domIndex: number): boolean => {
    if (!cloneJumpRequested) {
      return false;
    }
    const item = items[domIndex];
    if (item?.hasAttribute("data-highlight-clone") !== true) {
      return false;
    }
    return (
      pendingDom === domIndexForReal(realIndexFromDom(domIndex, count), count)
    );
  };

  const adoptAbandoned = () => {
    if (!placementLanded() || pendingDom === null) {
      return;
    }
    const visible = visibleItemIndex(track, items);
    if (visible.index === pendingDom || cloneJumpInProgress(visible.index)) {
      return;
    }
    const landed = items[visible.index];
    if (landed?.hasAttribute("data-highlight-clone") === true) {
      real = realIndexFromDom(visible.index, count);
      pendingDom = domIndexForReal(real, count);
      snapLock = null;
      cloneJumpRequested = true;
      scrollTrackTo(pendingDom, "instant");
      return;
    }
    real = realIndexFromDom(visible.index, count);
    pendingDom = null;
    cloneJumpRequested = false;
    mark();
    arm();
  };

  const scheduleScrollEndFallback = () => {
    if (scrollEndSupported || view === undefined || pendingDom === null) {
      return;
    }
    clearScrollEndFallback();
    scrollEndTimer = view.setTimeout(() => {
      scrollEndTimer = null;
      adoptAbandoned();
    }, SCROLL_END_FALLBACK_MS);
  };

  const scrollToReal = (next: number, behavior: ScrollBehavior) => {
    clearScrollEndFallback();
    snapLock = null;
    cloneJumpRequested = false;
    const fromReal = real;
    real = count < 2 ? 0 : (next + count) % count;
    const dom = scrollTargetDom(fromReal, real);
    pendingDom = dom;
    clearTimer();
    scrollTrackTo(dom, behavior);
    mark();
  };

  const finishReducedSnap = () => {
    if (
      !reducedMotion ||
      pointerDown ||
      finishingSnap ||
      track.clientWidth <= 0
    ) {
      return;
    }
    const visible = visibleItemIndex(track, items);
    const target = snapLock ?? visible.snaps[visible.index];
    if (target === undefined) {
      return;
    }
    if (Math.abs(track.scrollLeft - target) <= 0.5) {
      snapLock = target;
      return;
    }
    finishingSnap = true;
    snapLock = target;
    track.style.scrollSnapType = "none";
    track.scrollLeft = target;
    finishingSnap = false;
  };

  const settle = () => {
    if (track.clientWidth <= 0 || finishingSnap) {
      return;
    }
    finishReducedSnap();
    if (!placementLanded()) {
      return;
    }
    const visible = visibleItemIndex(track, items);
    if (pendingDom !== null && visible.index !== pendingDom) {
      scheduleScrollEndFallback();
      return;
    }
    clearScrollEndFallback();
    const landed = items[visible.index];
    if (landed?.hasAttribute("data-highlight-clone") === true) {
      real = realIndexFromDom(visible.index, count);
      pendingDom = domIndexForReal(real, count);
      snapLock = null;
      cloneJumpRequested = true;
      scrollTrackTo(pendingDom, "instant");
      mark();
      return;
    }
    real = realIndexFromDom(visible.index, count);
    pendingDom = null;
    cloneJumpRequested = false;
    mark();
    arm();
  };

  track.addEventListener("scroll", settle, { passive: true });
  const endPointer = () => {
    pointerDown = false;
    view?.removeEventListener("pointerup", endPointer);
    view?.removeEventListener("pointercancel", endPointer);
    finishReducedSnap();
  };
  track.addEventListener("pointerdown", () => {
    pointerDown = true;
    snapLock = null;
    track.style.scrollSnapType = "";
    view?.addEventListener("pointerup", endPointer);
    view?.addEventListener("pointercancel", endPointer);
  });
  track.addEventListener("pointerup", endPointer);
  track.addEventListener("pointercancel", endPointer);
  track.addEventListener("touchend", endPointer, { passive: true });
  track.addEventListener(
    "wheel",
    () => {
      snapLock = null;
    },
    { passive: true },
  );
  if (scrollEndSupported) {
    track.addEventListener("scrollend", adoptAbandoned, { passive: true });
  }
  watchLayout(track, settle);

  section?.addEventListener("pointerenter", () => {
    pointerInside = true;
    arm();
  });
  section?.addEventListener("pointerleave", () => {
    pointerInside = false;
    arm();
  });
  section?.addEventListener("focusin", () => {
    focusInside = true;
    arm();
  });
  section?.addEventListener("focusout", (event) => {
    const next = (event as FocusEvent).relatedTarget;
    if (
      typeof Node !== "undefined" &&
      next instanceof Node &&
      section?.contains(next)
    ) {
      return;
    }
    focusInside = false;
    arm();
  });
  section?.addEventListener("keydown", (event) => {
    const key = (event as KeyboardEvent).key;
    if (key !== "ArrowLeft" && key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const direction = key === "ArrowRight" ? 1 : -1;
    scrollToReal(
      stepIndex(real, direction, count),
      highlightScrollBehavior(reducedMotion),
    );
  });
  section?.addEventListener("click", (event) => {
    const item = itemFromEvent(event, items);
    if (item === null) {
      return;
    }
    const domIndex = items.indexOf(item);
    const centeredDom = domIndexForReal(real, count);
    if (
      domIndex === centeredDom &&
      !item.hasAttribute("data-highlight-clone")
    ) {
      return;
    }
    event.preventDefault();
    scrollToReal(
      realIndexFromDom(domIndex, count),
      highlightScrollBehavior(reducedMotion),
    );
    const centredLink = items[domIndexForReal(real, count)]?.querySelector("a");
    if (event.target === centredLink) {
      return;
    }
    const link = centredLink as {
      focus?: (options?: FocusOptions) => void;
    } | null;
    if (typeof link?.focus === "function") {
      link.focus({ preventScroll: true });
      return;
    }
    const focusTrack = track as { focus?: (options?: FocusOptions) => void };
    if (typeof focusTrack.focus === "function") {
      focusTrack.focus({ preventScroll: true });
    }
  });

  const step = (direction: -1 | 1) => {
    scrollToReal(
      stepIndex(real, direction, count),
      highlightScrollBehavior(reducedMotion),
    );
  };

  prevButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    step(-1);
  });
  nextButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    step(1);
  });
  pauseButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    paused = !paused;
    syncStatus();
    arm();
  });

  if (count >= 2) {
    settle();
  }
  mark();
  arm();
}
