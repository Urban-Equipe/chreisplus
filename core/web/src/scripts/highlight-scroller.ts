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

  let index = 0;
  const sync = () => {
    for (const button of buttons) {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      const direction = raw === -1 || raw === 1 ? raw : 1;
      button.disabled = stepIndex(index, direction, items.length) === index;
    }
  };
  sync();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      const raw = Number(button.getAttribute("data-highlight-dir"));
      if (raw !== -1 && raw !== 1) {
        return;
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
