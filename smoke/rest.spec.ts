// `expectRest` (smoke/site.ts) holds the rest tolerance, and the canvas specs only ever hand it pictures that are
// inside it. So it is held here with made-up differences, one just inside each limit and one just over: no browser.
import { expect, test } from '@playwright/test';
import { expectRest, REST, type Diff } from './site';

const diffOf = (over: Partial<Diff>): Diff => ({
  count: 0,
  low: 0,
  high: 0,
  maxDelta: 0,
  width: 10,
  height: 10,
  ...over,
});

test.describe('expectRest', () => {
  test('lets a difference at every limit through', () => {
    expect(() =>
      expectRest(diffOf({ maxDelta: REST.maxLevels, high: REST.maxOverTwo, low: REST.maxOneOrTwo })),
    ).not.toThrow();
    expect(() => expectRest(diffOf({}))).not.toThrow();
  });

  test('fails one level too many', () => {
    expect(() => expectRest(diffOf({ maxDelta: REST.maxLevels + 1 }))).toThrow(/largest channel difference/);
  });

  test('fails one pixel too many over 2 levels', () => {
    expect(() => expectRest(diffOf({ high: REST.maxOverTwo + 1 }))).toThrow(/more than 2 levels/);
  });

  test('fails one pixel too many at 1 or 2 levels', () => {
    expect(() => expectRest(diffOf({ low: REST.maxOneOrTwo + 1 }))).toThrow(/1 or 2 levels/);
  });
});
