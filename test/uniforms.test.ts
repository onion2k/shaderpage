import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_BOXES, MAX_TUBES, MAX_WEBS } from '../src/effects/boxes';
import { EFFECTS } from '../src/effects/catalog';
import { MAX_RIPPLES } from '../src/effects/ripples';
import { PARAM_FLOATS } from '../src/effects/settings';
import {
  BOXES,
  BOX_COUNT,
  BOX_FLOATS,
  BOX_KINDS,
  COUNT,
  COUNTS,
  FRAME,
  GROUND,
  GROUND_MODE,
  LIGHT,
  PAGE,
  PARAMS,
  POINTER,
  RES,
  RIPPLES,
  RIPPLE_FLOATS,
  SCALE,
  SCROLL,
  TIME,
  TINT,
  TINT2,
  TINT_LIGHT,
  TINT2_LIGHT,
  TUBES,
  TUBE_FLOATS,
  TUBE_STATE,
  UNIFORM_FLOATS,
  WEB_A,
  WEB_B,
  WEB_FLOATS,
  packUniforms,
} from '../src/effects/uniforms';
import { structLayout } from './wgsl-layout';

const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
const common = read('common.wgsl');
const layout = structLayout(common, 'U');

const values = { width: 2560, height: 1600, time: 3.5, scale: 2, scroll: -0.25 };

