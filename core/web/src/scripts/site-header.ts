const DELTA = 8;

export function nextHeaderConcealed(
  concealed: boolean,
  y: number,
  anchor: number,
  stuck: boolean,
  lockedOpen: boolean,
): { concealed: boolean; anchor: number } {
  if (lockedOpen || !stuck) {
    return { concealed: false, anchor: y };
  }
  const dy = y - anchor;
  if (dy > DELTA) {
    return { concealed: true, anchor: y };
  }
  if (dy < -DELTA) {
    return { concealed: false, anchor: y };
  }
  return { concealed, anchor };
}
