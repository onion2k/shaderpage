// The garden's script side (plans/dissolve-ink-garden.md, criterion 19): where the reader lingers the page grows, and it
// never shrinks. The pointer still over a place, or the view still for a while, makes it grow; a fast pointer and a
// moving page make nothing. Pure: a held clock, no page and no GPU.
import { describe, expect, it } from 'vitest';
import {
  createGarden,
  FLOWERS,
  GARDEN_CELL,
  GARDEN_MAX_ROWS,
  READ_MAX,
  gardenGrid,
  MOSS,
  type GardenSettings,
  type GardenView,
} from '../src/effects/garden';

const SETTINGS: GardenSettings = { grows: 20, reading: 0.5 };
/** No growth from reading, so that what the pointer does is all that grows. */
const NO_READ: GardenSettings = { ...SETTINGS, reading: 0 };
const view = (scrollTop = 0, pageHeight = 4000): GardenView => ({
  pageWidth: 1280,
  pageHeight,
  scrollLeft: 0,
  scrollTop,
  viewWidth: 1280,
  viewHeight: 800,
});

/** Runs the garden from `from` to `to` seconds in frames of a sixtieth, calling `each` before every frame. */
function run(
  garden: ReturnType<typeof createGarden>,
  from: number,
  to: number,
  at: (t: number) => GardenView = () => view(),
  settings = SETTINGS,
  each?: (t: number) => void,
) {
  let t = from;
  while (t < to - 1e-9) {
    t = Math.min(to, t + 1 / 60);
    each?.(t);
    garden.plan(t, at(t), settings);
  }
}

describe('the grid', () => {
  it('covers the page in cells of 8 CSS px, and stops at the cap however long the page is', () => {
    expect(gardenGrid(1280, 4000)).toEqual({ cols: 160, rows: 500 });
    expect(gardenGrid(1281, 4001)).toEqual({ cols: 161, rows: 501 });
    expect(gardenGrid(1280, 1e6).rows).toBe(GARDEN_MAX_ROWS);
    expect(GARDEN_CELL).toBe(8);
  });

  it('has at least one cell for a page of no size', () => {
    expect(gardenGrid(0, 0)).toEqual({ cols: 1, rows: 1 });
  });
});

describe('dwelling', () => {
  it('grows flowers where the pointer stays still for the setting’s time, and nothing far away', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    g.point({ x: 400, y: 300 });
    run(g, 0, SETTINGS.grows + 0.2, undefined, NO_READ);
    expect(g.at(400, 300)).toBeGreaterThanOrEqual(FLOWERS);
    expect(g.at(400 + 80, 300)).toBe(0);
    expect(g.at(400, 300 + 2000)).toBe(0);
  });

  it('has not yet reached flowers well before that time', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    g.point({ x: 400, y: 300 });
    run(g, 0, SETTINGS.grows * 0.8, undefined, NO_READ);
    expect(g.at(400, 300)).toBeGreaterThan(MOSS);
    expect(g.at(400, 300)).toBeLessThan(FLOWERS);
  });

  it('grows nothing under a pointer moving faster than the dwell speed', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    // 120 CSS px a second, back and forth along a short line.
    run(g, 0, 10, undefined, NO_READ, (t) => g.point({ x: 400 + 120 * (t % 2 < 1 ? t % 1 : 1 - (t % 1)), y: 300 }));
    expect(g.max()).toBe(0);
  });

  it('grows nothing where the page scrolls under a still pointer', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    g.point({ x: 400, y: 300 });
    run(g, 0, 10, (t) => view(Math.round(t * 60) * 17), NO_READ);
    expect(g.max()).toBe(0);
  });

  it('grows nothing with the pointer gone', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    g.point({ x: 400, y: 300 });
    g.point(null);
    run(g, 0, 10, undefined, NO_READ);
    expect(g.max()).toBe(0);
  });

  it('grows where the pointer is on the page, not in the view: the scroll is added', () => {
    const g = createGarden();
    g.plan(0, view(1000), NO_READ);
    g.point({ x: 400, y: 300 });
    run(g, 0, 10, () => view(1000), NO_READ);
    expect(g.at(400, 1300)).toBeGreaterThan(0);
    expect(g.at(400, 300)).toBe(0);
  });
});

