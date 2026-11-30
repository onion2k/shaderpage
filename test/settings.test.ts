// The settings catalog (plans/effect-settings.md, part 1): every effect has its settings, each default sits in its range
// and on a step, each default is the number the constant it replaces held, and `paramsFor` puts each value in the slot
// the shader reads it from.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS, type EffectId } from '../src/effects/catalog';
import { POOL } from '../src/effects/water';
import { FLAKES } from '../src/effects/snow';
import { FIRE_POWER } from '../src/effects/smoke';
import { RIPPLE_LIFE } from '../src/effects/ripples';
import { REGROW_AFTER } from '../src/effects/webs';
import { GRAVITY, VISCOSITY } from '../src/effects/water';
import {
  PARAM_FLOATS,
  SETTINGS,
  clampSetting,
  defaultsFor,
  findSetting,
  paramsFor,
  showSetting,
} from '../src/effects/settings';

const labels: Record<EffectId, string[]> = {
  ripples: ['Strength', 'Speed', 'Lasts'],
  godrays: ['Brightness', 'Shadow', 'Reach'],
  cobwebs: ['Threads', 'Spacing', 'Grows back after'],
  snow: ['Flakes', 'Size', 'Wind', 'Glints'],
  smoke: ['Fire', 'Smoke', 'Rise'],
  water: ['Amount', 'Flow', 'Thickness'],
  neon: ['Brightness', 'Glow width', 'Flicker'],
  caustics: ['Brightness', 'Scale', 'Speed'],
  rain: ['Drops', 'Drop size', 'Bend'],
  dissolve: ['Brush', 'Breaks at', 'Gravity', 'Comes back after'],
  ink: ['Brush', 'Spread', 'Dries in', 'Fades after'],
  garden: ['Flowers after', 'Reading counts', 'Sway'],
  shadows: ['Depth', 'Softness', 'Strength', 'Light from'],
  paper: ['Grain', 'Fibres', 'Grain size'],
  dapple: ['Strength', 'Leaf size', 'Breeze'],
  stretch: ['Stretch', 'Colour split'],
};

const wgsl = (name: string) => readFileSync(new URL(`../src/effects/${name}.wgsl`, import.meta.url), 'utf8');

describe('the catalog of settings', () => {
  it('has the table in the plan: each effect, its labels in order', () => {
    for (const { id } of EFFECTS)
      expect(
        SETTINGS[id].map((s) => s.label),
        id,
      ).toEqual(labels[id]);
    expect(EFFECTS.reduce((n, e) => n + SETTINGS[e.id].length, 0)).toBe(51); // the settings plan's 29, Dissolve's four, Ink's four and Garden's three (plans/dissolve-ink-garden.md), and Shadows' four, Paper's three and Dappled shade's three (plans/quiet-effects.md)
  });

  it('has each default inside its range and on a step from the lowest', () => {
    for (const { id } of EFFECTS)
      for (const s of SETTINGS[id]) {
        expect(s.default, `${id} ${s.name}`).toBeGreaterThanOrEqual(s.min);
        expect(s.default, `${id} ${s.name}`).toBeLessThanOrEqual(s.max);
        const steps = (s.default - s.min) / s.step;
        expect(Math.abs(steps - Math.round(steps)), `${id} ${s.name} is on a step`).toBeLessThan(1e-9);
        const top = (s.max - s.min) / s.step;
        expect(Math.abs(top - Math.round(top)), `${id} ${s.name} ends on a step`).toBeLessThan(1e-9);
      }
  });

  it('has names that are unique within an effect, and a slot at most once', () => {
    for (const { id } of EFFECTS) {
      const names = SETTINGS[id].map((s) => s.name);
      expect(new Set(names).size).toBe(names.length);
      const slots = SETTINGS[id].flatMap((s) => (s.slot === undefined ? [] : [s.slot]));
      expect(new Set(slots).size).toBe(slots.length);
      for (const slot of slots) expect(slot).toBeLessThan(PARAM_FLOATS);
    }
  });

  it('has the count settings, and only them, rebuild, each with its note', () => {
    const rebuilds = EFFECTS.flatMap((e) => SETTINGS[e.id].filter((s) => s.rebuild).map((s) => `${e.id}.${s.name}`));
    expect(rebuilds).toEqual(['snow.flakes', 'water.amount']);
    expect(findSetting('snow', 'flakes')?.note).toBe('Starts the snow again');
    expect(findSetting('water', 'amount')?.note).toBe('Starts the water again');
  });

  it('shows each value in words', () => {
    expect(showSetting('snow', 'flakes', 1500)).toBe('1,500 flakes');
    expect(showSetting('ripples', 'life', 2.2)).toBe('2.2 s');
    expect(showSetting('ripples', 'strength', 1.5)).toBe('×1.5');
    expect(showSetting('godrays', 'reach', 640)).toBe('640 px');
    expect(showSetting('water', 'amount', 64000)).toBe('64,000 particles');
  });
});

