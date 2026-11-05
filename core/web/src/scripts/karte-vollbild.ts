import type { CameraPadding } from "../lib/karte/camera";
import type { EntityTypeKey } from "../lib/theme/types";

export const VOLLBILD_GESTURES = [
  "dragPan",
  "scrollZoom",
  "touchZoomRotate",
  "keyboard",
  "doubleClickZoom",
  "boxZoom",
  "dragRotate",
  "touchPitch",
] as const;

export type VollbildGesture = (typeof VOLLBILD_GESTURES)[number];

export type VollbildGestureMap = Record<
  VollbildGesture,
  { enable(): void; disable(): void }
>;

type VollbildCamera = {
  bearing: number;
  pitch: number;
  padding: CameraPadding;
};

export type VollbildMap = VollbildGestureMap & {
  resize(): void;
  loaded?(): boolean;
  getZoom?(): number;
  getPadding?(): {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
  };
  /** Target camera for a fit, without moving. Closing uses it so the zoom floor is the animation's end. */
  cameraForBounds?(
    bounds: unknown,
    options: VollbildCamera & { maxZoom: number },
  ): { center?: unknown; zoom?: number } | null | undefined;
  fitBounds(
    bounds: unknown,
    options: VollbildCamera & { maxZoom: number; duration: number },
  ): void;
  easeTo(camera: object): void;
  jumpTo(camera: object): void;
};

/**
 * A pin card (`id`) or the Ort-Karte of a place (`ort`, the key of the features).
 * An ort ref from a tap also says which marker was hit. The URL never carries
 * `type`, `radius`, or `marker`; a ref read from it has none of them.
 */
export type AuswahlRef =
  | { kind: "pin"; id: string }
  | {
      kind: "ort";
      ort: string;
      type?: EntityTypeKey | null;
      radius?: "pin" | "stapel";
      /** Feature to paint. A pin id or a cluster id. Not written to the URL. */
      marker?: { source: string; id: string | number };
    };

const ORT_PREFIX = "ort-";

/** The `auswahl` value: the entity id of a pin, or `ort-` plus the ort key. */
export function auswahlValue(ref: AuswahlRef): string {
  return ref.kind === "ort" ? `${ORT_PREFIX}${ref.ort}` : ref.id;
}

export function parseAuswahl(value: string | null): AuswahlRef | null {
  if (value === null || value === "") return null;
  if (value.startsWith(ORT_PREFIX)) {
    const ort = value.slice(ORT_PREFIX.length);
    return ort === "" ? null : { kind: "ort", ort };
  }
  return { kind: "pin", id: value };
}

export function readAuswahl(href: string): AuswahlRef | null {
  return parseAuswahl(
    new URL(href, "http://local").searchParams.get("auswahl"),
  );
}

export function sameAuswahl(a: AuswahlRef | null, b: AuswahlRef | null) {
  if (a === null || b === null) return a === b;
  return auswahlValue(a) === auswahlValue(b);
}

/** Sets or drops `auswahl`. URLSearchParams does the encoding, `geo:…` included. */
export function withAuswahlParam(href: string, ref: AuswahlRef | null): string {
  const url = new URL(href, "http://local");
  if (ref) url.searchParams.set("auswahl", auswahlValue(ref));
  else url.searchParams.delete("auswahl");
  return `${url.pathname}${url.search}${url.hash}`;
}

export function withKarteVollParam(href: string, open: boolean): string {
  const url = new URL(href, "http://local");
  if (open) url.searchParams.set("karte", "voll");
  else {
    url.searchParams.delete("karte");
    // why: a card only exists on the fullscreen map, so the URL loses it with the map.
    url.searchParams.delete("auswahl");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function hrefOpensKarteVoll(href: string): boolean {
  return new URL(href, "http://local").searchParams.get("karte") === "voll";
}

/** A null fit means the canvas cannot hold the padding yet. Retry even if the wrap is already tall. */
export function needsFullscreenRefit(
  fitted: object | null | undefined,
): boolean {
  return fitted === null || fitted === undefined;
}

export type LngLatBox = [[number, number], [number, number]];

function boxOf(
  points: ReadonlyArray<readonly [number, number]>,
): LngLatBox | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lon, lat] of points) {
    if (lon < west) west = lon;
    if (lat < south) south = lat;
    if (lon > east) east = lon;
    if (lat > north) north = lat;
  }
  if (!Number.isFinite(west)) return null;
  return [
    [west, south],
    [east, north],
  ];
}

