// The checks on a drop-in file's text (test/drop-checks.ts), each shown able to fail by a file made to break it, and a
// file made right shown to pass. The real files are read after a build, by smoke/drop-files.spec.ts.
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/effects/catalog';
import { dropViolations, marker, OWN } from './drop-checks';

/** A minimal file that is right for an effect: a classic script holding its own shaders as text. */
function good(id: (typeof EFFECTS)[number]['id'], extra = ''): string {
  const shaders = OWN[id].map((f) => JSON.stringify(marker(f))).join(',');
  return `(function(){"use strict";var s=[${shaders}];${extra}})();`;
}

describe('dropViolations', () => {
  it('passes a classic script that holds its own shaders', () => {
    expect(dropViolations('snow', good('snow'))).toEqual([]);
  });
  it('fails an export statement', () => {
    expect(dropViolations('snow', good('snow') + 'export{s};').join()).toMatch(/not a classic script/);
  });
  it('fails an import statement', () => {
    expect(dropViolations('snow', 'import "x";' + good('snow')).join()).toMatch(/not a classic script/);
  });
  it('fails a dynamic import()', () => {
    expect(dropViolations('snow', good('snow', 'import("./x.js");')).join()).toMatch(/dynamic import/);
  });
  it('fails another effect’s shader text', () => {
    const code = good('snow', `var o=${JSON.stringify(marker('rain'))};`);
    expect(dropViolations('snow', code).join()).toMatch(/holds rain's shader rain\.wgsl/);
  });
  it('fails a file without its own shader', () => {
    expect(dropViolations('snow', good('rain')).join()).toMatch(/lacks its own shader snow\.wgsl/);
  });
  it('fails the test API', () => {
    expect(dropViolations('snow', good('snow', 'window.site={};')).join()).toMatch(/test API/);
  });
  it('fails a file over the gzip ceiling', () => {
    // Random-looking text does not compress, so this is over 30,000 bytes gzipped.
    let seed = 1;
    const noise = Array.from({ length: 80_000 }, () => {
      seed = (seed * 48271) % 2147483647;
      return (seed % 36).toString(36);
    }).join('');
    expect(dropViolations('snow', good('snow', `var n="${noise}";`)).join()).toMatch(/gzipped, over the/);
  });
});
