// A page that wants one effect must carry one effect: a bundle that imports one module under `src/fx/effects/` holds
// that effect's shaders and its GPU kit, and none of the other eight's. It is held by building each module on its own,
// as Vite builds the site, and reading the output for each effect's own shader text (as the build serves it, with
// the comments and spare whitespace stripped). Without it the registry would work and yet drag every effect into every
// page, which is exactly what the drop-in files cannot afford.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import { EFFECTS, type EffectId } from '../src/effects/catalog';
import { wgslMinify } from '../tools/wgsl-minify';
import { marker, OWN } from './drop-checks';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

async function bundled(id: EffectId): Promise<string> {
  const result = await build({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    plugins: [wgslMinify()],
    build: {
      write: false,
      minify: false,
      lib: { entry: `${ROOT}src/fx/effects/${id}.ts`, formats: ['es'], fileName: id },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const code: string[] = [];
  for (const out of outputs) {
    if (!('output' in out)) continue;
    for (const chunk of out.output) if (chunk.type === 'chunk') code.push(chunk.code);
  }
  return code.join('\n');
}

describe('a bundle of one effect module', () => {
  const built = new Map<EffectId, string>();
  beforeAll(async () => {
    for (const { id } of EFFECTS) built.set(id, await bundled(id));
  }, 120_000);

  it.each(EFFECTS.map((e) => e.id))('%s holds its own shaders and no other effect’s', (id) => {
    const code = built.get(id) ?? '';
    for (const file of OWN[id]) expect(code, `${id} lacks ${file}.wgsl`).toContain(marker(file));
    const foreign = EFFECTS.filter((e) => e.id !== id).flatMap((e) => OWN[e.id].map((file) => [e.id, file] as const));
    const found = foreign.filter(([, file]) => code.includes(marker(file))).map(([other, file]) => `${other}:${file}`);
    expect(found).toEqual([]);
  });

  it('holds the simulation kit only of the effects that have one', () => {
    const solid = marker('solid');
    for (const { id } of EFFECTS) {
      const has = ['snow', 'smoke', 'water'].includes(id);
      expect(built.get(id)?.includes(solid), `${id}: the solid grid's shader`).toBe(has);
    }
  });
});