function insideBox(box: LngLatBox, lon: number, lat: number): boolean {
  const [[west, south], [east, north]] = box;
  return lon >= west && lon <= east && lat >= south && lat <= north;
}

/**
 * Fullscreen frames the filtered Kreis. A hero passes that polygon as
 * `kreisBounds`. A filtered strip passes the drawn outline. With neither,
 * only pins inside the zoom-out city count, so a point near 47.948° N
 * stays out of the opening camera.
 */
export function fullscreenFrameBounds(args: {
  kreisBounds: LngLatBox | null;
  outlineBounds: LngLatBox | null;
  pins: ReadonlyArray<readonly [number, number]>;
  city: LngLatBox | null;
}): LngLatBox | null {
  if (args.kreisBounds) return args.kreisBounds;
  if (args.outlineBounds) return args.outlineBounds;
  const city = args.city;
  const pins = city
    ? args.pins.filter(([lon, lat]) => insideBox(city, lon, lat))
    : args.pins;
  return boxOf(pins);
}

function visitCoordinates(
  value: unknown,
  into: (lon: number, lat: number) => void,
): void {
  if (!Array.isArray(value)) return;
  if (typeof value[0] === "number" && typeof value[1] === "number") {
    into(value[0], value[1]);
    return;
  }
  for (const child of value) visitCoordinates(child, into);
}

/** Bounds of an embedded Kreis or Quartier outline. The city embed is empty. */
export function featureCollectionBounds(collection: {
  features?: unknown[];
}): LngLatBox | null {
  const points: Array<[number, number]> = [];
  for (const feature of collection.features ?? []) {
    if (feature === null || typeof feature !== "object") continue;
    const geometry = (feature as { geometry?: { coordinates?: unknown } })
      .geometry;
    visitCoordinates(geometry?.coordinates, (lon, lat) => {
      points.push([lon, lat]);
    });
  }
  return boxOf(points);
}

/** Pin sources added during load make loaded() false until the next idle. */
export function fullscreenFrameShouldWait(map: {
  loaded?: () => boolean;
}): boolean {
  return typeof map.loaded === "function" && !map.loaded();
}

export function setMapGestures(map: VollbildGestureMap, on: boolean): void {
  for (const name of VOLLBILD_GESTURES) {
    if (on) map[name].enable();
    else map[name].disable();
  }
}

/** Fullscreen stays at 15. Closing restores the strip, which fits up to 16. */
export function vollbildFitMaxZoom(open: boolean): number {
  return open ? 15 : 16;
}

/** Visible label is “2D”. The rest names the action that aria-pressed will take. */
export function neigungToggleName(flat: boolean): string {
  return flat ? "2D, Neigung einschalten" : "2D, Neigung ausschalten";
}

/** Covered page regions leave the tab order while the map fills the viewport. */
export const FULLSCREEN_COVERED_SELECTOR =
  "[data-karte-liste], [data-karte-zurueck], .abo-panel, .site-fuss, .activity-day, .kreis-more, .highlight";

type InertHost = {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
};

export function setCoveredInert(
  elements: Iterable<InertHost>,
  open: boolean,
): void {
  for (const el of elements) {
    if (open) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
  }
}

/**
 * A tap on a closed strip or hero opens the fullscreen map with the selection.
 * Fullscreen and the plain map show the card, or the typed popup without one.
 */
export function pinClickAction(args: {
  strip: boolean;
  fullscreen: boolean;
  hasCardTarget: boolean;
}): "vollbild" | "card" | "popup" {
  if (args.strip && !args.fullscreen) return "vollbild";
  if (args.fullscreen || !args.hasCardTarget) return "popup";
  return "card";
}

/** A closed strip ignores a mixed cluster. A stack still opens the Ort-Karte. */
export function clusterHoverPointer(args: {
  action: "vollbild" | "card" | "popup";
  stack: boolean;
}): boolean {
  if (args.action !== "vollbild") return true;
  return args.stack;
}

function setToggleLabel(button: HTMLElement, open: boolean): void {
  const label = open ? "Karte verkleinern" : "Karte vergrössern";
  const text = [...button.childNodes].find(
    (node) =>
      node.nodeType === Node.TEXT_NODE &&
      (node.textContent ?? "").trim() !== "",
  );
  if (text) text.textContent = ` ${label}`;
  else button.append(` ${label}`);
}

/** A downward swipe closes a card on a narrow screen, from 60px of travel. */
export const SWIPE_CLOSE_PX = 60;
export const NARROW_QUERY = "(max-width: 63.999rem)";

