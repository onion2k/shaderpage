// Reads a colour as a stylesheet writes it, so that the shader's ground comes from the `--ground` token and not from
// a number kept beside it. `getComputedStyle(...).getPropertyValue('--ground')` returns the token's own text. Only the
// forms a token can be written in are read; anything else is null, so that a wrong colour is a refusal and not a
// guess. Pure.

export interface Colour {
  /** Each channel 0..1. */
  r: number;
  g: number;
  b: number;
  a: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function hex(text: string): Colour | null {
  const digits = text.slice(1);
  if (!/^[0-9a-f]+$/i.test(digits)) return null;
  let full: string;
  if (digits.length === 3 || digits.length === 4) full = [...digits].map((d) => d + d).join('');
  else if (digits.length === 6 || digits.length === 8) full = digits;
  else return null;
  const byte = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return { r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) : 1 };
}

function channel(part: string, whole: number): number | null {
  if (!/^[+-]?(\d+\.?\d*|\.\d+)%?$/.test(part)) return null;
  return clamp(part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part) / whole);
}

function functional(text: string): Colour | null {
  const found = /^rgba?\(\s*([^)]*?)\s*\)$/i.exec(text);
  if (!found) return null;
  const pieces = found[1].split('/').map((s) => s.trim());
  const body = pieces[0];
  const slashAlpha = pieces.length > 1 ? pieces[1] : undefined;
  const parts = body.split(/[\s,]+/).filter(Boolean);
  if (slashAlpha !== undefined) parts.push(slashAlpha);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const rgb = parts.slice(0, 3).map((p) => channel(p, 255));
  if (rgb.some((v) => v === null)) return null;
  const alpha = parts.length === 4 ? channel(parts[3], 1) : 1;
  if (alpha === null) return null;
  return { r: rgb[0] as number, g: rgb[1] as number, b: rgb[2] as number, a: alpha };
}

export function parseColour(text: string): Colour | null {
  const t = text.trim();
  if (t.startsWith('#')) return hex(t);
  return functional(t);
}
