import { mountHighlightScroller } from "./highlight-scroller";

const root = document.querySelector("[data-highlight]");
if (root !== null) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  mountHighlightScroller(root, reduced);
}
