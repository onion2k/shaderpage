// The list of effects: the ids and their order, what each one is (ambient, masked, brightens the ground), and that
// every shader file on disk belongs to one of them and uses the shared uniform struct (criterion 13 of
// plans/shader-effects.md). Pure: the files are read as text, no GPU.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECT, EFFECTS, effectInfo, isEffectId } from '../src/effects/catalog';
import { structLayout } from './wgsl-layout';

const DIR = new URL('../src/effects/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, DIR), 'utf8');
const common = read('common.wgsl');

describe('the catalog', () => {
  it('lists the effects in the plans’ order', () => {
    expect(EFFECTS.map((e) => e.id)).toEqual([
      'ripples',
      'godrays',
      'cobwebs',
      'snow',
      'smoke',
      'water',
      'neon',
      'caustics',
      'rain',
      'dissolve',
      'ink',
      'garden',
      'shadows',
      'paper',
      'dapple',
      'stretch',
    ]);
  });

  it('gives each a distinct, non-empty label, and starts on Ripples', () => {
    const labels = EFFECTS.map((e) => e.label);
    expect(new Set(labels).size).toBe(EFFECTS.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
    expect(effectInfo('ripples').label).toBe('Ripples');
    expect(DEFAULT_EFFECT).toBe('ripples');
  });

  it('makes every effect but Ripples, Dissolve, Ink bleed, Shadows, Paper and Scroll stretch ambient', () => {
    expect(EFFECTS.filter((e) => !e.ambient).map((e) => e.id)).toEqual([
      'ripples',
      'dissolve',
      'ink',
      'shadows',
      'paper',
      'stretch',
    ]);
  });

  it('says Shadows and Paper are still, and no other is (plans/quiet-effects.md)', () => {
    expect(EFFECTS.filter((e) => e.still).map((e) => e.id)).toEqual(['shadows', 'paper']);
    for (const e of EFFECTS) if (e.still) expect(e.ambient, e.id).toBe(false);
  });

  it('masks every effect but Ripples, Rain and Scroll stretch', () => {
    expect(EFFECTS.filter((e) => !e.masked).map((e) => e.id)).toEqual(['ripples', 'rain', 'stretch']);
  });

  it('says Godrays, Smoke, Water, Neon, Caustics, Ink bleed, Garden and the three quiet effects change the ground, and no other does', () => {
    expect(EFFECTS.filter((e) => e.brightens).map((e) => e.id)).toEqual([
      'godrays',
      'smoke',
      'water',
      'neon',
      'caustics',
      'ink',
      'garden',
      'shadows',
      'paper',
      'dapple',
    ]);
  });

  it('makes Scroll stretch last, and not ambient, masked, brightening or still (plans/scroll-stretch.md)', () => {
    const last = EFFECTS[EFFECTS.length - 1];
    expect(last).toEqual({
      id: 'stretch',
      label: 'Scroll stretch',
      ambient: false,
      masked: false,
      brightens: false,
      still: false,
    });
    expect(EFFECTS).toHaveLength(16);
  });

  it('knows an id from any other text', () => {
    expect(isEffectId('snow')).toBe(true);
    expect(isEffectId('Snow')).toBe(false);
    expect(isEffectId('')).toBe(false);
    expect(isEffectId('constructor')).toBe(false);
    expect(() => effectInfo('nothing' as never)).toThrow();
  });
});

describe('the shader files', () => {
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith('.wgsl'))
    .sort();

  // The compute modules of the simulations: the solid grid they share, and each one's own stepping rules.
  const COMPUTE = [
    'solid.wgsl',
    'snow-step.wgsl',
    'snow-flakes.wgsl',
    'smoke-step.wgsl',
    'water-step.wgsl',
    'ink-step.wgsl',
    'ink-source.wgsl',
    'dissolve-step.wgsl',
    'dissolve-grains.wgsl',
    'dissolve-source.wgsl',
  ];

  it('are one per effect, the shared file, the halo pass, the ground map’s pass and the simulations’ compute modules, and no others', () => {
    expect(files).toEqual(
      [...EFFECTS.map((e) => `${e.id}.wgsl`), 'common.wgsl', 'halo.wgsl', 'ground-map.wgsl', ...COMPUTE].sort(),
    );
  });

  it('keep the struct, the vertex shader and the bindings in the shared file alone', () => {
    expect(common).toMatch(/struct\s+U\s*\{/);
    expect(common).toMatch(/@vertex\s+fn\s+vs\b/);
    for (const e of EFFECTS) {
      const own = read(`${e.id}.wgsl`);
      expect(own, `${e.id}.wgsl declares its own struct U`).not.toMatch(/struct\s+U\b/);
      expect(own, `${e.id}.wgsl declares its own vertex shader`).not.toMatch(/@vertex/);
      // Groups 0 and 1 are the shared file's; an effect that runs a simulation reads its state from group 2.
      expect(own, `${e.id}.wgsl declares a binding in a shared group`).not.toMatch(/@group\((?!2\))\d\)/);
      expect(own, `${e.id}.wgsl has no fragment entry point fs`).toMatch(/@fragment\s+fn\s+fs\b/);
    }
  });

  it('read the same struct whichever effect they are joined to', () => {
    const shared = structLayout(common, 'U');
    for (const e of EFFECTS) {
      expect(structLayout(`${common}\n${read(`${e.id}.wgsl`)}`, 'U'), e.id).toEqual(shared);
    }
  });

  it('draw over a ground with a shared helper (`over`, or `over_ground` for the plain one), in every effect but Ripples and Rain, which keep their own', () => {
    for (const e of EFFECTS.filter((x) => x.masked)) {
      expect(read(`${e.id}.wgsl`), `${e.id}.wgsl`).toMatch(/\bover(_ground)?\(/);
    }
  });
});
