// Readers of CSS text that more than one test uses: the colour tokens of a stylesheet, and the colour literals in a file.

/** Custom properties of the tokens file that are colours, by name (`--ground` is `ground`), with `var()` followed. */
export function colourTokens(css: string): Map<string, string> {
  const raw = new Map<string, string>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([\w-]+)\s*:\s*([^;}]+)[;}]/g)) {
    raw.set(m[1], m[2].trim());
  }
  const out = new Map<string, string>();
  for (const [name, value] of raw) {
    let v = value;
    for (let hops = 0; hops < 5; hops++) {
      const ref = /^var\(\s*--([\w-]+)\s*\)$/.exec(v);
      if (!ref) break;
      v = raw.get(ref[1]) ?? v;
    }
    if (/^#[0-9a-f]{6}$/i.test(v)) out.set(name, v);
  }
  return out;
}

/** A colour written out in a file other than the tokens: hex, a colour function or a named colour. */
export function colourLiterals(source: string): string[] {
  const named =
    'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|aqua|lime|maroon|olive|fuchsia|brown|gold|cyan|magenta|beige|ivory|tan|coral|salmon|crimson|indigo|violet';
  const re = new RegExp(
    `#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\\(|(?:^|[\\s:,(])(?:${named})(?=[\\s;,)!}]|$)`,
    'gi',
  );
  return [...source.matchAll(re)].map((m) => m[0].trim());
}
