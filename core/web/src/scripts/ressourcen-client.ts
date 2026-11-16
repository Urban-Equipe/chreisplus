/**
 * Ressourcen page: each section shows its first cards (six, two below 64rem)
 * and a button reveals the rest. Without JS every card shows.
 */
export const LIMIT_WIDE = 6;
export const LIMIT_NARROW = 2;

export function sectionLimit(wide: boolean): number {
  return wide ? LIMIT_WIDE : LIMIT_NARROW;
}

export function alleLabel(total: number): string {
  return `Alle ${total} anzeigen`;
}

export function collapseSection(list: HTMLUListElement, limit: number): void {
  const items = [...list.children].filter(
    (child): child is HTMLLIElement => child instanceof HTMLLIElement,
  );
  if (items.length <= limit) {
    return;
  }
  const extra = items.slice(limit);
  for (const item of extra) {
    item.hidden = true;
  }
  const doc = list.ownerDocument;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "ressourcen-band__alle";
  button.textContent = alleLabel(items.length);
  button.setAttribute("aria-expanded", "false");
  if (list.id) {
    button.setAttribute("aria-controls", list.id);
  }
  button.addEventListener("click", () => {
    for (const item of extra) {
      item.hidden = false;
    }
    button.remove();
    const first = extra[0];
    const link = first?.querySelector<HTMLAnchorElement>("a");
    if (link) {
      link.focus();
    } else if (first) {
      first.tabIndex = -1;
      first.focus();
    }
  });
  list.after(button);
}

function mount(doc: Document): void {
  const wide =
    doc.defaultView?.matchMedia("(min-width: 64rem)").matches ?? true;
  for (const list of doc.querySelectorAll<HTMLUListElement>(
    "[data-ressource-karten]",
  )) {
    collapseSection(list, sectionLimit(wide));
  }
}

if (typeof document !== "undefined") {
  mount(document);
}
