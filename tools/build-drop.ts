// Builds the nine drop-in files: one Vite build for each effect, because library mode cannot make an IIFE from several
// entries in one build. Each is a classic script (`format: 'iife'`) of one entry, src/drop/<id>.ts, with the WGSL
// stripped as the app's is, written to dist/fx/fx-<id>.js. There is no CSS file and no second chunk, so the file is
// the whole of what a page loads. `dist/` is not emptied: the app's own build is there beside it. Run it by
// `npm run build:drop`, or as the last step of `npm run build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { EFFECTS } from '../src/effects/catalog';
import { wgslMinify } from './wgsl-minify';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${ROOT}dist/fx`;

for (const { id } of EFFECTS) {
  await build({
    root: ROOT,
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    plugins: [wgslMinify()],
    build: {
      outDir: OUT,
      emptyOutDir: false,
      cssCodeSplit: false,
      lib: {
        entry: `${ROOT}src/drop/${id}.ts`,
        formats: ['iife'],
        name: `htmlgpuFx_${id}`,
        fileName: () => `fx-${id}.js`,
      },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
}

mkdirSync(OUT, { recursive: true });
copyFileSync(`${ROOT}fx/README.md`, `${OUT}/README.md`);
