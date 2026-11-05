import type { CameraPadding } from "../lib/karte/camera";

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
  fitBounds(
    bounds: unknown,
    options: VollbildCamera & { maxZoom: number; duration: number },
  ): void;
  easeTo(camera: object): void;
  jumpTo(camera: object): void;
};

export function withKarteVollParam(href: string, open: boolean): string {
  const url = new URL(href, "http://local");
  if (open) url.searchParams.set("karte", "voll");
  else url.searchParams.delete("karte");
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

/** Closed strip ignores pins. Fullscreen names the type in the popup. */
export function pinClickAction(args: {
  strip: boolean;
  fullscreen: boolean;
  hasCardTarget: boolean;
}): "ignore" | "card" | "popup" {
  if (args.strip && !args.fullscreen) return "ignore";
  if (args.fullscreen || !args.hasCardTarget) return "popup";
  return "card";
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

export function bindKarteVollbild(args: {
  win: Window;
  wrap: HTMLElement;
  container: HTMLElement;
  button: HTMLButtonElement;
  map: VollbildMap;
  cameraFor: (context: "streifen" | "vollbild") => VollbildCamera;
  bounds: () => unknown;
  onOpenChange?: (open: boolean) => void;
  toggleGestures: boolean;
  reducedMotion: () => boolean;
}): { isOpen(): boolean; frame(animate: boolean): void } {
  const { win, wrap, container, button, map } = args;
  let open = false;
  let savedScroll = 0;
  let scrollLocked = false;
  let previousTab: string | null = null;
  let framing = false;
  let refit = 0;
  let idleWaits = 0;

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
      }
      return;
    }
    framing = true;
    try {
      map.resize();
      const camera = args.cameraFor(open ? "vollbild" : "streifen");
      const area = args.bounds();
      if (
        open &&
        wrap.getBoundingClientRect().height < win.innerHeight - 1 &&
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
        map.fitBounds(area, {
          ...camera,
          maxZoom: vollbildFitMaxZoom(open),
          duration,
        });
        return;
      }
      if (duration > 0) map.easeTo(camera);
      else map.jumpTo(camera);
    } finally {
      framing = false;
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
      focusMap();
      frame(animate);
      win.queueMicrotask(() => {
        if (open) focusMap();
      });
      return;
    }
    args.onOpenChange?.(false);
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

  function historyMarksVollbild(): boolean {
    const state = win.history.state as { karteVoll?: boolean } | null;
    return state?.karteVoll === true;
  }

  function openFromUi(): void {
    if (!hrefOpensKarteVoll(win.location.href)) {
      win.history.pushState(
        { karteVoll: true },
        "",
        withKarteVollParam(win.location.href, true),
      );
    }
    apply(true, true);
  }

  function closeFromUi(): void {
    if (historyMarksVollbild()) {
      win.history.back();
      return;
    }
    win.history.replaceState(
      win.history.state,
      "",
      withKarteVollParam(win.location.href, false),
    );
    apply(false, true);
  }

  button.addEventListener("click", () => {
    if (open) closeFromUi();
    else openFromUi();
  });
  win.addEventListener("popstate", () => {
    apply(hrefOpensKarteVoll(win.location.href), true);
  });
  win.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !open) return;
    if (win.document.querySelector("dialog[open]")) return;
    event.preventDefault();
    closeFromUi();
  });
  if (hrefOpensKarteVoll(win.location.href)) apply(true, false);

  return { isOpen: () => open, frame };
}
