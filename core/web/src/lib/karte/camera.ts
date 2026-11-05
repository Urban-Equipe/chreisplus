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

const PITCH: Record<CameraContext, Record<CameraWidth, number>> = {
  streifen: { breit: 62, schmal: 55 },
  vollbild: { breit: 45, schmal: 38 },
  "hero-start": { breit: 52, schmal: 50 },
  "hero-kreis": { breit: 58, schmal: 55 },
};

const PADDING: Record<CameraContext, Record<CameraWidth, CameraPadding>> = {
  streifen: {
    // Fade ends at 246 / 262. The 9px pin radius must sit below that line.
    breit: { top: 255, right: 24, bottom: 24, left: 24 },
    schmal: { top: 271, right: 24, bottom: 24, left: 24 },
  },
  vollbild: {
    breit: { top: 290, right: 160, bottom: 230, left: 160 },
    schmal: { top: 230, right: 50, bottom: 190, left: 50 },
  },
  "hero-start": {
    breit: { top: 170, right: 0, bottom: 0, left: 760 },
    schmal: { top: 230, right: 0, bottom: 0, left: 0 },
  },
  "hero-kreis": {
    // Right padding keeps the eastern Quartiere (Leimbach) inside the frame.
    breit: { top: 170, right: 48, bottom: 0, left: 760 },
    schmal: { top: 230, right: 0, bottom: 0, left: 0 },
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
  options?: { reducedMotion?: boolean; flat?: boolean },
): { bearing: number; pitch: number; padding: CameraPadding } {
  const bearing = bearingFor(area, context, width, config);
  const reducedMotion = options?.reducedMotion ?? false;
  const flat = options?.flat ?? false;
  const pitch = reducedMotion || flat ? 0 : PITCH[context][width];
  return { bearing, pitch, padding: { ...PADDING[context][width] } };
}
