export type PopupEntry = { href: string; titel: string };

type RenderedPin = {
  type?: string;
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown> | null;
};

export function popupEntries(
  features: readonly RenderedPin[] | undefined,
): PopupEntry[] {
  if (!features) return [];
  return features.flatMap((feature) => {
    if (feature.geometry?.type !== "Point") return [];
    const href = feature.properties?.href;
    const titel = feature.properties?.titel;
    return typeof href === "string" && typeof titel === "string"
      ? [{ href, titel }]
      : [];
  });
}
