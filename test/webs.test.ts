// webs.ts: the cobwebs as a list that lives on the clock handed in. A quick pointer sweep tears the webs it crosses
// and no others, the tear fades over 0.6 s, and 20 s after it tore a web is whole again. Pure: corners in, states out.
import { describe, expect, it } from 'vitest';
import type { Block, Corner } from '../src/effects/boxes';
import { MAX_WEBS, corners } from '../src/effects/boxes';
import {
  GROW_FOR,
  MIN_SWEEP_SPEED,
  REGROW_AFTER,
  TEAR_FADE,
  createWebs,
  extraCorners,
  webRadius,
} from '../src/effects/webs';

const corner = (x: number, y: number, gap = 24): Corner => ({ x, y, sx: 1, sy: 1, gap, a: 0, b: 1 });
const QUICK = 0.01;

describe('webRadius', () => {
  it('grows with the gap between the blocks, between 70 and 140 CSS px', () => {
    expect(webRadius(0)).toBe(70);
    expect(webRadius(40)).toBe(140);
    expect(webRadius(1000)).toBe(140);
    let last = 0;
    for (let gap = 0; gap <= 80; gap += 4) {
      const r = webRadius(gap);
      expect(r).toBeGreaterThanOrEqual(last);
      expect(r).toBeGreaterThanOrEqual(70);
      expect(r).toBeLessThanOrEqual(140);
      last = r;
    }
  });
});

describe('the list', () => {
  it('has one web for each corner, whole, at the corner, with the radius its gap gives', () => {
    const webs = createWebs();
    webs.set([corner(100, 100, 24), corner(900, 100, 60)]);
    const list = webs.list(0);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      x: 100,
      y: 100,
      sx: 1,
      sy: 1,
      radius: webRadius(24),
      torn: false,
      alpha: 1,
      sag: 0,
    });
    expect(list[1]).toMatchObject({ x: 900, y: 100, radius: webRadius(60), torn: false });
  });

  it('gives each web a seed in 0..1, the same whenever it is made, and different for different places', () => {
    const a = createWebs();
    const b = createWebs();
    a.set([corner(100, 100), corner(900, 440)]);
    b.set([corner(100, 100), corner(900, 440)]);
    const [p, q] = a.list(0);
    expect(p.seed).toBeGreaterThanOrEqual(0);
    expect(p.seed).toBeLessThan(1);
    expect(b.list(0)[0].seed).toBe(p.seed);
    expect(q.seed).not.toBe(p.seed);
  });

  it('is empty with no corners', () => {
    const webs = createWebs();
    webs.set([]);
    expect(webs.list(0)).toEqual([]);
    expect(webs.sweep({ x: 0, y: 0 }, { x: 500, y: 500 }, 0, QUICK)).toEqual([]);
  });
});

describe('the Grows back after setting', () => {
  it('says when a torn web is whole again, by the number it is handed each time it is asked', () => {
    let regrow = 20;
    const webs = createWebs(() => regrow);
    webs.set([corner(100, 100)]);
    expect(webs.tearAt({ x: 130, y: 130 }, 10)).toEqual([0]);
    expect(webs.list(10 + 19.9)[0].torn).toBe(true);
    expect(webs.list(10 + 20.1)[0].torn).toBe(false);
    regrow = 5;
    expect(webs.list(10 + 4.9)[0].torn).toBe(true);
    expect(webs.list(10 + 5.1)[0].torn).toBe(false);
    regrow = 60;
    expect(webs.list(10 + 59.9)[0].torn).toBe(true);
  });
  it('is the default, 20, where none is given', () => {
    const webs = createWebs();
    webs.set([corner(100, 100)]);
    webs.tearAt({ x: 130, y: 130 }, 0);
    expect(webs.list(REGROW_AFTER - 0.1)[0].torn).toBe(true);
    expect(webs.list(REGROW_AFTER + 0.1)[0].torn).toBe(false);
  });
});