describe('the layout the script writes, against the one WGSL gives the shader (criterion 13)', () => {
  it('has each field at the byte the struct text puts it', () => {
    expect(RES * 4).toBe(layout.fields.res.offset);
    expect(TIME * 4).toBe(layout.fields.time.offset);
    expect(COUNT * 4).toBe(layout.fields.count.offset);
    expect(SCALE * 4).toBe(layout.fields.scale.offset);
    expect(SCROLL * 4).toBe(layout.fields.scroll.offset);
    expect(POINTER * 4).toBe(layout.fields.pointer.offset);
    expect(FRAME * 4).toBe(layout.fields.frame.offset);
    expect(BOX_COUNT * 4).toBe(layout.fields.boxCount.offset);
    expect(PAGE * 4).toBe(layout.fields.page.offset);
    expect(LIGHT * 4).toBe(layout.fields.light.offset);
    expect(GROUND_MODE * 4).toBe(layout.fields.ground_mode.offset);
    expect(GROUND * 4).toBe(layout.fields.ground.offset);
    expect(TINT * 4).toBe(layout.fields.tint.offset);
    expect(RIPPLES * 4).toBe(layout.fields.ripples.offset);
    expect(BOXES * 4).toBe(layout.fields.boxes.offset);
    expect(COUNTS * 4).toBe(layout.fields.counts.offset);
    expect(TINT2 * 4).toBe(layout.fields.tint2.offset);
    expect(TUBES * 4).toBe(layout.fields.tubes.offset);
    expect(TUBE_STATE * 4).toBe(layout.fields.tubeState.offset);
    expect(WEB_A * 4).toBe(layout.fields.webA.offset);
    expect(WEB_B * 4).toBe(layout.fields.webB.offset);
    expect(BOX_KINDS * 4).toBe(layout.fields.boxKinds.offset);
    expect(TINT_LIGHT * 4).toBe(layout.fields.tint_light.offset);
    expect(TINT2_LIGHT * 4).toBe(layout.fields.tint2_light.offset);
    expect(PARAMS * 4).toBe(layout.fields.params.offset);
  });

  it('has every field in the struct accounted for, and no field in the script that the struct lacks', () => {
    expect(Object.keys(layout.fields).sort()).toEqual(
      [
        'res',
        'time',
        'count',
        'scale',
        'scroll',
        'pointer',
        'frame',
        'boxCount',
        'page',
        'light',
        'ground_mode',
        'ground',
        'tint',
        'ripples',
        'boxes',
        'counts',
        'tint2',
        'tubes',
        'tubeState',
        'webA',
        'webB',
        'boxKinds',
        'tint_light',
        'tint2_light',
        'params',
      ].sort(),
    );
  });

  it('has the same total size', () => {
    expect(UNIFORM_FLOATS * 4).toBe(layout.size);
  });

  it('has a slot per ripple and per box the shader arrays hold, one vec4f each', () => {
    expect(RIPPLE_FLOATS * 4).toBe(16);
    expect(BOX_FLOATS * 4).toBe(16);
    expect(layout.fields.ripples.size).toBe(MAX_RIPPLES * RIPPLE_FLOATS * 4);
    expect(layout.fields.boxes.size).toBe(MAX_BOXES * BOX_FLOATS * 4);
    expect(common).toMatch(new RegExp(`ripples:\\s*array<vec4f,\\s*${MAX_RIPPLES}>`));
    expect(common).toMatch(new RegExp(`boxes:\\s*array<vec4f,\\s*${MAX_BOXES}>`));
    // Four box kinds to a vec4f.
    expect(layout.fields.boxKinds.size).toBe((MAX_BOXES / 4) * 16);
    expect(common).toMatch(new RegExp(`boxKinds:\\s*array<vec4f,\\s*${MAX_BOXES / 4}>`));
  });

  it('has a slot per tube and per web the shader arrays hold, one vec4f each, two for each', () => {
    expect(TUBE_FLOATS * 4).toBe(16);
    expect(WEB_FLOATS * 4).toBe(16);
    expect(layout.fields.tubes.size).toBe(MAX_TUBES * TUBE_FLOATS * 4);
    expect(layout.fields.tubeState.size).toBe(MAX_TUBES * TUBE_FLOATS * 4);
    expect(layout.fields.webA.size).toBe(MAX_WEBS * WEB_FLOATS * 4);
    expect(layout.fields.webB.size).toBe(MAX_WEBS * WEB_FLOATS * 4);
    expect(common).toMatch(new RegExp(`tubes:\\s*array<vec4f,\\s*${MAX_TUBES}>`));
    expect(common).toMatch(new RegExp(`tubeState:\\s*array<vec4f,\\s*${MAX_TUBES}>`));
    expect(common).toMatch(new RegExp(`webA:\\s*array<vec4f,\\s*${MAX_WEBS}>`));
    expect(common).toMatch(new RegExp(`webB:\\s*array<vec4f,\\s*${MAX_WEBS}>`));
  });

  it('is the same struct for every effect file it is joined to', () => {
    for (const e of EFFECTS) {
      const joined = structLayout(`${common}\n${read(`${e.id}.wgsl`)}`, 'U');
      expect(joined.size, e.id).toBe(UNIFORM_FLOATS * 4);
      expect(joined.fields, e.id).toEqual(layout.fields);
    }
    expect(structLayout(`${common}\n${read('halo.wgsl')}`, 'U').size).toBe(UNIFORM_FLOATS * 4);
  });

  it('ends with `params`, two vec4f, the floats settings.ts hands each draw shader (criterion 11)', () => {
    expect(layout.fields.params.size).toBe(PARAM_FLOATS * 4);
    expect(common).toMatch(new RegExp(`params:\\s*array<vec4f,\\s*${PARAM_FLOATS / 4}>`));
    expect(PARAMS + PARAM_FLOATS).toBe(UNIFORM_FLOATS);
  });

  it('has the ripple life from the setting alone: the shader no longer carries its own copy', () => {
    expect(read('ripples.wgsl')).not.toMatch(/const\s+LIFE\b/);
    expect(read('ripples.wgsl')).toMatch(/u\.params\[0\]\.z/);
  });

  it('packs params at its offset', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, { ...values, ripples: [], params: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(Array.from(target.slice(PARAMS, PARAMS + 8))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    packUniforms(target, { ...values, ripples: [] });
    expect(Array.from(target.slice(PARAMS, PARAMS + 8))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('packUniforms', () => {
  it('writes each of the old values where the layout says', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, {
      ...values,
      ripples: [
        { x: 0.25, y: 0.5, start: 1.5, strength: 1 },
        { x: 0.75, y: 0.125, start: 2.5, strength: 0.45 },
      ],
    });
    expect(target[RES]).toBe(2560);
    expect(target[RES + 1]).toBe(1600);
    expect(target[TIME]).toBe(3.5);
    expect(target[COUNT]).toBe(2);
    expect(target[SCALE]).toBe(2);
    expect(target[SCROLL]).toBe(-0.25);
    expect(Array.from(target.subarray(RIPPLES, RIPPLES + 4))).toEqual([0.25, 0.5, 1.5, 1]);
    expect(Array.from(target.subarray(RIPPLES + 4, RIPPLES + 8))).toEqual([0.75, 0.125, 2.5, Math.fround(0.45)]);
  });

  it('writes the new values where the layout says', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, {
      ...values,
      ripples: [],
      pointer: { x: 640, y: 480 },
      frame: 77,
      page: { x: 0, y: 1234 },
      light: { x: 0.5, y: 0.125 },
      ground: { r: 0.25, g: 0.5, b: 0.75, a: 1 },
      tint: { r: 1, g: 0.5, b: 0.25, a: 0.5 },
      boxes: [
        { x: 10, y: 20, width: 30, height: 40 },
        { x: 50, y: 60, width: 70, height: 80 },
      ],
    });
    expect(Array.from(target.subarray(POINTER, POINTER + 2))).toEqual([640, 480]);
    expect(target[FRAME]).toBe(77);
    expect(target[BOX_COUNT]).toBe(2);
    expect(Array.from(target.subarray(PAGE, PAGE + 2))).toEqual([0, 1234]);
    expect(Array.from(target.subarray(LIGHT, LIGHT + 2))).toEqual([0.5, 0.125]);
    expect(Array.from(target.subarray(GROUND, GROUND + 4))).toEqual([0.25, 0.5, 0.75, 1]);
    expect(Array.from(target.subarray(TINT, TINT + 4))).toEqual([1, 0.5, 0.25, 0.5]);
    expect(Array.from(target.subarray(BOXES, BOXES + 8))).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
  });

  it('writes the kind of each box, four to a vec4f, after the arrays', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, {
      ...values,
      ripples: [],
      boxes: [
        { x: 0, y: 0, width: 1, height: 1, kind: 1 },
        { x: 0, y: 0, width: 1, height: 1, kind: 7 },
        { x: 0, y: 0, width: 1, height: 1, kind: 2 },
        { x: 0, y: 0, width: 1, height: 1, kind: 6 },
        { x: 0, y: 0, width: 1, height: 1, kind: 5 },
      ],
    });
    expect(Array.from(target.subarray(BOX_KINDS, BOX_KINDS + 8))).toEqual([1, 7, 2, 6, 5, 0, 0, 0]);
    expect(UNIFORM_FLOATS).toBe(BOX_KINDS + MAX_BOXES + 8 + PARAM_FLOATS);
  });

  it('writes the tubes, the webs, the second tint and their counts where the layout says', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, {
      ...values,
      ripples: [],
      tint2: { r: 0.1, g: 0.2, b: 0.3, a: 1 },
      tubes: [
        { x1: 1, y1: 2, x2: 3, y2: 4, level: 0.5, cool: 1 },
        { x1: 5, y1: 6, x2: 7, y2: 8, level: 1, cool: 0 },
      ],
      webs: [
        { x: 10, y: 20, radius: 100, seed: 0.25, sx: 1, sy: -1, alpha: 0.5, sag: 0.75 },
        { x: 30, y: 40, radius: 90, seed: 0.5, sx: -1, sy: 1, alpha: 1, sag: 0 },
        { x: 50, y: 60, radius: 80, seed: 0.75, sx: 1, sy: 1, alpha: 0, sag: 1 },
      ],
    });
    expect(Array.from(target.subarray(COUNTS, COUNTS + 4))).toEqual([3, 2, 0, 0]);
    expect(Array.from(target.subarray(TINT2, TINT2 + 4))).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
      1,
    ]);
    expect(Array.from(target.subarray(TUBES, TUBES + 8))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(target.subarray(TUBE_STATE, TUBE_STATE + 8))).toEqual([0.5, 1, 0, 0, 1, 0, 0, 0]);
    expect(Array.from(target.subarray(WEB_A, WEB_A + 4))).toEqual([10, 20, 100, 0.25]);
    expect(Array.from(target.subarray(WEB_B, WEB_B + 4))).toEqual([1, -1, 0.5, 0.75]);
    expect(Array.from(target.subarray(WEB_A + 8, WEB_A + 12))).toEqual([50, 60, 80, 0.75]);
    expect(Array.from(target.subarray(WEB_B + 8, WEB_B + 12))).toEqual([1, 1, 0, 1]);
  });

  it('writes at most MAX_TUBES tubes and MAX_WEBS webs, keeping the first, and never past the end', () => {
    const tubes = Array.from({ length: MAX_TUBES + 3 }, (_, i) => ({ x1: i, y1: 0, x2: 0, y2: 0, level: 1, cool: 0 }));
    const webs = Array.from({ length: MAX_WEBS + 3 }, (_, i) => ({
      x: i,
      y: 0,
      radius: 1,
      seed: 0,
      sx: 1 as const,
      sy: 1 as const,
      alpha: 1,
      sag: 0,
    }));
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, { ...values, ripples: [], tubes, webs });
    expect(target[COUNTS]).toBe(MAX_WEBS);
    expect(target[COUNTS + 1]).toBe(MAX_TUBES);
    expect(target[TUBES + (MAX_TUBES - 1) * TUBE_FLOATS]).toBe(MAX_TUBES - 1);
    expect(target[WEB_A + (MAX_WEBS - 1) * WEB_FLOATS]).toBe(MAX_WEBS - 1);
    expect(target[UNIFORM_FLOATS - 1]).toBe(0);
  });

  it('writes no tubes and no webs as counts of zero', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [] });
    expect(Array.from(target.subarray(COUNTS, COUNTS + 4))).toEqual([0, 0, 0, 0]);
    expect(target.subarray(TINT2, UNIFORM_FLOATS).every((v) => v === 0)).toBe(true);
  });

  it('writes no pointer as minus one, so a shader can tell it from the corner', () => {
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, { ...values, ripples: [] });
    expect(Array.from(target.subarray(POINTER, POINTER + 2))).toEqual([-1, -1]);
  });

  it('writes at most MAX_BOXES boxes, keeping the first, and never past the end', () => {
    const many = Array.from({ length: MAX_BOXES + 5 }, (_, i) => ({ x: i, y: 0, width: 1, height: 1 }));
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, { ...values, ripples: [], boxes: many });
    expect(target[BOX_COUNT]).toBe(MAX_BOXES);
    expect(target[BOXES + (MAX_BOXES - 1) * BOX_FLOATS]).toBe(MAX_BOXES - 1);
  });

  it('zeroes unused slots left from an earlier write', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [{ x: 1, y: 1, start: 1, strength: 1 }] });
    expect(target[COUNT]).toBe(1);
    for (let i = RIPPLES + RIPPLE_FLOATS; i < BOXES; i++) expect(target[i]).toBe(0);
    for (let i = BOXES; i < UNIFORM_FLOATS; i++) expect(target[i]).toBe(0);
    expect(target[BOX_COUNT]).toBe(0);
    expect(target[FRAME]).toBe(0);
  });

  it('writes a count of zero for no ripples', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [] });
    expect(target[COUNT]).toBe(0);
    expect(target.subarray(RIPPLES, BOXES).every((v) => v === 0)).toBe(true);
  });

  it('writes at most MAX_RIPPLES, keeping the first, and never past the end', () => {
    const many = Array.from({ length: MAX_RIPPLES + 4 }, (_, i) => ({ x: i, y: 0, start: 0, strength: 1 }));
    const target = new Float32Array(UNIFORM_FLOATS);
    packUniforms(target, { ...values, ripples: many });
    expect(target[COUNT]).toBe(MAX_RIPPLES);
    expect(target[RIPPLES + (MAX_RIPPLES - 1) * RIPPLE_FLOATS]).toBe(MAX_RIPPLES - 1);
  });

  it('refuses a target of the wrong length', () => {
    expect(() => packUniforms(new Float32Array(UNIFORM_FLOATS - 1), { ...values, ripples: [] })).toThrow();
  });

  it('writes the ground mode from the ground: 0 for a dark one (and for none), 1 for a light one', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [], ground: { r: 0.05, g: 0.18, b: 0.23, a: 1 } });
    expect(target[GROUND_MODE]).toBe(0);
    packUniforms(target, { ...values, ripples: [], ground: { r: 1, g: 1, b: 1, a: 1 } });
    expect(target[GROUND_MODE]).toBe(1);
    packUniforms(target, { ...values, ripples: [] });
    expect(target[GROUND_MODE]).toBe(0);
  });

  it('keeps the total size: the mode sits in the padding before the ground', () => {
    expect(GROUND_MODE).toBe(LIGHT + 2);
    expect(GROUND_MODE * 4 + 4).toBeLessThanOrEqual(GROUND * 4);
    expect(UNIFORM_FLOATS).toBe(PARAMS + 8);
  });
});
