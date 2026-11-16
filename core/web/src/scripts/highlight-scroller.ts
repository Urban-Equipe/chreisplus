// The highlight carousel moves only when someone moves it: no autoplay, no
// loop. The track is a native scroll-snap strip that works without this
// script; with it, the prev/next pair in the heading row steps one slide,
// the counter follows, and links in slides out of view leave the tab order.
// Every slide stays in the accessibility tree, so the list itself tells a
// screen reader "n von m".

const SCROLL_SETTLE_MS = 150;

export function stepIndex(
  current: number,
  direction: -1 | 1,
  count: number,
): number {
  if (count <= 1) {
    return 0;
  }
  return Math.min(count - 1, Math.max(0, current + direction));
}

export function highlightScrollBehavior(
  reducedMotion: boolean,
): ScrollBehavior {
  return reducedMotion ? "instant" : "smooth";
}

/** Index of the slide whose start is nearest to the scroll position. */
export function nearestIndex(
  starts: readonly number[],
  scrollLeft: number,
): number {
  let nearest = 0;
  let distance = Number.POSITIVE_INFINITY;
  starts.forEach((start, index) => {
    const d = Math.abs(start - scrollLeft);
    if (d < distance) {
      nearest = index;
      distance = d;
    }
  });
  return nearest;
}

function slideTitle(item: Element | undefined): string {
  const text = item?.querySelector(".highlight-title")?.textContent;
  return typeof text === "string" ? text.trim() : "";
}

export function mountHighlightScroller(
  root: Element,
  reducedMotion: boolean,
): void {
  const track = root.querySelector<HTMLElement>(".highlight-track");
  const items = [
    ...root.querySelectorAll<HTMLElement>("[data-highlight-item]"),
  ];
  const controls = root.querySelector<HTMLElement>("[data-highlight-controls]");
  const prev = root.querySelector<HTMLElement>("[data-highlight-prev]");
  const next = root.querySelector<HTMLElement>("[data-highlight-next]");
  const counter = root.querySelector<HTMLElement>("[data-highlight-current]");
  const count = items.length;
  const view = root.ownerDocument?.defaultView;
  if (track === null || count < 2 || view === null || view === undefined) {
    return;
  }

  let current = 0;
  let pending: number | null = null;
  let settleTimer: number | null = null;

  const starts = (): number[] => {
    const left = track.getBoundingClientRect().left;
    return items.map(
      (item) => track.scrollLeft + item.getBoundingClientRect().left - left,
    );
  };

  const name = (
    button: HTMLElement | null,
    label: string,
    target: number,
    disabled: boolean,
  ) => {
    if (button === null) {
      return;
    }
    button.setAttribute("aria-disabled", disabled ? "true" : "false");
    const title = disabled ? "" : slideTitle(items[target]);
    button.setAttribute(
      "aria-label",
      title === "" ? label : `${label}: ${title}`,
    );
  };

  const show = (index: number) => {
    current = index;
    const active = root.ownerDocument?.activeElement ?? null;
    // why: whatever moved the track (arrow key, step button, swipe, wheel),
    // focus must not stay on a link in a slide that is leaving the view, or
    // Enter would open a highlight nobody can see.
    const focusLeaves =
      active !== null &&
      items.some((item, i) => i !== index && item.contains(active));
    items.forEach((item, i) => {
      const link = item.querySelector("a");
      if (i === index) {
        link?.removeAttribute("tabindex");
      } else {
        link?.setAttribute("tabindex", "-1");
      }
    });
    if (counter !== null) {
      counter.textContent = String(index + 1);
    }
    name(prev, "Vorherige Hervorhebung", index - 1, index === 0);
    name(next, "Nächste Hervorhebung", index + 1, index === count - 1);
    if (focusLeaves) {
      items[index]?.querySelector("a")?.focus({ preventScroll: true });
    }
  };

  const scrollToIndex = (index: number, behavior: ScrollBehavior) => {
    const left = starts()[index];
    if (left === undefined) {
      return;
    }
    track.scrollTo({ left, behavior });
  };

  const go = (direction: -1 | 1) => {
    const target = stepIndex(pending ?? current, direction, count);
    if (target === (pending ?? current)) {
      return;
    }
    pending = target;
    show(target);
    scrollToIndex(target, highlightScrollBehavior(reducedMotion));
  };

  const settle = () => {
    settleTimer = null;
    pending = null;
    const index = nearestIndex(starts(), track.scrollLeft);
    if (index !== current) {
      show(index);
    }
  };

  track.addEventListener(
    "scroll",
    () => {
      if (settleTimer !== null) {
        view.clearTimeout(settleTimer);
      }
      settleTimer = view.setTimeout(settle, SCROLL_SETTLE_MS);
      // why: a swipe updates the counter as it passes; an arrow press already
      // named its target and keeps it until the scroll comes to rest.
      if (pending === null) {
        const index = nearestIndex(starts(), track.scrollLeft);
        if (index !== current) {
          show(index);
        }
      }
    },
    { passive: true },
  );

  // why: a width change would otherwise leave the track between two slides.
  const ResizeWatch = view.ResizeObserver;
  if (typeof ResizeWatch === "function") {
    let width = track.clientWidth;
    new ResizeWatch(() => {
      if (track.clientWidth !== width) {
        width = track.clientWidth;
        scrollToIndex(current, "instant");
      }
    }).observe(track);
  }

  prev?.addEventListener("click", () => go(-1));
  next?.addEventListener("click", () => go(1));
  root.addEventListener("keydown", (event) => {
    const { key, altKey, ctrlKey, metaKey } = event as KeyboardEvent;
    if (altKey || ctrlKey || metaKey) {
      return;
    }
    if (key !== "ArrowLeft" && key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    go(key === "ArrowRight" ? 1 : -1);
  });

  show(nearestIndex(starts(), track.scrollLeft));
  if (controls !== null) {
    controls.hidden = false;
  }
}