describe('the defaults are the numbers the constants held (criterion 2)', () => {
  const d = (id: EffectId, name: string) => findSetting(id, name)?.default;

  it('equals the constants that stay in the script', () => {
    expect(d('ripples', 'life')).toBe(RIPPLE_LIFE);
    expect(d('cobwebs', 'regrow')).toBe(REGROW_AFTER);
    expect(d('snow', 'flakes')).toBe(FLAKES);
    expect(d('water', 'amount')).toBe(POOL);
    expect(d('water', 'thickness')).toBe(VISCOSITY);
    expect(d('smoke', 'fire')).toBe(FIRE_POWER);
    expect(GRAVITY).toBe(360);
  });

  it('equals the shaders` constants as they were before, and the shaders no longer carry them', () => {
    const was: [EffectId, string, string, number][] = [
      ['ripples', 'life', 'LIFE', 2.2],
      ['godrays', 'shadow', 'SHADOW', 0.32],
      ['godrays', 'reach', 'REACH', 640],
      ['cobwebs', 'threads', 'STRENGTH', 0.6],
      ['cobwebs', 'spacing', 'PITCH', 13],
      ['neon', 'width', 'WIDE', 110],
      ['caustics', 'scale', 'TILE', 460],
      ['rain', 'bend', 'MAX_SHIFT', 6],
    ];
    for (const [id, name, constant, value] of was) {
      expect(d(id, name), `${id} ${name}`).toBe(value);
      expect(wgsl(id), `${id}.wgsl no longer declares ${constant}`).not.toMatch(new RegExp(`const ${constant}\\b`));
    }
    // The rain's cut was a literal in the shader.
    expect(d('rain', 'drops')).toBe(0.6);
    expect(wgsl('rain')).not.toMatch(/> 0\.6/);
  });

  it('has every multiplier default at 1, so that the constant it scales is untouched', () => {
    for (const [id, name] of [
      ['ripples', 'strength'],
      ['ripples', 'speed'],
      ['stretch', 'stretch'],
      ['stretch', 'split'],
      ['godrays', 'brightness'],
      ['snow', 'size'],
      ['snow', 'wind'],
      ['snow', 'glints'],
      ['smoke', 'smoke'],
      ['smoke', 'rise'],
      ['water', 'flow'],
      ['neon', 'brightness'],
      ['neon', 'flicker'],
      ['caustics', 'brightness'],
      ['caustics', 'speed'],
      ['rain', 'size'],
    ] as const)
      expect(d(id, name), `${id} ${name}`).toBe(1);
  });
});

