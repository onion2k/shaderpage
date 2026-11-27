// Criterion 13: no CSS animation or transition outside a `prefers-reduced-motion: no-preference` block. Read from
// every CSS file under src/styles and any <style> in index.html, so a file added later is held without a change here.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const OK_BLOCK = /@media[^{]*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/i;
const MOTION = /^\s*(animation(-[a-z-]+)?|transition(-[a-z-]+)?|scroll-behavior)\s*:/i;
const AT_KEYFRAMES = /^\s*@(-webkit-)?keyframes\b/i;

/** The declarations (and keyframes) that move things and are not inside a no-preference media block. */
export function motionOutsideBlock(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  const stack: boolean[] = []; // one entry per open block: is it a no-preference block
  let start = 0;
  const inOk = () => stack.some(Boolean);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '{' && ch !== '}' && ch !== ';') continue;
    const piece = text.slice(start, i);
    if (ch === '{') {
      if (!inOk() && AT_KEYFRAMES.test(piece)) found.push(piece.trim());
      stack.push(OK_BLOCK.test(piece));
    } else {
      if (!inOk() && MOTION.test(piece)) found.push(piece.trim());
      if (ch === '}') stack.pop();
    }
    start = i + 1;
  }
  return found;
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : [],
  );
}

describe('motionOutsideBlock, on fixtures', () => {
  it('passes a transition inside a no-preference block', () => {
    const css = '@media (prefers-reduced-motion: no-preference) { a { transition: color 0.2s; animation: spin 1s } }';
    expect(motionOutsideBlock(css)).toEqual([]);
  });
  it('fails a transition outside it', () => {
    expect(motionOutsideBlock('a { color: red; transition: color 0.2s }')).toEqual(['transition: color 0.2s']);
  });
  it('fails an animation, a longhand, and smooth scrolling outside it', () => {
    const css = 'a { animation: spin 1s; } b { transition-duration: 1s; } html { scroll-behavior: smooth }';
    expect(motionOutsideBlock(css)).toHaveLength(3);
  });
  it('fails one inside a reduce block, and one after a no-preference block has closed', () => {
    const css =
      '@media (prefers-reduced-motion: reduce) { a { animation: none; transition: none } }' +
      '@media (prefers-reduced-motion: no-preference) { a { transition: color 1s } } b { animation: x 1s }';
    expect(motionOutsideBlock(css)).toHaveLength(3);
  });
  it('fails keyframes outside the block, and ignores motion words in comments', () => {
    expect(motionOutsideBlock('@keyframes spin { to { opacity: 1 } }')).toHaveLength(1);
    expect(motionOutsideBlock('/* transition: all 1s; */ a { color: red }')).toEqual([]);
  });
});

describe('the site', () => {
  const files = cssFiles(join(ROOT, 'src', 'styles'));
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const styleTags = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);

  it('has stylesheets to read', () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });
  it.each(files.map((f) => [f.slice(ROOT.length + 1), f]))(
    '%s has no motion outside a no-preference block',
    (_n, f) => {
      expect(motionOutsideBlock(readFileSync(f, 'utf8'))).toEqual([]);
    },
  );
  it('index.html has no motion in any <style>', () => {
    for (const css of styleTags) expect(motionOutsideBlock(css)).toEqual([]);
  });
  it('index.html has no inline style attribute that moves things', () => {
    expect(html).not.toMatch(/style="[^"]*(animation|transition)/i);
  });
});