describe('a sweep', () => {
  const two = () => {
    const webs = createWebs();
    webs.set([corner(100, 100), corner(900, 100)]);
    return webs;
  };

  it('tears the web it crosses and not the one it does not', () => {
    const webs = two();
    const torn = webs.sweep({ x: 80, y: 90 }, { x: 160, y: 170 }, 5, QUICK);
    expect(torn).toEqual([0]);
    const [a, b] = webs.list(5);
    expect(a.torn).toBe(true);
    expect(b.torn).toBe(false);
  });

  it('tears both when it crosses both', () => {
    const webs = two();
    expect(webs.sweep({ x: 100, y: 120 }, { x: 960, y: 120 }, 5, QUICK).sort()).toEqual([0, 1]);
  });

  it('tears a web it crosses in one long move, without ending inside it', () => {
    const webs = two();
    expect(webs.sweep({ x: -500, y: 150 }, { x: 700, y: 150 }, 5, QUICK)).toEqual([0]);
  });

  it('does not tear a web it passes beside, or the quarter behind its corner', () => {
    const webs = two();
    // Up and left of the corner is not where the web fans; below the radius is past its edge.
    expect(webs.sweep({ x: 20, y: 20 }, { x: 60, y: 60 }, 5, QUICK)).toEqual([]);
    expect(webs.sweep({ x: 100, y: 400 }, { x: 400, y: 400 }, 5, QUICK)).toEqual([]);
    expect(webs.list(5).some((w) => w.torn)).toBe(false);
  });

  it('is quick or it is nothing: a slow pointer through a web tears none', () => {
    const webs = two();
    const slow = 100 / (MIN_SWEEP_SPEED * 0.5);
    expect(webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, slow)).toEqual([]);
    const fast = 100 / (MIN_SWEEP_SPEED * 2);
    expect(webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, fast)).toEqual([0]);
  });

  it('counts no time having passed as quick, which is how a held clock sees a move', () => {
    const webs = two();
    expect(webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, 0)).toEqual([0]);
  });

  it('does not restart a tear that is already in progress or has not grown back', () => {
    const webs = two();
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, QUICK);
    expect(webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 10, QUICK)).toEqual([]);
    // Whole at 5 + REGROW_AFTER whatever happened in between.
    expect(webs.list(5 + REGROW_AFTER)[0].torn).toBe(false);
  });

  it('can tear a web again once it is whole', () => {
    const webs = two();
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, QUICK);
    expect(webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5 + REGROW_AFTER, QUICK)).toEqual([0]);
  });
});

describe('a tap', () => {
  it('tears the web it is on, and no other', () => {
    const webs = createWebs();
    webs.set([corner(100, 100), corner(900, 100)]);
    expect(webs.tearAt({ x: 130, y: 130 }, 2)).toEqual([0]);
    expect(webs.tearAt({ x: 500, y: 500 }, 2)).toEqual([]);
  });
});

describe('the tear and the growing back', () => {
  const torn = () => {
    const webs = createWebs();
    webs.set([corner(100, 100)]);
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 10, QUICK);
    return webs;
  };
  const at = (webs: ReturnType<typeof createWebs>, since: number) => webs.list(10 + since)[0];

  it('has the numbers the plan gives: 0.6 s to fade, back after 20 s', () => {
    expect(TEAR_FADE).toBe(0.6);
    expect(REGROW_AFTER).toBe(20);
    expect(GROW_FOR).toBeGreaterThan(0);
    expect(GROW_FOR).toBeLessThan(REGROW_AFTER - TEAR_FADE);
  });

  it('is whole at the instant of the tear, then fades and sags to nothing in TEAR_FADE', () => {
    const webs = torn();
    expect(at(webs, 0)).toMatchObject({ torn: true, alpha: 1, sag: 0 });
    let alpha = 1;
    let sag = 0;
    for (let s = 0.05; s < TEAR_FADE; s += 0.05) {
      const w = at(webs, s);
      expect(w.alpha, `alpha at ${s}`).toBeLessThan(alpha);
      expect(w.sag, `sag at ${s}`).toBeGreaterThan(sag);
      alpha = w.alpha;
      sag = w.sag;
    }
    expect(at(webs, TEAR_FADE)).toMatchObject({ torn: true, alpha: 0 });
  });

  it('draws nothing from the end of the fade until it begins to grow', () => {
    const webs = torn();
    for (const s of [TEAR_FADE, 1, 5, 10, REGROW_AFTER - GROW_FOR - 0.01]) {
      expect(at(webs, s).alpha, `alpha at ${s}`).toBe(0);
    }
  });

  it('grows back from the corner, and is whole and not torn at REGROW_AFTER, exactly', () => {
    const webs = torn();
    const start = REGROW_AFTER - GROW_FOR;
    let reach = 0;
    for (let s = start + 0.1; s < REGROW_AFTER; s += 0.1) {
      const w = at(webs, s);
      expect(w.torn).toBe(true);
      expect(w.alpha).toBeGreaterThan(0);
      expect(w.reach).toBeGreaterThan(reach);
      expect(w.reach).toBeLessThan(1);
      reach = w.reach;
    }
    expect(at(webs, REGROW_AFTER)).toMatchObject({ torn: false, alpha: 1, sag: 0, reach: 1 });
    expect(at(webs, 1000)).toMatchObject({ torn: false, alpha: 1, sag: 0, reach: 1 });
  });

  it('keeps the whole radius until it has grown, so the shader draws a smaller web while it grows', () => {
    const webs = torn();
    expect(at(webs, 1).reach).toBe(1);
    expect(at(webs, REGROW_AFTER - GROW_FOR + 0.2).radius).toBe(webRadius(24));
  });
});

