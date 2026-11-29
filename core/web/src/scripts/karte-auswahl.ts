/**
 * Map selection (DESIGN.md, «Map selection»). Pin card: the Eintrags-Karte of
 * the grid, cloned, plus a type chip and a close button. Ort-Karte: the card
 * for a stack of pins at one place, modelled in lib/karte/ort-karte.ts.
 */
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import {
  type AuswahlPlacement,
  placeAuswahl,
} from "../lib/karte/auswahl-layout";
import type { OrtKopf } from "../lib/karte/features";
import {
  gleicherOrt,
  ortKarteModel,
  stapelBei,
  stapelEintraege,
} from "../lib/karte/ort-karte";
import {
  canvasCssSize,
  type ViewportCanvas,
  viewportFadePx,
} from "../lib/karte/viewport-cards";
import { cardSmileyLayout, smileySvg } from "../lib/liste/card-smiley";
import { TYPE_LABEL } from "../lib/liste/constants";
import { isLocalImageSrc } from "../lib/theme/resolve-image";
import { bindSwipeDown, NARROW_QUERY } from "./karte-vollbild";

export const TITLE_ID = "karte-auswahl-titel";

const WIDE_QUERY = "(min-width: 64rem)";
/** Outer edge of the selected pin (matches SELECTED_RING_RADIUS in karte-client). */
const AUSWAHL_MARKER_RADIUS = 21;
const ORT_CARD_WIDTH = 400;
const ORT_CARD_MAX_WIDE = 520;
const ORT_CARD_MAX_NARROW = 400;
const DOCK_MARGIN = 16;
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
  const foot = card.querySelector(".entry-card__foot");
  foot?.querySelector(".marker-link")?.closest("p")?.remove();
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

const ZIEL_PFEIL =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>';

/**
 * The compact Ressource pin card (spec 2026-11-16-ressourcen-abschnitte §4.4):
 * chip, close button, title, short text and the website as a button. It fits
 * the 16:9 section map, where the photo card would not.
 */
export function ressourcePinCard(
  props: PinProps,
  doc: { createElement(tag: string): Element },
): { card: Element; title: Element } | null {
  const titel = props?.titel;
  const href = props?.href;
  if (typeof titel !== "string" || typeof href !== "string") return null;
  const card = doc.createElement("article");
  card.className = "ressource-pin";
  const kopf = doc.createElement("div");
  kopf.className = "ressource-pin__kopf";
  const chip = doc.createElement("span");
  chip.className = "ressource-pin__chip";
  chip.textContent = TYPE_LABEL.ressource;
  const close = doc.createElement("button");
  close.className = "karte-auswahl__zu ressource-pin__zu";
  close.setAttribute("type", "button");
  close.setAttribute("aria-label", "Karte schliessen");
  close.innerHTML = CLOSE_CROSS;
  kopf.append(chip, close);
  const title = doc.createElement("h2");
  title.className = "ressource-pin__titel";
  title.id = TITLE_ID;
  title.textContent = titel;
  card.append(kopf, title);
  const kurztext = props?.kurztext;
  if (typeof kurztext === "string" && kurztext.length > 0) {
    const text = doc.createElement("p");
    text.className = "ressource-pin__text";
    text.textContent = kurztext;
    card.append(text);
  }
  const ziel = props?.ziel;
  const link = doc.createElement("a");
  link.className = "ressource-pin__ziel";
  link.setAttribute("href", href);
  const label = doc.createElement("span");
  const website = typeof ziel === "string";
  label.textContent = website ? ziel : "Mehr erfahren";
  // Without a website the link goes to the Chreis+ forwarding page.
  const context = doc.createElement("span");
  context.className = "visually-hidden";
  context.textContent = website ? `, Website von ${titel}` : ` über ${titel}`;
  const pfeil = doc.createElement("span");
  pfeil.className = "ressource-pin__pfeil";
  pfeil.setAttribute("aria-hidden", "true");
  pfeil.innerHTML = ZIEL_PFEIL;
  link.append(label, context, pfeil);
  card.append(link);
  return { card, title };
}

function typeStyle(entitaet: string): string {
  return [
    `--card-type: var(--color-type-${entitaet})`,
    `--card-smile: var(--color-type-${entitaet}-smile)`,
    `--card-plus: var(--color-type-${entitaet}-plus)`,
    "--marker-bg: var(--color-primary)",
  ].join(";");
}

type PinWann = { tag?: string; zeit?: string; start?: string };