export function swipeClosesAuswahl(args: {
  dy: number;
  narrow: boolean;
}): boolean {
  return args.narrow && args.dy >= SWIPE_CLOSE_PX;
}

/** Touch only. `ignore` lets a scrolling list inside the card keep its own swipe. */
export function bindSwipeDown(
  el: HTMLElement,
  args: {
    narrow: () => boolean;
    onSwipe: () => void;
    ignore?: (target: EventTarget | null) => boolean;
  },
): void {
  let startY: number | null = null;
  el.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.touches[0];
      startY =
        event.touches.length === 1 &&
        touch !== undefined &&
        !args.ignore?.(event.target)
          ? touch.clientY
          : null;
    },
    { passive: true },
  );
  el.addEventListener("touchend", (event) => {
    const touch = event.changedTouches[0];
    const from = startY;
    startY = null;
    if (from === null || touch === undefined) return;
    if (
      swipeClosesAuswahl({ dy: touch.clientY - from, narrow: args.narrow() })
    ) {
      args.onSwipe();
    }
  });
  el.addEventListener("touchcancel", () => {
    startY = null;
  });
}

type ClickMap = {
  on(type: "click", listener: (event: { point: unknown }) => void): unknown;
  getLayer(id: string): unknown;
  queryRenderedFeatures(
    point: unknown,
    options: { layers: string[] },
  ): unknown[];
};

/** A click on bare map closes the card. A click on a pin or cluster does not. */
export function bindLeereKarteSchliesst(args: {
  map: ClickMap;
  layerIds: readonly string[];
  cardOpen: () => boolean;
  dismiss: () => void;
  /** Drop hits that must not keep the card open, such as an unselected halo. */
  hitKeepsCard?: (feature: unknown) => boolean;
}): void {
  const { map } = args;
  const keeps = args.hitKeepsCard ?? (() => true);
  map.on("click", (event) => {
    if (!args.cardOpen()) return;
    // Layers are added on load. A missing id makes the query throw.
    const layers = args.layerIds.filter((id) => map.getLayer(id));
    if (
      layers.length > 0 &&
      map.queryRenderedFeatures(event.point, { layers }).some(keeps)
    ) {
      return;
    }
    args.dismiss();
  });
}

export type VollbildHandle = {
  isOpen(): boolean;
  frame(animate: boolean): void;
  /** The selection the URL and the cards stand for. */
  auswahl(): AuswahlRef | null;
  /** Opens the fullscreen map if needed, writes the URL and shows the card. */
  selectAuswahl(ref: AuswahlRef): void;
  /** Closes the card, the fullscreen map stays. Back does the same. */
  closeAuswahl(): void;
};

type VollbildState = {
  karteVoll?: boolean;
  /** Entries pushed on top of the closed page. 0: none to go back to. */
  tief?: number;
  /** This entry holds a card that an earlier entry did not. */
  auswahl?: boolean;
};

