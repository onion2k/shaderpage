// The drop-in's decisions before it touches a page (src/drop/decide.ts): whether to run, what the script tag's data
// attributes say of the settings, and what the page's own toggle shows.
import { describe, expect, it } from 'vitest';
import {
  alreadyRunningLine,
  controlView,
  decideStart,
  effectsOffLine,
  foreignImages,
  foreignImagesLine,
  parseAttributes,
  rootLine,
  roundToStep,
} from '../src/drop/decide';
import { EFFECTS } from '../src/effects/catalog';
import { SETTINGS } from '../src/effects/settings';

const ALL = { drawableCanvas: true, updateElementGeometry: true, gpu: true, queueDraw: true };

describe('decideStart', () => {
  it('runs, on, where the browser can and motion is not reduced', () => {
    expect(decideStart({ existing: false, has: ALL, reduced: false, still: false })).toEqual({ kind: 'run', on: true });
  });
  it('runs, but off, where the system asks for reduced motion', () => {
    expect(decideStart({ existing: false, has: ALL, reduced: true, still: false })).toEqual({ kind: 'run', on: false });
  });
  it('runs, on, for a still effect even where the system asks for reduced motion', () => {
    expect(decideStart({ existing: false, has: ALL, reduced: true, still: true })).toEqual({ kind: 'run', on: true });
  });
  it('does nothing where another drop-in script is already here, whatever else is true', () => {
    expect(decideStart({ existing: true, has: ALL, reduced: false, still: false })).toEqual({ kind: 'guard' });
    expect(decideStart({ existing: true, has: { ...ALL, gpu: false }, reduced: true, still: false })).toEqual({
      kind: 'guard',
    });
  });
  it.each(['drawableCanvas', 'updateElementGeometry', 'gpu', 'queueDraw'] as const)(
    'is unsupported, with a reason, with no %s',
    (missing) => {
      const result = decideStart({ existing: false, has: { ...ALL, [missing]: false }, reduced: false, still: false });
      expect(result.kind).toBe('unsupported');
      if (result.kind === 'unsupported') expect(result.reason.length).toBeGreaterThan(10);
    },
  );
});

describe('the setting attributes', () => {
  it('are named by the settings themselves, every one lower case and safe in an attribute name', () => {
    for (const { id } of EFFECTS) for (const s of SETTINGS[id]) expect(s.name, `${id}.${s.name}`).toMatch(/^[a-z]+$/);
  });
  it('are not named like the two of the drop-in’s own', () => {
    for (const { id } of EFFECTS) for (const s of SETTINGS[id]) expect(['root', 'control']).not.toContain(s.name);
  });

  it('read a valid value as it stands', () => {
    expect(parseAttributes('snow', [{ name: 'data-flakes', value: '3000' }])).toEqual({
      values: { flakes: 3000 },
      warnings: [],
    });
  });
  it('hold a value to min and max', () => {
    expect(parseAttributes('snow', [{ name: 'data-flakes', value: '999999' }]).values).toEqual({ flakes: 6000 });
    expect(parseAttributes('snow', [{ name: 'data-flakes', value: '-5' }]).values).toEqual({ flakes: 300 });
  });
  it('round a value to its step from min, without float noise', () => {
    expect(parseAttributes('snow', [{ name: 'data-flakes', value: '3049' }]).values).toEqual({ flakes: 3000 });
    expect(parseAttributes('snow', [{ name: 'data-wind', value: '1.234' }]).values).toEqual({ wind: 1.25 });
    expect(parseAttributes('godrays', [{ name: 'data-brightness', value: '0.7' }]).values).toEqual({ brightness: 0.7 });
    expect(roundToStep(0.3, 0.25, 1.5, 0.05)).toBe(0.3);
  });
  it('ignore an unknown name, with one warning for it', () => {
    const parsed = parseAttributes('snow', [{ name: 'data-flake', value: '3000' }]);
    expect(parsed.values).toEqual({});
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings).toEqual(['fx-snow.js has no setting called data-flake; it is ignored.']);
  });
  it('ignore another effect’s setting', () => {
    const parsed = parseAttributes('water', [{ name: 'data-flakes', value: '3000' }]);
    expect(parsed.values).toEqual({});
    expect(parsed.warnings).toHaveLength(1);
  });
  it.each(['', '  ', 'lots', 'NaN', 'Infinity', '12px'])(
    'ignore a value that is not a number (%j), with a warning',
    (value) => {
      const parsed = parseAttributes('snow', [{ name: 'data-flakes', value }]);
      expect(parsed.values).toEqual({});
      expect(parsed.warnings).toEqual([`data-flakes="${value}" is not a number; it is ignored.`]);
    },
  );
  it('leave alone the drop-in’s own attributes, and any that are not data attributes', () => {
    const parsed = parseAttributes('snow', [
      { name: 'src', value: '/fx-snow.js' },
      { name: 'defer', value: '' },
      { name: 'data-fx-root', value: 'main' },
      { name: 'data-fx-control', value: '#fx' },
    ]);
    expect(parsed).toEqual({ values: {}, warnings: [] });
  });
  it('read several at once, and warn only of the bad one', () => {
    const parsed = parseAttributes('snow', [
      { name: 'data-flakes', value: '1000' },
      { name: 'data-size', value: 'big' },
      { name: 'data-glints', value: '0' },
    ]);
    expect(parsed.values).toEqual({ flakes: 1000, glints: 0 });
    expect(parsed.warnings).toHaveLength(1);
  });
});

