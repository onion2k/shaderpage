// A short record of how long the page's own script ran: the `paint` handler (hand the page to the GPU, draw) and the
// loop's tick (decide, draw). The gap between frames is the screen's pace and says nothing about the work, so the perf
// gate reads this instead. Kept to the last few hundred entries so that a page left open grows nothing. No DOM.

/** How many entries are kept. A scene of 120 frames makes at most about 250. */
export const TIMINGS_KEPT = 600;

export type WorkKind = 'paint' | 'tick';

export interface Work {
  kind: WorkKind;
  /** `performance.now()` when it began, in milliseconds. */
  at: number;
  /** Milliseconds it took. */
  ms: number;
}

export function createTimings(limit = TIMINGS_KEPT) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`a timing record cannot keep ${limit} entries`);
  const entries: Work[] = [];
  return {
    record(kind: WorkKind, at: number, ms: number): void {
      entries.push({ kind, at, ms });
      if (entries.length > limit) entries.splice(0, entries.length - limit);
    },
    /** A copy, oldest first. */
    list: (): Work[] => entries.slice(),
    clear(): void {
      entries.length = 0;
    },
  };
}

/**
 * Milliseconds of work in each animation frame: an entry belongs to the frame whose start is the last one at or
 * before it. `frameStarts` is ascending; `end` closes the last frame. A frame in which nothing ran is 0.
 */
export function perFrame(work: readonly Work[], frameStarts: readonly number[], end: number): number[] {
  const sums = frameStarts.map(() => 0);
  for (const w of work) {
    if (w.at < (frameStarts[0] ?? Infinity) || w.at >= end) continue;
    let lo = 0;
    let hi = frameStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (frameStarts[mid] <= w.at) lo = mid;
      else hi = mid - 1;
    }
    sums[lo] += w.ms;
  }
  return sums;
}
