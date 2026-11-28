// light.ts: where the godray light is at a moment, and how bright each neon tube is. Both are driven by the clock
// handed in, so every figure here is a function of a number of seconds and nothing else.
import { describe, expect, it } from 'vitest';
import {
  DRIFT_PERIOD,
  NEON_BRIGHTEST,
  NEON_FLICKER,
  NEON_STAGGER,
  godrayLight,
  godrayLightAt,
  neonLevel,
  placeTubes,
  TUBE_OFFSET,
  tubesInView,
} from '../src/effects/light';
import type { Block, Line } from '../src/effects/boxes';

const range = (from: number, to: number, by: number) =>
  Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

describe('godrayLight', () => {
  it('stays near the top of the view and off the edges, at any time', () => {
    for (const t of range(0, 400, 0.7)) {
      const { x, y } = godrayLight(t);
      expect(x, `x at ${t}`).toBeGreaterThanOrEqual(0.15);
      expect(x, `x at ${t}`).toBeLessThanOrEqual(0.85);
      expect(y, `y at ${t}`).toBeGreaterThanOrEqual(0.02);
      expect(y, `y at ${t}`).toBeLessThanOrEqual(0.1);
    }
  });

  it('drifts from side to side: across one period it covers at least 0.4 of the width', () => {
    const xs = range(0, DRIFT_PERIOD, 0.25).map((t) => godrayLight(t).x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(0.4);
  });

  it('drifts slowly and without a jump: under 0.04 of the width in any one second', () => {
    for (const t of range(0, 200, 0.05)) {
      const a = godrayLight(t);
      const b = godrayLight(t + 1);
      expect(Math.abs(b.x - a.x), `at ${t}`).toBeLessThan(0.04);
      expect(Math.abs(b.y - a.y), `at ${t}`).toBeLessThan(0.04);
    }
  });

  it('is the same at the same time, and moves between two times far apart', () => {
    expect(godrayLight(12.5)).toEqual(godrayLight(12.5));
    expect(Math.abs(godrayLight(0).x - godrayLight(DRIFT_PERIOD / 4).x)).toBeGreaterThan(0.1);
  });

  it('is defined before time zero too', () => {
    const { x, y } = godrayLight(-30);
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });
});

describe('godrayLightAt', () => {
  const size = { width: 2560, height: 1600 };

  it('sits at the pointer, as a share of the canvas', () => {
    expect(godrayLightAt(5, { x: 640, y: 400 }, size)).toEqual({ x: 0.25, y: 0.25 });
    expect(godrayLightAt(5, { x: 2560, y: 0 }, size)).toEqual({ x: 1, y: 0 });
  });

  it('does not drift with time while there is a pointer', () => {
    expect(godrayLightAt(0, { x: 1280, y: 800 }, size)).toEqual(godrayLightAt(40, { x: 1280, y: 800 }, size));
  });

  it('drifts as before with no pointer (keyboard only, or the pointer gone)', () => {
    expect(godrayLightAt(12.5, null, size)).toEqual(godrayLight(12.5));
  });

  it('keeps inside the canvas for a pointer reported past its edge', () => {
    expect(godrayLightAt(0, { x: -50, y: 2000 }, size)).toEqual({ x: 0, y: 1 });
  });

  it('is defined for a canvas with no size yet', () => {
    const { x, y } = godrayLightAt(0, { x: 10, y: 10 }, { width: 0, height: 0 });
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });
});

describe('neonLevel', () => {
  it('is out before its turn, and the tubes come on one after another', () => {
    expect(NEON_BRIGHTEST).toBe(1);
    for (let i = 0; i < 6; i++) {
      expect(neonLevel(i, i * NEON_STAGGER - 0.01), `tube ${i} before its turn`).toBe(0);
    }
    // The first time each tube is lit at all comes in order of the tubes.
    const firstLit = (i: number) => range(0, 8, 0.01).find((t) => neonLevel(i, t) > 0);
    const onsets = [0, 1, 2, 3, 4, 5].map(firstLit);
    for (const onset of onsets) expect(onset).toBeDefined();
    for (let i = 1; i < 6; i++) expect(onsets[i] as number, `tube ${i}`).toBeGreaterThan(onsets[i - 1] as number);
  });

  it('flickers while it comes on: dark and bright in the same flicker, ending lit', () => {
    for (let i = 0; i < 6; i++) {
      const start = i * NEON_STAGGER;
      const flicker = range(start, start + NEON_FLICKER, 0.01).map((t) => neonLevel(i, t));
      expect(Math.min(...flicker), `tube ${i} goes dark in its flicker`).toBeLessThan(0.2);
      expect(Math.max(...flicker), `tube ${i} lights in its flicker`).toBeGreaterThan(0.8);
      expect(neonLevel(i, start + NEON_FLICKER + 0.05), `tube ${i} is lit when the flicker ends`).toBeGreaterThan(0.8);
    }
  });

  it('hums once it is on: lit nearly all the time, with a slight wander', () => {
    const levels = range(8, 128, 0.01).map((t) => neonLevel(0, t));
    const lit = levels.filter((l) => l >= 0.85).length / levels.length;
    expect(lit).toBeGreaterThan(0.95);
    const hum = levels.filter((l) => l >= 0.85);
    expect(Math.max(...hum) - Math.min(...hum), 'the hum wanders').toBeGreaterThan(0.02);
    expect(Math.max(...levels)).toBeLessThanOrEqual(NEON_BRIGHTEST);
  });

  it('now and then stutters: a short dip well below the hum, and not often', () => {
    for (const i of [0, 3]) {
      const times = range(8, 308, 0.01);
      const dipped = times.filter((t) => neonLevel(i, t) < 0.5);
      expect(dipped.length, `tube ${i} stutters at least once in 300 s`).toBeGreaterThan(0);
      expect(dipped.length / times.length, `tube ${i} stutters rarely`).toBeLessThan(0.05);
    }
  });

  it('stutters as often as the Flicker setting says: never at 0, twice as often at 2, as before at 1', () => {
    const times = range(8, 308, 0.01);
    const dips = (flicker?: number) => times.filter((t) => neonLevel(0, t, flicker) < 0.5).length;
    expect(dips(0)).toBe(0);
    expect(dips(1)).toBe(dips());
    for (const t of times.slice(0, 3000)) expect(neonLevel(0, t, 1)).toBe(neonLevel(0, t));
    expect(dips(2)).toBeGreaterThan(dips(1) * 1.4);
  });

  it('stays between 0 and the brightest, and is a function of its two numbers', () => {
    for (let i = 0; i < 6; i++) {
      for (const t of range(0, 60, 0.37)) {
        const level = neonLevel(i, t);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(NEON_BRIGHTEST);
        expect(neonLevel(i, t)).toBe(level);
      }
    }
  });

  it('gives different tubes different flickers', () => {
    // The same ages into each tube's own turn: the pattern is not one copied from tube to tube.
    const a = range(0, 1, 0.01).map((age) => neonLevel(0, age));
    const b = range(0, 1, 0.01).map((age) => neonLevel(1, NEON_STAGGER + age));
    expect(a).not.toEqual(b);
  });
});

describe('tubesInView', () => {
  const rule = (y: number): Line => ({ x1: 0, y1: y, x2: 1000, y2: y, kind: 'rule' });
  const edge = (x: number, y1: number, y2: number): Line => ({ x1: x, y1, x2: x, y2, kind: 'edge' });

  it('keeps the tubes whose glow reaches the view, with their place in the whole list for the flicker', () => {
    const lines = [rule(100), rule(500), rule(5000), edge(40, 600, 900)];
    const seen = tubesInView(lines, 400, 800);
    expect(seen.map((t) => t.index)).toEqual([1, 3]);
    expect(seen[0].line).toBe(lines[1]);
  });

  it('counts a tube a little above or below the view, as its glow comes in', () => {
    expect(tubesInView([rule(300)], 400, 800).map((t) => t.index)).toEqual([0]);
    expect(tubesInView([rule(1300)], 400, 800).map((t) => t.index)).toEqual([0]);
    expect(tubesInView([rule(100)], 400, 800)).toEqual([]);
    expect(tubesInView([rule(1700)], 400, 800)).toEqual([]);
  });

  it('keeps at most six, the ones nearest the top of the view, nearest first', () => {
    const lines = Array.from({ length: 10 }, (_, i) => rule(i * 50));
    const seen = tubesInView(lines, 200, 800);
    expect(seen).toHaveLength(6);
    const d = seen.map((t) => Math.abs(t.line.y1 - 200));
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it('colours a rule cool and the rest warm', () => {
    const seen = tubesInView([rule(500), edge(40, 500, 600)], 400, 800);
    expect(seen.map((t) => t.cool)).toEqual([1, 0]);
  });
});

describe('placeTubes', () => {
  const block = (kind: Block['kind'], x: number, y: number, width: number, height: number): Block => ({
    kind,
    x,
    y,
    width,
    height,
  });

  it('sets a tube 10 CSS px above its section rule', () => {
    expect(TUBE_OFFSET).toBe(10);
    const placed = placeTubes([{ x1: 0, y1: 501, x2: 1000, y2: 501, kind: 'rule' }], [block('rule', 0, 500, 1000, 2)]);
    expect(placed).toEqual([{ x1: 0, y1: 491, x2: 1000, y2: 491, kind: 'rule' }]);
  });

  it('sets it below the rule instead where a block sits within 8 px of the place above', () => {
    const lines: Line[] = [{ x1: 0, y1: 125, x2: 1000, y2: 125, kind: 'rule' }];
    const placed = placeTubes(lines, [block('rule', 0, 124, 1000, 2), block('button', 800, 64, 200, 48)]);
    expect(placed[0].y1).toBe(135);
    expect(placed[0].y2).toBe(135);
    // A block off to the side of the rule's span does not count.
    const side = placeTubes(
      [{ x1: 0, y1: 125, x2: 500, y2: 125, kind: 'rule' }],
      [block('rule', 0, 124, 500, 2), block('button', 800, 64, 200, 48)],
    );
    expect(side[0].y1).toBe(115);
  });

  it('sets a card’s edge tube 8 px outside the card, to its left', () => {
    const placed = placeTubes(
      [{ x1: 69, y1: 744, x2: 69, y2: 1020, kind: 'edge' }],
      [block('card', 64, 744, 368, 276)],
    );
    expect(placed).toEqual([{ x1: 56, y1: 744, x2: 56, y2: 1020, kind: 'edge' }]);
  });

  it('sets the four sides of a button’s outline 8 px outside it, still closed', () => {
    const [x0, y0, x1, y1] = [64, 504, 269, 552];
    const outline: Line[] = [
      { x1: x0, y1: y0, x2: x1, y2: y0, kind: 'outline' },
      { x1: x1, y1: y0, x2: x1, y2: y1, kind: 'outline' },
      { x1: x1, y1: y1, x2: x0, y2: y1, kind: 'outline' },
      { x1: x0, y1: y1, x2: x0, y2: y0, kind: 'outline' },
    ];
    const placed = placeTubes(outline, [block('button', x0, y0, x1 - x0, y1 - y0)]);
    expect(placed).toEqual([
      { x1: 56, y1: 496, x2: 277, y2: 496, kind: 'outline' },
      { x1: 277, y1: 496, x2: 277, y2: 560, kind: 'outline' },
      { x1: 277, y1: 560, x2: 56, y2: 560, kind: 'outline' },
      { x1: 56, y1: 560, x2: 56, y2: 496, kind: 'outline' },
    ]);
  });

  it('leaves other lines, and the order and number of lines, as they were', () => {
    const lines: Line[] = [
      { x1: 0, y1: 10, x2: 5, y2: 10, kind: 'fuel' },
      { x1: 0, y1: 501, x2: 1000, y2: 501, kind: 'rule' },
    ];
    const placed = placeTubes(lines, [block('rule', 0, 500, 1000, 2)]);
    expect(placed).toHaveLength(2);
    expect(placed[0]).toEqual(lines[0]);
    expect(placed[1].kind).toBe('rule');
    expect(lines[1].y1).toBe(501);
  });
});
