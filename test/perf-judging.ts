// How the perf gate reads figures: the centiles it takes, and how a figure is judged against its baseline and its
// budget. Apart from the measuring (smoke/perf.spec.ts), so that a judgement which lets a change through can be seen
// to, with figures handed in, without a browser. No DOM, no clock.

/** The value at a centile by the nearest-rank rule: `percentile(xs, 50)` is the median of an odd-length list. */
export function percentile(values: readonly number[], centile: number): number {
  if (values.length === 0) throw new Error('no values to take a centile of');
  if (!(centile >= 0 && centile <= 100)) throw new Error(`a centile is 0 to 100, not ${centile}`);
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((centile / 100) * sorted.length));
  return sorted[rank - 1];
}

export const median = (values: readonly number[]): number => percentile(values, 50);

export type Verdict = 'slower' | 'faster' | 'within';

/**
 * A figure against its baseline, both ways. `tolerance` is a share of the baseline; `slack` is an absolute amount
 * that is always forgiven, for a figure too small for a share to mean anything (the browser's timer reads in steps
 * of 0.1 ms). Either one covers a change.
 */
export function judge(was: number, now: number, tolerance: number, slack = 0): Verdict {
  const change = now - was;
  if (Math.abs(change) <= slack) return 'within';
  if (change > was * tolerance) return 'slower';
  if (-change > was * tolerance) return 'faster';
  return 'within';
}

/** A figure that must not pass a ceiling, whatever it was before. */
export function overBudget(now: number, budget: number): boolean {
  return now > budget;
}

/** A download may grow to the size measured when its baseline was written plus this share before it fails. */
export const DOWNLOAD_HEADROOM = 0.1;
