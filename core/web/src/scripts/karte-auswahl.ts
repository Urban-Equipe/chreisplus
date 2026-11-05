/**
 * Pin card of the map (DESIGN.md, «Map selection»): the Eintrags-Karte of the
 * grid, cloned, plus a type chip and a close button.
 */
import {
  type AuswahlPlacement,
  placeAuswahl,
} from "../lib/karte/auswahl-layout";
import {
  canvasCssSize,
  type ViewportCanvas,
  viewportFadePx,
} from "../lib/karte/viewport-cards";
import { TYPE_LABEL } from "../lib/liste/constants";

export const TITLE_ID = "karte-auswahl-titel";

const WIDE_QUERY = "(min-width: 64rem)";
const MARKER_RADIUS = 14;
const HEADING = "h2, h3, h4";
const CLOSE_CROSS =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>';

type PinProps = Record<string, unknown> | null | undefined;

/** A stack (anzahl above 1) opens the Ort-Karte, not this card. */
export function isSinglePin(props: PinProps): boolean {
  const anzahl = props?.anzahl;
  return !(typeof anzahl === "number" && anzahl > 1);
}

/** The list card of an entity, also when the viewport filter hides its `li`. */
export function pickSourceCard(list: HTMLElement, id: string): Element | null {
  for (const item of list.querySelectorAll<HTMLElement>("li[data-entity-id]")) {
    if (item.getAttribute("data-entity-id") === id) {
      return item.querySelector("article");
    }
  }
  return null;
}

/** Adds the chip and the close button to a clone. Nothing else changes. */
export function decoratePinCard(
  card: Element,
  label: string,
  doc: { createElement(tag: string): Element },
): { title: Element | null } {
  const media = card.querySelector(".entry-card__media");
  const title = card.querySelector(HEADING);
  if (media === null) return { title: null };
  const chip = doc.createElement("span");
  chip.className = "karte-auswahl__typ";
  chip.textContent = label;
  const close = doc.createElement("button");
  close.className = "karte-auswahl__zu";
  close.setAttribute("type", "button");
  close.setAttribute("aria-label", "Karte schliessen");
  close.innerHTML = CLOSE_CROSS;
  media.prepend(chip);
  media.append(close);
  if (title !== null) title.id = TITLE_ID;
  return { title };
}

function typeStyle(entitaet: string): string {
  return [
    `--card-type: var(--color-type-${entitaet})`,
    `--card-circle-lg: var(--color-type-${entitaet}-circle-lg)`,
    `--card-circle-md: var(--color-type-${entitaet}-circle-md)`,
    `--card-circle-sm: var(--color-type-${entitaet}-circle-sm)`,
    "--marker-bg: var(--color-primary)",
  ].join(";");
}

/** No list entry: build the card from the feature properties. */
export function fallbackCard(
  template: HTMLTemplateElement | null,
  props: PinProps,
): Element | null {
  const source = template?.content.firstElementChild;
  const titel = props?.titel;
  if (!source || typeof titel !== "string") return null;
  const card = source.cloneNode(true) as Element;
  const link = card.querySelector("[data-auswahl-titel]");
  if (link === null) return null;
  link.textContent = titel;
  const href = props?.href;
  if (typeof href === "string") link.setAttribute("href", href);
  const entitaet = props?.entitaet;
  if (typeof entitaet === "string") {
    card.setAttribute("style", typeStyle(entitaet));
  }
  card.querySelector("[data-auswahl-quartier]")?.remove();
  const wann = props?.wann as
    | { tag?: string; zeit?: string; start?: string }
    | undefined;
  const time = card.querySelector("[data-auswahl-wann]");
  const box = card.querySelector<HTMLElement>(".entry-card__time");
  if (time && box && entitaet === "aktivitaet" && wann?.tag && wann.zeit) {
    time.textContent = `${wann.tag} ${wann.zeit}`;
    if (wann.start) time.setAttribute("datetime", wann.start);
    box.hidden = false;
  }
  return card;
}

