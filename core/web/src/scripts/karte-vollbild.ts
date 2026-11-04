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
  cameraForBounds(
    bounds: unknown,
    options: VollbildCamera & { maxZoom: number },
  ): { bearing?: number; pitch?: number } | null | undefined;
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

export function setMapGestures(map: VollbildGestureMap, on: boolean): void {
  for (const name of VOLLBILD_GESTURES) {
    if (on) map[name].enable();
    else map[name].disable();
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
  toggleGestures: boolean;
  reducedMotion: () => boolean;
}): { isOpen(): boolean; frame(animate: boolean): void } {
  const { win, wrap, container, button, map } = args;
  let open = false;
  let savedScroll = 0;
  let scrollLocked = false;
  let previousTab: string | null = null;
  let framing = false;

  function frame(animate: boolean): void {
    if (framing) return;
    if (map.loaded && !map.loaded()) return;
    framing = true;
    try {
      map.resize();
      const camera = args.cameraFor(open ? "vollbild" : "streifen");
      const area = args.bounds();
      let target: object = camera;
      if (area) {
        const fitted = map.cameraForBounds(area, { ...camera, maxZoom: 15 });
        if (fitted) target = fitted;
      }
      if (animate && !args.reducedMotion()) map.easeTo(target);
      else map.jumpTo(target);
    } finally {
      framing = false;
    }
  }

  function apply(next: boolean, animate: boolean): void {
    if (next === open) return;
    open = next;
    if (next) {
      if (!scrollLocked) {
        savedScroll = win.scrollY;
        scrollLocked = true;
      }
      wrap.classList.add("karte-wrap--vollbild");
      container.setAttribute("data-karte-vollbild", "true");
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
