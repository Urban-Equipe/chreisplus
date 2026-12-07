import {
  type CameraBearing,
  type CameraConfig,
  type CameraPadding,
  cameraFor,
} from "./camera";

export type KarteLayout = "streifen" | "hero-start" | "hero-kreis" | "locator";
export type KarteLayoutMode = "browse" | "locator" | "area";

function isKarteLayout(value: string): value is KarteLayout {
  return (
    value === "streifen" ||
    value === "hero-start" ||
    value === "hero-kreis" ||
    value === "locator"
  );
}

/** Browse opens as a strip. Area keeps the framed map until the hero replaces it. */
export function resolveKarteLayout(
  mode: KarteLayoutMode,
  layout: string | undefined,
): KarteLayout | null {
  if (layout !== undefined && layout !== "") {
    return isKarteLayout(layout) ? layout : null;
  }
  if (mode === "locator") return "locator";
  if (mode === "browse") return "streifen";
  return null;
}

function isHeroLayout(
  layout: KarteLayout | null,
): layout is "hero-start" | "hero-kreis" {
  return layout === "hero-start" || layout === "hero-kreis";
}

export function kartePinsClickable(layout: KarteLayout | null): boolean {
  return layout !== "streifen" && !isHeroLayout(layout);
}

export function karteShowsNavigationControl(
  layout: KarteLayout | null,
): boolean {
  return layout !== "streifen" && !isHeroLayout(layout);
}

/** Wide from 1024 CSS pixels, the same cutoff as 64rem at a 16px root. */
export function cameraWidthFor(canvasPx: number): "breit" | "schmal" {
  return canvasPx >= 1024 ? "breit" : "schmal";
}

/** MapLibre's default ceiling. Every map stays at or under 30°. */
export const STRIP_MAX_PITCH = 60;

export const STRIP_MAP_GESTURES = {
  interactive: true,
  dragPan: false,
  scrollZoom: false,
  touchZoomRotate: false,
  keyboard: false,
  doubleClickZoom: false,
} as const;

export function vollbildCameraFor(args: {
  kreis: number | null;
  quartier?: string | null;
  canvasPx: number;
  config: CameraConfig;
  reducedMotion: boolean;
  flat?: boolean;
  fadePx?: number;
  coverBottomPx?: number;
}): { bearing: number; pitch: number; padding: CameraPadding } {
  return cameraFor(
    { kreis: args.kreis, quartier: args.quartier },
    "vollbild",
    cameraWidthFor(args.canvasPx),
    args.config,
    {
      reducedMotion: args.reducedMotion,
      flat: args.flat,
      fadePx: args.fadePx,
      coverBottomPx: args.coverBottomPx,
    },
  );
}

export function stripCameraFor(args: {
  kreis: number | null;
  quartier?: string | null;
  canvasPx: number;
  config: CameraConfig;
  reducedMotion: boolean;
  flat?: boolean;
  fadePx?: number;
  coverBottomPx?: number;
}): { bearing: number; pitch: number; padding: CameraPadding } {
  return cameraFor(
    { kreis: args.kreis, quartier: args.quartier },
    "streifen",
    cameraWidthFor(args.canvasPx),
    args.config,
    {
      reducedMotion: args.reducedMotion,
      flat: args.flat,
      fadePx: args.fadePx,
      coverBottomPx: args.coverBottomPx,
    },
  );
}

export function heroCameraFor(args: {
  layout: "hero-start" | "hero-kreis";
  kreis: number | null;
  quartier?: string | null;
  canvasPx: number;
  config: CameraConfig;
  reducedMotion: boolean;
  flat?: boolean;
  fadePx?: number;
  coverBottomPx?: number;
}): { bearing: number; pitch: number; padding: CameraPadding } {
  return cameraFor(
    { kreis: args.kreis, quartier: args.quartier },
    args.layout,
    cameraWidthFor(args.canvasPx),
    args.config,
    {
      reducedMotion: args.reducedMotion,
      flat: args.flat,
      fadePx: args.fadePx,
      coverBottomPx: args.coverBottomPx,
    },
  );
}

export function stripFitBoundsOptions(camera: {
  bearing: number;
  pitch: number;
  padding: CameraPadding;
}): {
  bearing: number;
  pitch: number;
  padding: CameraPadding;
  maxZoom: number;
  duration: number;
} {
  return {
    bearing: camera.bearing,
    pitch: camera.pitch,
    padding: { ...camera.padding },
    maxZoom: 15,
    duration: 0,
  };
}

function bearingEntry(value: unknown): CameraBearing | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const breit = (value as { breit?: unknown }).breit;
  const schmal = (value as { schmal?: unknown }).schmal;
  if (typeof breit !== "number" || typeof schmal !== "number") return null;
  return { breit, schmal };
}

export function cameraConfigFromJson(raw: string | undefined): CameraConfig {
  const empty: CameraConfig = { stadt: null, kreis: new Map() };
  if (raw === undefined || raw === "") return empty;
  try {
    const parsed = JSON.parse(raw) as {
      stadt?: unknown;
      kreis?: unknown;
      quartiere?: unknown;
    };
    const kreis = new Map<number, CameraBearing>();
    if (
      parsed.kreis !== null &&
      typeof parsed.kreis === "object" &&
      !Array.isArray(parsed.kreis)
    ) {
      for (const [key, value] of Object.entries(parsed.kreis)) {
        const id = Number(key);
        const bearing = bearingEntry(value);
        if (Number.isInteger(id) && bearing) kreis.set(id, bearing);
      }
    }
    const kreisByQuartier = new Map<string, number>();
    if (
      parsed.quartiere !== null &&
      typeof parsed.quartiere === "object" &&
      !Array.isArray(parsed.quartiere)
    ) {
      for (const [slug, value] of Object.entries(parsed.quartiere)) {
        if (typeof value === "number" && Number.isInteger(value)) {
          kreisByQuartier.set(slug, value);
        }
      }
    }
    return {
      stadt: bearingEntry(parsed.stadt),
      kreis,
      kreisByQuartier,
    };
  } catch {
    return empty;
  }
}

export function cameraConfigToJson(config: CameraConfig): string {
  const kreis: Record<string, CameraBearing> = {};
  for (const [id, bearing] of config.kreis) kreis[String(id)] = bearing;
  const quartiere: Record<string, number> = {};
  for (const [slug, id] of config.kreisByQuartier ?? []) quartiere[slug] = id;
  return JSON.stringify({ stadt: config.stadt, kreis, quartiere });
}

/** A strip touch scrolls the window. Do not cancel it. */
export function stripForwardsTouchMove(_event: {
  preventDefault(): void;
}): void {}
