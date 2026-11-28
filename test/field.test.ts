import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIELD_MAX, distanceOf } from '../src/canvas/field';

const common = readFileSync(new URL('../src/effects/common.wgsl', import.meta.url), 'utf8');

describe('the distance field', () => {
  it('reads a byte as a share of FIELD_MAX CSS px', () => {
    expect(distanceOf(0)).toBe(0);
    expect(distanceOf(255)).toBe(FIELD_MAX);
    expect(distanceOf(128)).toBeCloseTo(FIELD_MAX / 2, 0);
  });

  it('is the same FIELD_MAX in the shader file', () => {
    const found = /const\s+FIELD_MAX\s*(?::\s*f32)?\s*=\s*([0-9.]+)\s*;/.exec(common);
    expect(found?.[1] && parseFloat(found[1])).toBe(FIELD_MAX);
  });

  it('lets the light rise from the cap at 6 CSS px to full by 24: the shader says so, and the field reaches further', () => {
    expect(common).toMatch(/smoothstep\(\s*7\.0\s*,\s*24\.0\s*,/);
    expect(FIELD_MAX).toBeGreaterThan(24);
  });
});
