export function isExternalPage(href: string, pageUrl: string): boolean {
  try {
    const page = new URL(pageUrl);
    const url = new URL(href, page);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin !== page.origin
    );
  } catch {
    return false;
  }
}

export function applyExternalTargets(root: ParentNode): void {
  const pageUrl = globalThis.location?.href;
  if (pageUrl === undefined) return;
  const anchors =
    root instanceof Element && root.matches("a[href]")
      ? [root]
      : [...root.querySelectorAll("a[href]")];
  for (const node of anchors) {
    if (!(node instanceof HTMLAnchorElement)) continue;
    const href = node.getAttribute("href");
    if (href === null || !isExternalPage(href, pageUrl)) continue;
    node.target = "_blank";
    node.relList.add("noopener");
    node.relList.add("noreferrer");
  }
}