describe('values', () => {
  it('are clamped to the range, and a value that is not a number is the default', () => {
    expect(clampSetting('snow', 'wind', 9)).toBe(2);
    expect(clampSetting('snow', 'wind', -1)).toBe(0);
    expect(clampSetting('snow', 'wind', Number.NaN)).toBe(1);
    expect(clampSetting('snow', 'wind', 1.25)).toBe(1.25);
  });

  it('start as the defaults, each effect on its own', () => {
    const a = defaultsFor('snow');
    a.wind = 2;
    expect(defaultsFor('snow').wind).toBe(1);
    expect(Object.keys(defaultsFor('rain'))).toEqual(['drops', 'size', 'bend']);
  });
});

describe('paramsFor', () => {
  it('packs each value into its slot, and the rest as 0', () => {
    for (const { id } of EFFECTS) {
      const values = defaultsFor(id);
      const out = paramsFor(id, values);
      expect(out.length).toBe(PARAM_FLOATS);
      for (const s of SETTINGS[id])
        if (s.slot !== undefined) expect(out[s.slot], `${id} ${s.name}`).toBe(Math.fround(s.default));
      const used = SETTINGS[id].flatMap((s) => (s.slot === undefined ? [] : [s.slot]));
      out.forEach((v, i) => {
        if (!used.includes(i)) expect(v).toBe(0);
      });
    }
  });

  it('puts the ripples` three settings in slots 0 to 2, leaves slot 3 empty, and clamps what is out of range', () => {
    const out = paramsFor('ripples', { strength: 9, speed: 0, life: 2.2 });
    expect(Array.from(out.slice(0, 4))).toEqual([2, 0.5, Math.fround(2.2), 0]);
    expect(SETTINGS.ripples.some((s) => s.slot === 3)).toBe(false);
  });

  it('puts Scroll stretch`s two settings in slots 0 and 1, both at ×1 to ×2 in steps of 0.05', () => {
    expect(SETTINGS.stretch.map((s) => [s.name, s.slot, s.min, s.max, s.step, s.default])).toEqual([
      ['stretch', 0, 0, 2, 0.05, 1],
      ['split', 1, 0, 2, 0.05, 1],
    ]);
    const out = paramsFor('stretch', { stretch: 9, split: -1 });
    expect(Array.from(out.slice(0, 2))).toEqual([2, 0]);
  });

  it('fills a buffer it is handed, so that nothing is made each frame', () => {
    const buffer = new Float32Array(PARAM_FLOATS);
    expect(paramsFor('godrays', defaultsFor('godrays'), buffer)).toBe(buffer);
    expect(buffer[2]).toBe(640);
  });
});

