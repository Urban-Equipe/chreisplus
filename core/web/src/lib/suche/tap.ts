const TAP_SLOP_PX = 10;

/** A finger that travels farther than this is scrolling, not choosing a filter. */
export function movedPastTap(
  startX: number,
  startY: number,
  x: number,
  y: number,
): boolean {
  const dx = x - startX;
  const dy = y - startY;
  return dx * dx + dy * dy > TAP_SLOP_PX * TAP_SLOP_PX;
}