export function bindKarteVollbild(args: {
  win: Window;
  wrap: HTMLElement;
  container: HTMLElement;
  button: HTMLButtonElement;
  map: VollbildMap;
  cameraFor: (context: "streifen" | "vollbild") => VollbildCamera;
  bounds: () => unknown;
  /** Closed-strip zoom. Higher than the fit means the city floor. */
  closedZoom?: (fittedZoom: number) => number;
  onOpenChange?: (open: boolean) => void;
  toggleGestures: boolean;
  reducedMotion: () => boolean;
  /** Show the card of `ref`, or close the cards on null. The map is framed by now. */
  onAuswahl?: (ref: AuswahlRef | null) => void;
}): VollbildHandle {
  const { win, wrap, container, button, map } = args;
  let open = false;
  let savedScroll = 0;
  let scrollLocked = false;
  let previousTab: string | null = null;
  let framing = false;
  let refit = 0;
  let idleWaits = 0;
  let selection: AuswahlRef | null = null;
  let awaitingFrame = false;
  let framed: Array<() => void> = [];
  /** Steps already sent to history, one entry per call, dropped as each popstate lands. */
  const pendingHistory: number[] = [];

  /** The card sits on projected pixels, so it waits for the fullscreen fit. */
  function whenFramed(run: () => void): void {
    if (awaitingFrame) framed.push(run);
    else run();
  }

  function flushFramed(): void {
    awaitingFrame = false;
    const runs = framed;
    framed = [];
    for (const run of runs) run();
  }

  function showSelection(): void {
    const ref = selection;
    if (ref === null) return;
    whenFramed(() => {
      if (open && selection !== null && sameAuswahl(selection, ref)) {
        args.onAuswahl?.(ref);
      }
    });
  }

  function hideSelection(): void {
    framed = [];
    selection = null;
    args.onAuswahl?.(null);
  }

  function frame(animate: boolean): void {
    if (framing) return;
    if (fullscreenFrameShouldWait(map)) {
      const listen = map as VollbildMap & {
        once?: (event: "idle", listener: () => void) => void;
      };
      if (idleWaits < 4 && listen.once) {
        idleWaits += 1;
        listen.once("idle", () => {
          frame(false);
        });
        return;
      }
      // Giving up: the card still opens, on whatever the camera has.
      flushFramed();
      return;
    }
    framing = true;
    let settled = false;
    try {
      map.resize();
      const camera = args.cameraFor(open ? "vollbild" : "streifen");
      const area = args.bounds();
      const canvasShort =
        container.getBoundingClientRect().height < win.innerHeight - 1;
      if (
        open &&
        (wrap.getBoundingClientRect().height < win.innerHeight - 1 ||
          canvasShort) &&
        refit < 4
      ) {
        refit += 1;
        wrap.ownerDocument.defaultView?.requestAnimationFrame(() => {
          frame(false);
        });
        return;
      }
      refit = 0;
      const duration = animate && !args.reducedMotion() ? 300 : 0;
      if (area) {
        const maxZoom = vollbildFitMaxZoom(open);
        // cameraForBounds adds the current transform padding on top of the
        // strip padding. Omitting it on easeTo keeps the fullscreen insets.
        const noPadding = { top: 0, right: 0, bottom: 0, left: 0 };
        const currentPadding = open ? undefined : map.getPadding?.();
        if (
          currentPadding &&
          ((currentPadding.top ?? 0) !== 0 ||
            (currentPadding.right ?? 0) !== 0 ||
            (currentPadding.bottom ?? 0) !== 0 ||
            (currentPadding.left ?? 0) !== 0)
        ) {
          map.jumpTo({ padding: noPadding });
        }
        const fitted = open
          ? undefined
          : map.cameraForBounds?.(area, { ...camera, maxZoom });
        const zoom =
          fitted && typeof fitted.zoom === "number"
            ? args.closedZoom?.(fitted.zoom)
            : undefined;
        // The floor has to be the end of the close. The strip padding is
        // already in the center, so the transform padding goes to zero.
        if (
          fitted &&
          typeof fitted.zoom === "number" &&
          zoom !== undefined &&
          zoom > fitted.zoom
        ) {
          const target = {
            center: fitted.center,
            zoom,
            bearing: camera.bearing,
            pitch: camera.pitch,
            padding: noPadding,
          };
          if (duration > 0) map.easeTo({ ...target, duration });
          else map.jumpTo(target);
        } else {
          map.fitBounds(area, { ...camera, maxZoom, duration });
          if (!open && args.closedZoom && map.getZoom) {
            const raised = args.closedZoom(map.getZoom());
            if (raised > map.getZoom()) map.jumpTo({ zoom: raised });
          }
        }
        settled = true;
        return;
      }
      if (duration > 0) map.easeTo(camera);
      else map.jumpTo(camera);
      settled = true;
    } finally {
      framing = false;
      if (settled) flushFramed();
    }
  }

  function apply(next: boolean, animate: boolean): void {
    if (next === open) return;
    open = next;
    setCoveredInert(
      win.document.querySelectorAll(FULLSCREEN_COVERED_SELECTOR),
      open,
    );
    if (next) {
      if (!scrollLocked) {
        savedScroll = win.scrollY;
        scrollLocked = true;
      }
      wrap.classList.add("karte-wrap--vollbild");
      container.setAttribute("data-karte-vollbild", "true");
      // The limit uses the fullscreen canvas. Setting it on the closed strip clamps that camera.
      args.onOpenChange?.(true);
      setToggleLabel(button, true);
      if (args.toggleGestures) setMapGestures(map, true);
      // The page script sets tabindex 0 after mount. Remember that, then
      // take the container out of tab order once the script has run.
      previousTab = container.getAttribute("tabindex") ?? "0";
      const focusMap = () => {
        container.tabIndex = -1;
        container.focus({ preventScroll: true });
      };
      awaitingFrame = true;
      showSelection();
      focusMap();
      frame(animate);
      win.queueMicrotask(() => {
        // The card takes focus itself once it is up. Do not pull it back.
        if (open && selection === null) focusMap();
      });
      return;
    }
    args.onOpenChange?.(false);
    awaitingFrame = false;
    hideSelection();
    wrap.classList.remove("karte-wrap--vollbild");
    container.removeAttribute("data-karte-vollbild");
    setToggleLabel(button, false);
    if (args.toggleGestures) setMapGestures(map, false);
    if (previousTab === null) container.removeAttribute("tabindex");
    else container.setAttribute("tabindex", previousTab);
    frame(animate);
    if (scrollLocked) {
      scrollLocked = false;
      win.scrollTo(0, savedScroll);
    }
    button.focus({ preventScroll: true });
  }

  function historyState(): VollbildState {
    return (win.history.state as VollbildState | null) ?? {};
  }

  /** How many entries sit between here and the closed page. */
  function depth(): number {
    const state = historyState();
    return state.tief ?? (state.karteVoll === true ? 1 : 0);
  }

  function pendingSteps(): number {
    let sum = 0;
    for (const steps of pendingHistory) sum += steps;
    return sum;
  }

  /** history.back is async. A second close must not count those steps again. */
  function requestHistory(steps: number): void {
    pendingHistory.push(steps);
    if (steps === 1) win.history.back();
    else win.history.go(-steps);
  }

  function openFromUi(): void {
    if (!hrefOpensKarteVoll(win.location.href)) {
      win.history.pushState(
        { karteVoll: true, tief: 1 } satisfies VollbildState,
        "",
        withKarteVollParam(win.location.href, true),
      );
    }
    apply(true, true);
  }

  function closeFromUi(): void {
    const steps = depth() - pendingSteps();
    if (steps > 0) {
      requestHistory(steps);
      return;
    }
    if (pendingHistory.length > 0) return;
    win.history.replaceState(
      win.history.state,
      "",
      withKarteVollParam(win.location.href, false),
    );
    apply(false, true);
  }

  function selectAuswahl(ref: AuswahlRef): void {
    if (sameAuswahl(selection, ref) && open) return;
    const wasOpen = open;
    const before = depth();
    const cardOpen = selection !== null;
    selection = ref;
    if (!wasOpen && !hrefOpensKarteVoll(win.location.href)) {
      win.history.pushState(
        { karteVoll: true, tief: 1 } satisfies VollbildState,
        "",
        withKarteVollParam(win.location.href, true),
      );
    }
    const url = withAuswahlParam(win.location.href, ref);
    if (cardOpen) {
      // Another marker replaces the card, so one Back still closes it.
      win.history.replaceState(win.history.state, "", url);
    } else {
      const base = wasOpen ? before : 1;
      win.history.pushState(
        {
          karteVoll: true,
          tief: base === 0 ? 0 : base + 1,
          auswahl: true,
        } satisfies VollbildState,
        "",
        url,
      );
    }
    if (wasOpen) showSelection();
    else apply(true, false);
  }

  function closeAuswahl(): void {
    if (selection === null) return;
    const pushed = historyState().auswahl === true;
    hideSelection();
    if (open) container.focus({ preventScroll: true });
    if (pushed) {
      if (pendingHistory.length === 0) requestHistory(1);
      return;
    }
    win.history.replaceState(
      win.history.state,
      "",
      withAuswahlParam(win.location.href, null),
    );
  }

  button.addEventListener("click", () => {
    if (open) closeFromUi();
    else openFromUi();
  });
  win.addEventListener("popstate", () => {
    pendingHistory.shift();
    const next = hrefOpensKarteVoll(win.location.href);
    const ref = next ? readAuswahl(win.location.href) : null;
    if (next === open) {
      if (sameAuswahl(selection, ref)) return;
      if (ref === null) {
        hideSelection();
        container.focus({ preventScroll: true });
      } else {
        selection = ref;
        showSelection();
      }
      return;
    }
    // A card in the URL opens with the map, so set it before the map opens.
    if (next) selection = ref;
    apply(next, ref === null);
  });
  win.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !open) return;
    if (win.document.querySelector("dialog[open]")) return;
    event.preventDefault();
    // Escape closes the card first and leaves the fullscreen map open.
    if (selection !== null) closeAuswahl();
    else closeFromUi();
  });
  if (hrefOpensKarteVoll(win.location.href)) {
    selection = readAuswahl(win.location.href);
    apply(true, false);
  }

  return {
    isOpen: () => open,
    frame,
    auswahl: () => selection,
    selectAuswahl,
    closeAuswahl,
  };
}