/**
 * The map list does not render the Agenda time box, so a cloned Aktivität
 * has none. The pin card still shows that next date, top-left. Anything
 * else keeps the box hidden.
 */
export function ensureActivityTime(
  card: Element,
  props: PinProps,
  doc: { createElement(tag: string): Element },
): void {
  const media = card.querySelector(".entry-card__media");
  if (media === null) return;
  const wann = props?.wann as PinWann | undefined;
  const show =
    props?.entitaet === "aktivitaet" &&
    typeof wann?.tag === "string" &&
    wann.tag.length > 0;
  let box = card.querySelector<HTMLElement>(".entry-card__time");
  if (!show) {
    if (box) box.hidden = true;
    return;
  }
  if (box === null) {
    box = doc.createElement("p") as HTMLElement;
    box.className = "entry-card__time";
    const time = doc.createElement("time");
    time.setAttribute("data-auswahl-wann", "");
    box.append(time);
    media.append(box);
  }
  box.hidden = false;
  const time =
    box.querySelector("[data-auswahl-wann]") ?? box.querySelector("time");
  if (time === null) return;
  // A date without a clock shows the day alone.
  time.textContent =
    typeof wann?.zeit === "string" && wann.zeit.length > 0
      ? `${wann.tag} ${wann.zeit}`
      : (wann?.tag ?? "");
  if (wann.start) time.setAttribute("datetime", wann.start);
}

/** Photo when the feature has one, same as EntryCard. Otherwise the smiley stays. */
function showPinBild(card: Element, props: PinProps): boolean {
  const src = props?.bild;
  if (!isLocalImageSrc(src)) return false;
  const media = card.querySelector(".entry-card__media");
  if (media === null) return false;
  media.querySelector(".entry-card__tint")?.remove();
  const img = card.ownerDocument.createElement("img");
  img.setAttribute("src", src);
  img.setAttribute("alt", typeof props?.titel === "string" ? props.titel : "");
  img.setAttribute("width", "600");
  img.setAttribute("height", "400");
  img.setAttribute("loading", "lazy");
  media.prepend(img);
  return true;
}

/** The template carries arrangement 1; the entity's own id picks its arrangement, as in the grid. */
function showCardSmiley(card: Element, props: PinProps): void {
  const id = props?.id;
  if (typeof id !== "string") return;
  const tint = card.querySelector(".entry-card__tint");
  if (tint === null) return;
  const layout = cardSmileyLayout(id);
  tint.setAttribute("data-smiley", String(layout));
  tint.innerHTML = smileySvg(layout);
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
  if (!showPinBild(card, props)) showCardSmiley(card, props);
  const link = card.querySelector("[data-auswahl-titel]");
  if (link === null) return null;
  link.textContent = titel;
  const href = props?.href;
  if (typeof href === "string") link.setAttribute("href", href);
  const entitaet = props?.entitaet;
  if (typeof entitaet === "string") {
    card.setAttribute("style", typeStyle(entitaet));
  }
  ensureActivityTime(card, props, {
    createElement: (tag) => card.ownerDocument.createElement(tag),
  });
  return card;
}

type MarkerPoint = { x: number; y: number };

/** Screen shift of a marker between two projections. Card and stem take the same shift. */
export function followDelta(
  anchor: MarkerPoint,
  next: MarkerPoint,
): { dx: number; dy: number } {
  return { dx: next.x - anchor.x, dy: next.y - anchor.y };
}

/**
 * The opening pan is done only when the marker is on the stem. A stop before
 * the marker has left its start is some other animation. Any other stop — a
 * pan that ends short, or a zoom or drag away from the stem — means the card
 * has to jump onto the marker.
 */
export function armFollow(
  start: MarkerPoint,
  parked: MarkerPoint,
  next: MarkerPoint,
): "wait" | "live" | "reattach" {
  if (Math.hypot(next.x - parked.x, next.y - parked.y) < 1) return "live";
  if (Math.hypot(next.x - start.x, next.y - start.y) < 1) return "wait";
  return "reattach";
}

/** Moves a placed card or stem. A hidden node (the docked sheet has no stem) stays. */
export function shiftPlaced(
  el: { hidden: boolean | string; style: { left: string; top: string } },
  dx: number,
  dy: number,
): void {
  if ((dx === 0 && dy === 0) || el.hidden) return;
  el.style.left = `${Number.parseFloat(el.style.left) + dx}px`;
  el.style.top = `${Number.parseFloat(el.style.top) + dy}px`;
}

/**
 * Keeps the open card and its stem on the marker while the map moves.
 * The opening ease already parks the marker on the stem, so that move is ignored.
 */
