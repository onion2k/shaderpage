// The nine built drop-in files (dist/fx/fx-<id>.js, made by `npm run build:drop`), read as text: each a classic script,
// with no dynamic import, none of another effect's shaders, no test API, and under the plan's gzip ceiling
// (test/drop-checks.ts). Needs no browser, so it is quick; it runs with the smoke specs, after the build.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { EFFECTS } from '../src/effects/catalog';
import { dropViolations } from '../test/drop-checks';

for (const { id } of EFFECTS) {
  test(`dist/fx/fx-${id}.js is one classic script of one effect, under the size ceiling`, () => {
    const path = `dist/fx/fx-${id}.js`;
    expect(existsSync(path), `${path} is missing: run npm run build:drop`).toBe(true);
    const code = readFileSync(path, 'utf8');
    expect(dropViolations(id, code)).toEqual([]);
    console.log(`fx-${id}.js: ${code.length} bytes raw, ${gzipSync(code, { level: 9 }).length} gzip`);
  });
}

test('dist/fx holds the nine files and the readme, and no other chunk or stylesheet', () => {
  expect(readdirSync('dist/fx').sort()).toEqual(['README.md', ...EFFECTS.map((e) => `fx-${e.id}.js`).sort()]);
});
