// Strips comments and spare whitespace from WGSL, so that the shaders cost fewer bytes to download. The source files
// stay commented; only the text the build bundles is shortened. A minifier that changed what a shader means would
// break it silently, so this one does the least that pays: it never joins two tokens into one and never splits one.
// `test/wgsl-minify.test.ts` holds that by reading the tokens of each shader before and after.
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Removes `//` comments (to the line's end) and `/* *\/` comments, which WGSL lets nest, leaving a space or newline. */
function stripComments(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('//', i)) {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (text.startsWith('/*', i)) {
      let depth = 1;
      i += 2;
      while (i < text.length && depth > 0) {
        if (text.startsWith('/*', i)) {
          depth++;
          i += 2;
        } else if (text.startsWith('*/', i)) {
          depth--;
          i += 2;
        } else i++;
      }
      out += ' ';
    } else out += text[i++];
  }
  return out;
}

/**
 * The shader text with its comments gone, each run of whitespace made one space, and the space beside `{ } ( ) , ;`
 * dropped, since no token of WGSL can begin or end with one of those and two tokens are never merged by taking out
 * the space beside them. Everything else keeps its spaces, so `a - -b` stays two minuses and not a decrement.
 */
export function minifyWgsl(text: string): string {
  return stripComments(text)
    .replace(/\s+/g, ' ')
    .replace(/ ?([{}(),;]) ?/g, '$1')
    .trim();
}

/** Serves each `.wgsl?raw` import minified, in the dev server and in the build, so what the smoke tests draw is what ships. */
export function wgslMinify(): Plugin {
  return {
    name: 'wgsl-minify',
    enforce: 'pre',
    load(id) {
      const [file, query] = id.split('?');
      if (!file.endsWith('.wgsl') || query !== 'raw') return null;
      return `export default ${JSON.stringify(minifyWgsl(readFileSync(file, 'utf8')))};`;
    },
  };
}