describe('controlView', () => {
  it('is shown, and pressed, once effects can run and are on', () => {
    expect(controlView({ on: true, reason: null })).toEqual({ show: true, pressed: true });
  });
  it('is shown, and not pressed, where effects can run and are off (reduced motion, or turned off)', () => {
    expect(controlView({ on: false, reason: null })).toEqual({ show: true, pressed: false });
  });
  it('is not shown where effects cannot run, however they were wanted', () => {
    expect(controlView({ on: true, reason: 'This browser has no WebGPU, which draws the effects.' })).toEqual({
      show: false,
      pressed: false,
    });
    expect(controlView({ on: false, reason: 'x' })).toEqual({ show: false, pressed: false });
  });
});

describe('the console lines, as the readme words them', () => {
  it('says why effects are off, in the reason’s own words, lower case and without its full stop', () => {
    expect(effectsOffLine('This browser has no WebGPU, which draws the effects.')).toBe(
      '[fx] Effects are off: this browser has no WebGPU, which draws the effects.',
    );
    expect(effectsOffLine('there is no GPU adapter')).toBe('[fx] Effects are off: there is no GPU adapter.');
  });
  it('says a second script does nothing', () => {
    expect(alreadyRunningLine('snow')).toBe('[fx] An effect is already running on this page; fx-snow.js does nothing.');
  });
  it('says a root matches nothing, or is not a selector', () => {
    expect(rootLine('data-fx-root', '#nope', 'matches')).toBe(
      '[fx] data-fx-root="#nope" matches nothing; the effect does not start.',
    );
    expect(rootLine('data-fx-control', '#nope', 'matches')).toBe(
      '[fx] data-fx-control="#nope" matches nothing; it is ignored.',
    );
    expect(rootLine('data-fx-root', '(', 'invalid')).toBe(
      '[fx] data-fx-root="(" is not a valid selector; the effect does not start.',
    );
    expect(rootLine('data-fx-control', '(', 'invalid')).toBe(
      '[fx] data-fx-control="(" is not a valid selector; it is ignored.',
    );
  });
});

describe('images from other sites (plans/covering-ground.md, criterion 8)', () => {
  const here = 'http://localhost:5182';
  const img = (currentSrc: string, crossorigin = false) => ({ currentSrc, crossorigin });
  it('counts an image on another origin with no crossorigin attribute', () => {
    expect(foreignImages([img('http://127.0.0.1:5182/a.svg'), img('https://cdn.example.com/b.png')], here)).toBe(2);
  });
  it('does not count the page’s own origin, a crossorigin image, or a data or blob address', () => {
    expect(
      foreignImages(
        [
          img('http://localhost:5182/a.svg'),
          img('https://cdn.example.com/b.png', true),
          img('data:image/svg+xml,%3Csvg%3E'),
          img('blob:http://localhost:5182/1'),
          img(''),
        ],
        here,
      ),
    ).toBe(0);
  });
  it('says one image and many images in the readme’s words', () => {
    expect(foreignImagesLine(23)).toBe(
      '[fx] 23 images come from another site and are not drawn while the effect is on (the browser leaves them out of the canvas).',
    );
    expect(foreignImagesLine(1)).toBe(
      '[fx] 1 image comes from another site and is not drawn while the effect is on (the browser leaves it out of the canvas).',
    );
  });
});