function followMarker(args: {
  map: Pick<AuswahlMap, "project">;
  lngLat: [number, number];
  offset: readonly [number, number];
  nodes: Array<{
    hidden: boolean | string;
    style: { left: string; top: string };
  }>;
  afterMoveEnd: boolean;
  pan: { dx: number; dy: number } | null;
}): () => void {
  const events = args.map as Pick<AuswahlMap, "project"> & {
    on?: (type: string, listener: () => void) => void;
    off?: (type: string, listener: () => void) => void;
  };
  if (typeof events.on !== "function" || typeof events.off !== "function") {
    return () => {};
  }
  const project = (): MarkerPoint => {
    const point = args.map.project(args.lngLat);
    return { x: point.x + args.offset[0], y: point.y + args.offset[1] };
  };
  const start = project();
  const parked = {
    x: start.x + (args.pan?.dx ?? 0),
    y: start.y + (args.pan?.dy ?? 0),
  };
  let anchor = start;
  let live = !args.afterMoveEnd;
  const onMove = () => {
    const next = project();
    if (!live) {
      if (armFollow(start, parked, next) === "live") live = true;
      anchor = next;
      return;
    }
    const shift = followDelta(anchor, next);
    anchor = next;
    for (const node of args.nodes) shiftPlaced(node, shift.dx, shift.dy);
  };
  const onEnd = () => {
    if (live) return;
    const next = project();
    const arm = armFollow(start, parked, next);
    anchor = next;
    if (arm === "wait") return;
    if (arm === "reattach") {
      const shift = followDelta(parked, next);
      for (const node of args.nodes) shiftPlaced(node, shift.dx, shift.dy);
    }
    live = true;
  };
  events.on("move", onMove);
  if (args.afterMoveEnd) events.on("moveend", onEnd);
  return () => {
    events.off?.("move", onMove);
    events.off?.("moveend", onEnd);
  };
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

type LngLat = { lng: number; lat: number };

export type AuswahlMap = {
  project(lngLat: [number, number]): { x: number; y: number };
  getCanvas(): ViewportCanvas;
  getCenter(): LngLat;
  unproject(point: [number, number]): LngLat;
  easeTo(camera: { center: LngLat; duration: number }): unknown;
  jumpTo(camera: { center: LngLat }): unknown;
};

/** Fullscreen header fade ends at transparent: 246px from 64rem, 262px below. */
const VOLLBILD_FADE_WIDE = 246;
const VOLLBILD_FADE_NARROW = 262;

/**
 * Space at the top the card keeps clear. `viewportFadePx` is 0 in fullscreen
 * because it also counts the viewport ring there. The card still has to stay
 * out from under the paper fade of the fullscreen header.
 */
export function auswahlTopInset(widthPx: number, fullscreen: boolean): number {
  if (!fullscreen) return viewportFadePx(widthPx, false);
  return widthPx >= 1024 ? VOLLBILD_FADE_WIDE : VOLLBILD_FADE_NARROW;
}

/** A hidden or zero-height filter bar does not cover the map. */
export function filterBarInset(
  bar: { top: number; height: number } | null,
  canvasBottom: number,
): number {
  if (bar === null || bar.height === 0) return 0;
  return Math.max(0, canvasBottom - bar.top);
}

/**
 * Moves the camera so the marker shifts by `pan` on screen: one easeTo, or a
 * jumpTo when the user asked for less motion. Null pan: stay put.
 */
export function shiftCamera(
  map: Pick<
    AuswahlMap,
    "project" | "getCenter" | "unproject" | "easeTo" | "jumpTo"
  >,
  pan: AuswahlPlacement["pan"],
  reducedMotion: boolean,
): void {
  const offset = panOffset(pan);
  if (offset === null) return;
  const c = map.project([map.getCenter().lng, map.getCenter().lat]);
  const center = map.unproject([c.x + offset[0], c.y + offset[1]]);
  if (reducedMotion) map.jumpTo({ center });
  else map.easeTo({ center, duration: 300 });
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

/** The live line: «Muraltengut, Treffpunkt» or «GZ Wollishofen, 66 Aktivitäten». */
export function pinAnsage(titel: string, typLabel: string): string {
  return typLabel === "" ? titel : `${titel}, ${typLabel}`;
}

export function ortAnsage(titel: string, anzahl: number): string {
  return `${titel}, ${anzahl} Aktivitäten`;
}

/** The `aria-live="polite"` line in the map container. */
function announcer(container: HTMLElement): (text: string) => void {
  const line = container.querySelector<HTMLElement>(
    "[data-karte-auswahl-ansage]",
  );
  return (text) => {
    if (line) line.textContent = text;
  };
}

export type AuswahlHandle = {
  isOpen(): boolean;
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
  /** The user closes the card (button, swipe). Defaults to closing it. */
  onDismiss?: () => void;
}): AuswahlHandle | null {
  const { map, container, list } = args;
  const announce = announcer(container);
  const dialog = container.querySelector<HTMLElement>("[data-karte-auswahl]");
  if (dialog === null) return null;
  const stem = container.querySelector<HTMLElement>(
    "[data-karte-auswahl-steg]",
  );
  const template = container.querySelector<HTMLTemplateElement>(
    "template[data-karte-auswahl-vorlage]",
  );

  let stopFollow = () => {};
  const close = () => {
    stopFollow();
    stopFollow = () => {};
    dialog.hidden = true;
    dialog.replaceChildren();
    dialog.removeAttribute("aria-labelledby");
    if (stem) stem.hidden = true;
    announce("");
  };
  const dismiss = () => (args.onDismiss ?? close)();
  dialog.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".karte-auswahl__zu")
    ) {
      dismiss();
    }
  });
  bindSwipeDown(dialog, {
    narrow: () => window.matchMedia(NARROW_QUERY).matches,
    onSwipe: dismiss,
  });

  const filterLeisteInset = () => {
    const leiste = document.querySelector(".filter-leiste");
    if (!(leiste instanceof HTMLElement)) return 0;
    const rect = leiste.getBoundingClientRect();
    return filterBarInset(rect, container.getBoundingClientRect().bottom);
  };

  return {
    close,
    isOpen: () => !dialog.hidden,
    open(props, lngLat, offset) {
      const id = props?.id;
      const entitaet = props?.entitaet;
      if (typeof id !== "string") return;
      const label =
        typeof entitaet === "string" && entitaet in TYPE_LABEL
          ? TYPE_LABEL[entitaet as keyof typeof TYPE_LABEL]
          : "";
      let card: Element | null | undefined;
      let title: Element | null;
      const kompakt =
        entitaet === "ressource" ? ressourcePinCard(props, document) : null;
      if (kompakt !== null) {
        card = kompakt.card;
        title = kompakt.title;
      } else {
        const source = list ? pickSourceCard(list, id) : null;
        card =
          (source?.cloneNode(true) as Element | undefined) ??
          fallbackCard(template, props);
        if (!card) return;
        ensureActivityTime(card, props, document);
        title = decoratePinCard(card, label, document).title;
      }
      stopFollow();
      stopFollow = () => {};
      dialog.classList.toggle("karte-auswahl--kompakt", kompakt !== null);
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
        r: AUSWAHL_MARKER_RADIUS,
      };
      const placement = placeAuswahl({
        marker,
        card: { w: dialog.offsetWidth, h: dialog.offsetHeight },
        viewport: { w: viewport.width, h: viewport.height },
        insets: {
          top: auswahlTopInset(viewport.width, fullscreen),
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
      if (line && stem) {
        stopFollow = followMarker({
          map,
          lngLat,
          offset,
          nodes: [dialog, stem],
          afterMoveEnd: placement.pan != null,
          pan: placement.pan ?? null,
        });
      }
      shiftCamera(map, placement.pan, window.matchMedia(REDUCED_QUERY).matches);
      announce(
        pinAnsage(
          typeof props?.titel === "string"
            ? props.titel
            : (title?.textContent?.trim() ?? ""),
          label,
        ),
      );
      const link = title?.querySelector("a") ?? dialog.querySelector("a");
      link?.focus({ preventScroll: true });
    },
  };
}

export type OrtKarte = {
  /**
   * The ort key of the stack the pin `pinId` belongs to. Null unless two or
   * more pins of the same `type` share its spot. Rendered features are
   * quantised to the tile grid, so the spot comes from the source features.
   */
  ortOfPin(args: { pinId: string; type: string | null }): string | null;
  /** The ort key if the cluster holds only pins at one spot. */
  ortOfCluster(args: {
    source: GeoJSONSource;
    clusterId: number;
  }): Promise<string | null>;
  /** Shows the card of the stack with this ort key. False if no pin has it. */
  openOrt(args: {
    ort: string;
    offset: readonly [number, number];
    radius: "pin" | "stapel";
  }): boolean;
  isOpen(): boolean;
  close(): void;
};

function parseKoepfe(raw: string | undefined): Record<string, OrtKopf> {
  if (raw === undefined || raw === "") return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, OrtKopf>)
      : {};
  } catch {
    return {};
  }
}

