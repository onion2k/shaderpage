// Works out where each field of a WGSL struct sits in a uniform buffer, from the struct's own text and WGSL's
// alignment rules, and from nothing else. A test that holds the script's layout equal to the shader's has to get the
// shader's side from here and never from the script, or a mistake in both would agree with itself.

export interface FieldLayout {
  /** Byte offset from the start of the struct. */
  offset: number;
  size: number;
  align: number;
}

export interface StructLayout {
  fields: Record<string, FieldLayout>;
  /** Total size in bytes, rounded up to the struct's alignment. */
  size: number;
  align: number;
}

const SCALARS: Record<string, { size: number; align: number }> = {
  f32: { size: 4, align: 4 },
  vec2f: { size: 8, align: 8 },
  vec3f: { size: 12, align: 16 },
  vec4f: { size: 16, align: 16 },
  u32: { size: 4, align: 4 },
  i32: { size: 4, align: 4 },
  vec2u: { size: 8, align: 8 },
  vec2i: { size: 8, align: 8 },
  vec3u: { size: 12, align: 16 },
  vec4u: { size: 16, align: 16 },
  vec4i: { size: 16, align: 16 },
};

function roundUp(value: number, to: number): number {
  return Math.ceil(value / to) * to;
}

/** Size and alignment of one WGSL type written as text. Only the types the project uses are known; others throw. */
export function typeLayout(type: string): { size: number; align: number } {
  const text = type.trim();
  if (Object.hasOwn(SCALARS, text)) return SCALARS[text];
  const array = /^array<\s*(\w+)\s*,\s*(\d+)\s*>$/.exec(text);
  if (array) {
    const element = typeLayout(array[1]);
    const count = Number(array[2]);
    // An array's elements sit at a stride of the element size rounded up to its alignment.
    return { size: count * roundUp(element.size, element.align), align: element.align };
  }
  throw new Error(`wgsl-layout does not know the type "${text}"`);
}

/** Splits struct members at commas that are not inside angle brackets, so `array<vec4f, 8>` stays whole. */
function splitMembers(body: string): string[] {
  const members: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of body) {
    if (char === '<') depth++;
    if (char === '>') depth--;
    if (char === ',' && depth === 0) {
      members.push(current);
      current = '';
    } else current += char;
  }
  members.push(current);
  return members;
}

/** The layout of the struct `name` found in `source`. Comments are ignored. */
export function structLayout(source: string, name: string): StructLayout {
  const uncommented = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const found = new RegExp(`struct\\s+${name}\\s*\\{([^}]*)\\}`).exec(uncommented);
  if (!found) throw new Error(`no struct named ${name}`);
  const fields: Record<string, FieldLayout> = {};
  let offset = 0;
  let align = 1;
  for (const member of splitMembers(found[1])) {
    const text = member.replace(/@\w+(\([^)]*\))?/g, '').trim();
    if (!text) continue;
    const colon = text.indexOf(':');
    if (colon < 0) throw new Error(`cannot read the member "${text}"`);
    const field = text.slice(0, colon).trim();
    const own = typeLayout(text.slice(colon + 1));
    offset = roundUp(offset, own.align);
    fields[field] = { offset, size: own.size, align: own.align };
    offset += own.size;
    align = Math.max(align, own.align);
  }
  return { fields, size: roundUp(offset, align), align };
}
