// rain.wgsl's own numbers, read from the file: how far it may bend the page (plans/shader-effects.md, 6 CSS px) and
// that the glass is dry for 3 s of every cycle (the exception to criterion 4). The shader draws, and these hold it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SETTINGS } from '../src/effects/settings';

const wgsl = readFileSync(new URL('../src/effects/rain.wgsl', import.meta.url), 'utf8');
function constant(name: string): number {
  const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(wgsl);
  if (!found) throw new Error(`rain.wgsl does not declare const ${name}`);
  return parseFloat(found[1]);
}

describe('rain.wgsl', () => {
  it('bends no pixel by more than 6 CSS px: the Bend setting stops at 6, and the shader clamps the sum to it', () => {
    const bend = SETTINGS.rain.find((s) => s.name === 'bend');
    expect(bend?.max).toBeLessThanOrEqual(6);
    expect(bend?.default).toBeLessThanOrEqual(6);
    expect(wgsl).not.toMatch(/const\s+MAX_SHIFT\b/);
    expect(wgsl).toMatch(/len\s*>\s*u\.params\[0\]\.z/);
  });

  it('turns the page over inside a drop, magnified: a pixel is drawn from the far side at less than its distance', () => {
    const flip = constant('FLIP');
    expect(flip).toBeGreaterThan(0);
    expect(flip).toBeLessThan(1);
    expect(wgsl).toMatch(/shift\s*-=\s*rel\s*\*\s*\(1\.0\s*\+\s*FLIP\)/);
  });

  it('never fills a drop: nothing is drawn over the page there but a small glint and a slight rim', () => {
    // The rim darkens by at most 20 per cent, and the glint is a mix towards the tint, not a fill.
    expect(wgsl).toMatch(/1\.0\s*-\s*0\.1\d\s*\*\s*bend\.rim/);
    expect(wgsl).toMatch(/mix\(c\.rgb,\s*tint_at\(ip\)/);
  });

  it('lets the last drop of a shower dry at least 3 s before the next cycle', () => {
    const last = constant('SHOWER') + constant('LIFE_MIN') + constant('LIFE_VAR');
    expect(constant('CYCLE') - last).toBeGreaterThanOrEqual(3);
  });

  it('is hashed from the place and the time, and uses no random source', () => {
    expect(wgsl).toMatch(/hash\(/);
    expect(wgsl).not.toMatch(/random/i);
  });
});
