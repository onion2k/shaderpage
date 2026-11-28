// The build strips comments and spare whitespace from the shaders (tools/wgsl-minify.ts). There is no WGSL compiler in
// Node, so validity is held by the tokens: every shader reads as the same tokens before and after, which means no two
// tokens were joined and none split, and a shader with the same tokens is the same shader. Chrome compiling every
// effect from the built bundle is checked apart (the pass's report).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { minifyWgsl } from '../tools/wgsl-minify';

/** WGSL tokens, greedily, longest operator first. Comments are not tokens: they are removed first, here, simply. */
function tokens(text: string): string[] {
  const bare = text.replace(/\/\/[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
  const pattern =
    /0[xX][0-9a-fA-F.]+(?:[pP][+-]?\d+)?[fhiu]?|\d+\.?\d*(?:[eE][+-]?\d+)?[fhiu]?|\.\d+(?:[eE][+-]?\d+)?[fh]?|[A-Za-z_][A-Za-z0-9_]*|>>=|<<=|->|\+\+|--|&&|\|\||==|!=|<=|>=|<<|>>|[-+*/%&|^]=|[^\s]/g;
  return bare.match(pattern) ?? [];
}

const files = readdirSync('src/effects')
  .filter((f) => f.endsWith('.wgsl'))
  .map((f) => [f, readFileSync(`src/effects/${f}`, 'utf8')] as const);

describe('minifyWgsl', () => {
  it('drops line and block comments, nested ones too', () => {
    expect(minifyWgsl('let a = 1; // one\n/* two /* inner */ still */ let b = 2;')).toBe('let a = 1;let b = 2;');
  });

  it('collapses whitespace and removes the space beside braces, brackets, commas and semicolons', () => {
    expect(minifyWgsl('fn f( a : f32 ,\n   b : f32 )  -> f32 {\n  return a ;\n}\n')).toBe(
      'fn f(a : f32,b : f32)-> f32{return a;}',
    );
  });

  it('never joins two minuses, two plus signs or a less-than and a minus into one token', () => {
    const text = 'let a = b - -c; let d = e + +f; let g = h < -i; let j = k & &l;';
    const out = minifyWgsl(text);
    expect(out).toContain('b - -c');
    expect(out).toContain('e + +f');
    expect(tokens(out)).toEqual(tokens(text));
  });

  it('keeps the space between two words', () => {
    expect(minifyWgsl('var<uniform>   u : U;\nlet   x = 1;')).toBe('var<uniform> u : U;let x = 1;');
  });

  it('is idempotent', () => {
    for (const [, text] of files) expect(minifyWgsl(minifyWgsl(text))).toBe(minifyWgsl(text));
  });

  it('there are shaders to hold', () => {
    expect(files.length).toBeGreaterThanOrEqual(15);
  });

  describe.each(files)('%s', (_name, text) => {
    it('reads as the same tokens after', () => {
      expect(tokens(minifyWgsl(text))).toEqual(tokens(text));
    });
    it('has no comment left, and is shorter', () => {
      const out = minifyWgsl(text);
      expect(out).not.toMatch(/\/\/|\/\*|\*\//);
      expect(out.length).toBeLessThan(text.length);
    });
  });
});