function parseQuartierSlugs(raw: string | undefined): Record<string, string> {
  if (raw === undefined || raw === "") return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function setText(root: ParentNode, selector: string, text: string): void {
  const el = root.querySelector(selector);
  if (el) el.textContent = text;
}

/** Place name, one address line, count — no neighbourhood marker in the head. */
export function fillOrtKarteKopf(
  card: Element,
  model: Pick<
    ReturnType<typeof ortKarteModel>,
    "titel" | "adresse" | "zaehlzeile"
  >,
): void {
  setText(card, "[data-ort-titel]", model.titel);
  setText(card, "[data-ort-zaehlzeile]", model.zaehlzeile);
  const adresse = card.querySelector<HTMLElement>("[data-ort-adresse]");
  if (adresse && model.adresse !== null) {
    adresse.textContent = model.adresse;
    adresse.hidden = false;
  }
}

/**
 * Null if the page has no Ort-Karte templates, so the caller keeps its old
 * behaviour. The templates sit next to the pin dialog, which is hidden; the
 * card and its stem go into the canvas as siblings of that dialog.
 */
export function bindOrtKarte(args: {
  map: MapLibreMap;
  container: HTMLElement;
  features: FeatureCollection;
  /** The user closes the card (button, swipe). Defaults to closing it. */
  onDismiss?: () => void;
}): OrtKarte | null {
  const { map, container, features } = args;
  const announce = announcer(container);
  const template = container.querySelector<HTMLTemplateElement>(
    "template[data-ort-karte-template]",
  );
  const pfeil = container.querySelector<HTMLTemplateElement>(
    "template[data-auswahl-pfeil]",
  );
  if (!template || !pfeil) return null;
  const koepfe = parseKoepfe(container.dataset.ortKoepfe);
  const quartierSlugs = parseQuartierSlugs(container.dataset.quartierSlugs);
  const base = import.meta.env.BASE_URL;
  let shown: HTMLElement[] = [];
  let stopFollow = () => {};

  function close(): void {
    stopFollow();
    stopFollow = () => {};
    for (const el of shown) el.remove();
    shown = [];
    announce("");
  }
  const dismiss = () => (args.onDismiss ?? close)();

  function leisteInset(): number {
    const leiste = document.querySelector(".filter-leiste");
    if (!(leiste instanceof HTMLElement)) return 0;
    const rect = leiste.getBoundingClientRect();
    if (rect.height === 0) return 0;
    const box = container.getBoundingClientRect();
    return Math.max(0, box.bottom - Math.max(rect.top, box.top));
  }

  function show(
    stack: ReturnType<typeof stapelEintraege>,
    coordinates: readonly number[],
    offset: readonly [number, number],
    radius: number,
  ): void {
    close();
    const first = stack[0];
    if (!first) return;
    const model = ortKarteModel({
      ort: first.ort,
      eintraege: stack,
      koepfe,
      quartierSlugs,
      base,
    });
    const fragment = template?.content.cloneNode(true) as DocumentFragment;
    const card = fragment.querySelector<HTMLElement>("[data-ort-karte]");
    if (!card) return;
    fillOrtKarteKopf(card, model);
    const list = card.querySelector("[data-ort-liste]");
    for (const row of model.zeilen) {
      const item = document.createElement("li");
      item.className = "ort-karte__zeile";
      const link = document.createElement("a");
      link.className = "ort-karte__link";
      link.href = row.href;
      if (row.wann) {
        const datum = document.createElement("span");
        datum.className = "ort-karte__datum";
        const tag = document.createElement("span");
        tag.className = "ort-karte__tag";
        tag.textContent = row.wann.tag;
        const zeit = document.createElement("span");
        zeit.className = "ort-karte__zeit";
        zeit.textContent = row.wann.zeit;
        datum.append(tag, zeit);
        link.append(datum);
      } else {
        item.classList.add("ort-karte__zeile--ohne-datum");
      }
      const titel = document.createElement("span");
      titel.className = "ort-karte__zeilentitel";
      titel.textContent = row.titel;
      const arrow = document.createElement("span");
      arrow.className = "ort-karte__pfeil";
      arrow.append(pfeil?.content.cloneNode(true) as DocumentFragment);
      link.append(titel, arrow);
      item.append(link);
      list?.append(item);
    }
    const alle = card.querySelector<HTMLAnchorElement>("[data-ort-alle]");
    if (alle) alle.href = model.fuss.href;
    setText(card, "[data-ort-alle-text]", model.fuss.label);
    card
      .querySelector("[data-auswahl-schliessen]")
      ?.addEventListener("click", dismiss);
    bindSwipeDown(card, {
      narrow: () => window.matchMedia(NARROW_QUERY).matches,
      onSwipe: dismiss,
      // A list that scrolls keeps its own swipe.
      ignore: (target) => {
        const scroll =
          target instanceof Element
            ? target.closest("[data-ort-scroll]")
            : null;
        return scroll !== null && scroll.scrollHeight > scroll.clientHeight;
      },
    });

    const wide = window.matchMedia(WIDE_QUERY).matches;
    const size = canvasCssSize(map.getCanvas());
    const viewport = { w: size.width, h: size.height };
    const cardWidth = wide ? ORT_CARD_WIDTH : viewport.w - 2 * DOCK_MARGIN;
    card.style.width = `${cardWidth}px`;
    container.append(card);
    const height = Math.min(
      card.offsetHeight,
      wide ? ORT_CARD_MAX_WIDE : ORT_CARD_MAX_NARROW,
    );

    const point = map.project([coordinates[0] ?? 0, coordinates[1] ?? 0]);
    const fullscreen = container.dataset.karteVollbild === "true";
    const markerY = point.y + offset[1];
    const placement = placeAuswahl({
      marker: { x: point.x + offset[0], y: markerY, r: radius },
      card: { w: cardWidth, h: height },
      viewport,
      insets: {
        top: auswahlTopInset(viewport.w, fullscreen),
        bottom: leisteInset(),
      },
      wide,
    });
    card.style.left = `${placement.left}px`;
    card.style.top = `${placement.top}px`;
    shown = [card];
    if (placement.stem) {
      const steg = document.createElement("div");
      steg.className = "karte-auswahl__steg";
      steg.style.left = `${placement.stem.x}px`;
      steg.style.width = `${placement.stem.w}px`;
      steg.style.top = `${markerY + (placement.pan?.dy ?? 0) - 1}px`;
      container.append(steg);
      shown.push(steg);
      stopFollow = followMarker({
        map,
        lngLat: [coordinates[0] ?? 0, coordinates[1] ?? 0],
        offset,
        nodes: shown,
        afterMoveEnd: placement.pan != null,
        pan: placement.pan ?? null,
      });
    }
    shiftCamera(map, placement.pan, window.matchMedia(REDUCED_QUERY).matches);
    announce(ortAnsage(model.titel, model.anzahl));
    const firstRow = card.querySelector<HTMLElement>(".ort-karte__link");
    const target =
      firstRow ?? card.querySelector<HTMLElement>("[data-ort-alle]");
    target?.focus({ preventScroll: true });
  }

  return {
    close,
    isOpen: () => shown.length > 0,
    ortOfPin({ pinId, type }) {
      const pin = features.features.find((f) => f.properties?.id === pinId);
      if (pin?.geometry.type !== "Point") return null;
      const stack = stapelBei(features.features, pin.geometry.coordinates);
      const sameType =
        type === null
          ? stack
          : stack.filter((f) => f.properties?.entitaet === type);
      if (sameType.length < 2) return null;
      return stapelEintraege(stack)[0]?.ort || null;
    },
    async ortOfCluster({ source, clusterId }) {
      const leaves = await source.getClusterLeaves(
        clusterId,
        Number.MAX_SAFE_INTEGER,
        0,
      );
      const spot = leaves[0]?.geometry;
      if (spot?.type !== "Point") return null;
      const coordinates = spot.coordinates;
      const together = leaves.every(
        (leaf) =>
          leaf.geometry.type === "Point" &&
          gleicherOrt(leaf.geometry.coordinates, coordinates),
      );
      if (!together) return null;
      return (
        stapelEintraege(stapelBei(features.features, coordinates))[0]?.ort ||
        null
      );
    },
    openOrt({ ort, offset, radius: _radius }) {
      const at = features.features.find(
        (f) => f.properties?.ort === ort && f.geometry.type === "Point",
      );
      if (at?.geometry.type !== "Point") return false;
      const coordinates = at.geometry.coordinates;
      const stack = stapelEintraege(stapelBei(features.features, coordinates));
      if (stack.length === 0) return false;
      show(stack, coordinates, offset, AUSWAHL_MARKER_RADIUS);
      return true;
    },
  };
}
