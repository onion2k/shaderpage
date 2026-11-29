// The nine built drop-in files (dist/fx/fx-<id>.js, made by `npm run build:drop`), read as text: each a classic script,
// with no dynamic import, none of another effect's shaders, no test API, and under the plan's gzip ceiling
// (test/drop-checks.ts). Needs no browser, so it is quick; it runs with the smoke specs, after the build.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { EFFECTS } from '../src/effects/catalog';
import { dropViolations, GZIP_CEILING } from '../test/drop-checks';
import { DOWNLOAD_HEADROOM, overBudget } from '../test/perf-judging';

// SIZE (plans/drop-in.md, criterion 2). Each file is held on its own to the figures written under `drop` in
// smoke/perf-baseline.json, at the baseline plus the brochure download's headroom (DOWNLOAD_HEADROOM, 10%), and under the
// plan's 30 kB gzip ceiling. `DROP_UPDATE=1 npm run drop:update` writes the `drop` key from this build, and only that key.
const BASELINE = 'smoke/perf-baseline.json';
const UPDATING = process.env.DROP_UPDATE === '1';
interface Sizes {
  rawBytes: number;
  gzipBytes: number;
  budgetRawBytes: number;
  budgetGzipBytes: number;
}
const measured: Record<string, Sizes> = {};

test.describe.configure({ mode: 'serial' });

test.afterAll(() => {
  if (!UPDATING) return;
  if (Object.keys(measured).length !== EFFECTS.length)
    throw new Error('a file was not measured, so no baseline is written');
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<string, unknown>;
  baseline.drop = measured;
  writeFileSync(BASELINE, JSON.stringify(baseline, null, 2) + '\n');
});

for (const { id } of EFFECTS) {
  test(`dist/fx/fx-${id}.js is one classic script of one effect, under the size ceiling`, () => {
    const path = `dist/fx/fx-${id}.js`;
    expect(existsSync(path), `${path} is missing: run npm run build:drop`).toBe(true);
    const code = readFileSync(path, 'utf8');
    expect(dropViolations(id, code)).toEqual([]);
    const rawBytes = Buffer.byteLength(code);
    const gzipBytes = gzipSync(code, { level: 9 }).length;
    console.log(`fx-${id}.js: ${rawBytes} bytes raw, ${gzipBytes} gzip`);
    measured[id] = {
      rawBytes,
      gzipBytes,
      budgetRawBytes: Math.ceil(rawBytes * (1 + DOWNLOAD_HEADROOM)),
      budgetGzipBytes: Math.ceil(gzipBytes * (1 + DOWNLOAD_HEADROOM)),
    };
    expect(gzipBytes, 'gzip bytes against the plan\u2019s ceiling').toBeLessThan(GZIP_CEILING);
    if (UPDATING) return;
    const was = (JSON.parse(readFileSync(BASELINE, 'utf8')) as { drop?: Record<string, Sizes> }).drop?.[id];
    expect(was, `no drop.${id} in ${BASELINE}: write it with npm run drop:update`).toBeDefined();
    expect(
      overBudget(rawBytes, was?.budgetRawBytes ?? 0),
      `${rawBytes} raw bytes against a budget of ${was?.budgetRawBytes}`,
    ).toBe(false);
    expect(
      overBudget(gzipBytes, was?.budgetGzipBytes ?? 0),
      `${gzipBytes} gzip bytes against a budget of ${was?.budgetGzipBytes}`,
    ).toBe(false);
  });
}

test('dist/fx holds the nine files and the readme, and no other chunk or stylesheet', () => {
  expect(readdirSync('dist/fx').sort()).toEqual(['README.md', ...EFFECTS.map((e) => `fx-${e.id}.js`).sort()]);
});