/** The camera moves against the shift the marker needs. Null: stay put. */
export function panOffset(
  pan: AuswahlPlacement["pan"],
): [number, number] | null {
  return pan ? [-pan.dx || 0, -pan.dy || 0] : null;
}

/** The stem is 2px high and sits on the marker, after the pan. */
export function stemStyle(
  placement: AuswahlPlacement,
  markerY: number,
  panDy: number | undefined,
): { left: number; top: number; width: number } | null {
  if (!placement.stem) return null;
  return {
    left: placement.stem.x,
    top: markerY + (panDy ?? 0) - 1,
    width: placement.stem.w,
  };
}

export type AuswahlMap = {
  project(lngLat: [number, number]): { x: number; y: number };
  getCanvas(): ViewportCanvas;
  panBy(offset: [number, number], options?: { duration: number }): unknown;
};

export type AuswahlHandle = {
  open(
    props: Record<string, unknown> | null | undefined,
    lngLat: [number, number],
    offset: [number, number],
  ): void;
  close(): void;
};

export function bindAuswahl(args: {
  map: AuswahlMap;
  container: HTMLElement;
  list: HTMLElement | null;
}): AuswahlHandle | null {
  const { map, container, list } = args;
  const dialog = container.querySelector<HTMLElement>("[data-karte-auswahl]");
  if (dialog === null) return null;
  const stem = container.querySelector<HTMLElement>(
    "[data-karte-auswahl-steg]",
  );
  const template = container.querySelector<HTMLTemplateElement>(
    "template[data-karte-auswahl-vorlage]",
  );

  const close = () => {
    dialog.hidden = true;
    dialog.replaceChildren();
    dialog.removeAttribute("aria-labelledby");
    if (stem) stem.hidden = true;
  };
  dialog.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".karte-auswahl__zu")
    ) {
      close();
    }
  });

  const filterLeisteInset = () => {
    const leiste = document.querySelector(".filter-leiste");
    if (leiste === null) return 0;
    const overlap =
      container.getBoundingClientRect().bottom -
      leiste.getBoundingClientRect().top;
    return Math.max(0, overlap);
  };

  return {
    close,
    open(props, lngLat, offset) {
      const id = props?.id;
      const entitaet = props?.entitaet;
      if (typeof id !== "string") return;
      const source = list ? pickSourceCard(list, id) : null;
      const card =
        (source?.cloneNode(true) as Element | undefined) ??
        fallbackCard(template, props);
      if (!card) return;
      const label =
        typeof entitaet === "string" && entitaet in TYPE_LABEL
          ? TYPE_LABEL[entitaet as keyof typeof TYPE_LABEL]
          : "";
      const { title } = decoratePinCard(card, label, document);
      dialog.replaceChildren(card);
      if (title) dialog.setAttribute("aria-labelledby", TITLE_ID);

      dialog.style.left = "0px";
      dialog.style.top = "0px";
      dialog.hidden = false;
      const wide = window.matchMedia(WIDE_QUERY).matches;
      const viewport = canvasCssSize(map.getCanvas());
      const fullscreen =
        container.getAttribute("data-karte-vollbild") === "true";
      const point = map.project(lngLat);
      const marker = {
        x: point.x + offset[0],
        y: point.y + offset[1],
        r: MARKER_RADIUS,
      };
      const placement = placeAuswahl({
        marker,
        card: { w: dialog.offsetWidth, h: dialog.offsetHeight },
        viewport: { w: viewport.width, h: viewport.height },
        insets: {
          top: viewportFadePx(viewport.width, fullscreen),
          bottom: filterLeisteInset(),
        },
        wide,
      });
      dialog.style.left = `${placement.left}px`;
      dialog.style.top = `${placement.top}px`;

      const line = stemStyle(placement, marker.y, placement.pan?.dy);
      if (stem) {
        stem.hidden = line === null;
        if (line) {
          stem.style.left = `${line.left}px`;
          stem.style.top = `${line.top}px`;
          stem.style.width = `${line.width}px`;
        }
      }
      const pan = panOffset(placement.pan);
      if (pan) {
        const still = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        map.panBy(pan, still ? { duration: 0 } : undefined);
      }
    },
  };
}