describe('reading', () => {
  it('grows moss across the middle third of a still view, at the setting’s share of the dwell rate', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    run(g, 0, 30);
    expect(g.at(640, 400)).toBeGreaterThanOrEqual(MOSS);
    expect(g.at(640, 100)).toBe(0);
    expect(g.at(640, 700)).toBe(0);
  });

  it('grows no place past READ_MAX by reading alone, however long, so only a resting pointer or a click grows flowers', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    run(g, 0, 300, undefined, { grows: 5, reading: 1 });
    expect(g.at(640, 400)).toBeCloseTo(READ_MAX, 6);
    expect(READ_MAX).toBeLessThan(FLOWERS);
    // A pointer resting there takes it on past the ceiling.
    g.point({ x: 640, y: 400 });
    run(g, 300, 310, undefined, { grows: 5, reading: 1 });
    expect(g.at(640, 400)).toBe(1);
  });

  it('waits for the view to be still for a second', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    run(g, 0, 0.9);
    expect(g.max()).toBe(0);
  });

  it('grows nothing while the page scrolls at 17 px a frame', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    run(g, 0, 30, (t) => view(Math.round(t * 60) * 17, 40_000));
    expect(g.max()).toBe(0);
  });

  it('grows nothing with the setting at 0', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    run(g, 0, 30, undefined, { ...SETTINGS, reading: 0 });
    expect(g.max()).toBe(0);
  });
});

describe('a seed', () => {
  it('grows to flowers within 5 s of a click, with the pointer gone', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    g.seed({ x: 900, y: 600 }, 0);
    g.point(null);
    run(g, 0, 5, undefined, NO_READ);
    expect(g.at(900, 600)).toBeGreaterThanOrEqual(FLOWERS);
    expect(g.at(900 + 60, 600)).toBe(0);
  });
});

describe('what always holds', () => {
  it('keeps every cell in 0..1, and no cell ever falls', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    g.point({ x: 200, y: 200 });
    let before = g.values().slice();
    for (let second = 0; second < 120; second++) {
      if (second === 40) g.seed({ x: 210, y: 205 }, second);
      if (second === 60) g.point({ x: 800, y: 500 });
      run(g, second, second + 1, () => view(second > 90 ? 600 : 0), { grows: 5, reading: 1 });
      const now = g.values();
      let fell = 0;
      let over = 0;
      for (let i = 0; i < now.length; i++) {
        if (now[i] < before[i]) fell++;
        if (now[i] > 1 || now[i] < 0) over++;
      }
      expect({ second, fell, over }).toEqual({ second, fell: 0, over: 0 });
      before = now.slice();
    }
    expect(g.max()).toBe(1);
  });

  it('keeps what grew, at its page place, when the page grows longer', () => {
    const g = createGarden();
    g.plan(0, view(), SETTINGS);
    g.point({ x: 400, y: 300 });
    run(g, 0, 10, undefined, NO_READ);
    const grown = g.at(400, 300);
    expect(grown).toBeGreaterThan(0);
    g.point(null);
    g.plan(10.1, view(0, 6000), NO_READ);
    expect(g.at(400, 300)).toBe(grown);
    expect(g.grid().rows).toBe(750);
  });

  it('is the same garden for the same run, every time', () => {
    const once = () => {
      const g = createGarden();
      g.plan(0, view(), SETTINGS);
      g.point({ x: 333, y: 222 });
      run(g, 0, 12, (t) => view(t > 6 ? 100 : 0));
      return Array.from(g.values());
    };
    expect(once()).toEqual(once());
  });
});

describe('the plan handed to the GPU', () => {
  it('says which rows changed, as bytes, and none when nothing grew', () => {
    const g = createGarden();
    let plan = g.plan(0, view(), NO_READ);
    // The first plan is the whole grid, so that a GPU module made now has all of it.
    expect(plan.dirty).toEqual([0, 500]);
    plan = g.plan(1, view(), NO_READ);
    expect(plan.dirty).toBeNull();
    g.point({ x: 400, y: 300 });
    plan = g.plan(2, view(), NO_READ);
    expect(plan.dirty).not.toBeNull();
    const [from, to] = plan.dirty ?? [0, 0];
    expect(from).toBeLessThanOrEqual(Math.floor(300 / GARDEN_CELL));
    expect(to).toBeGreaterThan(Math.floor(300 / GARDEN_CELL));
    expect(plan.cells.length).toBe(plan.cols * plan.rows);
    expect(plan.cells[Math.floor(300 / 8) * plan.cols + 50]).toBeGreaterThan(0);
  });

  it('hands the whole grid again when asked, for a GPU module made afresh', () => {
    const g = createGarden();
    g.plan(0, view(), NO_READ);
    expect(g.plan(1, view(), NO_READ).dirty).toBeNull();
    g.again();
    expect(g.plan(2, view(), NO_READ).dirty).toEqual([0, 500]);
  });
});
