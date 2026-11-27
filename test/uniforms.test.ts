import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_RIPPLES, RIPPLE_LIFE } from '../src/effects/ripples';
import {
  COUNT,
  RES,
  RIPPLES,
  RIPPLE_FLOATS,
  SCALE,
  SCROLL,
  TIME,
  UNIFORM_FLOATS,
  packUniforms,
} from '../src/effects/uniforms';
import { structLayout } from './wgsl-layout';

const wgsl = readFileSync(new URL('../src/effects/page.wgsl', import.meta.url), 'utf8');
const layout = structLayout(wgsl, 'U');

const values = { width: 2560, height: 1600, time: 3.5, scale: 2, scroll: -0.25 };

describe('the layout the script writes, against the one WGSL gives the shader (criterion 14)', () => {
  it('has each field at the byte the struct text puts it', () => {
    expect(RES * 4).toBe(layout.fields.res.offset);
    expect(TIME * 4).toBe(layout.fields.time.offset);
    expect(COUNT * 4).toBe(layout.fields.count.offset);
    expect(SCALE * 4).toBe(layout.fields.scale.offset);
    expect(SCROLL * 4).toBe(layout.fields.scroll.offset);
    expect(RIPPLES * 4).toBe(layout.fields.ripples.offset);
  });

  it('has the same total size', () => {
    expect(UNIFORM_FLOATS * 4).toBe(layout.size);
  });

  it('has a ripple slot per ripple the shader array holds, one vec4f each', () => {
    expect(RIPPLE_FLOATS * 4).toBe(16);
    expect(layout.fields.ripples.size).toBe(MAX_RIPPLES * RIPPLE_FLOATS * 4);
    expect(wgsl).toMatch(new RegExp(`ripples:\\s*array<vec4f,\\s*${MAX_RIPPLES}>`));
  });

  it("agrees with the shader's own life constant", () => {
    expect(wgsl).toMatch(new RegExp(`const\\s+LIFE\\s*(:\\s*f32)?\\s*=\\s*${RIPPLE_LIFE}\\s*;`));
  });
});

describe('packUniforms', () => {
  it('writes each value where the layout says', () => {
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

  it('zeroes unused slots and the padding left from an earlier write', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [{ x: 1, y: 1, start: 1, strength: 1 }] });
    expect(target[COUNT]).toBe(1);
    for (let i = RIPPLES + RIPPLE_FLOATS; i < UNIFORM_FLOATS; i++) expect(target[i]).toBe(0);
    // The two floats between scroll and the ripples are padding, and are zero too.
    expect(target[6]).toBe(0);
    expect(target[7]).toBe(0);
  });

  it('writes a count of zero for no ripples', () => {
    const target = new Float32Array(UNIFORM_FLOATS).fill(9);
    packUniforms(target, { ...values, ripples: [] });
    expect(target[COUNT]).toBe(0);
    expect(target.subarray(RIPPLES).every((v) => v === 0)).toBe(true);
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
});
