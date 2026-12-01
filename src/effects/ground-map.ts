// The ground map's rectangles (plans/ground-map.md): the bands the measure found, in page coordinates, as what the
// ground texture is drawn from: offset by the scroll, culled to the view, in document order, and capped. Pure; the pass
// that draws them is `src/canvas/ground-map.ts`.
import type { Colour } from './colour';

/** The most bands drawn in one view; where more are in it the nearest the top are kept and the rest read as the base ground. */
export const BANDS_MAX = 256;

export interface GroundBand {
  x: number;
  y: number;
  width: number;
  height: number;
  colour: Colour;
}

/** A band in the view: CSS pixels from the canvas's corner, in the colour it is drawn. */
export type GroundRect = GroundBand;

/**
 * The bands that show in the view, as rectangles of it, in the order given (the document's, so that a band inside a band
 * is drawn after it). A band that only touches the view's edge is not in it. Where more than `limit` are in view, the
 * ones whose top is nearest the top of the view are kept (a band that begins above it counts as at the top); the rest
 * are left out, and the order is the document's still.
 */
export function groundRects(
  bands: readonly GroundBand[],
  page: { x: number; y: number },
  view: { width: number; height: number },
  limit = BANDS_MAX,
): GroundRect[] {
  const shown: { rect: GroundRect; index: number; top: number }[] = [];
  bands.forEach((b, index) => {
    const x = b.x - page.x;
    const y = b.y - page.y;
    if (x >= view.width || x + b.width <= 0 || y >= view.height || y + b.height <= 0) return;
    shown.push({ rect: { x, y, width: b.width, height: b.height, colour: b.colour }, index, top: Math.max(0, y) });
  });
  if (shown.length <= limit) return shown.map((s) => s.rect);
  return shown
    .sort((p, q) => p.top - q.top || p.index - q.index)
    .slice(0, limit)
    .sort((p, q) => p.index - q.index)
    .map((s) => s.rect);
}