describe('each slot is read by the shader for the thing its setting says (a setting wired to the wrong slot)', () => {
  // The shader's own text is pinned, setting by setting: a swap of two slots in settings.ts, or of two reads in a
  // shader, leaves each file consistent with itself and is caught here. `x y z w` of `params[0]` are slots 0 to 3.
  const reads: Record<string, RegExp> = {
    'ripples.strength': /r\.w\s*\*\s*PUSH\s*\*\s*u\.params\[0\]\.x/,
    'ripples.speed': /age\s*\*\s*SPEED\s*\*\s*u\.params\[0\]\.y/,
    'ripples.life': /let life = u\.params\[0\]\.z/,
    'stretch.stretch': /LAG\s*\*\s*u\.params\[0\]\.x/,
    'stretch.split': /FRINGE\s*\*\s*u\.params\[0\]\.y/,
    'godrays.brightness': /LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x/,
    'godrays.shadow': /1\.0\s*-\s*u\.params\[0\]\.y\s*\*\s*o/,
    'godrays.reach': /let reach = u\.params\[0\]\.z/,
    'cobwebs.threads': /cover\s*\*\s*u\.params\[0\]\.x/,
    'cobwebs.spacing': /let pitch = u\.params\[0\]\.y/,
    'smoke.smoke': /let smoke = soft\.z[^;]*\*\s*u\.params\[0\]\.x;/,
    'neon.brightness': /LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x/,
    'neon.width': /let wide = u\.params\[0\]\.y/,
    'caustics.brightness': /LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x/,
    'caustics.scale': /u\.scale\s*\*\s*u\.params\[0\]\.y/,
    'caustics.speed': /u\.time\s*\*\s*u\.params\[0\]\.z\s*\*\s*0\.5[\s\S]*u\.time\s*\*\s*u\.params\[0\]\.z\s*\*\s*0\.8/,
    'rain.drops': />\s*u\.params\[0\]\.x\)\s*\{\s*return/,
    'rain.size': /pow\(hash\(cell, k \+ 4\.0\), 1\.5\)\)\s*\*\s*u\.params\[0\]\.y/,
    'rain.bend': /len\s*>\s*u\.params\[0\]\.z/,
    'ink.fades': /u\.time - dried - u\.params\[0\]\.x/,
    'garden.sway': /let sway = u\.params\[0\]\.x\s*\*/,
    'shadows.depth': /let depth = u\.params\[0\]\.x;/,
    'shadows.softness': /let soft = u\.params\[0\]\.y;/,
    'shadows.strength': /SHADOW_MAX\s*\*\s*u\.params\[0\]\.z/,
    'shadows.angle': /let angle = u\.params\[0\]\.w\s*\*\s*DEG;/,
    'paper.grain': /GRAIN_MAX\s*\*\s*u\.params\[0\]\.x/,
    'paper.fibres': /FIBRE_MAX\s*\*\s*u\.params\[0\]\.y/,
    'paper.size': /grain\(p \/ u\.params\[0\]\.z\)/,
    'dapple.strength': /select\(sun \* SUN_MAX, shade \* SHADE_MAX, light\) \* u\.params\[0\]\.x/,
    'dapple.leaf': /let size = u\.params\[0\]\.y;/,
    'dapple.breeze': /let t = u\.time \* u\.params\[0\]\.z;/,
  };

  it('pins every setting that has a slot, and no other', () => {
    const slotted = EFFECTS.flatMap((e) =>
      SETTINGS[e.id].filter((s) => s.slot !== undefined).map((s) => `${e.id}.${s.name}`),
    );
    expect(Object.keys(reads).sort()).toEqual(slotted.sort());
  });

  it.each(Object.entries(reads))('%s', (key, pattern) => {
    const [id, name] = key.split('.') as [EffectId, string];
    const slot = findSetting(id, name)?.slot ?? -1;
    // The slot the shader reads it at is the one the pattern names: x y z w of params[0] for 0 to 3.
    const named = /params\[0\]\.([xyzw])/.exec(pattern.source.replace(/\\/g, ''))?.[1];
    expect('xyzw'.indexOf(named ?? '?'), `${key}: slot ${slot}`).toBe(slot);
    expect(wgsl(id)).toMatch(pattern);
  });
});

describe('Scroll stretch and Ripples (plans/scroll-stretch.md)', () => {
  it('keeps the old bend`s numbers in stretch.wgsl, and none of the bend in ripples.wgsl', () => {
    expect(wgsl('stretch')).toMatch(/const LAG\s*=\s*0\.04;/);
    expect(wgsl('stretch')).toMatch(/const FRINGE\s*=\s*8\.0;/);
    expect(wgsl('stretch')).toMatch(/u\.scroll\s*\*\s*LAG\s*\*\s*u\.params\[0\]\.x\s*\*\s*u\.res\.y\s*\*\s*sin\(/);
    expect(wgsl('stretch')).toMatch(/u\.scroll\s*\*\s*FRINGE\s*\*\s*u\.params\[0\]\.y\s*\*\s*u\.scale/);
    expect(wgsl('ripples')).not.toMatch(/LAG|FRINGE|u\.scroll|params\[0\]\.w/);
    // Scroll stretch draws no rings of its own.
    expect(wgsl('stretch')).not.toMatch(/u\.ripples|u\.count/);
    expect(wgsl('ripples').match(/textureSampleLevel/g)).toHaveLength(1);
  });
});
