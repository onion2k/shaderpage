import { describe, expect, it } from 'vitest';
import { structLayout, typeLayout } from './wgsl-layout';

describe('typeLayout', () => {
  it.each([
    ['f32', 4, 4],
    ['vec2f', 8, 8],
    ['vec3f', 12, 16],
    ['vec4f', 16, 16],
    ['array<vec4f, 8>', 128, 16],
    ['array<vec3f,2>', 32, 16],
    ['array<f32, 3>', 12, 4],
    ['u32', 4, 4],
    ['i32', 4, 4],
    ['vec2u', 8, 8],
    ['vec2i', 8, 8],
    ['vec4u', 16, 16],
    ['array<vec4f, 256>', 4096, 16],
  ])('%s is size %i align %i', (type, size, align) => {
    expect(typeLayout(type)).toEqual({ size, align });
  });

  it('refuses a type it does not know', () => {
    expect(() => typeLayout('mat4x4f')).toThrow(/does not know/);
  });
});

describe('structLayout', () => {
  it('packs plain floats one after another', () => {
    const l = structLayout('struct A { a: f32, b: f32, c: f32 }', 'A');
    expect(l.fields.a.offset).toBe(0);
    expect(l.fields.b.offset).toBe(4);
    expect(l.fields.c.offset).toBe(8);
    expect(l.size).toBe(12);
  });

  it('skips a vec2f after a lone f32 to an 8-byte boundary', () => {
    const l = structLayout('struct A { t: f32, p: vec2f }', 'A');
    expect(l.fields.p.offset).toBe(8);
    expect(l.size).toBe(16);
  });

  it("finds the offsets that examples/webgpu2.html's Params struct really has", () => {
    // The page's script packs `pointer` at byte 12; WGSL puts it at 16, because vec2f aligns to 8 and
    // `time` ends at byte 12 after a vec2f at 0.
    const l = structLayout(
      `struct Params { resolution: vec2f, time: f32, pointer: vec2f, warp: f32, padding: f32 }`,
      'Params',
    );
    expect(l.fields.resolution.offset).toBe(0);
    expect(l.fields.time.offset).toBe(8);
    expect(l.fields.pointer.offset).toBe(16);
    expect(l.fields.warp.offset).toBe(24);
    expect(l.fields.padding.offset).toBe(28);
    expect(l.size).toBe(32);
  });

  it('puts a vec3f on 16 and lets the next f32 use the gap after its 12 bytes', () => {
    const l = structLayout('struct A { a: f32, v: vec3f, b: f32 }', 'A');
    expect(l.fields.v.offset).toBe(16);
    expect(l.fields.b.offset).toBe(28);
    expect(l.size).toBe(32);
  });

  it('puts an array of vec4f on 16 and rounds the struct size up', () => {
    const l = structLayout('struct A { a: f32, r: array<vec4f, 2> }', 'A');
    expect(l.fields.r.offset).toBe(16);
    expect(l.size).toBe(48);
    expect(l.align).toBe(16);
  });

  it('ignores comments, attributes, a trailing comma and other structs', () => {
    const l = structLayout(
      `struct Other { z: vec4f }
       struct A {
         // a comment, with a comma
         a: f32,   /* another, with { braces } */
         @location(0) b: vec2f,
       };`,
      'A',
    );
    expect(l.fields.a.offset).toBe(0);
    expect(l.fields.b.offset).toBe(8);
    expect(l.size).toBe(16);
  });

  it('refuses a missing struct', () => {
    expect(() => structLayout('struct A { a: f32 }', 'B')).toThrow(/no struct named B/);
  });
});