describe('set again', () => {
  it('keeps the tear of a web that is where it was, and begins others whole', () => {
    const webs = createWebs();
    webs.set([corner(100, 100), corner(900, 100)]);
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, QUICK);
    // The page is measured again (a resize, a <details> opening): the same corners, and a new one.
    webs.set([corner(900, 100), corner(100, 100), corner(500, 700)]);
    const list = webs.list(6);
    expect(list.find((w) => w.x === 100)?.torn).toBe(true);
    expect(list.find((w) => w.x === 900)?.torn).toBe(false);
    expect(list.find((w) => w.x === 500)?.torn).toBe(false);
  });

  it('forgets a tear when the web has moved', () => {
    const webs = createWebs();
    webs.set([corner(100, 100)]);
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 5, QUICK);
    webs.set([corner(100, 160)]);
    expect(webs.list(6)[0].torn).toBe(false);
  });
});

describe('visible', () => {
  const many = () => {
    const webs = createWebs();
    webs.set(Array.from({ length: 30 }, (_, i) => corner(100, i * 200, 24)));
    return webs;
  };

  it('is the webs whose reach touches the view, at most MAX_WEBS, nearest its top first', () => {
    const webs = many();
    // A view from 1000 to 1800 touches the corners from 1000 - radius up to 1800.
    const seen = webs.visible(0, 1000, 800);
    expect(seen.length).toBeLessThanOrEqual(MAX_WEBS);
    expect(seen.length).toBeGreaterThan(0);
    for (const w of seen) {
      expect(w.y + w.radius).toBeGreaterThanOrEqual(1000);
      expect(w.y).toBeLessThanOrEqual(1800);
    }
    const d = seen.map((w) => Math.abs(w.y - 1000));
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it('keeps the nearest MAX_WEBS when the view is tall enough to hold more', () => {
    const webs = many();
    expect(webs.visible(0, 0, 6000)).toHaveLength(MAX_WEBS);
  });

  it('is empty where no web reaches', () => {
    const webs = createWebs();
    webs.set([corner(100, 100)]);
    expect(webs.visible(0, 2000, 800)).toEqual([]);
  });

  it('keeps a torn web in the list, with its alpha, until it has grown back', () => {
    const webs = createWebs();
    webs.set([corner(100, 100)]);
    webs.sweep({ x: 100, y: 120 }, { x: 200, y: 120 }, 0, QUICK);
    expect(webs.visible(1, 0, 800)).toHaveLength(1);
    expect(webs.visible(1, 0, 800)[0].alpha).toBe(0);
  });
});

const blk = (kind: Block['kind'], x: number, y: number, width: number, height: number): Block => ({
  kind,
  x,
  y,
  width,
  height,
});

describe('extraCorners', () => {
  const page = [blk('rule', 0, 100, 1000, 2), blk('rule', 0, 500, 1000, 2), blk('button', 40, 300, 120, 40)];

  it('hangs webs in the hero’s four corners, the page’s two top corners, and the button’s open corner', () => {
    const found = extraCorners(page, 1000);
    const at = (x: number, y: number) => found.find((c) => c.x === x && c.y === y);
    // The hero runs from under the first rule to the top of the second.
    expect(at(0, 102)).toMatchObject({ sx: 1, sy: 1 });
    expect(at(1000, 102)).toMatchObject({ sx: -1, sy: 1 });
    expect(at(0, 500)).toMatchObject({ sx: 1, sy: -1 });
    expect(at(1000, 500)).toMatchObject({ sx: -1, sy: -1 });
    expect(at(0, 0)).toMatchObject({ sx: 1, sy: 1 });
    expect(at(1000, 0)).toMatchObject({ sx: -1, sy: 1 });
    // The button's top right, fanning up and to the right into the open ground.
    expect(at(160, 300)).toMatchObject({ sx: 1, sy: -1 });
    expect(found).toHaveLength(7);
  });

  it('gives each a gap from 5 to 60, so that webs differ in size, the same each time', () => {
    const gaps = extraCorners(page, 1000).map((c) => c.gap);
    for (const g of gaps) {
      expect(g).toBeGreaterThanOrEqual(5);
      expect(g).toBeLessThanOrEqual(60);
    }
    expect(new Set(gaps).size).toBeGreaterThan(3);
    expect(extraCorners(page, 1000).map((c) => c.gap)).toEqual(gaps);
  });

  it('leaves out what the page does not have: no hero without two rules, no button corner without a button', () => {
    expect(extraCorners([], 1000)).toHaveLength(2);
    expect(extraCorners([blk('rule', 0, 100, 1000, 2)], 1000)).toHaveLength(2);
    expect(extraCorners([blk('rule', 0, 100, 1000, 2), blk('rule', 0, 500, 1000, 2)], 1000)).toHaveLength(6);
  });
});

describe('a gap between two cards', () => {
  const cards = [blk('card', 0, 0, 200, 300), blk('card', 224, 0, 200, 300)];
  const set = () => {
    const webs = createWebs();
    webs.set(corners(cards), cards);
    return webs;
  };

  it('has a fan in its corner and threads strung across it, from one card’s edge to the other’s', () => {
    const list = set().list(0);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ kind: 'fan' });
    expect(list[1]).toMatchObject({ kind: 'bridge', x: 200, y: 0, width: 24, height: 300 });
  });

  it('is not made for blocks that are not two cards, or that are one above the other', () => {
    const webs = createWebs();
    const mixed = [blk('heading', 20, 0, 400, 40), blk('card', 0, 56, 200, 100)];
    webs.set(corners(mixed), mixed);
    expect(webs.list(0).map((w) => w.kind)).toEqual(['fan']);
    const stacked = [blk('card', 0, 0, 300, 100), blk('card', 0, 110, 300, 100)];
    webs.set(corners(stacked), stacked);
    expect(webs.list(0).map((w) => w.kind)).toEqual(['fan']);
  });

  it('is torn, fan and threads, by a quick sweep across the gap near its corner', () => {
    const webs = set();
    expect(webs.sweep({ x: 190, y: 90 }, { x: 234, y: 90 }, 1, QUICK).sort()).toEqual([0, 1]);
    expect(webs.list(1).every((w) => w.torn)).toBe(true);
  });

  it('tears only the threads when the sweep crosses the gap below the fan’s reach', () => {
    const webs = set();
    expect(webs.sweep({ x: 190, y: 200 }, { x: 234, y: 200 }, 1, QUICK)).toEqual([1]);
    expect(webs.list(1).map((w) => w.torn)).toEqual([false, true]);
  });

  it('is in the view when any of its height is, and nearest the top of the view like the rest', () => {
    const webs = set();
    expect(webs.visible(0, 60, 800).map((w) => w.kind)).toEqual(['fan', 'bridge']);
    expect(webs.visible(0, 400, 800)).toEqual([]);
  });
});
