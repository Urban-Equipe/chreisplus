export function stepIndex(
  current: number,
  direction: -1 | 1,
  count: number,
): number {
  if (count <= 0) {
    return 0;
  }
  return Math.min(count - 1, Math.max(0, current + direction));
}

export function highlightScrollBehavior(
  reducedMotion: boolean,
): ScrollBehavior {
  return reducedMotion ? "instant" : "smooth";
}

function visibleItemIndex(
  track: Element,
  items: readonly HTMLElement[],
): number {
  const viewportWidth = track.clientWidth;
  if (items.length === 0 || viewportWidth <= 0) {
    return 0;
  }
  const trackRect = track.getBoundingClientRect();
  const viewportCenter = trackRect.left + viewportWidth / 2;
  const scrollLeft = track.scrollLeft;
  const maxScroll = Math.max(0, track.scrollWidth - viewportWidth);
  let nearest = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestSnap = 0;
  for (let i = 0; i < items.length; i++) {
    const rect = items[i]?.getBoundingClientRect();
    if (rect === undefined) {
      continue;
    }
    const ideal = scrollLeft + (rect.left + rect.width / 2 - viewportCenter);
    const snapped = Math.min(maxScroll, Math.max(0, ideal));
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
  const sync = () => {
    for (const button of buttons) {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      const direction = raw === -1 || raw === 1 ? raw : 1;
      button.disabled = stepIndex(index, direction, items.length) === index;
    }
  };
  const followVisible = () => {
    if (track === null) {
      return;
    }
    index = visibleItemIndex(track, items);
    sync();
  };
  if (track !== null) {
    track.addEventListener("scroll", followVisible, { passive: true });
  }
  followVisible();
  sync();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      if (raw !== -1 && raw !== 1) {
        return;
      }
      if (track !== null) {
        index = visibleItemIndex(track, items);
      }
      const next = stepIndex(index, raw, items.length);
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
