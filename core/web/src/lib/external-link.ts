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

export function externalLinkAttrs(
  href: string,
  pageUrl: string,
): { target: "_blank"; rel: string } | undefined {
  if (!isExternalPage(href, pageUrl)) return undefined;
  return { target: "_blank", rel: "noopener noreferrer" };
}
