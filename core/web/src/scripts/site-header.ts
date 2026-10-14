const DELTA = 8;

export const SITE_HEADER_REVEAL = "site-header:reveal";

export function nextHeaderConcealed(
  concealed: boolean,
  y: number,
  anchor: number,
  stuck: boolean,
  lockedOpen: boolean,
  hold = false,
): { concealed: boolean; anchor: number } {
  if (hold) {
    return { concealed, anchor: y };
  }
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

export function revealHeaderBeforeJump(
  targetTop: number,
  cover: number,
): boolean {
  return targetTop < cover;
}

export function headerStartsConcealed(
  scrollY: number,
  stickLine: number,
  hash: string,
): boolean {
  return scrollY > stickLine || hash === "#woche";
}

export function dropWochePathHash(hash: string): boolean {
  return hash === "#woche";
}
