// The address as a link to an effect (src/link.ts): what `?effect=snow&wind=1.5` asks for, and what the address is
// rewritten to as the visitor goes. Criteria 1 and 2 of plans/deep-link.md.
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/effects/catalog';
import { readLink, writeLink } from '../src/link';
import { SETTINGS } from '../src/effects/settings';

describe('readLink (criterion 1)', () => {
  it('reads an effect and its settings', () => {
    expect(readLink('?effect=snow&wind=1.5')).toEqual({ effect: 'snow', values: { wind: 1.5 }, lines: [] });
  });
  it('holds a value to the maximum and the minimum', () => {
    expect(readLink('?effect=snow&wind=9').values).toEqual({ wind: 2 });
    expect(readLink('?effect=snow&wind=-3').values).toEqual({ wind: 0 });
  });
  it('rounds a value to the setting step', () => {
    expect(readLink('?effect=snow&wind=1.03').values).toEqual({ wind: 1.05 });
  });
  it('ignores an unknown effect, with one line, and the settings that had nothing to belong to, with one line each', () => {
    const none = readLink('?effect=nope');
    expect(none.effect).toBeUndefined();
    expect(none.values).toEqual({});
    expect(none.lines).toHaveLength(1);
    expect(none.lines[0]).toMatch(/^\[fx\] /);
    const more = readLink('?effect=nope&wind=x');
    expect(more.effect).toBeUndefined();
    expect(more.lines).toHaveLength(2);
  });
  it('ignores an unknown setting, with one line', () => {
    const got = readLink('?effect=snow&colour=red');
    expect(got.effect).toBe('snow');
    expect(got.values).toEqual({});
    expect(got.lines).toHaveLength(1);
    expect(got.lines[0]).toContain('colour');
  });
  it('ignores a value that is not a number, with one line', () => {
    for (const bad of ['x', '', 'Infinity']) {
      const got = readLink(`?effect=snow&wind=${bad}`);
      expect(got.values).toEqual({});
      expect(got.lines).toHaveLength(1);
    }
  });
  it('gives nothing for a setting with no effect, and says nothing', () => {
    expect(readLink('?wind=2')).toEqual({ effect: undefined, values: {}, lines: [] });
  });
  it('gives nothing for an empty address', () => {
    expect(readLink('')).toEqual({ effect: undefined, values: {}, lines: [] });
  });
  it('leaves test and break alone, without a line', () => {
    expect(readLink('?test&break=snow&effect=paper&grain=2')).toEqual({
      effect: 'paper',
      values: { grain: 2 },
      lines: [],
    });
    expect(readLink('?test=live').lines).toEqual([]);
  });
  it('lets the last of a repeated name win', () => {
    expect(readLink('?effect=snow&wind=1&wind=1.5').values).toEqual({ wind: 1.5 });
    expect(readLink('?effect=snow&effect=paper&grain=2')).toMatchObject({ effect: 'paper', values: { grain: 2 } });
  });
  it('reads a setting of another effect as unknown to this one', () => {
    const got = readLink('?effect=paper&wind=1.5');
    expect(got.values).toEqual({});
    expect(got.lines).toHaveLength(1);
  });
});

describe('writeLink (criterion 2)', () => {
  it('writes the effect and only the settings that differ from the defaults', () => {
    expect(writeLink('', '', 'snow', { wind: 1.5, flakes: 3000, glints: 1 })).toBe('?effect=snow&flakes=3000&wind=1.5');
  });
  it('writes nothing for Ripples at its defaults', () => {
    expect(writeLink('', '', 'ripples', {})).toBe('');
    expect(writeLink('', '', 'ripples', { strength: 1, speed: 1 })).toBe('');
    expect(writeLink('?effect=snow&wind=2', '', 'ripples', {})).toBe('');
  });
  it('writes Ripples when a setting is not the default', () => {
    expect(writeLink('', '', 'ripples', { strength: 1.5 })).toBe('?effect=ripples&strength=1.5');
  });
  it('keeps the other names and the hash', () => {
    expect(writeLink('?test&break=snow', '#questions', 'paper', { grain: 2 })).toBe(
      '?test&break=snow&effect=paper&grain=2#questions',
    );
    expect(writeLink('?test', '#how', 'ripples', {})).toBe('?test#how');
  });
  it('removes the old effect and its settings when the effect changes', () => {
    expect(writeLink('?test&effect=snow&wind=1.5&flakes=3000', '', 'paper', {})).toBe('?test&effect=paper');
  });
  it('keeps a name it does not know', () => {
    expect(writeLink('?utm=a%20b&effect=snow', '', 'paper', {})).toBe('?utm=a%20b&effect=paper');
  });
  it('round-trips every effect at the highest and lowest of its settings', () => {
    for (const { id } of EFFECTS) {
      for (const pick of ['min', 'max'] as const) {
        const values = Object.fromEntries(SETTINGS[id].map((s) => [s.name, s[pick]]));
        const written = writeLink('?test', '#how', id, values);
        const [search, hash] = written.split('#');
        expect(hash).toBe('how');
        const read = readLink(search);
        expect(read.effect, `${id} ${pick}`).toBe(id);
        expect(read.lines).toEqual([]);
        const kept = Object.fromEntries(
          Object.entries(values).filter(([n]) => values[n] !== SETTINGS[id].find((s) => s.name === n)!.default),
        );
        expect(read.values, `${id} ${pick}`).toEqual(kept);
      }
    }
  });
});
