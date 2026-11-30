// What a drop-in file must be, as checks on its text: shared by the unit test (which feeds it bad files to show each
// check can fail) and by smoke/drop-files.spec.ts (which reads the real files in dist/fx/ after a build). A file is one
// classic script of one effect, in the plan's size ceiling, with none of the test API in it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Script } from 'node:vm';
import { EFFECTS, type EffectId } from '../src/effects/catalog';
import { minifyWgsl } from '../tools/wgsl-minify';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The plan's ceiling for one file, gzipped. */
export const GZIP_CEILING = 30_000;

/** The shader files each effect owns, apart from the shared ones (common, halo, solid) that any page needs. */
export const OWN: Record<EffectId, string[]> = {
  ripples: ['ripples'],
  godrays: ['godrays'],
  cobwebs: ['cobwebs'],
  snow: ['snow', 'snow-step', 'snow-flakes'],
  smoke: ['smoke', 'smoke-step'],
  water: ['water', 'water-step'],
  neon: ['neon'],
  caustics: ['caustics'],
  rain: ['rain'],
  dissolve: ['dissolve', 'dissolve-step', 'dissolve-grains', 'dissolve-source'],
  ink: ['ink', 'ink-step', 'ink-source'],
  garden: ['garden'],
  shadows: ['shadows'],
  paper: ['paper'],
  dapple: ['dapple'],
  stretch: ['stretch'],
};

/** Each owned file as a bundle holds it: a stretch from the middle of the file, so that a shared header cannot match. */
export function marker(file: string): string {
  const text = minifyWgsl(readFileSync(`${ROOT}src/effects/${file}.wgsl`, 'utf8'));
  const from = Math.floor(text.length / 2);
  return text.slice(from, from + 120);
}

/** Everything wrong with one drop-in file's text; empty where it is right. */
export function dropViolations(id: EffectId, code: string): string[] {
  const found: string[] = [];
  // A classic script has no `import` or `export` statement (nor `import.meta`): compiled as one, it would not parse.
  try {
    new Script(code, { filename: `fx-${id}.js` });
  } catch (error) {
    found.push(`not a classic script: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (/\bimport\s*\(/.test(code)) found.push('has a dynamic import()');
  if (/\bimport\s*\.\s*meta\b/.test(code)) found.push('has import.meta');
  for (const file of OWN[id]) if (!code.includes(marker(file))) found.push(`lacks its own shader ${file}.wgsl`);
  for (const other of EFFECTS) {
    if (other.id === id) continue;
    for (const file of OWN[other.id])
      if (code.includes(marker(file))) found.push(`holds ${other.id}'s shader ${file}.wgsl`);
  }
  // The test API puts `window.site` on the page, and is the only code that does.
  if (/window\.site\b|\bsite:\s*\w+\s*\}\s*\)/.test(code) || code.includes('Object.assign(window,{site')) {
    found.push('holds the test API (window.site)');
  }
  const gzipped = gzipSync(code, { level: 9 }).length;
  if (gzipped >= GZIP_CEILING) found.push(`is ${gzipped} bytes gzipped, over the ${GZIP_CEILING} ceiling`);
  return found;
}
