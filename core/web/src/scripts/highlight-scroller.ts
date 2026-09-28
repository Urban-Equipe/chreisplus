export const HIGHLIGHT_ADVANCE_MS = 4000;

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
}): boolean {
  return (
    state.count >= 2 &&
    !state.pointerInside &&
    !state.focusInside &&
    !state.reducedMotion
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

const SAME_SNAP_PX = 1;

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

function stepToDifferentSnap(
  snaps: readonly number[],
  current: number,
  direction: -1 | 1,
): number {
  const origin = snaps[current];
  if (origin === undefined) {
    return current;
  }
  const toward = direction === 1 ? 1 : -1;
  for (let i = current + toward; i >= 0 && i < snaps.length; i += toward) {
    const snap = snaps[i];
    if (snap !== undefined && Math.abs(snap - origin) >= SAME_SNAP_PX) {
      return i;
    }
  }
  return current;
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

export function mountHighlightScroller(
  root: ParentNode,
  reducedMotion: boolean,
): void {
  const items = [
    ...root.querySelectorAll<HTMLElement>("[data-highlight-item]"),
  ];
  const buttons = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-highlight-dir]"),
  ];
  for (const button of buttons) {
    button.hidden = false;
  }

  const track = items[0]?.parentElement ?? null;
  let index = 0;
  let snaps: number[] = [];
  const readVisible = () => {
    if (track === null) {
      snaps = items.map(() => 0);
      return;
    }
    const visible = visibleItemIndex(track, items);
    index = visible.index;
    snaps = visible.snaps;
  };
  const sync = () => {
    for (const button of buttons) {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      const direction = raw === -1 || raw === 1 ? raw : 1;
      const next =
        snaps.length === items.length
          ? stepToDifferentSnap(snaps, index, direction)
          : stepIndex(index, direction, items.length);
      button.disabled = next === index;
    }
  };
  const followVisible = () => {
    readVisible();
    sync();
  };
  if (track !== null) {
    track.addEventListener("scroll", followVisible, { passive: true });
    watchLayout(track, followVisible);
  }
  followVisible();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      if (raw !== -1 && raw !== 1) {
        return;
      }
      readVisible();
      const next = stepToDifferentSnap(snaps, index, raw);
      if (next === index) {
        return;
      }
      index = next;
      items[index]?.scrollIntoView({
        behavior: highlightScrollBehavior(reducedMotion),
        inline: "center",
        block: "nearest",
      });
      sync();
    });
  }
}
