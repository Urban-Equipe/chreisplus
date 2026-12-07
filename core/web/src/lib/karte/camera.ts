export type CameraBearing = { breit: number; schmal: number };
export type CameraConfig = {
  stadt: CameraBearing | null;
  kreis: Map<number, CameraBearing>;
  kreisByQuartier?: ReadonlyMap<string, number>;
};
export type CameraPadding = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

type CameraContext = "streifen" | "vollbild" | "hero-start" | "hero-kreis";
type CameraWidth = "breit" | "schmal";

/**
 * One tilt for every map: 30° wide, 20° narrow. Full screen keeps 30° on both,
 * the 2D toggle flattens it. Steeper tilts squeezed the pins into a band.
 */
const PITCH: Record<CameraContext, Record<CameraWidth, number>> = {
  streifen: { breit: 30, schmal: 20 },
  vollbild: { breit: 30, schmal: 30 },
  "hero-start": { breit: 30, schmal: 20 },
  "hero-kreis": { breit: 30, schmal: 20 },
};

/** Space between a pin and whatever covers the map: fade, buttons, edge. */
export const PIN_MARGIN = 12;

/** The 44px button row at 16px from the bottom, plus the pin margin. */
const BUTTON_ROW = 44 + 16 + PIN_MARGIN;

/**
 * The free area of each map: what no text, fade or button covers. The pins
 * are fitted into it. A measured fade (`fadePx`) raises the top edge, and a
 * bar over the bottom of the map (`coverBottomPx`) raises the bottom edge.
 */
const PADDING: Record<CameraContext, Record<CameraWidth, CameraPadding>> = {
  streifen: {
    breit: { top: 24, right: 24, bottom: BUTTON_ROW, left: 24 },
    schmal: { top: 16, right: 16, bottom: BUTTON_ROW, left: 16 },
  },
  vollbild: {
    // Right: the zoom and 2D column, 44px at 16px from the edge.
    breit: { top: 24, right: 76, bottom: BUTTON_ROW, left: 24 },
    schmal: { top: 16, right: 72, bottom: BUTTON_ROW, left: 16 },
  },
  "hero-start": {
    // Left: the 700px text column and its fade. Top: the header fade.
    breit: { top: 132, right: 24, bottom: 92, left: 760 },
    schmal: { top: 34, right: 16, bottom: BUTTON_ROW, left: 16 },
  },
  "hero-kreis": {
    // Left: the 480px text column and its fade, which ends at 720px.
    breit: { top: 132, right: 48, bottom: 92, left: 732 },
    schmal: { top: 16, right: 16, bottom: BUTTON_ROW, left: 16 },
  },
};

function bearingFor(
  area: { kreis: number | null; quartier?: string | null },
  context: CameraContext,
  width: CameraWidth,
  config: CameraConfig,
): number {
  const fromQuartier =
    area.quartier != null && area.quartier !== ""
      ? config.kreisByQuartier?.get(area.quartier)
      : undefined;
  const kreis = area.kreis ?? fromQuartier ?? null;
  let source: CameraBearing | null | undefined;
  if (context === "hero-start" || kreis === null) {
    source = config.stadt;
  } else {
    source = config.kreis.get(kreis);
  }
  if (source === null || source === undefined) {
    return 0;
  }
  return source[width];
}

export function cameraFor(
  area: { kreis: number | null; quartier?: string | null },
  context: CameraContext,
  width: CameraWidth,
  config: CameraConfig,
  options?: {
    reducedMotion?: boolean;
    flat?: boolean;
    /** Paper fade over the top of the map, measured from the map's top edge. */
    fadePx?: number;
    /** A bar laid over the bottom of the map, such as the filter bar. */
    coverBottomPx?: number;
  },
): { bearing: number; pitch: number; padding: CameraPadding } {
  const bearing = bearingFor(area, context, width, config);
  const reducedMotion = options?.reducedMotion ?? false;
  const flat = options?.flat ?? false;
  const pitch = reducedMotion || flat ? 0 : PITCH[context][width];
  return {
    bearing,
    pitch,
    padding: freeAreaPadding(PADDING[context][width], options),
  };
}

/** The base padding, its top pushed below a measured fade. */
export function freeAreaPadding(
  base: CameraPadding,
  cover?: { fadePx?: number; coverBottomPx?: number },
): CameraPadding {
  const fade = cover?.fadePx;
  const bottom = Math.max(0, cover?.coverBottomPx ?? 0);
  return {
    top:
      typeof fade === "number" && fade > 0
        ? Math.max(base.top, Math.round(fade) + PIN_MARGIN)
        : base.top,
    right: base.right,
    bottom: base.bottom + Math.round(bottom),
    left: base.left,
  };
}
