export type ExclusionRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export const FIREWORK_EXCLUSION_PAD = 48;

export function isPointInExclusionRect(
  x: number,
  y: number,
  rect: ExclusionRect,
  pad = FIREWORK_EXCLUSION_PAD,
): boolean {
  return (
    x >= rect.left - pad &&
    x <= rect.left + rect.width + pad &&
    y >= rect.top - pad &&
    y <= rect.top + rect.height + pad
  );
}

/** Picks a firework burst target outside the padded Buddha portrait bounds, or null if no safe zone exists. */
export function pickSafeFireworkTarget(
  width: number,
  height: number,
  exclusionRect: ExclusionRect | null,
  rand: () => number,
  preferred?: { fx?: number; fy?: number },
  pad = FIREWORK_EXCLUSION_PAD,
): { x: number; y: number } | null {
  if (typeof preferred?.fx === 'number' && typeof preferred?.fy === 'number') {
    const px = width * preferred.fx;
    const py = height * preferred.fy;
    if (!exclusionRect || !isPointInExclusionRect(px, py, exclusionRect, pad)) {
      return { x: px, y: py };
    }
  }

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const x = width * (0.06 + rand() * 0.88);
    const y = height * (0.06 + rand() * 0.72);
    if (!exclusionRect || !isPointInExclusionRect(x, y, exclusionRect, pad)) {
      return { x, y };
    }
  }

  if (!exclusionRect) return null;

  // Fallback: sample deterministically from visible sky margins outside the padded rect.
  const minX = 0.06 * width;
  const maxX = 0.94 * width;
  const minY = 0.06 * height;
  const maxY = 0.78 * height;
  const zones: Array<{ x0: number; x1: number; y0: number; y1: number }> = [
    { x0: minX, x1: maxX, y0: minY, y1: exclusionRect.top - pad },
    { x0: minX, x1: exclusionRect.left - pad, y0: minY, y1: maxY },
    { x0: exclusionRect.left + exclusionRect.width + pad, x1: maxX, y0: minY, y1: maxY },
    { x0: minX, x1: maxX, y0: exclusionRect.top + exclusionRect.height + pad, y1: maxY },
  ].filter((z) => z.x1 > z.x0 + 8 && z.y1 > z.y0 + 8);

  if (!zones.length) return null;
  const zone = zones[Math.floor(rand() * zones.length)];
  return {
    x: zone.x0 + rand() * (zone.x1 - zone.x0),
    y: zone.y0 + rand() * (zone.y1 - zone.y0),
  };
}
